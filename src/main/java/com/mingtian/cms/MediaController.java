package com.mingtian.cms;

import java.io.IOException;
import java.time.Instant;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.MemoryCacheImageInputStream;
import java.io.ByteArrayInputStream;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;
import java.time.Duration;

@RestController
class MediaController {
    private static final long MAX_FILE = 5 * 1024 * 1024;
    private static final long MAX_PIXELS = 16_000_000;
    private static final String COLUMNS = "id, url, original_name, content_type, size, created_at";
    private static final Map<String, ImageType> TYPES = Map.of(
            "jpeg", new ImageType("jpg", "image/jpeg", "jpeg"),
            "jpg", new ImageType("jpg", "image/jpeg", "jpeg"),
            "png", new ImageType("png", "image/png", "png"),
            "gif", new ImageType("gif", "image/gif", "gif"),
            "webp", new ImageType("webp", "image/webp", "webp"));
    private static final RowMapper<MediaItem> MEDIA_ROW = (rs, i) ->
            new MediaItem(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                    rs.getLong(5), rs.getString(6));

    private final JdbcTemplate database;

    MediaController(JdbcTemplate database) {
        this.database = database;
    }

    @GetMapping("/api/admin/media")
    Map<String, Object> list(@RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "1") int page, @RequestParam(defaultValue = "20") int pageSize) {
        if (page < 1 || pageSize < 1 || pageSize > 100 || q.length() > 150) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "分页参数或搜索词不正确。");
        }
        String filter = " FROM media WHERE instr(lower(original_name), lower(?)) > 0 OR ? = ''";
        List<MediaItem> items = database.query("SELECT " + COLUMNS + filter
                + " ORDER BY created_at DESC, id LIMIT ? OFFSET ?", MEDIA_ROW, q, q, pageSize, (page - 1L) * pageSize);
        Integer size = database.queryForObject("SELECT count(*)" + filter, Integer.class, q, q);
        return Map.of("items", items, "total", size, "page", page, "pageSize", pageSize);
    }

    @PostMapping(path = "/api/admin/media", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    MediaItem upload(@RequestParam("file") MultipartFile file) throws IOException {
        if (file.isEmpty()) throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "请选择图片。");
        if (file.getSize() > MAX_FILE) throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "图片不能超过 5 MB。");
        String name = file.getOriginalFilename();
        if (name == null || name.isBlank() || name.length() > 200 || name.contains("/") || name.contains("\\")
                || name.chars().anyMatch(Character::isISOControl)) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "图片文件名不正确。");
        }
        int dot = name.lastIndexOf('.');
        ImageType type = dot < 1 ? null : TYPES.get(name.substring(dot + 1).toLowerCase(Locale.ROOT));
        if (type == null || !type.contentType().equalsIgnoreCase(file.getContentType())) throw invalidImage();

        byte[] bytes = file.getBytes();
        verifyImage(bytes, type);
        return saveImage(bytes, type, name);
    }

    ImportedImage saveImportedImage(byte[] bytes, String contentType) {
        if (bytes.length < 1 || bytes.length > MAX_FILE) throw invalidImage();
        ImageType type = TYPES.values().stream()
            .filter(candidate -> candidate.contentType().equalsIgnoreCase(contentType))
            .findFirst().orElseThrow(MediaController::invalidImage);
        ImageSize size = verifyImage(bytes, type);
        return new ImportedImage(saveImage(bytes, type, "微信公众号图片." + type.extension()).url(),
            size.width(), size.height());
    }

    private MediaItem saveImage(byte[] bytes, ImageType type, String name) {
        String id = UUID.randomUUID().toString();
        String url = "/uploads/" + id + "." + type.extension();
        String createdAt = Instant.now().toString();
        database.update("INSERT INTO media (" + COLUMNS + ", bytes) VALUES (?, ?, ?, ?, ?, ?, ?)",
                id, url, name, type.contentType(), bytes.length, createdAt, bytes);
        return new MediaItem(id, url, name, type.contentType(), bytes.length, createdAt);
    }

    @Transactional
    @DeleteMapping("/api/admin/media/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(@PathVariable String id) {
        int removed = database.update("""
                DELETE FROM media WHERE id = ?
                AND NOT EXISTS (SELECT 1 FROM site_entries WHERE image_url = media.url OR href = media.url)
                AND NOT EXISTS (SELECT 1 FROM articles WHERE cover_image = media.url OR instr(content, media.url) > 0)
                AND NOT EXISTS (SELECT 1 FROM jobs WHERE cover_image = media.url
                    OR instr(responsibilities, media.url) > 0 OR instr(requirements, media.url) > 0
                    OR instr(bonus, media.url) > 0 OR instr(benefits, media.url) > 0)
                """, id);
        if (removed == 0) {
            if (database.queryForObject("SELECT count(*) FROM media WHERE id = ?", Integer.class, id) == 0) {
                throw new ResponseStatusException(HttpStatus.NOT_FOUND, "未找到该图片。");
            }
            throw new ResponseStatusException(HttpStatus.CONFLICT, "图片正在使用，请先替换引用它的内容。");
        }
    }

    @GetMapping("/uploads/{filename}")
    ResponseEntity<ByteArrayResource> image(@PathVariable String filename) {
        if (!filename.matches(MediaUrls.FILENAME)) throw new ResponseStatusException(HttpStatus.NOT_FOUND);
        return database.query("SELECT content_type, bytes FROM media WHERE url = ?",
                (rs, i) -> ResponseEntity.ok().contentType(MediaType.parseMediaType(rs.getString(1)))
                        .cacheControl(CacheControl.maxAge(Duration.ofHours(1)).cachePublic())
                        .body(new ByteArrayResource(rs.getBytes(2))), "/uploads/" + filename)
                .stream().findFirst().orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
    }

    private static ImageSize verifyImage(byte[] bytes, ImageType type) {
        try (var input = new MemoryCacheImageInputStream(new ByteArrayInputStream(bytes))) {
            Iterator<ImageReader> readers = ImageIO.getImageReaders(input);
            if (!readers.hasNext()) throw invalidImage();
            ImageReader reader = readers.next();
            try {
                if (!type.format().equalsIgnoreCase(reader.getFormatName())) throw invalidImage();
                reader.setInput(input, true, true);
                int width = reader.getWidth(0);
                int height = reader.getHeight(0);
                if (width < 1 || height < 1 || (long) width * height > MAX_PIXELS) throw invalidImage();
                reader.read(0).flush();
                return new ImageSize(width, height);
            } finally {
                reader.dispose();
            }
        } catch (IOException | IllegalArgumentException exception) {
            throw invalidImage();
        }
    }

    private static ResponseStatusException invalidImage() {
        return new ResponseStatusException(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
                "仅接受格式、扩展名和 MIME 一致的 JPEG、PNG、GIF、WebP 图片，最大 1600 万像素。");
    }

    record MediaItem(String id, String url, String originalName, String contentType, long size, String createdAt) {}
    record ImportedImage(String url, int width, int height) {}
    private record ImageSize(int width, int height) {}
    private record ImageType(String extension, String contentType, String format) {}
}
