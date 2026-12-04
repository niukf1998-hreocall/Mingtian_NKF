package com.mingtian.cms;

import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.server.ResponseStatusException;

final class MediaUrls {
    static final String FILENAME = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(jpg|png|gif|webp)";

    private MediaUrls() {}

    static String validate(String input, JdbcTemplate database) {
        String url = input == null ? "" : input.strip();
        if (url.isEmpty()) return "";
        if (url.matches("/uploads/" + FILENAME)
                && database.queryForObject("SELECT count(*) FROM media WHERE url = ?", Integer.class, url) == 1) {
            return url;
        }
        if (url.matches("/assets/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\\.(?i:png|jpe?g|gif|webp|svg)")
                && new ClassPathResource("static" + url).isReadable()) {
            return url;
        }
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请选择已上传的图片或有效的站点素材。");
    }
}
