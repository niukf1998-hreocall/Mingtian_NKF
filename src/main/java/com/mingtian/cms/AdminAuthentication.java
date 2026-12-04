package com.mingtian.cms;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@RestController
@RequestMapping("/api/admin")
final class AdminAuthentication {
    private static final String SESSION_USER = "cms.admin";
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder BASE64 = Base64.getUrlEncoder().withoutPadding();
    private static final int ITERATIONS = 600_000;
    private static final int MAX_ATTEMPTS = 8;
    private static final long LOGIN_WINDOW_SECONDS = 60;

    private final JdbcTemplate database;
    private final Map<String, LoginWindow> attempts = new HashMap<>();
    private final String unusedHash = hash(token(32));

    AdminAuthentication(JdbcTemplate database) {
        this.database = database;
    }

    @Bean
    ApplicationRunner provisionAdmin(@Value("${cms.admin.username}") String username,
            @Value("${cms.admin.password}") String password, @Value("${cms.admin.reset}") boolean reset) {
        return args -> {
            if (!username.matches("[A-Za-z0-9._-]{1,60}")) {
                throw new IllegalStateException("CMS_ADMIN_USERNAME must be 1–60 ASCII letters, digits, dots, hyphens or underscores.");
            }
            int users = database.queryForObject("SELECT count(*) FROM users", Integer.class);
            if (users == 0 || reset) {
                if (password.length() < 12 || password.length() > 160) {
                    throw new IllegalStateException("Set CMS_ADMIN_PASSWORD to 12–160 characters to initialize or reset the CMS admin.");
                }
                if (reset && users > 0) {
                    int changed = database.update("UPDATE users SET password_hash = ? WHERE username = ?", hash(password), username);
                    if (changed != 1) {
                        throw new IllegalStateException("CMS_RESET_ADMIN_PASSWORD requires the existing administrator username.");
                    }
                } else {
                    database.update("INSERT OR IGNORE INTO users(username, password_hash, role) VALUES (?, ?, 'admin')",
                            username, hash(password));
                }
            }
        };
    }

    @PostMapping(path = "/login", consumes = "application/json")
    Principal login(@RequestBody Credentials credentials, HttpServletRequest request, HttpServletResponse response) {
        String peer = request.getRemoteAddr();
        if (!acceptAttempt(peer)) {
            response.setHeader("Retry-After", Long.toString(LOGIN_WINDOW_SECONDS));
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "登录尝试过于频繁，请稍后重试。");
        }
        if (credentials.username() == null || credentials.password() == null
                || credentials.username().length() > 60 || credentials.password().length() > 160) {
            throw invalidLogin();
        }
        StoredUser user = database.query("SELECT username, password_hash, role FROM users WHERE username = ?",
                (rs, i) -> new StoredUser(rs.getString(1), rs.getString(2), rs.getString(3)),
                credentials.username()).stream().findFirst().orElse(null);
        String stored = user == null ? unusedHash : user.passwordHash();
        if (!matches(credentials.password(), stored) || user == null || !"admin".equals(user.role())) {
            throw invalidLogin();
        }
        clearAttempts(peer);
        HttpSession old = request.getSession(false);
        if (old != null) old.invalidate();
        Principal principal = new Principal(user.username(), user.role(), token(32));
        request.getSession(true).setAttribute(SESSION_USER, principal);
        return principal;
    }

    @GetMapping("/session")
    Principal session(HttpServletRequest request) {
        return principal(request);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request) {
        request.getSession(false).invalidate();
    }

    private synchronized boolean acceptAttempt(String peer) {
        long now = Instant.now().getEpochSecond();
        attempts.values().removeIf(window -> now - window.start >= LOGIN_WINDOW_SECONDS);
        if (attempts.size() >= 4096 && !attempts.containsKey(peer)) return false;
        LoginWindow window = attempts.computeIfAbsent(peer, key -> new LoginWindow(now));
        if (window.count >= MAX_ATTEMPTS) return false;
        window.count++;
        return true;
    }

    private synchronized void clearAttempts(String peer) {
        attempts.remove(peer);
    }

    private static ResponseStatusException invalidLogin() {
        return new ResponseStatusException(HttpStatus.UNAUTHORIZED, "用户名或密码不正确。");
    }

    static Principal principal(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        return session == null ? null : (Principal) session.getAttribute(SESSION_USER);
    }

    private static String token(int length) {
        byte[] bytes = new byte[length];
        RANDOM.nextBytes(bytes);
        return BASE64.encodeToString(bytes);
    }

    private static String hash(String password) {
        String salt = token(16);
        return salt + ":" + BASE64.encodeToString(derive(password, salt));
    }

    private static boolean matches(String password, String hash) {
        String[] parts = hash.split(":", 2);
        return MessageDigest.isEqual(derive(password, parts[0]), Base64.getUrlDecoder().decode(parts[1]));
    }

    private static byte[] derive(String password, String salt) {
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), Base64.getUrlDecoder().decode(salt), ITERATIONS, 256);
        try {
            return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();
        } catch (GeneralSecurityException exception) {
            throw new IllegalStateException("PBKDF2 is unavailable", exception);
        } finally {
            spec.clearPassword();
        }
    }

    record Credentials(String username, String password) {}
    record Principal(String username, String role, String csrfToken) {}
    private record StoredUser(String username, String passwordHash, String role) {}

    private static final class LoginWindow {
        private final long start;
        private int count;

        private LoginWindow(long start) {
            this.start = start;
        }
    }

    @Component
    static final class RequireAdmin implements HandlerInterceptor {
        @Override
        public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
            Principal principal = principal(request);
            if (principal == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "请先登录。");
            if (!"admin".equals(principal.role())) {
                throw new ResponseStatusException(HttpStatus.FORBIDDEN, "该账号没有管理权限。");
            }
            String method = request.getMethod();
            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                String token = request.getHeader("X-CSRF-Token");
                if (token == null || !MessageDigest.isEqual(token.getBytes(StandardCharsets.UTF_8),
                        principal.csrfToken().getBytes(StandardCharsets.UTF_8))) {
                    throw new ResponseStatusException(HttpStatus.FORBIDDEN, "会话验证失败，请重新登录后重试。");
                }
            }
            return true;
        }
    }

    @Configuration(proxyBeanMethods = false)
    static class Policy implements WebMvcConfigurer {
        private final RequireAdmin requireAdmin;

        Policy(RequireAdmin requireAdmin) {
            this.requireAdmin = requireAdmin;
        }

        @Override
        public void addInterceptors(InterceptorRegistry registry) {
            registry.addInterceptor(requireAdmin).addPathPatterns("/api/admin", "/api/admin/**")
                    .excludePathPatterns("/api/admin/login");
        }
    }
}
