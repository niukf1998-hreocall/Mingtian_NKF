package com.mingtian.cms;

import com.fasterxml.jackson.databind.node.NullNode;
import com.mingtian.cms.ContentStore.Article;
import com.mingtian.cms.ContentStore.Category;
import com.mingtian.cms.ContentStore.Job;
import com.mingtian.cms.ContentStore.Page;
import com.mingtian.cms.ContentStore.PageRequest;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.safety.Cleaner;
import org.jsoup.safety.Safelist;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api")
class ContentController {
    private static final Set<String> ARTICLE_STATES = Set.of("draft", "published", "offline");
    private static final Set<String> JOB_STATES = Set.of("draft", "open", "closed");
    private static final Safelist JOB_MARKUP = Safelist.none()
        .addTags("p", "br", "ul", "ol", "li", "strong", "b", "em", "h2", "h3", "mark");
    private static final Safelist ARTICLE_MARKUP = new Safelist(JOB_MARKUP)
        .addTags("blockquote", "a", "img", "figure", "figcaption", "table", "thead", "tbody", "tr", "th", "td")
        .addAttributes("a", "href")
        .addProtocols("a", "href", "http", "https", "mailto")
        .preserveRelativeLinks(true)
        .addEnforcedAttribute("a", "rel", "noopener noreferrer")
        .addAttributes("img", "src", "alt");

    private final ContentStore store;
    private final JdbcTemplate jdbc;

    ContentController(ContentStore store, JdbcTemplate jdbc) {
        this.store = store;
        this.jdbc = jdbc;
    }

    @GetMapping("/public/categories")
    public List<Category> publicCategories() {
        return store.categories();
    }

    @GetMapping("/public/news/featured")
    public Object featured() {
        return store.featured(ContentStore.today()).<Object>map(article -> article).orElse(NullNode.getInstance());
    }

    @GetMapping("/public/news/recommended")
    public List<Article> recommended() {
        return store.recommendations(ContentStore.today());
    }

    @GetMapping("/public/news")
    public Page<Article> news(@RequestParam Map<String, String> params) {
        String category = text(params.getOrDefault("category", "all"), 64, "分类");
        return store.news(category, pageRequest(params, 9), ContentStore.today());
    }

    @GetMapping("/public/news/{slug}")
    public Article news(@PathVariable String slug) {
        return publishedArticle(slug, ContentStore.today());
    }

    @GetMapping("/public/news/{slug}/related")
    public List<Article> related(@PathVariable String slug) {
        String today = ContentStore.today();
        return store.related(publishedArticle(slug, today), today);
    }

    private Article publishedArticle(String slug, String today) {
        return store.news(slug, today).orElseThrow(() -> ContentStore.missing("该动态暂不可查看"));
    }

    @GetMapping("/public/jobs")
    public Page<Job> publicJobs(@RequestParam Map<String, String> params) {
        return jobs(params, true);
    }

    @GetMapping("/public/jobs/settings")
    public Map<String, String> jobSettings() {
        return store.jobSettings();
    }

    @GetMapping("/public/jobs/filters")
    public Map<String, List<String>> jobFilters() {
        return store.jobFilters();
    }

    @GetMapping("/public/jobs/{id}")
    public Job publicJob(@PathVariable String id) {
        return store.job(id, true).orElseThrow(() -> ContentStore.missing("该职位暂不可查看"));
    }

    @GetMapping("/admin/categories")
    public Page<Category> categories(@RequestParam Map<String, String> params) {
        return store.categories(query(params), pageRequest(params, 20));
    }

    @GetMapping("/admin/categories/{id}")
    public Category category(@PathVariable String id) {
        return store.category(id).orElseThrow(() -> ContentStore.missing("分类不存在"));
    }

    @PostMapping("/admin/categories")
    @ResponseStatus(HttpStatus.CREATED)
    public Category createCategory(@RequestBody Category body) {
        String id = identifier(body.id(), 64, "分类标识");
        if ("all".equals(id)) {
            throw invalid("分类标识 all 为系统保留值");
        }
        return store.createCategory(new Category(id, required(body.name(), 80, "分类名称"), order(body.sortOrder())));
    }

    @PutMapping("/admin/categories/{id}")
    public Category updateCategory(@PathVariable String id, @RequestBody Category body) {
        if (body.id() != null && !id.equals(body.id())) {
            throw invalid("分类标识创建后不可修改");
        }
        return store.updateCategory(new Category(id, required(body.name(), 80, "分类名称"), order(body.sortOrder())));
    }

    @DeleteMapping("/admin/categories/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteCategory(@PathVariable String id) {
        store.deleteCategory(id);
    }

    @GetMapping("/admin/articles")
    public Page<Article> articles(@RequestParam Map<String, String> params) {
        return store.articles(query(params), statusFilter(params.get("status"), ARTICLE_STATES),
            text(params.get("categoryId"), 64, "分类"), pageRequest(params, 20));
    }

    @GetMapping("/admin/articles/{id}")
    public Article article(@PathVariable String id) {
        return store.article(id).orElseThrow(() -> ContentStore.missing("文章不存在"));
    }

    @PostMapping("/admin/articles")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Article createArticle(@RequestBody Article body) {
        String id = UUID.randomUUID().toString();
        return store.saveArticle(article(id, body, "news-" + id), true);
    }

    @PutMapping("/admin/articles/{id}")
    @Transactional
    public Article updateArticle(@PathVariable String id, @RequestBody Article body) {
        return store.saveArticle(article(id, body, article(id).slug()), false);
    }

    @DeleteMapping("/admin/articles/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteArticle(@PathVariable String id) {
        store.deleteArticle(id);
    }

    @GetMapping("/admin/jobs")
    public Page<Job> adminJobs(@RequestParam Map<String, String> params) {
        return jobs(params, false);
    }

    private Page<Job> jobs(Map<String, String> params, boolean publicOnly) {
        return store.jobs(query(params), text(params.get("department"), 100, "所属部门"),
            text(params.get("location"), 100, "工作地点"), publicOnly ? "" : statusFilter(params.get("status"), JOB_STATES),
            pageRequest(params, 20), publicOnly);
    }

    @GetMapping("/admin/jobs/{id}")
    public Job adminJob(@PathVariable String id) {
        return store.job(id, false).orElseThrow(() -> ContentStore.missing("职位不存在"));
    }

    @PostMapping("/admin/jobs")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    public Job createJob(@RequestBody Job body) {
        return store.saveJob(job(UUID.randomUUID().toString(), body), true);
    }

    @PutMapping("/admin/jobs/{id}")
    @Transactional
    public Job updateJob(@PathVariable String id, @RequestBody Job body) {
        return store.saveJob(job(id, body), false);
    }

    @DeleteMapping("/admin/jobs/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteJob(@PathVariable String id) {
        store.deleteJob(id);
    }

    private Article article(String id, Article body, String fallbackSlug) {
        String slug = body.slug() == null || body.slug().isBlank()
            ? fallbackSlug : identifier(body.slug(), 96, "文章路径");
        if (Set.of("featured", "recommended").contains(slug)) {
            throw invalid("该文章路径为系统保留值");
        }
        String categoryId = identifier(body.categoryId(), 64, "分类");
        Category category = store.category(categoryId).orElseThrow(() -> invalid("所选分类不存在"));
        String status = writeStatus(body.status(), ARTICLE_STATES);
        return new Article(id, slug, required(body.title(), 200, "标题"), text(body.summary(), 500, "摘要"),
            clean(body.content(), 100_000, "正文", true), category.id(), category.name(), tags(body.tags()),
            MediaUrls.validate(text(body.coverImage(), 500, "封面路径"), jdbc), text(body.coverAlt(), 200, "封面替代文本"),
            status, publishedAt(body.publishedAt(), status), body.isFeatured(), body.isRecommended(), body.isPinned());
    }

    private Job job(String id, Job body) {
        String email = text(body.recruitmentEmail(), 254, "招聘邮箱");
        if (!email.isEmpty() && !email.matches("[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}")) {
            throw invalid("招聘邮箱格式不正确");
        }
        String status = writeStatus(body.status(), JOB_STATES);
        return new Job(id, required(body.title(), 200, "职位名称"), text(body.departmentName(), 100, "所属部门"),
            text(body.location(), 100, "工作地点"), text(body.employmentType(), 100, "工作性质"),
            text(body.education(), 100, "学历要求"), text(body.experience(), 100, "工作经验"),
            text(body.salary(), 100, "薪资范围"), clean(body.responsibilities(), 30_000, "岗位职责", false),
            clean(body.requirements(), 30_000, "任职要求", false), clean(body.bonus(), 30_000, "加分项", false),
            clean(body.benefits(), 30_000, "福利待遇", false), email,
            MediaUrls.validate(text(body.coverImage(), 500, "配图路径"), jdbc), status, publishedAt(body.publishedAt(), status),
            order(body.sortOrder()));
    }

    private String clean(String value, int length, String field, boolean article) {
        Document source = Jsoup.parseBodyFragment(text(value, length, field), article ? "https://cms.invalid/" : "");
        Document sanitized = new Cleaner(article ? ARTICLE_MARKUP : JOB_MARKUP).clean(source);
        sanitized.outputSettings().prettyPrint(false);
        sanitized.select("a[href^=//]").removeAttr("href");
        for (var image : sanitized.select("img")) {
            String src = MediaUrls.validate(text(image.attr("src"), 500, "正文图片路径"), jdbc);
            if (src.isEmpty()) {
                image.remove();
            } else {
                image.attr("src", src);
            }
        }
        return sanitized.body().html();
    }

    private static List<String> tags(List<String> values) {
        if (values == null) {
            return List.of();
        }
        if (values.size() > 50) {
            throw invalid("标签数量过多");
        }
        Set<String> tags = new LinkedHashSet<>();
        for (String value : values) {
            String tag = text(value, 32, "标签");
            if (!tag.isEmpty()) {
                tags.add(tag);
            }
        }
        if (tags.size() > 15) {
            throw invalid("最多可设置 15 个标签");
        }
        return List.copyOf(tags);
    }

    private static String identifier(String value, int max, String label) {
        String key = required(value, max, label);
        if (!key.matches("[a-z0-9]+(?:-[a-z0-9]+)*")) {
            throw invalid(label + "需使用小写字母、数字，词之间可用短横线分隔");
        }
        return key;
    }

    private static String publishedAt(String value, String status) {
        String date = text(value, 10, "发布时间");
        if (date.isEmpty()) {
            return "draft".equals(status) ? "" : ContentStore.today();
        }
        try {
            if (!date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}") || LocalDate.parse(date).getYear() < 1) {
                throw invalid("发布时间应为有效日期，格式为 YYYY-MM-DD");
            }
        } catch (DateTimeParseException ex) {
            throw invalid("发布时间应为有效日期，格式为 YYYY-MM-DD");
        }
        return date;
    }

    private static String writeStatus(String value, Set<String> states) {
        return value == null ? "draft" : requiredStatus(value, states);
    }

    private static String statusFilter(String value, Set<String> states) {
        return value == null || value.isBlank() ? "" : requiredStatus(value, states);
    }

    private static String requiredStatus(String value, Set<String> states) {
        if (!states.contains(value)) {
            throw invalid("不支持的状态");
        }
        return value;
    }

    private static String query(Map<String, String> params) {
        return text(params.get("q"), 200, "搜索关键词");
    }

    private static PageRequest pageRequest(Map<String, String> params, int defaultSize) {
        return new PageRequest(number(params, "page", 1, Integer.MAX_VALUE),
            number(params, "pageSize", defaultSize, 100));
    }

    private static int number(Map<String, String> params, String field, int fallback, int max) {
        try {
            int value = Integer.parseInt(params.getOrDefault(field, Integer.toString(fallback)));
            if (value >= 1 && value <= max) {
                return value;
            }
        } catch (NumberFormatException ignored) {
            // Report an invalid number and an out-of-range number the same way.
        }
        throw invalid(field + " 必须为 1 至 " + max + " 的整数");
    }

    private static int order(int value) {
        if (value < 0 || value > 100_000) {
            throw invalid("排序应为 0 至 100000 的整数");
        }
        return value;
    }

    private static String required(String value, int max, String field) {
        String normalized = text(value, max, field);
        if (normalized.isEmpty()) {
            throw invalid("请填写" + field);
        }
        return normalized;
    }

    private static String text(String value, int max, String field) {
        String normalized = value == null ? "" : value.strip();
        if (normalized.length() > max) {
            throw invalid(field + "不能超过 " + max + " 个字符");
        }
        return normalized;
    }

    private static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }
}
