package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Pattern;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

@Component
class WechatNewsSync {
    private static final ZoneId SITE_ZONE = ZoneId.of("Asia/Shanghai");
    private static final int PAGE_SIZE = 10;
    private static final int PAGE_LIMIT = 50;
    private static final String BLOCK_SELECTOR = "p,section,div,ul,ol,table,h1,h2,h3,h4,h5,h6,blockquote,figure";
    private static final String COVER_MATERIAL = "wechat-cover-material";
    private static final Pattern BOLD = Pattern.compile("(?:^|;)\\s*font-weight\\s*:\\s*(?:bold|[6-9]00)(?![a-z0-9])", Pattern.CASE_INSENSITIVE);
    private static final Pattern LARGE = Pattern.compile("(?:^|;)\\s*font-size\\s*:\\s*(?:2[0-9]|[3-9][0-9])px", Pattern.CASE_INSENSITIVE);
    private static final String IMPORTED_ARTICLE = """
        SELECT cms_article_id FROM wechat_news_imports WHERE account_id=? AND source_article_id=? AND item_position=?
        """;
    private final WechatNewsApi api;
    private final ContentStore store;
    private final MediaController media;
    private final JdbcTemplate db;
    private final TransactionTemplate transactions;
    private final Executor executor;
    private final AtomicBoolean running = new AtomicBoolean();
    private final AtomicBoolean callbackPending = new AtomicBoolean();
    private volatile Instant nextAutomatic = Instant.EPOCH;
    private Instant nextCallback = Instant.EPOCH;
    private volatile Result latest;

    WechatNewsSync(WechatNewsApi api, ContentStore store, MediaController media, JdbcTemplate db,
            TransactionTemplate transactions, @Qualifier("applicationTaskExecutor") Executor executor) {
        this.api = api;
        this.store = store;
        this.media = media;
        this.db = db;
        this.transactions = transactions;
        this.executor = executor;
    }

    Status status(boolean callbackConfigured) {
        return new Status(api.configured(), callbackConfigured, running.get(), settings(), latest);
    }

    Settings settings() {
        return db.queryForObject("""
            SELECT settings.*, recovery.restore_deleted
            FROM wechat_news_settings settings JOIN wechat_news_recovery recovery ON recovery.id = settings.id
            WHERE settings.id = 1
            """, (row, index) -> new Settings(
            row.getBoolean("automatic"), row.getInt("interval_minutes"), row.getInt("lookback_days"),
            row.getBoolean("purge_expired"), row.getBoolean("auto_publish"), row.getString("category_id"), row.getBoolean("restore_deleted")));
    }

    private static int boundedInt(JsonNode input, String key, int max, String label) {
        var value = input.path(key);
        if (!value.isIntegralNumber() || !value.canConvertToInt() || value.intValue() < 1 || value.intValue() > max) {
            throw SiteInput.invalid(label + "须为 1 至 " + max + " 的整数");
        }
        return value.intValue();
    }

    void save(JsonNode input) {
        String category = SiteInput.text(input, "category", 64, true);
        if (store.category(category).isEmpty()) throw SiteInput.invalid("请选择有效的新闻分类");
        transactions.executeWithoutResult(tx -> {
            db.update("""
                UPDATE wechat_news_settings SET automatic=?, interval_minutes=?, lookback_days=?, purge_expired=?,
                    auto_publish=?, category_id=? WHERE id=1
                """, SiteInput.flag(input, "automatic", false), boundedInt(input, "intervalMinutes", 1440, "检查间隔"),
                boundedInt(input, "lookbackDays", 3650, "同步天数"), SiteInput.flag(input, "purgeExpired", false),
                SiteInput.flag(input, "autoPublish", false), category);
            if (input.hasNonNull("restoreDeleted")) {
                db.update("UPDATE wechat_news_recovery SET restore_deleted=? WHERE id=1",
                    SiteInput.flag(input, "restoreDeleted", false));
            }
        });
        nextAutomatic = Instant.EPOCH;
    }

    @Scheduled(initialDelay = 15_000, fixedDelay = 15_000)
    void schedule() {
        if (!api.configured() || running.get()) return;
        Instant now = Instant.now();
        Settings config = settings();
        if ((config.automatic() || config.purgeExpired()) && !now.isBefore(nextAutomatic)
                && start(config, config.automatic(), config.purgeExpired())) {
            nextAutomatic = now.plus(config.intervalMinutes(), ChronoUnit.MINUTES);
        } else consumeCallback(now);
    }

    void startManual() {
        if (!api.configured()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "请先在服务器配置公众号凭据");
        }
        if (!start(settings(), true, false)) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "同步正在进行，请稍后查看结果");
        }
    }

    void publishedEvent() {
        if (!api.configured()) return;
        callbackPending.set(true);
        consumeCallback(Instant.now());
    }

    private synchronized void consumeCallback(Instant now) {
        if (now.isBefore(nextCallback) || running.get() || !callbackPending.getAndSet(false)) return;
        Settings config = settings();
        if (start(config, true, false)) {
            nextCallback = now.plusSeconds(60);
        } else {
            callbackPending.set(true);
        }
    }

    private boolean start(Settings config, boolean pull, boolean purge) {
        if (!running.compareAndSet(false, true)) return false;
        try {
            executor.execute(() -> sync(config, pull, purge));
        } catch (RuntimeException ex) {
            running.set(false);
            throw ex;
        }
        return true;
    }

    private void sync(Settings config, boolean pull, boolean purge) {
        int imported = 0;
        int drafts = 0;
        int restored = 0;
        int needsReview = 0;
        int skipped = 0;
        int removed = 0;
        int failed = 0;
        int listedGroups = 0;
        int outsideWindow = 0;
        int alreadyImported = 0;
        int previouslyDeleted = 0;
        String message = "";
        try {
            long since = Instant.now().minus(config.lookbackDays(), ChronoUnit.DAYS).getEpochSecond();
            if (pull) {
                var target = store.category(config.category()).orElseThrow(() -> new IOException("同步目标分类不存在"));
                int offset = 0;
                for (int page = 0; page < PAGE_LIMIT; page++) {
                    JsonNode response = api.published(offset, PAGE_SIZE);
                    JsonNode groups = response.path("item");
                    if (!groups.isArray() && response.path("total_count").asInt(-1) == 0) break;
                    if (!groups.isArray()) throw new IOException("微信已发布列表的数据格式无效");
                    listedGroups += groups.size();
                    for (JsonNode group : groups) {
                        String source = group.path("article_id").asText("");
                        if (source.isBlank() || source.length() > 160) {
                            failed++;
                            continue;
                        }
                        JsonNode content = group.path("content");
                        long sourceTime = group.path("update_time").asLong(0);
                        if (sourceTime <= 0) sourceTime = content.path("update_time").asLong(0);
                        if (sourceTime > 0 && sourceTime < since) {
                            outsideWindow++;
                            continue;
                        }
                        JsonNode items = content.path("news_item");
                        boolean missingBody = false;
                        for (int index = 0; index < items.size(); index++) {
                            if ((items.get(index).path("content").asText("").isBlank()
                                || items.get(index).path("title").asText("").isBlank())
                                && importState(source, index + 1).canImport(config.restoreDeleted())) {
                                missingBody = true;
                                break;
                            }
                        }
                        if (!items.isArray() || items.isEmpty() || missingBody || sourceTime <= 0) {
                            try {
                                JsonNode detail = api.publishedArticle(source);
                                JsonNode fullItems = detail.path("news_item");
                                JsonNode detailContent = detail.path("content");
                                if (!fullItems.isArray()) fullItems = detailContent.path("news_item");
                                if (fullItems.isArray() && fullItems.size() >= items.size()) items = fullItems;
                                if (sourceTime <= 0) sourceTime = detail.path("update_time").asLong(0);
                                if (sourceTime <= 0) sourceTime = detailContent.path("update_time").asLong(0);
                            } catch (IOException ex) {
                                failed++;
                            }
                        }
                        if (sourceTime < since || sourceTime > Instant.now().plusSeconds(300).getEpochSecond()
                            || !items.isArray() || items.isEmpty()) {
                            if (sourceTime <= 0 || !items.isArray() || items.isEmpty()) failed++;
                            else outsideWindow++;
                            continue;
                        }
                        long publicationTime = sourceTime;
                        LocalDate date = Instant.ofEpochSecond(publicationTime).atZone(SITE_ZONE).toLocalDate();
                        for (int index = 0; index < items.size(); index++) {
                            int position = index + 1;
                            Outcome result;
                            try {
                                ImportState state = importState(source, position);
                                if (!state.canImport(config.restoreDeleted())) {
                                    if (state == ImportState.PRESENT) alreadyImported++;
                                    else previouslyDeleted++;
                                    continue;
                                }
                                Prepared prepared = prepare(items.get(index));
                                if (prepared == null) {
                                    failed++;
                                    continue;
                                }
                                result = transactions.execute(tx -> save(source, position, publicationTime, date, target,
                                    prepared, config.autoPublish(), config.restoreDeleted()));
                            } catch (RuntimeException ex) {
                                failed++;
                                org.slf4j.LoggerFactory.getLogger(WechatNewsSync.class)
                                    .warn("WeChat article import failed at item {} ({})", position, ex.getClass().getSimpleName());
                                continue;
                            }
                            if (result == Outcome.SKIPPED) skipped++;
                            else {
                                imported++;
                                if (result != Outcome.PUBLISHED && result != Outcome.PUBLISHED_FOR_REVIEW) drafts++;
                                if (result == Outcome.RESTORED || result == Outcome.RESTORED_FOR_REVIEW) restored++;
                                if (result == Outcome.REVIEW || result == Outcome.RESTORED_FOR_REVIEW || result == Outcome.PUBLISHED_FOR_REVIEW) needsReview++;
                            }
                        }
                    }
                    offset += groups.size();
                    if (groups.isEmpty() || offset >= response.path("total_count").asInt(Integer.MAX_VALUE)) break;
                    if (page == PAGE_LIMIT - 1) message = "已达到本轮 500 组上限，结果可能不完整";
                }
            }
            // Re-read before deleting, so disabling cleanup or widening the window during an import takes effect.
            if (purge) removed = purge();
        } catch (IOException ex) {
            String reason = ex.getMessage();
            message = reason != null && (reason.startsWith("微信") || reason.startsWith("上游") || reason.equals("同步目标分类不存在"))
                ? reason : "读取微信接口失败，请检查网络和公众号权限";
        } catch (RuntimeException ex) {
            message = "处理公众号数据失败，请检查配置后重试";
        } finally {
            if (failed > 0) {
                String failure = failed + " 项处理异常，请检查微信返回内容后重新同步";
                message = message.isBlank() ? failure : message + "；" + failure;
            }
            if (pull) {
                String details = "微信列表返回 %d 组，窗口外 %d 组，已导入 %d 篇，已删除未恢复 %d 篇"
                    .formatted(listedGroups, outsideWindow, alreadyImported, previouslyDeleted);
                message = message.isBlank() ? details : message + "；" + details;
            }
            latest = new Result(Instant.now().toString(), imported, drafts, restored, needsReview,
                skipped + alreadyImported + previouslyDeleted, removed, message);
            running.set(false);
        }
    }

    private int purge() {
        return transactions.execute(tx -> {
            Settings current = settings();
            if (!current.purgeExpired()) return 0;
            long cutoff = Instant.now().minus(current.lookbackDays(), ChronoUnit.DAYS).getEpochSecond();
            String filter = " FROM wechat_news_imports WHERE account_id=? AND source_time < ? AND cms_article_id IS NOT NULL";
            List<String> ids = db.queryForList("SELECT cms_article_id" + filter, String.class, api.accountId(), cutoff);
            // The foreign key clears the article ID while preserving the source identity.
            for (String id : ids) store.deleteArticle(id);
            return ids.size();
        });
    }

    private ImportState importState(String source, int position) {
        return db.query(IMPORTED_ARTICLE, (row, index) -> row.getString("cms_article_id") == null
            ? ImportState.DELETED : ImportState.PRESENT, api.accountId(), source, position).stream()
            .findFirst().orElse(ImportState.NEW);
    }

    private Prepared prepare(JsonNode item) {
        String title = clipped(Jsoup.parse(item.path("title").asText()).text(), 200);
        String summary = clipped(Jsoup.parse(item.path("digest").asText()).text(), 500);
        String original = WechatNewsApi.articleUrl(item.path("url").asText());
        String html = item.path("content").asText("");
        if (title.isBlank() || (html.isBlank() && original.isBlank())) return null;
        boolean review = html.length() > 350_000 || html.isBlank();
        var body = Jsoup.parseBodyFragment(html.length() > 350_000 ? "" : html, original).body();
        for (Element element : body.select("iframe, audio, video, embed, object, mpvoice, mpvideo, mpaudio, mp-miniprogram")) {
            element.remove();
            review = true;
        }
        normalizeLayout(body);
        var images = new LinkedHashMap<String, WechatNewsApi.Download>();
        String cover = prepareCover(item, images);
        for (Element image : body.select("img")) {
            String src = image.attr("data-src").strip();
            String fallback = image.attr("src").strip();
            if (src.isEmpty()) src = fallback;
            boolean available = download(images, src);
            if (!available && !fallback.equals(src)) {
                src = fallback;
                available = download(images, src);
            }
            if (available) {
                image.attr("src", src);
            } else {
                image.remove();
                review = true;
            }
        }
        // Imported fragments have no meaningful relative destination on the CMS.
        body.select("a[href]").forEach(link -> {
            String href = link.absUrl("href");
            if (href.isEmpty()) link.removeAttr("href");
            else link.attr("href", href);
        });
        return new Prepared(title, summary, original, cover, body, images, review);
    }

    private static void normalizeLayout(Element body) {
        // Work from the innermost WeChat wrappers outward, so actual block boundaries survive.
        var wrappers = new ArrayList<>(body.select("section, div"));
        for (int index = wrappers.size() - 1; index >= 0; index--) {
            Element block = wrappers.get(index);
            boolean hasBlocks = block.children().stream().anyMatch(child -> child.is(BLOCK_SELECTOR)
                || child.selectFirst(BLOCK_SELECTOR) != null);
            if (hasBlocks) {
                block.unwrap();
                continue;
            }
            boolean largeText = LARGE.matcher(block.attr("style")).find() || block.select("span[style]").stream()
                .anyMatch(span -> LARGE.matcher(span.attr("style")).find() && span.text().equals(block.text()));
            block.tagName(largeText && !block.text().isBlank() && block.text().length() <= 80
                && block.selectFirst("img") == null ? "h2" : "p");
        }
        body.select("h1, h4, h5, h6").forEach(heading -> heading.tagName("h2"));
        for (Element span : body.select("span[style]")) {
            if (BOLD.matcher(span.attr("style")).find()) span.tagName("strong");
        }
        for (Element paragraph : body.select("p")) {
            if (!paragraph.text().isBlank()) continue;
            int imageCount = paragraph.select("img").size();
            if (imageCount == 0) paragraph.remove();
            else if (imageCount == 1 && paragraph.closest("figure, td, th") == null) paragraph.tagName("figure");
        }
    }

    private String prepareCover(JsonNode item, Map<String, WechatNewsApi.Download> images) {
        for (String key : List.of("thumb_url", "cover_url")) {
            String url = item.path(key).asText("").strip();
            if (download(images, url)) return url;
        }
        String mediaId = item.path("thumb_media_id").asText("");
        if (mediaId.isBlank()) return "";
        try {
            var material = api.downloadCoverMaterial(mediaId);
            images.put(COVER_MATERIAL, material);
            return COVER_MATERIAL;
        } catch (IOException ignored) {
            // Some accounts cannot read permanent media. Suitable body images are the fallback.
            return "";
        }
    }

    private boolean download(Map<String, WechatNewsApi.Download> images, String src) {
        if (images.containsKey(src)) return true;
        if (images.size() >= 24 || src.isBlank() ||
            images.values().stream().mapToLong(image -> image.bytes().length).sum() >= 12 * 1024 * 1024) return false;
        try {
            images.put(src, api.downloadImage(src));
            return true;
        } catch (IOException ex) {
            return false;
        }
    }

    private Outcome save(String source, int position, long sourceTime, LocalDate date, ContentStore.Category target,
                         Prepared prepared, boolean allowPublish, boolean restoreDeleted) {
        ImportState state = importState(source, position);
        if (!state.canImport(restoreDeleted)) return Outcome.SKIPPED;
        var local = new LinkedHashMap<String, MediaController.ImportedImage>();
        for (var image : prepared.images().entrySet()) {
            try {
                local.put(image.getKey(), media.saveImportedImage(image.getValue().bytes(), image.getValue().type()));
            } catch (ResponseStatusException ex) {
                // Missing body images are flagged for review below.
            }
        }
        Element body = prepared.body();
        var preferred = local.get(prepared.cover());
        MediaController.ImportedImage fallback = null;
        boolean review = prepared.review();
        for (Element image : body.select("img")) {
            var asset = local.get(image.attr("src"));
            if (asset == null) {
                image.remove();
                review = true;
                continue;
            }
            image.attr("src", asset.url());
            // Prefer landscape editorial photos over icons, QR codes and very tall infographics.
            if (fallback == null && asset.width() >= 480 && asset.height() >= 240
                && asset.width() >= asset.height() * 1.15 && asset.width() <= asset.height() * 3) {
                fallback = asset;
            }
        }
        String cover = preferred != null ? preferred.url() : fallback != null ? fallback.url() : "";
        body.select("figure").stream().filter(figure -> figure.selectFirst("img") == null && figure.text().isBlank())
            .forEach(Element::remove);
        if (body.html().length() > 98_000) {
            body.empty().appendElement("p").text(prepared.summary());
            review = true;
        }
        String content = ContentController.cleanArticleBody(body.html(), db);
        Element output = Jsoup.parseBodyFragment(content).body();
        if (output.text().isBlank() && output.selectFirst("img") == null) {
            review = true;
            if (!prepared.summary().isBlank()) output.appendElement("p").text(prepared.summary());
        }
        if (!prepared.original().isEmpty()) {
            output.appendElement("p").appendElement("a").attr("href", prepared.original()).text("查看微信原文");
        }
        String id = UUID.randomUUID().toString();
        String status = state == ImportState.NEW && allowPublish ? "published" : "draft";
        store.saveArticle(new ContentStore.Article(id, "wechat-" + id, prepared.title(), prepared.summary(),
            ContentController.cleanArticleBody(output.html(), db), target.id(), target.name(), review ? List.of("微信公众号", "同步待核对") : List.of("微信公众号"),
            cover, prepared.title(), status, date.toString(), false, false, false), true);
        int linked = db.update("""
            INSERT INTO wechat_news_imports(account_id, source_article_id, item_position, cms_article_id, source_time)
            VALUES (?,?,?,?,?)
            ON CONFLICT(account_id, source_article_id, item_position) DO UPDATE SET
                cms_article_id=excluded.cms_article_id, source_time=excluded.source_time
            WHERE wechat_news_imports.cms_article_id IS NULL AND ?
            """, api.accountId(), source, position, id, sourceTime, restoreDeleted);
        if (linked != 1) throw new IllegalStateException("同步记录已关联其他文章");
        if (state == ImportState.DELETED) return review ? Outcome.RESTORED_FOR_REVIEW : Outcome.RESTORED;
        if ("published".equals(status)) return review ? Outcome.PUBLISHED_FOR_REVIEW : Outcome.PUBLISHED;
        return review ? Outcome.REVIEW : Outcome.DRAFT;
    }

    private static String clipped(String value, int max) {
        if (value.length() <= max) return value;
        return value.substring(0, Character.isHighSurrogate(value.charAt(max - 1)) ? max - 1 : max);
    }

    private enum ImportState {
        NEW, PRESENT, DELETED;

        boolean canImport(boolean restoreDeleted) {
            return this == NEW || (restoreDeleted && this == DELETED);
        }
    }

    private enum Outcome { SKIPPED, DRAFT, REVIEW, RESTORED, RESTORED_FOR_REVIEW, PUBLISHED, PUBLISHED_FOR_REVIEW }
    private record Prepared(String title, String summary, String original, String cover, Element body,
                            Map<String, WechatNewsApi.Download> images, boolean review) {}
    record Result(String finishedAt, int imported, int drafts, int restored, int needsReview, int skipped, int removed, String message) {}
    record Settings(boolean automatic, int intervalMinutes, int lookbackDays, boolean purgeExpired,
                    boolean autoPublish, String category, boolean restoreDeleted) {}
    record Status(boolean configured, boolean callbackConfigured, boolean running, Settings settings, Result latest) {}
}
