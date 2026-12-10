package com.mingtian.cms;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.time.ZoneId;
import java.time.LocalDate;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.availability.ApplicationAvailability;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestController
final class ApiSupport {
    private final JdbcTemplate database;
    private final ApplicationAvailability availability;

    ApiSupport(JdbcTemplate database, ApplicationAvailability availability) {
        this.database = database;
        this.availability = availability;
    }

    @GetMapping("/api/public/health")
    Map<String, String> health() {
        if (availability.getReadinessState() != ReadinessState.ACCEPTING_TRAFFIC) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "服务正在初始化。");
        }
        database.queryForObject("SELECT count(*) FROM users", Integer.class);
        return Map.of("status", "ok");
    }

    @GetMapping("/api/admin/overview")
    Map<String, Integer> dashboard() {
        String today = LocalDate.now(ZoneId.of("Asia/Shanghai")).toString();
        return database.queryForObject("""
                SELECT (SELECT count(*) FROM articles), (SELECT count(*) FROM categories),
                       (SELECT count(*) FROM jobs), (SELECT count(*) FROM site_entries),
                       (SELECT count(*) FROM media), (SELECT count(*) FROM inquiries),
                       (SELECT count(*) FROM articles WHERE status = 'published' AND published_at <= ?),
                       (SELECT count(*) FROM jobs WHERE status = 'open' AND published_at <= ?)
                """, (rs, row) -> Map.of(
                "articles", rs.getInt(1), "categories", rs.getInt(2), "jobs", rs.getInt(3),
                "site", rs.getInt(4), "media", rs.getInt(5), "inquiries", rs.getInt(6),
                "publishedArticles", rs.getInt(7), "openJobs", rs.getInt(8)), today, today);
    }

    @RestControllerAdvice
    static class Errors {
        private static final Logger LOG = LoggerFactory.getLogger(Errors.class);

        @ExceptionHandler(ResponseStatusException.class)
        ResponseEntity<ApiError> responseStatus(ResponseStatusException exception) {
            HttpStatus status = HttpStatus.valueOf(exception.getStatusCode().value());
            String reason = exception.getReason();
            return reply(status, reason == null ? "请求无法完成。" : reason);
        }

        @ExceptionHandler({HttpMessageNotReadableException.class, ServletRequestBindingException.class,
                MethodArgumentTypeMismatchException.class})
        ResponseEntity<ApiError> badRequest() {
            return reply(HttpStatus.BAD_REQUEST, "请求字段或格式不正确。");
        }

        @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
        ResponseEntity<ApiError> contentType() {
            return reply(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "请求内容类型不受支持。");
        }

        @ExceptionHandler(MaxUploadSizeExceededException.class)
        ResponseEntity<ApiError> fileTooLarge() {
            return reply(HttpStatus.PAYLOAD_TOO_LARGE, "文件超过允许的上传大小。");
        }

        @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
        ResponseEntity<ApiError> method(HttpRequestMethodNotSupportedException exception) {
            return ResponseEntity.status(HttpStatus.METHOD_NOT_ALLOWED)
                    .headers(exception.getHeaders()).body(new ApiError("METHOD_NOT_ALLOWED", "请求方法不受支持。"));
        }

        @ExceptionHandler(NoResourceFoundException.class)
        ResponseEntity<ApiError> missing() {
            return reply(HttpStatus.NOT_FOUND, "未找到该内容。");
        }

        @ExceptionHandler(DataIntegrityViolationException.class)
        ResponseEntity<ApiError> constraint() {
            return reply(HttpStatus.CONFLICT, "数据已存在或正在被其他内容使用。");
        }

        @ExceptionHandler(TransientDataAccessException.class)
        ResponseEntity<ApiError> databaseBusy() {
            return reply(HttpStatus.SERVICE_UNAVAILABLE, "数据正在更新，请稍后重试。");
        }

        @ExceptionHandler(Exception.class)
        ResponseEntity<ApiError> failure(Exception exception, HttpServletRequest request) {
            // Request data and SQL exception details can contain private inquiry fields.
            LOG.error("Request failed: {} ({})", request.getMethod(), exception.getClass().getSimpleName());
            return reply(HttpStatus.INTERNAL_SERVER_ERROR, "服务器暂时无法完成请求。");
        }

        private ResponseEntity<ApiError> reply(HttpStatus status, String message) {
            return ResponseEntity.status(status).body(new ApiError(status.name(), message));
        }
    }

    private record ApiError(String code, String message) {}

    @Component
    static final class Headers extends OncePerRequestFilter {
        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            response.setHeader("X-Content-Type-Options", "nosniff");
            response.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
            response.setHeader("X-Frame-Options", "DENY");
            String path = request.getRequestURI();
            response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; "
                    + "style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; "
                    + (path.startsWith("/admin/") ? "media-src 'self' blob:; " : "")
                    + "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
            if (path.startsWith("/api/") || path.startsWith("/admin")) {
                response.setHeader("Cache-Control", "no-store");
            }
            chain.doFilter(request, response);
        }
    }
}
