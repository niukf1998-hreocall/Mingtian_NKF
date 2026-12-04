package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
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
class InquiryController {
    private static final Set<String> INTENTS = Set.of("farm", "purchase", "channel", "supplier", "other");
    private static final Set<String> STATUSES = Set.of("new", "read", "handled");
    private static final Pattern PHONE = Pattern.compile("1[3-9][0-9]{9}");
    private static final DateTimeFormatter TIMESTAMP = new DateTimeFormatterBuilder().appendInstant(3).toFormatter();
    private static final String FILTER = """
            FROM inquiries WHERE (? = '' OR status = ?)
            AND (contact_name || ' ' || contact_phone || ' ' || province || ' ' || city || ' ' || district || ' '
                || cooperation_intent || ' ' || company_name || ' ' || inquiry_message) LIKE ? ESCAPE '!'
            """;
    private static final RowMapper<Inquiry> INQUIRY = (row, index) -> row(row);
    private static final int PER_MINUTE = 10;
    private static final int MAX_TRACKED_PEERS = 4096;

    private final JdbcTemplate db;
    private final boolean enabled;
    private final Map<String, Integer> submissions = new HashMap<>();
    private long minute = Long.MIN_VALUE;

    InquiryController(JdbcTemplate db, @Value("${CMS_INQUIRIES_ENABLED:false}") boolean enabled) {
        this.db = db;
        this.enabled = enabled;
    }

    @GetMapping("/api/public/inquiries/settings")
    Map<String, Object> settings() {
        return Map.of("enabled", enabled);
    }

    @PostMapping(path = "/api/public/inquiries", consumes = "application/json")
    ResponseEntity<Map<String, String>> create(
            @RequestBody JsonNode input, HttpServletRequest request, HttpServletResponse response) {
        if (!enabled) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "合作意向提交尚未开放");
        }
        String name = SiteInput.text(input, "contactName", 80, true);
        String phone = SiteInput.text(input, "contactPhone", 11, true);
        if (!PHONE.matcher(phone).matches()) {
            throw SiteInput.invalid("请输入有效的 11 位手机号码");
        }
        String province = SiteInput.text(input, "province", 80, true);
        String city = SiteInput.text(input, "city", 80, true);
        String district = SiteInput.text(input, "district", 80, true);
        String intent = SiteInput.text(input, "cooperationIntent", 16, true);
        if (!INTENTS.contains(intent)) {
            throw SiteInput.invalid("请选择有效的合作意向");
        }
        String company = SiteInput.text(input, "companyName", 150, false);
        String message = SiteInput.text(input, "inquiryMessage", 2_000, false);
        if (!SiteInput.flag(input, "privacyAgree", false)) {
            throw SiteInput.invalid("请勾选隐私同意");
        }

        String id = UUID.randomUUID().toString();
        Instant now = Instant.now();
        long retryAfter = retryAfter(request.getRemoteAddr(), now);
        if (retryAfter > 0) {
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "提交过于频繁，请稍后再试");
        }
        db.update("""
                INSERT INTO inquiries (id, contact_name, contact_phone, province, city, district, cooperation_intent,
                    company_name, inquiry_message, privacy_agree, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """, id, name, phone, province, city, district, intent, company, message, TIMESTAMP.format(now));
        return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", id));
    }

    @GetMapping("/api/admin/inquiries")
    Map<String, Object> list(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "") String status,
            @RequestParam(defaultValue = "1") int page,
            @RequestParam(defaultValue = "20") int pageSize) {
        SiteInput.page(page, pageSize);
        if (!status.isEmpty() && !STATUSES.contains(status)) {
            throw SiteInput.invalid("未知的咨询状态");
        }
        String query = SiteInput.search(q);
        Long total = db.queryForObject("SELECT COUNT(*) " + FILTER, Long.class, status, status, query);
        List<Inquiry> items = db.query("SELECT * " + FILTER + " ORDER BY created_at DESC, id LIMIT ? OFFSET ?", INQUIRY,
                status, status, query, pageSize, (page - 1L) * pageSize);
        return Map.of("items", items, "total", total, "page", page, "pageSize", pageSize);
    }

    @GetMapping("/api/admin/inquiries/{id}")
    Inquiry get(@PathVariable String id) {
        return db.query("SELECT * FROM inquiries WHERE id=?", INQUIRY, id).stream()
                .findFirst().orElseThrow(() -> SiteInput.missing("合作意向不存在"));
    }

    @PutMapping("/api/admin/inquiries/{id}")
    Inquiry update(@PathVariable String id, @RequestBody JsonNode input) {
        String status = SiteInput.text(input, "status", 16, true);
        if (!STATUSES.contains(status)) {
            throw SiteInput.invalid("未知的咨询状态");
        }
        // Return the exact row changed, including when another operator is updating the inbox.
        return db.query("UPDATE inquiries SET status=? WHERE id=? RETURNING *", INQUIRY, status, id).stream()
                .findFirst().orElseThrow(() -> SiteInput.missing("合作意向不存在"));
    }

    @DeleteMapping("/api/admin/inquiries/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id) {
        if (db.update("DELETE FROM inquiries WHERE id=?", id) == 0) {
            throw SiteInput.missing("合作意向不存在");
        }
    }

    private synchronized long retryAfter(String peer, Instant now) {
        long seconds = now.getEpochSecond();
        long currentMinute = seconds / 60;
        if (minute != currentMinute) {
            minute = currentMinute;
            submissions.clear();
        }
        Integer total = submissions.get(peer);
        boolean limitReached = total == null ? submissions.size() >= MAX_TRACKED_PEERS : total >= PER_MINUTE;
        if (limitReached) {
            return 60 - seconds % 60;
        }
        submissions.put(peer, total == null ? 1 : total + 1);
        return 0;
    }

    private static Inquiry row(ResultSet row) throws SQLException {
        return new Inquiry(row.getString("id"), row.getString("contact_name"), row.getString("contact_phone"),
                row.getString("province"), row.getString("city"), row.getString("district"),
                row.getString("cooperation_intent"), row.getString("company_name"), row.getString("inquiry_message"),
                row.getBoolean("privacy_agree"), row.getString("status"), row.getString("created_at"));
    }

    record Inquiry(String id, String contactName, String contactPhone, String province, String city, String district,
                   String cooperationIntent, String companyName, String inquiryMessage, boolean privacyAgree,
                   String status, String createdAt) {}
}
