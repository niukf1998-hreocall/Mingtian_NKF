package com.mingtian.cms;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.util.Objects;
import javax.sql.DataSource;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

@Component
class SiteSeed implements ApplicationRunner {
    private final SiteController site;
    private final ObjectMapper json;
    private final TransactionTemplate transaction;

    SiteSeed(SiteController site, ObjectMapper json, DataSource dataSource) {
        this.site = site;
        this.json = json;
        this.transaction = new TransactionTemplate(new DataSourceTransactionManager(Objects.requireNonNull(dataSource)));
    }

    @Override
    public void run(ApplicationArguments arguments) throws IOException {
        try (InputStream seed = new ClassPathResource("db/site-seed.json").getInputStream()) {
            site.importSeed(json.readTree(seed), transaction);
        }
    }
}
