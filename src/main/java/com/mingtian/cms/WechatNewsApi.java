package com.mingtian.cms;

import com.fasterxml.jackson.core.StreamReadConstraints;
import com.fasterxml.jackson.core.exc.StreamConstraintsException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
class WechatNewsApi {
    private static final URI OFFICIAL_API = URI.create("https://api.weixin.qq.com");
    private static final Set<String> IMAGE_HOSTS = Set.of("mmbiz.qpic.cn", "mmbiz.qlogo.cn");
    private final ObjectMapper json;
    private final URI api;
    private final String appId;
    private final String secret;
    private String token;
    private Instant tokenExpires = Instant.EPOCH;

    WechatNewsApi(ObjectMapper json, @Value("${CMS_WECHAT_APP_ID:}") String appId,
                  @Value("${CMS_WECHAT_APP_SECRET:}") String secret,
                  @Value("${CMS_WECHAT_LOCAL_TEST_PORT:0}") int testPort) {
        this.json = json.copy();
        this.json.getFactory().setStreamReadConstraints(StreamReadConstraints.builder()
            .maxDocumentLength(12L * 1024 * 1024).maxStringLength(400_000).maxNestingDepth(48).build());
        this.appId = appId.strip();
        this.secret = secret.strip();
        this.api = testPort == 0 ? OFFICIAL_API : URI.create("http://127.0.0.1:" + testPort);
    }

    boolean configured() {
        return !appId.isBlank() && !secret.isBlank();
    }

    String accountId() {
        return appId;
    }

    JsonNode published(int offset, int count) throws IOException {
        String path = "/cgi-bin/freepublish/batchget";
        try {
            return publishedRequest(path, Map.of("offset", offset, "count", count, "no_content", 0));
        } catch (ResponseTooLarge | StreamConstraintsException ex) {
            // A large article can make the whole list unreadable. Retry without bodies,
            // then fetch details separately so an invalid article cannot block its neighbors.
            return publishedRequest(path, Map.of("offset", offset, "count", count, "no_content", 1));
        }
    }

    JsonNode publishedArticle(String articleId) throws IOException {
        return publishedRequest("/cgi-bin/freepublish/getarticle", Map.of("article_id", articleId));
    }

    private JsonNode publishedRequest(String path, Map<String, ?> body) throws IOException {
        JsonNode result = authenticated(path, body);
        if (Set.of(40001, 40014, 42001).contains(result.path("errcode").asInt(0))) {
            tokenExpires = Instant.EPOCH;
            result = authenticated(path, body);
        }
        return checked(result);
    }

    Download downloadImage(String url) throws IOException {
        URI uri = allowedUrl(url, IMAGE_HOSTS);
        if (uri == null) throw new IOException("图片地址不受支持");
        if (!api.equals(OFFICIAL_API)) uri = api.resolve(uri.getRawPath());
        return fetch(uri, null, 5 * 1024 * 1024);
    }

    Download downloadCoverMaterial(String mediaId) throws IOException {
        if (!mediaId.matches("[A-Za-z0-9_-]{1,256}")) throw new IOException("封面素材标识无效");
        URI url = api.resolve("/cgi-bin/material/get_material?access_token=" + encodedToken());
        return fetch(url, json.writeValueAsBytes(Map.of("media_id", mediaId)), 5 * 1024 * 1024);
    }

    static String articleUrl(String url) {
        if (url.length() > 1500) return "";
        URI uri = allowedUrl(url, Set.of("mp.weixin.qq.com"));
        return uri != null && uri.getPath().startsWith("/s") ? uri.toASCIIString() : "";
    }

    private static URI allowedUrl(String url, Set<String> hosts) {
        try {
            URI uri = URI.create(url.startsWith("//") ? "https:" + url : url);
            if ("http".equals(uri.getScheme()) && uri.getHost() != null) {
                uri = URI.create("https:" + uri.getRawSchemeSpecificPart());
            }
            return "https".equals(uri.getScheme()) && uri.getHost() != null && hosts.contains(uri.getHost())
                && uri.getUserInfo() == null && uri.getPort() == -1 ? uri : null;
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private JsonNode authenticated(String path, Object body) throws IOException {
        return post(path + "?access_token=" + encodedToken(), body);
    }

    private String encodedToken() throws IOException {
        if (!tokenExpires.isAfter(Instant.now())) {
            JsonNode response = checked(post("/cgi-bin/stable_token", Map.of(
                "grant_type", "client_credential", "appid", appId, "secret", secret)));
            token = response.path("access_token").asText("");
            if (token.isBlank()) throw new IOException("微信未返回访问凭据");
            tokenExpires = Instant.now().plusSeconds(Math.max(0, response.path("expires_in").asInt(0) - 120));
        }
        return URLEncoder.encode(token, StandardCharsets.UTF_8);
    }

    private JsonNode post(String path, Object body) throws IOException {
        return json.readTree(fetch(api.resolve(path), json.writeValueAsBytes(body), 12 * 1024 * 1024).bytes());
    }

    private static JsonNode checked(JsonNode response) throws IOException {
        if (response == null || !response.isObject()) throw new IOException("微信返回的数据格式无效");
        int code = response.path("errcode").asInt();
        if (code != 0) throw new IOException("微信接口返回错误码 " + code);
        return response;
    }

    private static Download fetch(URI uri, byte[] body, int limit) throws IOException {
        var connection = (HttpURLConnection) uri.toURL().openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(4500);
        connection.setReadTimeout(6000);
        try {
            if (body != null) {
                connection.setRequestMethod("POST");
                connection.setDoOutput(true);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setFixedLengthStreamingMode(body.length);
                try (var output = connection.getOutputStream()) {
                    output.write(body);
                }
            }
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("上游服务返回 HTTP " + status);
            try (var input = connection.getInputStream()) {
                byte[] bytes = input.readNBytes(limit + 1);
                if (bytes.length > limit) throw new ResponseTooLarge();
                String type = connection.getContentType();
                return new Download(bytes, type == null ? "" : type.split(";", 2)[0].strip());
            }
        } finally {
            connection.disconnect();
        }
    }

    private static final class ResponseTooLarge extends IOException {
        ResponseTooLarge() {
            super("上游响应超过大小限制");
        }
    }

    record Download(byte[] bytes, String type) {}
}
