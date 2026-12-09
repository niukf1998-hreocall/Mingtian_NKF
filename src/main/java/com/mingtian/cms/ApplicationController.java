package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.mail.internet.AddressException;
import jakarta.mail.internet.InternetAddress;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
class ApplicationController {
    private final ContentStore store;
    private final MailOutbox mail;
    private final SubmissionLimit limit = new SubmissionLimit();

    ApplicationController(ContentStore store, MailOutbox mail) {
        this.store = store;
        this.mail = mail;
    }

    @GetMapping("/api/public/applications/settings")
    Map<String, Boolean> settings() {
        return Map.of("enabled", mail.enabled(MailOutbox.Channel.APPLICATION));
    }

    @PostMapping(path = "/api/public/applications", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    @ResponseStatus(HttpStatus.CREATED)
    Map<String, String> submit(@RequestPart("application") JsonNode input,
                               @RequestPart(name = "resume", required = false) MultipartFile file,
                               HttpServletRequest request) throws IOException {
        if (!mail.enabled(MailOutbox.Channel.APPLICATION)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "站内投递暂未开放");
        }
        String jobId = SiteInput.text(input, "jobId", 80, true);
        var job = store.job(jobId, true).filter(item -> item.status().equals("open"))
            .orElseThrow(() -> SiteInput.missing("该职位目前无法投递"));
        String name = SiteInput.text(input, "name", 80, true);
        String phone = SiteInput.text(input, "phone", 30, true);
        if (!phone.matches("[+0-9][0-9 ()-]{5,29}")) throw SiteInput.invalid("请输入有效的联系电话");
        String email = SiteInput.text(input, "email", 254, true);
        try {
            var addresses = InternetAddress.parse(email, true);
            if (addresses.length != 1 || !addresses[0].getAddress().equals(email) || !email.contains("@")) {
                throw new AddressException();
            }
            addresses[0].validate();
        } catch (AddressException ex) {
            throw SiteInput.invalid("请输入有效的邮箱");
        }
        String introduction = SiteInput.text(input, "introduction", 2000, false);
        if (!SiteInput.flag(input, "privacyAgree", false)) throw SiteInput.invalid("请同意应聘信息使用说明");
        if (limit.retryAfter(request.getRemoteAddr(), Instant.now()) > 0) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "投递过于频繁，请稍后再试");
        }
        byte[] resume = readResume(file);
        String id = UUID.randomUUID().toString();
        String body = """
            投递编号：%s
            应聘职位：%s
            姓名：%s
            电话：%s
            邮箱：%s
            自我介绍：
            %s
            """.formatted(id, job.title(), name, phone, email, introduction);
        String reference = mail.queue(MailOutbox.Channel.APPLICATION, id, body, email, resume);
        return Map.of("id", id, "reference", reference);
    }

    private static byte[] readResume(MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) return null;
        if (file.getSize() > 5 * 1024 * 1024L) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "简历不能超过 5 MB");
        }
        String name = file.getOriginalFilename();
        byte[] bytes = file.getBytes();
        if (name == null || !name.toLowerCase(Locale.ROOT).endsWith(".pdf")
                || !"application/pdf".equalsIgnoreCase(file.getContentType())
                || bytes.length < 8 || !new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-")) {
            throw SiteInput.invalid("请上传 PDF 格式的简历");
        }
        return bytes;
    }
}
