package com.mingtian.cms;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.Writer;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.concurrent.Semaphore;
import java.util.zip.ZipInputStream;
import javax.xml.stream.XMLInputFactory;
import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.server.ResponseStatusException;

@RestController
class KnowledgeImport {
    static final int TEXT_LIMIT = 60_000;
    private static final int FILE_LIMIT = 5 * 1024 * 1024;
    private static final int WORD_XML_LIMIT = 8 * 1024 * 1024;
    private static final String WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    private static final String STRICT_WORD_NAMESPACE = "http://purl.oclc.org/ooxml/wordprocessingml/main";
    private final Semaphore parsers = new Semaphore(2);

    @PostMapping(path = "/api/admin/knowledge/import", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    Material extract(@RequestParam("file") MultipartFile file) {
        if (file.isEmpty()) throw SiteInput.invalid("请选择包含可读取文本的资料");
        if (file.getSize() > FILE_LIMIT) {
            throw new ResponseStatusException(HttpStatus.PAYLOAD_TOO_LARGE, "每份资料最多 5 MB");
        }
        String name = file.getOriginalFilename();
        if (name == null || name.length() > 200 || name.contains("/") || name.contains("\\")
                || name.codePoints().anyMatch(Character::isISOControl)) {
            throw SiteInput.invalid("资料文件名无效，最多 200 字符");
        }
        int dot = name.lastIndexOf('.');
        if (dot < 1) throw SiteInput.invalid("支持 PDF、DOCX、TXT 和 Markdown 文件");
        if (!parsers.tryAcquire()) {
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "正在提取其他资料，请稍后重试");
        }
        try {
            String text = switch (name.substring(dot + 1).toLowerCase(Locale.ROOT)) {
                case "pdf" -> pdf(file.getBytes());
                case "docx" -> word(file.getInputStream());
                case "txt", "md" -> plainText(file.getBytes());
                default -> throw SiteInput.invalid("支持 PDF、DOCX、TXT 和 Markdown 文件");
            };
            text = text.replace("\r\n", "\n").replace('\r', '\n').replace("\f", "\n\n").strip();
            if (text.isBlank()) throw SiteInput.invalid("未提取到文字。扫描版 PDF 请先转成可选中文字的 PDF 或 TXT");
            if (text.codePoints().anyMatch(cp -> Character.isISOControl(cp) && cp != '\n' && cp != '\t')) {
                throw SiteInput.invalid("资料包含无法识别的字符，请另存为规范文件后重试");
            }
            String title = name.substring(0, dot).strip();
            return new Material(title.substring(0, Math.min(title.length(), 160)), text, name);
        } catch (IOException | XMLStreamException error) {
            throw SiteInput.invalid("无法读取这份资料，请检查文件格式、加密状态或损坏情况");
        } finally {
            parsers.release();
        }
    }

    private static String plainText(byte[] bytes) {
        try {
            String value = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            if (value.startsWith("\ufeff")) value = value.substring(1);
            if (value.length() > TEXT_LIMIT) throw tooMuchText();
            return value;
        } catch (CharacterCodingException invalidEncoding) {
            throw SiteInput.invalid("请将 TXT 或 Markdown 保存为 UTF-8 编码后重试");
        }
    }

    private static String pdf(byte[] bytes) throws IOException {
        if (bytes.length < 5 || !new String(bytes, 0, 5, StandardCharsets.US_ASCII).equals("%PDF-")) {
            throw SiteInput.invalid("请选择有效的 PDF 文件");
        }
        try (var document = Loader.loadPDF(bytes)) {
            if (document.isEncrypted()) throw SiteInput.invalid("PDF 已加密，请上传可读取的版本");
            if (document.getNumberOfPages() > 120) throw SiteInput.invalid("PDF 最多 120 页，请拆分后上传");
            var output = new TextOutput();
            var stripper = new PDFTextStripper();
            stripper.setSortByPosition(true);
            stripper.writeText(document, output);
            return output.toString();
        }
    }

    private static String word(InputStream input) throws IOException, XMLStreamException {
        // Count decompressed bytes even for entries we skip.
        try (var zip = new ZipInputStream(input)) {
            int remaining = WORD_XML_LIMIT;
            for (int entries = 0; entries < 200; entries++) {
                var entry = zip.getNextEntry();
                if (entry == null) break;
                if (entry.getName().equals("word/document.xml")) {
                    byte[] xml = zip.readNBytes(remaining + 1);
                    if (xml.length > remaining) break;
                    return wordText(xml);
                }
                byte[] buffer = new byte[8192];
                int size;
                while ((size = zip.read(buffer, 0, Math.min(remaining + 1, buffer.length))) != -1) {
                    remaining -= size;
                    if (remaining < 0) throw SiteInput.invalid("DOCX 解压内容过大，请拆分后上传");
                }
            }
        }
        throw SiteInput.invalid("未读取到有效的 DOCX 正文，或文档内容过大");
    }

    private static String wordText(byte[] xml) throws XMLStreamException {
        var factory = XMLInputFactory.newFactory();
        factory.setProperty(XMLInputFactory.SUPPORT_DTD, false);
        factory.setProperty(XMLInputFactory.IS_SUPPORTING_EXTERNAL_ENTITIES, false);
        factory.setXMLResolver((publicId, systemId, base, namespace) -> {
            throw new XMLStreamException("External entities are disabled");
        });
        var reader = factory.createXMLStreamReader(new ByteArrayInputStream(xml));
        var output = new TextOutput();
        try {
            while (reader.hasNext()) {
                int event = reader.next();
                if (event == XMLStreamConstants.DTD) throw new XMLStreamException("Unexpected document type");
                if (event != XMLStreamConstants.START_ELEMENT && event != XMLStreamConstants.END_ELEMENT) continue;
                String namespace = reader.getNamespaceURI();
                if (!WORD_NAMESPACE.equals(namespace) && !STRICT_WORD_NAMESPACE.equals(namespace)) continue;
                String name = reader.getLocalName();
                if (event == XMLStreamConstants.START_ELEMENT) {
                    if (name.equals("t")) output.appendText(reader.getElementText());
                    if (name.equals("tab")) output.appendText("\t");
                    if (name.equals("br")) output.appendText("\n");
                } else if (name.equals("p")) {
                    output.appendText("\n");
                }
            }
            return output.toString();
        } finally {
            reader.close();
        }
    }

    private static ResponseStatusException tooMuchText() {
        return SiteInput.invalid("提取正文最多 60,000 字符，请拆分资料后上传");
    }

    private static final class TextOutput extends Writer {
        private final StringBuilder text = new StringBuilder();

        void appendText(String value) {
            checkSize(value.length());
            text.append(value);
        }

        @Override
        public void write(char[] chars, int offset, int length) {
            checkSize(length);
            text.append(chars, offset, length);
        }

        private void checkSize(int length) {
            if (length > TEXT_LIMIT - text.length()) throw tooMuchText();
        }

        @Override public void flush() {}
        @Override public void close() {}
        @Override public String toString() { return text.toString(); }
    }

    record Material(String title, String text, String fileName) {}
}
