package com.mingtian.cms;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.InternetAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.Locale;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.MailException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
class MailOutbox {
    enum Channel { INQUIRY, APPLICATION }

    private static final Logger LOG = LoggerFactory.getLogger(MailOutbox.class);
    private final JdbcTemplate db;
    private final Optional<JavaMailSender> sender;
    private final String from;
    private final String inquiryTo;
    private final String applicationTo;

    MailOutbox(JdbcTemplate db, ObjectProvider<JavaMailSender> sender, @Value("${CMS_MAIL_FROM:}") String from,
               @Value("${CMS_INQUIRY_MAIL_TO:}") String inquiryTo,
               @Value("${CMS_APPLICATION_MAIL_TO:}") String applicationTo) {
        this.db = db;
        this.sender = Optional.ofNullable(sender.getIfAvailable());
        this.from = mailbox(from, "CMS_MAIL_FROM");
        this.inquiryTo = mailbox(inquiryTo, "CMS_INQUIRY_MAIL_TO");
        this.applicationTo = mailbox(applicationTo, "CMS_APPLICATION_MAIL_TO");
    }

    boolean enabled(Channel channel) {
        return sender.isPresent() && !from.isEmpty() && !recipient(channel).isEmpty();
    }

    @Transactional
    String queue(Channel channel, String id, String body, String replyTo, byte[] attachment) {
        Instant now = Instant.now();
        String day = DateTimeFormatter.BASIC_ISO_DATE.format(now.atZone(ZoneId.of("Asia/Shanghai")).toLocalDate());
        String key = channel.name().toLowerCase(Locale.ROOT);
        long sequence = db.queryForObject("""
            INSERT INTO mail_daily_sequences(channel,day,sequence) VALUES (?,?,1)
            ON CONFLICT(channel,day) DO UPDATE SET sequence=sequence+1
            RETURNING sequence
            """, Long.class, key, day);
        String prefix = channel == Channel.INQUIRY ? "Cooperation" : "Resume";
        String subject = String.format(Locale.ROOT, "%s-%s-%03d", prefix, day, sequence);
        db.update("""
            INSERT INTO mail_outbox(id,channel,subject,body,reply_to,attachment,next_at) VALUES (?,?,?,?,?,?,?)
            """, id, key, subject, "邮件编号：" + subject + "\n" + body, replyTo, attachment, now.getEpochSecond());
        return subject;
    }

    @Scheduled(fixedDelay = 5000)
    void deliver() {
        for (Channel channel : Channel.values()) {
            if (!enabled(channel)) continue;
            var pending = db.query("""
                SELECT id,subject,body,reply_to,attachment,attempts
                FROM mail_outbox WHERE channel=? AND next_at<=? ORDER BY next_at,id LIMIT 3
                """, (rs, i) -> new Pending(rs.getString(1), rs.getString(2), rs.getString(3), rs.getString(4),
                    rs.getBytes(5), rs.getInt(6)), channel.name().toLowerCase(Locale.ROOT), Instant.now().getEpochSecond());
            for (Pending item : pending) {
                try {
                    send(channel, item);
                } catch (MessagingException | MailException ex) {
                    int attempts = item.attempts() + 1;
                    long delay = Math.min(3600L, 15L << Math.min(attempts, 8));
                    db.update("UPDATE mail_outbox SET attempts=?,next_at=? WHERE id=?", attempts,
                        Instant.now().getEpochSecond() + delay, item.id());
                    LOG.warn("Notification {} will be retried: {}", item.id(), ex.getClass().getSimpleName());
                    break;
                }
                db.update("DELETE FROM mail_outbox WHERE id=?", item.id());
            }
        }
    }

    private void send(Channel channel, Pending item) throws MessagingException {
        JavaMailSender transport = sender.orElseThrow();
        var message = transport.createMimeMessage();
        var helper = new MimeMessageHelper(message, item.attachment() != null, StandardCharsets.UTF_8.name());
        helper.setFrom(from);
        helper.setTo(recipient(channel));
        if (!item.replyTo().isEmpty()) helper.setReplyTo(item.replyTo());
        helper.setSubject(item.subject());
        helper.setText(item.body(), false);
        if (item.attachment() != null) {
            helper.addAttachment((item.subject().startsWith("Resume-") ? item.subject() : "resume") + ".pdf", new ByteArrayResource(item.attachment()), "application/pdf");
        }
        transport.send(message);
    }

    private String recipient(Channel channel) {
        return channel == Channel.INQUIRY ? inquiryTo : applicationTo;
    }

    private static String mailbox(String value, String setting) {
        if (value.isBlank()) return "";
        try {
            var addresses = InternetAddress.parse(value, true);
            if (addresses.length == 1 && !addresses[0].isGroup() && addresses[0].getAddress().contains("@")) {
                addresses[0].validate();
                return addresses[0].getAddress();
            }
        } catch (MessagingException ignored) {
            // Report the variable name; leave credentials and addresses out of application logs.
        }
        throw new IllegalArgumentException("请输入有效的邮箱地址：" + setting);
    }

    private record Pending(String id, String subject, String body, String replyTo, byte[] attachment, int attempts) {}
}
