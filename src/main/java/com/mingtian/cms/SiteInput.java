package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

final class SiteInput {
    private SiteInput() {}

    static String text(JsonNode input, String field, int maxLength, boolean required) {
        if (!input.isObject()) {
            throw invalid("请求必须是 JSON 对象");
        }
        JsonNode node = input.get(field);
        if (node != null && !node.isNull() && !node.isTextual()) {
            throw invalid(field + " 必须是文本");
        }
        String value = node == null || node.isNull() ? "" : node.textValue().strip();
        if (value.length() > maxLength || value.indexOf('\0') >= 0) {
            throw invalid(field + " 长度或内容不符合要求");
        }
        if (required && value.isEmpty()) {
            throw invalid(field + " 不能为空");
        }
        return value;
    }

    static boolean flag(JsonNode input, String field, boolean fallback) {
        JsonNode node = input.get(field);
        if (node == null || node.isNull()) {
            return fallback;
        }
        if (!node.isBoolean()) {
            throw invalid(field + " 必须是布尔值");
        }
        return node.booleanValue();
    }

    static int sortOrder(JsonNode input) {
        JsonNode node = input.get("sortOrder");
        if (node == null || node.isNull()) {
            return 0;
        }
        if (!node.isIntegralNumber() || !node.canConvertToInt() || Math.abs(node.longValue()) > 1_000_000L) {
            throw invalid("sortOrder 必须是绝对值不超过 1000000 的整数");
        }
        return node.intValue();
    }

    static int page(int page, int pageSize) {
        if (page < 1 || pageSize < 1 || pageSize > 100) {
            throw invalid("page 必须大于 0，pageSize 必须介于 1 与 100 之间");
        }
        return page;
    }

    static String search(String query) {
        if (query.length() > 200) {
            throw invalid("搜索关键词长度不得超过 200");
        }
        return "%" + query.strip().replace("!", "!!").replace("%", "!%").replace("_", "!_") + "%";
    }

    static ResponseStatusException invalid(String message) {
        return new ResponseStatusException(HttpStatus.BAD_REQUEST, message);
    }

    static ResponseStatusException missing(String message) {
        return new ResponseStatusException(HttpStatus.NOT_FOUND, message);
    }
}
