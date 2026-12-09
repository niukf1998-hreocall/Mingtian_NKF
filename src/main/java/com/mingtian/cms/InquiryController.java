package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeFormatterBuilder;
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

    private final JdbcTemplate db;
    private final boolean enabled;
    private final MailOutbox mail;
    private final SubmissionLimit limit = new SubmissionLimit();

    InquiryController(JdbcTemplate db, MailOutbox mail, @Value("${CMS_INQUIRIES_ENABLED:false}") boolean enabled) {
        this.db = db;
        this.enabled = enabled;
        this.mail = mail;
    }

    @GetMapping("/api/public/inquiries/settings")
    Map<String, Object> settings() {
        return Map.of("enabled", enabled, "emailNotifications", mail.enabled(MailOutbox.Channel.INQUIRY));
    }

    @PostMapping(path = "/api/public/inquiries", consumes = "application/json")
    @Transactional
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
        long retryAfter = limit.retryAfter(request.getRemoteAddr(), now);
        if (retryAfter > 0) {
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(retryAfter));
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "提交过于频繁，请稍后再试");
        }
        db.update("""
                INSERT INTO inquiries (id, contact_name, contact_phone, province, city, district, cooperation_intent,
                    company_name, inquiry_message, privacy_agree, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
                """, id, name, phone, province, city, district, intent, company, message, TIMESTAMP.format(now));
        if (mail.enabled(MailOutbox.Channel.INQUIRY)) {
            String intentLabel = switch (intent) {
                case "farm" -> "养殖场合作";
                case "purchase" -> "鸡蛋采购";
                case "channel" -> "销售渠道合作";
                case "supplier" -> "原料或设备供应";
                default -> "其他商务合作";
            };
            String body = """
                编号：%s
                联系人：%s
                手机：%s
                地区：%s %s %s
                合作意向：%s
                企业名称：%s
                需求描述：
                %s
                """.formatted(id, name, phone, province, city, district, intentLabel, company, message);
            String reference = mail.queue(MailOutbox.Channel.INQUIRY, id, body, "", null);
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", id, "reference", reference));
        }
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
