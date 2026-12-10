package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import java.text.Normalizer;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
class CompanionController {
    private static final Pattern SEPARATORS = Pattern.compile("[,，、;；\\n]");
    private static final Pattern NON_WORD = Pattern.compile("[^\\p{L}\\p{N}+]+");
    private static final String SORT = " ORDER BY sort_order, id";
    private static final String FILTER = """
        FROM companion_knowledge WHERE (? = '' OR enabled = ?)
        AND (question LIKE ? ESCAPE '!' OR keywords LIKE ? ESCAPE '!' OR answer LIKE ? ESCAPE '!')
        """;
    private static final RowMapper<Entry> ROW = (rs, i) -> new Entry(rs.getString("id"), rs.getString("question"),
        rs.getString("keywords"), rs.getString("answer"), rs.getBoolean("enabled"),
        rs.getInt("sort_order"));

    private final JdbcTemplate db;

    CompanionController(JdbcTemplate db) {
        this.db = db;
    }

    @GetMapping("/api/public/companion")
    Map<String, List<String>> suggestedQuestions() {
        return Map.of("suggestions", db.queryForList(
            "SELECT question FROM companion_knowledge WHERE enabled=1" + SORT + " LIMIT 4", String.class));
    }

    @PostMapping("/api/public/companion/answer")
    Reply answer(@RequestBody JsonNode input) {
        String question = normalize(SiteInput.text(input, "question", 160, true));
        if (question.length() < 2) throw SiteInput.invalid("请输入至少两个字符描述问题");
        List<Entry> entries = db.query("SELECT * FROM companion_knowledge WHERE enabled=1" + SORT, ROW);
        Entry best = null;
        int bestScore = 0;
        for (Entry entry : entries) {
            int score = score(question, entry);
            if (score > bestScore) {
                best = entry;
                bestScore = score;
            }
        }
        return best == null
            ? new Reply(false, "", "我暂时没有查到相关答案。可以换个说法，或通过联系我们页面向鸣添咨询。")
            : new Reply(true, best.question(), best.answer());
    }

    @GetMapping("/api/admin/knowledge")
    @Transactional(readOnly = true)
    ContentStore.Page<Entry> list(@RequestParam(defaultValue = "") String q,
                                  @RequestParam(defaultValue = "") String status,
                                  @RequestParam(defaultValue = "1") int page,
                                  @RequestParam(defaultValue = "12") int pageSize) {
        SiteInput.page(page, pageSize);
        if (!List.of("", "enabled", "disabled").contains(status)) throw SiteInput.invalid("知识状态无效");
        String search = SiteInput.search(q);
        boolean enabled = "enabled".equals(status);
        long total = db.queryForObject("SELECT count(*) " + FILTER, Long.class, status, enabled, search, search, search);
        List<Entry> items = db.query("SELECT * " + FILTER + SORT + " LIMIT ? OFFSET ?", ROW,
            status, enabled, search, search, search, pageSize, (page - 1L) * pageSize);
        return new ContentStore.Page<>(items, total, page, pageSize);
    }

    @PostMapping("/api/admin/knowledge")
    @ResponseStatus(HttpStatus.CREATED)
    Entry create(@RequestBody JsonNode input) {
        Entry entry = read(input, UUID.randomUUID().toString());
        db.update("INSERT INTO companion_knowledge(id,question,keywords,answer,enabled,sort_order) VALUES (?,?,?,?,?,?)",
            entry.id(), entry.question(), entry.keywords(), entry.answer(), entry.enabled(), entry.sortOrder());
        return entry;
    }

    @PutMapping("/api/admin/knowledge/{id}")
    Entry update(@PathVariable String id, @RequestBody JsonNode input) {
        Entry entry = read(input, id);
        checkChanged(db.update("UPDATE companion_knowledge SET question=?,keywords=?,answer=?,enabled=?,sort_order=? WHERE id=?",
            entry.question(), entry.keywords(), entry.answer(), entry.enabled(), entry.sortOrder(), id));
        return entry;
    }

    @DeleteMapping("/api/admin/knowledge/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id) {
        checkChanged(db.update("DELETE FROM companion_knowledge WHERE id=?", id));
    }

    private static Entry read(JsonNode input, String id) {
        String question = SiteInput.text(input, "question", 160, true);
        if (normalize(question).length() < 2) throw SiteInput.invalid("标准问题至少需要两个有效字符");
        String keywords = SiteInput.text(input, "keywords", 400, false);
        String answer = SiteInput.text(input, "answer", 3000, true);
        return new Entry(id, question, keywords, answer, SiteInput.flag(input, "enabled", true), SiteInput.sortOrder(input));
    }

    private static void checkChanged(int changed) {
        if (changed == 0) throw SiteInput.missing("未找到这条知识");
    }

    private static String normalize(String value) {
        return NON_WORD.matcher(Normalizer.normalize(value, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT)).replaceAll("");
    }

    private static int score(String question, Entry entry) {
        String title = normalize(entry.question());
        if (question.equals(title)) return 1000;
        if (question.contains(title)) return 600 + title.length();
        if (question.length() >= 4 && title.contains(question)) return 400 + question.length();
        return SEPARATORS.splitAsStream(entry.keywords()).map(CompanionController::normalize).distinct()
            .filter(word -> word.length() >= 2 && question.contains(word))
            .mapToInt(word -> Math.min(word.length(), 30) * 4 + 6).sum();
    }

    record Entry(String id, String question, String keywords, String answer, boolean enabled, int sortOrder) {}
    record Reply(boolean matched, String question, String answer) {}
}
