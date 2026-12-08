package com.mingtian.cms;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.core.io.ClassPathResource;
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
class FarmController {
    private static final long MAX_METRIC = 1_000_000_000L;
    private static final String FILTER = """
        FROM farms WHERE (? = '' OR province_code = ?)
            AND (name LIKE ? ESCAPE '!' OR location LIKE ? ESCAPE '!')
        """;
    private final JdbcTemplate db;
    private final Map<String, String> provinces;

    FarmController(JdbcTemplate db, ObjectMapper json) throws IOException {
        this.db = db;
        try (var input = new ClassPathResource("db/farm-provinces.json").getInputStream()) {
            this.provinces = json.readValue(input, new TypeReference<>() {});
        }
    }

    @GetMapping("/api/admin/farms/provinces")
    Map<String, String> provinces() {
        return provinces;
    }

    @GetMapping("/api/public/coverage")
    List<Coverage> coverage() {
        return db.query("""
            SELECT province_code, COUNT(*) AS farms, SUM(chicks) AS chicks, SUM(daily_eggs) AS daily_eggs
            FROM farms GROUP BY province_code ORDER BY province_code
            """, (row, i) -> new Coverage(row.getString("province_code"), row.getLong("farms"),
                row.getLong("chicks"), row.getLong("daily_eggs")));
    }

    @GetMapping("/api/admin/farms")
    @Transactional(readOnly = true)
    ContentStore.Page<Farm> list(@RequestParam(defaultValue = "") String provinceCode,
                                @RequestParam(defaultValue = "") String q,
                                @RequestParam(defaultValue = "1") int page,
                                @RequestParam(defaultValue = "20") int pageSize) {
        SiteInput.page(page, pageSize);
        if (!provinceCode.isEmpty()) validateProvince(provinceCode);
        String search = SiteInput.search(q);
        long total = db.queryForObject("SELECT COUNT(*) " + FILTER, Long.class,
            provinceCode, provinceCode, search, search);
        var rows = db.query("SELECT * " + FILTER + " ORDER BY province_code, name, id LIMIT ? OFFSET ?",
            farmRow(), provinceCode, provinceCode, search, search, pageSize, (page - 1L) * pageSize);
        return new ContentStore.Page<>(rows, total, page, pageSize);
    }

    @PostMapping("/api/admin/farms")
    @ResponseStatus(HttpStatus.CREATED)
    Farm create(@RequestBody JsonNode input) {
        Farm farm = read(input, UUID.randomUUID().toString());
        db.update("INSERT INTO farms (id, province_code, name, location, chicks, daily_eggs) VALUES (?,?,?,?,?,?)",
            farm.id(), farm.provinceCode(), farm.name(), farm.location(), farm.chicks(), farm.dailyEggs());
        return farm;
    }

    @PutMapping("/api/admin/farms/{id}")
    Farm update(@PathVariable String id, @RequestBody JsonNode input) {
        Farm farm = read(input, id);
        requireChanged(db.update("UPDATE farms SET province_code=?, name=?, location=?, chicks=?, daily_eggs=? WHERE id=?",
            farm.provinceCode(), farm.name(), farm.location(), farm.chicks(), farm.dailyEggs(), id));
        return farm;
    }

    @DeleteMapping("/api/admin/farms/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id) {
        requireChanged(db.update("DELETE FROM farms WHERE id=?", id));
    }

    private Farm read(JsonNode body, String id) {
        String code = SiteInput.text(body, "provinceCode", 6, true);
        validateProvince(code);
        return new Farm(id, code, provinces.get(code), SiteInput.text(body, "name", 120, true),
            SiteInput.text(body, "location", 200, true), metric(body, "chicks", "鸡苗数"),
            metric(body, "dailyEggs", "日产量"));
    }

    private void validateProvince(String code) {
        if (!provinces.containsKey(code)) throw SiteInput.invalid("请选择地图支持的省份");
    }

    private static long metric(JsonNode input, String field, String label) {
        JsonNode node = input.path(field);
        if (!node.isIntegralNumber() || !node.canConvertToLong() || node.longValue() < 0 || node.longValue() > MAX_METRIC) {
            throw SiteInput.invalid(label + "必须是 0 到 10 亿之间的整数");
        }
        return node.longValue();
    }

    private static void requireChanged(int rows) {
        if (rows == 0) throw SiteInput.missing("鸡场记录不存在");
    }

    private RowMapper<Farm> farmRow() {
        return (row, i) -> {
            String code = row.getString("province_code");
            return new Farm(row.getString("id"), code, provinces.get(code), row.getString("name"),
                row.getString("location"), row.getLong("chicks"), row.getLong("daily_eggs"));
        };
    }

    record Farm(String id, String provinceCode, String provinceName, String name, String location, long chicks, long dailyEggs) {}
    record Coverage(String provinceCode, long farms, long chicks, long dailyEggs) {}
}
