package com.mingtian.cms;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.web.server.ResponseStatusException;

@Repository
class ContentStore {
    record Category(String id, String name, int sortOrder) {}

    record Article(String id, String slug, String title, String summary, String content,
                   String categoryId, String categoryName, List<String> tags, String coverImage,
                   String coverAlt, String status, String publishedAt, boolean isFeatured,
                   boolean isRecommended, boolean isPinned) {}

    record PageRequest(int page, int pageSize) {
        long offset() {
            return ((long) page - 1) * pageSize;
        }
    }

    record Page<T>(List<T> items, long total, int page, int pageSize) {}

    private static final ZoneId SITE_ZONE = ZoneId.of("Asia/Shanghai");
    private static final String ARTICLE_FROM = " FROM articles a JOIN categories c ON a.category_id = c.id";
    private static final String ARTICLE_COLUMNS = "SELECT a.*, c.name AS category_name";
    private static final String ARTICLE_SORT = "a.is_pinned DESC, a.published_at DESC, a.id DESC";
    private static final String ARTICLE_ORDER = " ORDER BY " + ARTICLE_SORT;
    private static final String NEWS_VISIBLE = "a.status = 'published' AND a.published_at <= :today";
    private static final String PAGE_LIMIT = " LIMIT :limit OFFSET :offset";
    private static final TypeReference<List<String>> TAG_TYPE = new TypeReference<>() {};

    private final JdbcClient sql;
    private final ObjectMapper json;
    private final RowMapper<Article> articleMapper = this::mapArticle;

    ContentStore(JdbcTemplate jdbcTemplate, ObjectMapper json) {
        this.sql = JdbcClient.create(jdbcTemplate);
        this.json = json;
    }

    static String today() {
        return LocalDate.now(SITE_ZONE).toString();
    }

    private Article mapArticle(ResultSet row, int rowNum) throws SQLException {
        List<String> tags;
        try {
            tags = json.readValue(row.getString("tags"), TAG_TYPE);
        } catch (JsonProcessingException ex) {
            throw new SQLException("Invalid stored article tags", ex);
        }
        return new Article(row.getString("id"), row.getString("slug"), row.getString("title"),
            row.getString("summary"), row.getString("content"), row.getString("category_id"),
            row.getString("category_name"), tags, row.getString("cover_image"), row.getString("cover_alt"),
            row.getString("status"), row.getString("published_at"), row.getBoolean("is_featured"),
            row.getBoolean("is_recommended"), row.getBoolean("is_pinned"));
    }

    private String encodeTags(List<String> tags) {
        try {
            return json.writeValueAsString(tags);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException("Cannot encode article tags", ex);
        }
    }

    private <T> Page<T> page(String select, String from, String order, Map<String, ?> filters,
                             PageRequest request, RowMapper<T> mapper) {
        long total = sql.sql("SELECT count(*)" + from).params(filters).query(Long.class).single();
        List<T> items = sql.sql(select + from + order + PAGE_LIMIT).params(filters)
            .param("limit", request.pageSize()).param("offset", request.offset()).query(mapper).list();
        return new Page<>(items, total, request.page(), request.pageSize());
    }

    List<Category> categories() {
        return sql.sql("SELECT * FROM categories ORDER BY sort_order, id").query(Category.class).list();
    }

    Page<Category> categories(String query, PageRequest request) {
        return page("SELECT *", " FROM categories WHERE instr(lower(name), lower(:q)) > 0 OR instr(id, lower(:q)) > 0",
            " ORDER BY sort_order, id", Map.of("q", query), request,
            (row, number) -> new Category(row.getString("id"), row.getString("name"), row.getInt("sort_order")));
    }

    Optional<Category> category(String id) {
        return sql.sql("SELECT * FROM categories WHERE id = :id").param("id", id).query(Category.class).optional();
    }

    Category createCategory(Category category) {
        try {
            sql.sql("INSERT INTO categories (id, name, sort_order) VALUES (:id, :name, :sortOrder)")
                .paramSource(category).update();
            return category;
        } catch (DataIntegrityViolationException ex) {
            throw conflict("该分类标识已存在");
        }
    }

    Category updateCategory(Category category) {
        updated(sql.sql("UPDATE categories SET name = :name, sort_order = :sortOrder WHERE id = :id")
            .paramSource(category).update(), "分类不存在");
        return category;
    }

    void deleteCategory(String id) {
        // Check the reference in the delete itself so a concurrent article write cannot leave a dangling category.
        int affected = sql.sql("""
            DELETE FROM categories WHERE id = :id
              AND NOT EXISTS (SELECT 1 FROM articles WHERE category_id = :id)
            """).param("id", id).update();
        if (affected == 0 && category(id).isPresent()) {
            throw conflict("该分类仍有文章，请先调整文章分类");
        }
        updated(affected, "分类不存在");
    }

    Page<Article> articles(String query, String status, String categoryId, PageRequest request) {
        String from = ARTICLE_FROM + """
             WHERE (:status = '' OR a.status = :status)
               AND (:category = '' OR a.category_id = :category)
               AND (instr(lower(a.title), lower(:q)) > 0
                    OR instr(lower(a.summary), lower(:q)) > 0
                    OR instr(a.tags, :q) > 0
                    OR instr(a.slug, lower(:q)) > 0)
            """;
        return page(ARTICLE_COLUMNS, from, ARTICLE_ORDER,
            Map.of("q", query, "status", status, "category", categoryId), request, articleMapper);
    }

    Optional<Article> article(String id) {
        return sql.sql(ARTICLE_COLUMNS + ARTICLE_FROM + " WHERE a.id = :id")
            .param("id", id).query(articleMapper).optional();
    }

    Article saveArticle(Article article, boolean create) {
        // Check in the statement as well as during validation to handle a concurrently deleted category.
        String statement = create ? """
            INSERT INTO articles (id, slug, title, summary, content, category_id, tags, cover_image, cover_alt,
                                  status, published_at, is_featured, is_recommended, is_pinned)
            SELECT :id, :slug, :title, :summary, :content, :categoryId, :jsonTags, :coverImage, :coverAlt,
                   :status, :publishedAt, :isFeatured, :isRecommended, :isPinned
            WHERE EXISTS (SELECT 1 FROM categories WHERE id = :categoryId)
            """ : """
            UPDATE articles SET slug = :slug, title = :title, summary = :summary, content = :content,
              category_id = :categoryId, tags = :jsonTags, cover_image = :coverImage, cover_alt = :coverAlt,
              status = :status, published_at = :publishedAt, is_featured = :isFeatured,
              is_recommended = :isRecommended, is_pinned = :isPinned
            WHERE id = :id AND EXISTS (SELECT 1 FROM categories WHERE id = :categoryId)
            """;
        try {
            var params = new MapSqlParameterSource()
                .addValue("id", article.id())
                .addValue("slug", article.slug())
                .addValue("title", article.title())
                .addValue("summary", article.summary())
                .addValue("content", article.content())
                .addValue("categoryId", article.categoryId())
                .addValue("jsonTags", encodeTags(article.tags()))
                .addValue("coverImage", article.coverImage())
                .addValue("coverAlt", article.coverAlt())
                .addValue("status", article.status())
                .addValue("publishedAt", article.publishedAt())
                .addValue("isFeatured", article.isFeatured())
                .addValue("isRecommended", article.isRecommended())
                .addValue("isPinned", article.isPinned());
            if (article.isFeatured()) {
                // The controller transaction rolls this back if saving the replacement fails.
                sql.sql("UPDATE articles SET is_featured = 0 WHERE is_featured = 1 AND id <> :id")
                    .param("id", article.id()).update();
            }
            int affected = sql.sql(statement).paramSource(params).update();
            if (affected == 0 && category(article.categoryId()).isEmpty()) {
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "所选分类不存在");
            }
            updated(affected, "文章不存在");
        } catch (DataIntegrityViolationException ex) {
            throw conflict("文章路径已存在或图片不可用，请检查后重试");
        }
        return article(article.id()).orElseThrow(() -> missing("文章不存在"));
    }

    void deleteArticle(String id) {
        updated(sql.sql("DELETE FROM articles WHERE id = :id").param("id", id).update(), "文章不存在");
    }

    Optional<Article> featured(String today) {
        return sql.sql(ARTICLE_COLUMNS + ARTICLE_FROM + " WHERE " + NEWS_VISIBLE
            + " AND a.is_featured = 1" + ARTICLE_ORDER + " LIMIT 1").param("today", today)
            .query(articleMapper).optional();
    }

    List<Article> recommendations(String today) {
        return sql.sql(ARTICLE_COLUMNS + ARTICLE_FROM + " WHERE " + NEWS_VISIBLE
            + " AND a.is_recommended = 1" + ARTICLE_ORDER + " LIMIT 3").param("today", today)
            .query(articleMapper).list();
    }

    Page<Article> news(String category, PageRequest request, String today) {
        String from = ARTICLE_FROM + " WHERE " + NEWS_VISIBLE + """
             AND (:category = 'all' OR a.category_id = :category)
             AND (:category <> 'all' OR a.id <> coalesce((
                SELECT a.id FROM articles a WHERE a.status = 'published' AND a.published_at <= :today
                  AND a.is_featured = 1
            """ + ARTICLE_ORDER + " LIMIT 1), ''))";
        return page(ARTICLE_COLUMNS, from, ARTICLE_ORDER, Map.of("today", today, "category", category),
            request, articleMapper);
    }

    Optional<Article> news(String slug, String today) {
        return sql.sql(ARTICLE_COLUMNS + ARTICLE_FROM + " WHERE " + NEWS_VISIBLE + " AND a.slug = :slug")
            .params(Map.of("slug", slug, "today", today)).query(articleMapper).optional();
    }

    List<Article> related(Article article, String today) {
        return sql.sql(ARTICLE_COLUMNS + ARTICLE_FROM + " WHERE " + NEWS_VISIBLE + " AND a.id <> :id"
            + " ORDER BY (a.category_id = :category) DESC, " + ARTICLE_SORT + " LIMIT 3")
            .params(Map.of("today", today, "id", article.id(), "category", article.categoryId()))
            .query(articleMapper).list();
    }

    private static void updated(int affected, String message) {
        if (affected == 0) {
            throw missing(message);
        }
    }

    static ResponseStatusException missing(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }

    private static ResponseStatusException conflict(String message) {
        return new ResponseStatusException(HttpStatus.CONFLICT, message);
    }
}
