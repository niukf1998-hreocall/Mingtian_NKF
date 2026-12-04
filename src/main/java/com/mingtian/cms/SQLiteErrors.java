package com.mingtian.cms;

import java.sql.SQLException;
import javax.sql.DataSource;
import org.sqlite.SQLiteErrorCode;
import org.sqlite.SQLiteException;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.SQLExceptionSubclassTranslator;

@Configuration(proxyBeanMethods = false)
class SQLiteErrors {
    @Bean
    JdbcTemplate jdbcTemplate(DataSource dataSource) {
        var jdbc = new JdbcTemplate(dataSource);
        jdbc.setExceptionTranslator(new SQLExceptionSubclassTranslator() {
            @Override
            protected DataAccessException doTranslate(String task, String sql, SQLException cause) {
                if (cause instanceof SQLiteException sqlite) {
                    // The low byte is the primary result code, also present on extended SQLite codes.
                    int code = sqlite.getResultCode().code & 0xff;
                    if (code == SQLiteErrorCode.SQLITE_CONSTRAINT.code) {
                        return new DataIntegrityViolationException("SQLite constraint rejected the change", cause);
                    }
                    if (code == SQLiteErrorCode.SQLITE_BUSY.code || code == SQLiteErrorCode.SQLITE_LOCKED.code) {
                        return new CannotAcquireLockException("SQLite write lock is busy", cause);
                    }
                }
                return super.doTranslate(task, sql, cause);
            }
        });
        return jdbc;
    }
}
