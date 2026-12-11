package com.mingtian.cms;

import com.fasterxml.jackson.core.StreamReadConstraints;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import javax.sql.DataSource;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.jackson.Jackson2ObjectMapperBuilderCustomizer;
import org.springframework.boot.jdbc.init.DataSourceScriptDatabaseInitializer;
import org.springframework.boot.sql.init.DatabaseInitializationMode;
import org.springframework.boot.sql.init.DatabaseInitializationSettings;
import org.springframework.context.annotation.Bean;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.GetMapping;
import org.sqlite.SQLiteConfig;
import org.sqlite.SQLiteDataSource;

@SpringBootApplication
@EnableScheduling
public class CmsApplication {
    public static void main(String[] args) {
        SpringApplication.run(CmsApplication.class, args);
    }

    @Bean
    DataSource dataSource(@Value("${cms.data-dir}") String dataDirectory) throws IOException {
        Path path = Files.createDirectories(Path.of(dataDirectory).toAbsolutePath().normalize());
        SQLiteConfig config = new SQLiteConfig();
        config.enforceForeignKeys(true);
        config.setJournalMode(SQLiteConfig.JournalMode.WAL);
        config.setBusyTimeout(5000);
        config.setTransactionMode(SQLiteConfig.TransactionMode.IMMEDIATE);
        SQLiteDataSource dataSource = new SQLiteDataSource(config);
        dataSource.setUrl("jdbc:sqlite:" + path.resolve("cms.sqlite3"));
        return dataSource;
    }

    @Bean
    DataSourceScriptDatabaseInitializer initializeDatabase(DataSource dataSource) {
        DatabaseInitializationSettings settings = new DatabaseInitializationSettings();
        settings.setMode(DatabaseInitializationMode.ALWAYS);
        settings.setSchemaLocations(List.of("classpath:db/core.sql", "classpath:db/content.sql", "classpath:db/site.sql"));
        return new DataSourceScriptDatabaseInitializer(dataSource, settings);
    }

    @Bean
    Jackson2ObjectMapperBuilderCustomizer jsonLimits() {
        return builder -> builder.postConfigurer(mapper -> mapper.getFactory().setStreamReadConstraints(
                StreamReadConstraints.builder().maxDocumentLength(1_000_000).maxStringLength(100_000)
                        .maxNestingDepth(48).build()));
    }

    @Controller
    static class AdminPage {
        @GetMapping("/job-detail.html")
        ResponseEntity<Void> formerJobPage() {
            return ResponseEntity.status(HttpStatus.FOUND)
                .header(HttpHeaders.LOCATION, "/join.html#recruitment").build();
        }

        @GetMapping("/admin")
        String redirect() {
            return "redirect:/admin/";
        }

        @GetMapping("/admin/")
        String index() {
            return "forward:/admin/index.html";
        }
    }
}
