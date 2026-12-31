package com.mingtian.cms;

import jakarta.servlet.http.HttpServletRequest;
import java.util.Arrays;
import java.util.Map;
import java.util.stream.Collectors;
import org.springframework.core.io.ClassPathResource;
import org.springframework.core.io.Resource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class PortalPages {
    private static final Map<String, String> TEMPLATES = Map.of(
        "/", "index", "/solutions", "solutions", "/ecosystem", "ecosystem",
        "/about", "about", "/news", "news", "/join", "join", "/contact", "contact");

    @GetMapping({"/", "/solutions", "/ecosystem", "/about", "/news", "/join", "/contact"})
    ResponseEntity<Resource> page(HttpServletRequest request) {
        return template(TEMPLATES.get(request.getServletPath()));
    }

    @GetMapping("/news/{slug}")
    ResponseEntity<Resource> article() {
        return template("news-detail");
    }

    @GetMapping({"/index.html", "/solutions.html", "/ecosystem.html", "/about.html",
        "/news.html", "/join.html", "/contact.html", "/news-detail.html"})
    ResponseEntity<Void> legacy(HttpServletRequest request) {
        String path = request.getServletPath();
        String query = request.getQueryString();
        String location = path.substring(0, path.length() - ".html".length());
        if (path.equals("/index.html")) location = "/";
        if (path.equals("/news-detail.html")) {
            String slug = request.getParameter("slug");
            location = slug != null && slug.matches("[a-zA-Z0-9_-]{1,96}") ? "/news/" + slug : "/news";
            if (query != null) {
                query = Arrays.stream(query.split("&"))
                    .filter(parameter -> !parameter.startsWith("slug=")).collect(Collectors.joining("&"));
            }
        }
        if (query != null && !query.isEmpty()) location += "?" + query;
        return ResponseEntity.status(HttpStatus.MOVED_PERMANENTLY).header(HttpHeaders.LOCATION, location).build();
    }

    private ResponseEntity<Resource> template(String name) {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("text/html;charset=UTF-8"))
            .body(new ClassPathResource("static/" + name + ".html"));
    }
}
