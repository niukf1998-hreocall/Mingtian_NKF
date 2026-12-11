package com.mingtian.cms;

import com.fasterxml.jackson.databind.JsonNode;
import jakarta.servlet.http.HttpServletRequest;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.Arrays;
import java.util.HexFormat;
import org.jsoup.Jsoup;
import org.jsoup.parser.Parser;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
class WechatNewsController {
    private static final String ADMIN = "/api/admin/wechat-news";
    private static final String CALLBACK = "/api/public/wechat-news/callback";
    private final WechatNewsSync sync;
    private final String token;

    WechatNewsController(WechatNewsSync sync, @Value("${CMS_WECHAT_CALLBACK_TOKEN:}") String token) {
        this.sync = sync;
        this.token = token.strip();
    }

    @GetMapping(ADMIN)
    WechatNewsSync.Status status() {
        return sync.status(!token.isEmpty());
    }

    @PostMapping(ADMIN)
    @ResponseStatus(HttpStatus.ACCEPTED)
    WechatNewsSync.Status start() {
        sync.startManual();
        return status();
    }

    @PutMapping(ADMIN)
    WechatNewsSync.Status settings(@RequestBody JsonNode input) {
        sync.save(input);
        return status();
    }

    @GetMapping(value = CALLBACK, produces = MediaType.TEXT_PLAIN_VALUE)
    String verify(@RequestParam String signature, @RequestParam String timestamp, @RequestParam String nonce,
                  @RequestParam String echostr) {
        authorize(signature, timestamp, nonce);
        if (echostr.length() > 512) throw SiteInput.invalid("微信验证参数无效");
        return echostr;
    }

    @PostMapping(value = CALLBACK, produces = MediaType.TEXT_PLAIN_VALUE)
    String receive(@RequestParam String signature, @RequestParam String timestamp, @RequestParam String nonce,
                   HttpServletRequest request) throws IOException {
        authorize(signature, timestamp, nonce);
        byte[] bytes = request.getInputStream().readNBytes(65_537);
        if (bytes.length > 65_536) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "微信通知过大");
        }
        var xml = Jsoup.parse(new String(bytes, StandardCharsets.UTF_8), "", Parser.xmlParser());
        var event = xml.selectFirst("xml > Event");
        var publishStatus = xml.selectFirst("xml > PublishEventInfo > publish_status");
        // The notification is only a wake-up signal. Article data is always fetched from WeChat's authenticated API.
        if (event != null && "freepublishjobfinish".equalsIgnoreCase(event.text())
                && publishStatus != null && "0".equals(publishStatus.text())) {
            sync.publishedEvent();
        }
        return "success";
    }

    private void authorize(String signature, String timestamp, String nonce) {
        if (token.isEmpty()) throw SiteInput.missing("尚未开启公众号通知");
        if (!signature.matches("[0-9a-f]{40}") || !timestamp.matches("[0-9]{1,12}")
                || !nonce.matches("[A-Za-z0-9]{1,128}")
                || Math.abs(Instant.now().getEpochSecond() - Long.parseLong(timestamp)) > 300) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "微信签名验证失败");
        }
        String[] parts = {token, timestamp, nonce};
        Arrays.sort(parts);
        try {
            byte[] expected = MessageDigest.getInstance("SHA-1")
                .digest(String.join("", parts).getBytes(StandardCharsets.UTF_8));
            if (MessageDigest.isEqual(expected, HexFormat.of().parseHex(signature))) return;
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
        throw new ResponseStatusException(HttpStatus.FORBIDDEN, "微信签名验证失败");
    }
}
