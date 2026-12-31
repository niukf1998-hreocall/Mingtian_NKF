package com.mingtian.cms;

import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
class UploadSizeMigration implements ApplicationRunner {
    private final JdbcTemplate db;

    UploadSizeMigration(JdbcTemplate db) {
        this.db = db;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        if (tableSql("media").contains("5242880")) {
            db.execute("""
                CREATE TABLE media_without_size_limit (
                    id TEXT PRIMARY KEY,
                    url TEXT NOT NULL UNIQUE,
                    original_name TEXT NOT NULL,
                    content_type TEXT NOT NULL,
                    size INTEGER NOT NULL CHECK (size > 0),
                    created_at TEXT NOT NULL,
                    bytes BLOB NOT NULL
                )
                """);
            db.execute("""
                INSERT INTO media_without_size_limit (id, url, original_name, content_type, size, created_at, bytes)
                SELECT id, url, original_name, content_type, size, created_at, bytes FROM media
                """);
            db.execute("DROP TABLE media");
            db.execute("ALTER TABLE media_without_size_limit RENAME TO media");
        }
        if (tableSql("about_video").contains("20971520")) {
            db.execute("""
                CREATE TABLE about_video_without_size_limit (
                    slot TEXT PRIMARY KEY CHECK (slot = 'intro'),
                    version TEXT NOT NULL,
                    bytes BLOB NOT NULL CHECK (length(bytes) > 0)
                )
                """);
            db.execute("""
                INSERT INTO about_video_without_size_limit (slot, version, bytes)
                SELECT slot, version, bytes FROM about_video
                """);
            db.execute("DROP TABLE about_video");
            db.execute("ALTER TABLE about_video_without_size_limit RENAME TO about_video");
        }
    }

    private String tableSql(String name) {
        return db.queryForObject("SELECT sql FROM sqlite_master WHERE type='table' AND name=?", String.class, name);
    }
}
