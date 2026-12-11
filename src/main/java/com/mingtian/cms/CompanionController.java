package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import java.text.Normalizer;
import jakarta.servlet.http.HttpServletRequest;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.PriorityQueue;
import java.util.Set;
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
    private static final String MATERIALS = """
        FROM companion_knowledge LEFT JOIN companion_knowledge_material material ON material.entry_id = companion_knowledge.id
        """;
    private static final String FILTER = """
        WHERE (? = '' OR enabled = ?)
        AND (question LIKE ? ESCAPE '!' OR keywords LIKE ? ESCAPE '!' OR answer LIKE ? ESCAPE '!' OR file_name LIKE ? ESCAPE '!')
        """;
    private static final RowMapper<Entry> ROW = (rs, i) -> new Entry(rs.getString("id"), rs.getString("question"),
        rs.getString("keywords"), rs.getString("answer"), rs.getBoolean("enabled"),
        rs.getInt("sort_order"), rs.getString("file_name"));

    static final Reply NO_ANSWER = new Reply(false, "我暂时没有查到相关答案。可以换个说法，或通过联系我们页面向鸣添咨询。");
    private static final int SOURCE_LIMIT = 5;
    private static final int EXCERPT_SIZE = 1100;

    private final JdbcTemplate db;
    private final DeepSeekCompanion model;

    CompanionController(JdbcTemplate db, DeepSeekCompanion model) {
        this.db = db;
        this.model = model;
    }

    @GetMapping("/api/public/companion")
    Map<String, List<String>> suggestedQuestions() {
        return Map.of("suggestions", db.queryForList(
            "SELECT question " + MATERIALS + " WHERE enabled=1 AND material.entry_id IS NULL" + SORT + " LIMIT 4", String.class));
    }

    @PostMapping("/api/public/companion/answer")
    Reply answer(@RequestBody JsonNode input, HttpServletRequest request) {
        String question = SiteInput.text(input, "question", 160, true);
        String normalized = normalize(question);
        if (normalized.length() < 2) throw SiteInput.invalid("请输入至少两个字符描述问题");
        if (DeepSeekCompanion.sourceReference(question)) return NO_ANSWER;
        List<Turn> history = readHistory(input.path("history"));
        Settings settings = settings();
        boolean retrieve = model.configured() && settings.enabled();
        Set<String> terms = bigrams(normalized);
        Set<String> previousTerms = history.isEmpty() || normalized.length() > 18
            ? Set.of() : bigrams(normalize(history.getLast().question()));
        var search = new KnowledgeSearch();
        db.query("SELECT * " + MATERIALS + " WHERE enabled=1" + SORT, rs -> {
            Entry entry = ROW.mapRow(rs, 0);
            int direct = score(normalized, entry);
            if (entry.sourceFile() == null && direct > search.directScore) {
                search.directScore = direct;
                search.direct = entry;
            }
            if (retrieve) search.rank(entry, direct, terms, previousTerms);
        });
        if (retrieve) {
            List<Source> sources = search.sources();
            var response = model.answer(question, history, sources, settings, request.getRemoteAddr());
            // A request completed under a superseded policy must not reach the visitor.
            if (!settings.equals(settings())) return NO_ANSWER;
            if (response.isPresent()) return response.get();
        }
        Entry best = search.direct;
        if (best == null || !settings.instructions().isBlank() || !settings.constraints().isBlank()) return NO_ANSWER;
        String answer = best.answer();
        if (answer.length() > EXCERPT_SIZE) answer = answer.substring(0, EXCERPT_SIZE) + "…";
        return DeepSeekCompanion.sourceReference(answer) ? NO_ANSWER : new Reply(true, answer);
    }

    @GetMapping("/api/admin/companion-settings")
    Settings settings() {
        return db.queryForObject("SELECT * FROM companion_settings WHERE id=1", (rs, i) ->
            new Settings(rs.getBoolean("enabled"), rs.getBoolean("industry_enabled"),
                rs.getString("instructions"), rs.getString("constraints_text"), model.configured()));
    }

    @PutMapping("/api/admin/companion-settings")
    Settings updateSettings(@RequestBody JsonNode input) {
        String instructions = SiteInput.text(input, "instructions", 2000, false);
        String constraints = SiteInput.text(input, "constraints", 2000, false);
        db.update("""
            UPDATE companion_settings SET enabled=?, industry_enabled=?, instructions=?, constraints_text=? WHERE id=1
            """, SiteInput.flag(input, "enabled", true), SiteInput.flag(input, "industryEnabled", true),
            instructions, constraints);
        return settings();
    }

    private static List<Turn> readHistory(JsonNode history) {
        if (history.isMissingNode() || history.isNull()) return List.of();
        if (!history.isArray() || history.size() > 2) throw SiteInput.invalid("最多保留最近两轮提问");
        var turns = new ArrayList<Turn>();
        for (JsonNode item : history) {
            turns.add(new Turn(SiteInput.text(item, "question", 160, true),
                SiteInput.text(item, "answer", 500, false)));
        }
        return turns;
    }

    private static Set<String> bigrams(String normalized) {
        var result = new LinkedHashSet<String>();
        for (int i = 1; i < normalized.length(); i++) result.add(normalized.substring(i - 1, i + 1));
        return result;
    }

    private static long hits(String normalized, Set<String> terms) {
        return terms.stream().filter(normalized::contains).count();
    }

    private static final class KnowledgeSearch {
        private final PriorityQueue<Hit> top = new PriorityQueue<>(Comparator.comparingInt(Hit::score)
            .thenComparing(Comparator.comparingInt(Hit::order).reversed()));
        private int order;
        private Entry direct;
        private int directScore;

        void rank(Entry entry, int direct, Set<String> terms, Set<String> previousTerms) {
            String title = normalize(entry.question() + " " + entry.keywords());
            int titleScore = (int) (hits(title, terms) * 10 + hits(title, previousTerms) * 3);
            Slice best = null;
            Slice second = null;
            for (int start = 0; start < entry.answer().length(); start += 900) {
                int end = Math.min(start + EXCERPT_SIZE, entry.answer().length());
                String excerpt = entry.answer().substring(start, end);
                String body = normalize(excerpt);
                var slice = new Slice((int) (hits(body, terms) * 3 + hits(body, previousTerms)), excerpt);
                if (best == null || slice.score() > best.score()) {
                    second = best;
                    best = slice;
                } else if (second == null || slice.score() > second.score()) {
                    second = slice;
                }
                if (end == entry.answer().length()) break;
            }
            if (best == null) return;
            offer(entry, best.text(), direct + titleScore + best.score());
            if (entry.sourceFile() != null && second != null && second.score() >= 6) {
                offer(entry, second.text(), second.score() + titleScore / 2);
            }
        }

        private void offer(Entry entry, String excerpt, int rank) {
            if (rank < 5 || top.size() == SOURCE_LIMIT && top.element().score() >= rank) return;
            if (top.size() == SOURCE_LIMIT) top.remove();
            top.add(new Hit(rank, order++, entry.question(), entry.sourceFile(), excerpt));
        }

        List<Source> sources() {
            var ranked = top.stream().sorted(Comparator.comparingInt(Hit::score).reversed()
                .thenComparingInt(Hit::order)).toList();
            var sources = new ArrayList<Source>();
            for (Hit hit : ranked) sources.add(new Source(sources.size() + 1, hit.title(), hit.fileName(), hit.excerpt()));
            return sources;
        }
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
        long total = db.queryForObject("SELECT count(*) " + MATERIALS + FILTER, Long.class, status, enabled, search, search, search, search);
        List<Entry> items = db.query("SELECT * " + MATERIALS + FILTER + SORT + " LIMIT ? OFFSET ?", ROW,
            status, enabled, search, search, search, search, pageSize, (page - 1L) * pageSize);
        return new ContentStore.Page<>(items, total, page, pageSize);
    }

    @PostMapping("/api/admin/knowledge")
    @ResponseStatus(HttpStatus.CREATED)
    @Transactional
    Entry create(@RequestBody JsonNode input) {
        Entry entry = read(input, UUID.randomUUID().toString(), null);
        db.update("INSERT INTO companion_knowledge(id,question,keywords,answer,enabled,sort_order) VALUES (?,?,?,?,?,?)",
            entry.id(), entry.question(), entry.keywords(), entry.answer(), entry.enabled(), entry.sortOrder());
        saveFileName(entry);
        return entry;
    }

    @PutMapping("/api/admin/knowledge/{id}")
    @Transactional
    Entry update(@PathVariable String id, @RequestBody JsonNode input) {
        Entry current = db.query("SELECT * " + MATERIALS + " WHERE id=?", ROW, id).stream().findFirst()
            .orElseThrow(() -> SiteInput.missing("未找到这份资料"));
        Entry entry = read(input, id, current);
        checkChanged(db.update("UPDATE companion_knowledge SET question=?,keywords=?,answer=?,enabled=?,sort_order=? WHERE id=?",
            entry.question(), entry.keywords(), entry.answer(), entry.enabled(), entry.sortOrder(), id));
        saveFileName(entry);
        return entry;
    }

    @DeleteMapping("/api/admin/knowledge/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id) {
        checkChanged(db.update("DELETE FROM companion_knowledge WHERE id=?", id));
    }

    private void saveFileName(Entry entry) {
        if (entry.sourceFile() == null) return;
        db.update("""
            INSERT INTO companion_knowledge_material(entry_id, file_name) VALUES (?,?)
            ON CONFLICT(entry_id) DO UPDATE SET file_name = excluded.file_name
            """, entry.id(), entry.sourceFile());
    }

    private static Entry read(JsonNode input, String id, Entry current) {
        String question = SiteInput.text(input, "question", 160, true);
        if (normalize(question).isEmpty()) throw SiteInput.invalid("请填写有效的资料标题");
        String keywords = input.has("keywords") || current == null
            ? SiteInput.text(input, "keywords", 400, false) : current.keywords();
        String answer = SiteInput.text(input, "answer", KnowledgeImport.TEXT_LIMIT, true);
        String fileName = SiteInput.text(input, "sourceFile", 200, false);
        if (!fileName.isEmpty() && (fileName.contains("/") || fileName.contains("\\")
                || fileName.codePoints().anyMatch(Character::isISOControl)
                || !fileName.matches("(?i).+\\.(pdf|docx|txt|md)"))) {
            throw SiteInput.invalid("资料文件名无效");
        }
        if (fileName.isEmpty()) fileName = current == null ? null : current.sourceFile();
        return new Entry(id, question, keywords, answer, SiteInput.flag(input, "enabled", true), SiteInput.sortOrder(input), fileName);
    }

    private static void checkChanged(int changed) {
        if (changed == 0) throw SiteInput.missing("未找到这份资料");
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

    record Entry(String id, String question, String keywords, String answer, boolean enabled, int sortOrder, String sourceFile) {}
    record Reply(boolean matched, String answer) {}
    record Settings(boolean enabled, boolean industryEnabled, String instructions, String constraints, boolean configured) {}
    record Source(int number, String title, String fileName, String excerpt) {}
    record Turn(String question, String answer) {}
    private record Slice(int score, String text) {}
    private record Hit(int score, int order, String title, String fileName, String excerpt) {}
}
