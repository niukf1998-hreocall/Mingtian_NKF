package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
class AboutVideoController {
    private static final long MAX_SIZE = 20 * 1024 * 1024;
    private static final String DEFAULT_URL = "/assets/about/intro-video.mp4";
    private static final MediaType MP4 = MediaType.valueOf("video/mp4");
    private static final Set<String> BRANDS = Set.of("isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ");
    private final JdbcTemplate db;

    private final SiteController site;

    AboutVideoController(JdbcTemplate db, SiteController site) {
        this.db = db;
        this.site = site;
    }

    @GetMapping("/api/public/about-video")
    Map<String, String> current() {
        String url = db.query("SELECT version FROM about_video WHERE slot='intro'", (rs, i) -> url(rs.getString(1)))
            .stream().findFirst().orElse(DEFAULT_URL);
        return Map.of("url", url);
    }

    @PostMapping(path = "/api/admin/site/{id}/video", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @Transactional(rollbackFor = IOException.class)
    Map<String, String> saveSiteVideo(@PathVariable String id, @RequestPart("settings") JsonNode settings,
            @RequestParam(value = "file", required = false) MultipartFile file,
            @RequestParam(defaultValue = "false") boolean restore) throws IOException {
        var entry = site.get(id);
        if (!entry.kind().equals("image") || !entry.key().equals("about-intro")) {
            throw SiteInput.missing("该位置不支持视频");
        }
        if (!entry.kind().equals(settings.path("kind").asText()) || !entry.key().equals(settings.path("key").asText())) {
            throw SiteInput.invalid("不能更改企业简介视频的配置位置");
        }
        if (restore && file != null) throw SiteInput.invalid("请选择上传视频或恢复默认视频");
        site.update(id, settings);
        if (file != null) return replace(file);
        if (restore) db.update("DELETE FROM about_video WHERE slot='intro'");
        return current();
    }

    @PostMapping(path = "/api/admin/about-video", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    Map<String, String> replace(@RequestParam("file") MultipartFile file) throws IOException {
        if (file.isEmpty()) throw SiteInput.invalid("请选择 MP4 视频");
        if (file.getSize() > MAX_SIZE) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "视频不能超过 20 MB");
        }
        String name = file.getOriginalFilename();
        if (name == null || !name.toLowerCase(Locale.ROOT).endsWith(".mp4")
                || !MP4.toString().equalsIgnoreCase(file.getContentType())) throw invalidVideo();
        byte[] bytes = file.getBytes();
        verifyMp4(bytes);
        String version = UUID.randomUUID().toString();
        db.update("""
            INSERT INTO about_video(slot, version, bytes) VALUES ('intro', ?, ?)
            ON CONFLICT(slot) DO UPDATE SET version=excluded.version, bytes=excluded.bytes
            """, version, bytes);
        return Map.of("url", url(version));
    }

    @GetMapping("/videos/about-{version}.mp4")
    ResponseEntity<ByteArrayResource> video(@PathVariable String version) {
        if (!version.matches("[0-9a-f-]{36}")) throw SiteInput.missing("视频不存在");
        return db.query("SELECT bytes FROM about_video WHERE slot='intro' AND version=?", (rs, i) ->
                ResponseEntity.ok().contentType(MP4).cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
                    .body(new ByteArrayResource(rs.getBytes(1))), version)
            .stream().findFirst().orElseThrow(() -> SiteInput.missing("视频不存在"));
    }

    private static String url(String version) {
        return "/videos/about-" + version + ".mp4";
    }

    private static void verifyMp4(byte[] bytes) {
        ByteBuffer input = ByteBuffer.wrap(bytes);
        boolean header = false;
        boolean metadata = false;
        boolean data = false;
        while (input.remaining() >= 8) {
            int start = input.position();
            long size = Integer.toUnsignedLong(input.getInt());
            String type = ascii(input);
            if (size == 1 && input.remaining() >= 8) size = input.getLong();
            else if (size == 0) size = bytes.length - start;
            int headerSize = input.position() - start;
            if (size < headerSize || size > bytes.length - start) throw invalidVideo();
            if (start == 0) {
                header = type.equals("ftyp") && size >= headerSize + 8 && BRANDS.contains(ascii(input));
                if (!header) throw invalidVideo();
            }
            metadata |= type.equals("moov") && size > headerSize;
            data |= type.equals("mdat") && size > headerSize;
            input.position(start + (int) size);
        }
        if (!header || !metadata || !data || input.hasRemaining()) throw invalidVideo();
    }

    private static String ascii(ByteBuffer input) {
        byte[] text = new byte[4];
        input.get(text);
        return new String(text, StandardCharsets.US_ASCII);
    }

    private static ResponseStatusException invalidVideo() {
        return new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "请选择有效的 MP4 视频");
    }
}
