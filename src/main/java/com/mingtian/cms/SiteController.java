package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import java.net.URI;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class SiteController {
    private static final Set<String> KINDS = Set.of("banner", "nav", "image", "text", "contact", "section");
    private static final Pattern KEY = Pattern.compile("[a-z0-9][a-z0-9_-]{0,99}");
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9_-]{0,79}");
    private static final Pattern EMAIL = Pattern.compile("[A-Za-z0-9._%+\\-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}");
    private static final String FILTER = """
            FROM site_entries WHERE (? = '' OR kind = ?)
            AND (entry_key || ' ' || title || ' ' || subtitle || ' ' || text) LIKE ? ESCAPE '!'
            """;
    private static final String ORDER = " ORDER BY kind, sort_order, entry_key";
    private static final String CREATE = """
            INSERT INTO site_entries (id, kind, entry_key, title, subtitle, text, image_url, image_alt, href, enabled, sort_order)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(kind, entry_key) DO NOTHING
            """;
    private static final RowMapper<SiteEntry> ENTRY = (row, index) -> row(row);

    private final JdbcTemplate db;

    SiteController(JdbcTemplate db) {
        this.db = db;
    }

    @GetMapping("/api/public/site")
    List<SiteEntry> publicSite() {
        return db.query("SELECT * FROM site_entries" + ORDER, ENTRY).stream()
                .map(SiteEntry::publicView).toList();
    }

    @GetMapping("/api/admin/site")
    Map<String, Object> list(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "") String kind,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        SiteInput.page(page, pageSize);
        if (!kind.isEmpty() && !KINDS.contains(kind)) {
            throw SiteInput.invalid("未知的站点配置类别");
        }
        String query = SiteInput.search(q);
        Long total = db.queryForObject("SELECT COUNT(*) " + FILTER, Long.class, kind, kind, query);
        List<SiteEntry> items = db.query("SELECT * " + FILTER + ORDER + " LIMIT ? OFFSET ?", ENTRY,
                kind, kind, query, pageSize, (page - 1L) * pageSize);
        return Map.of("items", items, "total", total, "page", page, "pageSize", pageSize);
    }

    @GetMapping("/api/admin/site/{id}")
    SiteEntry get(@PathVariable String id) {
        return db.query("SELECT * FROM site_entries WHERE id = ?", ENTRY, id).stream()
                .findFirst().orElseThrow(() -> SiteInput.missing("站点配置不存在"));
    }

    @PostMapping("/api/admin/site")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    SiteEntry create(@RequestBody JsonNode input) {
        SiteEntry entry = validate(input, UUID.randomUUID().toString());
        if (insert(entry) == 0) {
            throw duplicate();
        }
        return entry;
    }

    @PutMapping("/api/admin/site/{id}")
    @Transactional
    SiteEntry update(@PathVariable String id, @RequestBody JsonNode input) {
        SiteEntry entry = validate(input, id);
        int changed = db.update("""
                UPDATE OR IGNORE site_entries
                SET kind=?, entry_key=?, title=?, subtitle=?, text=?, image_url=?, image_alt=?, href=?, enabled=?, sort_order=?
                WHERE id=?
                """, entry.kind(), entry.key(), entry.title(), entry.subtitle(), entry.text(), entry.imageUrl(),
                entry.imageAlt(), entry.href(), entry.enabled() ? 1 : 0, entry.sortOrder(), id);
        if (changed == 0) {
            get(id);
            throw duplicate();
        }
        return entry;
    }

    @DeleteMapping("/api/admin/site/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id) {
        if (db.update("DELETE FROM site_entries WHERE id=?", id) == 0) {
            throw SiteInput.missing("站点配置不存在");
        }
    }

    void importSeed(JsonNode rows, TransactionTemplate transaction) {
        if (!rows.isArray()) {
            throw new IllegalStateException("site-seed.json 必须是 JSON 数组");
        }
        transaction.executeWithoutResult(ignored -> {
            int started = db.update("INSERT OR IGNORE INTO site_seed_versions (version) VALUES (1)");
            if (started == 0) {
                return;
            }
            for (JsonNode input : rows) {
                String id = SiteInput.text(input, "id", 80, false);
                if (id.isEmpty()) {
                    id = UUID.randomUUID().toString();
                }
                insert(validate(input, id));
            }
        });
    }

    private int insert(SiteEntry entry) {
        return db.update(CREATE, entry.id(), entry.kind(), entry.key(), entry.title(), entry.subtitle(),
                entry.text(), entry.imageUrl(), entry.imageAlt(), entry.href(), entry.enabled() ? 1 : 0, entry.sortOrder());
    }

    private SiteEntry validate(JsonNode input, String id) {
        if (!ID.matcher(id).matches()) {
            throw SiteInput.invalid("id 格式无效");
        }
        String kind = SiteInput.text(input, "kind", 16, true);
        if (!KINDS.contains(kind)) {
            throw SiteInput.invalid("未知的站点配置类别");
        }
        String key = SiteInput.text(input, "key", 100, true);
        if (!KEY.matcher(key).matches()) {
            throw SiteInput.invalid("配置键仅支持小写字母、数字、下划线及连字符，且以字母或数字开头");
        }
        String text = SiteInput.text(input, "text", 8_000, false);
        if (kind.equals("contact") && key.equals("recruitment-email") && !text.isEmpty()
                && (text.length() > 254 || !EMAIL.matcher(text).matches())) {
            throw SiteInput.invalid("招聘邮箱格式无效");
        }
        String href = safeHref(SiteInput.text(input, "href", 1_000, false));
        String image = MediaUrls.validate(SiteInput.text(input, "imageUrl", 1_000, false), db);
        return new SiteEntry(id, kind, key, SiteInput.text(input, "title", 200, kind.equals("nav") || kind.equals("banner")),
                SiteInput.text(input, "subtitle", 1_000, false), text, image,
                SiteInput.text(input, "imageAlt", 200, false), href, SiteInput.flag(input, "enabled", true),
                SiteInput.sortOrder(input));
    }

    private static String safeHref(String href) {
        if (href.isEmpty()) {
            return href;
        }
        try {
            URI uri = URI.create(href);
            boolean local = href.startsWith("/") && !href.startsWith("//") && uri.getRawAuthority() == null;
            boolean external = "https".equalsIgnoreCase(uri.getScheme()) && uri.getHost() != null
                    && uri.getRawUserInfo() == null;
            if (local || external) {
                return href;
            }
        } catch (IllegalArgumentException invalidUrl) {
            throw SiteInput.invalid("链接格式无效");
        }
        throw SiteInput.invalid("链接必须是站内绝对路径或 HTTPS 地址");
    }

    private static ResponseStatusException duplicate() {
        return new ResponseStatusException(HttpStatus.CONFLICT, "该类别已存在相同配置键");
    }

    private static SiteEntry row(ResultSet row) throws SQLException {
        return new SiteEntry(row.getString("id"), row.getString("kind"), row.getString("entry_key"),
                row.getString("title"), row.getString("subtitle"), row.getString("text"), row.getString("image_url"),
                row.getString("image_alt"), row.getString("href"), row.getBoolean("enabled"), row.getInt("sort_order"));
    }

    record SiteEntry(String id, String kind, String key, String title, String subtitle, String text, String imageUrl,
                     String imageAlt, String href, boolean enabled, int sortOrder) {
        SiteEntry publicView() {
            return enabled ? this : new SiteEntry(id, kind, key, "", "", "", "", "", "", false, sortOrder);
        }
    }
}
