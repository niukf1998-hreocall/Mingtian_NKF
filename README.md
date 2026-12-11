# 鸣添科技官网与内容管理后台

项目包含鸣添科技门户和内部内容管理后台。门户与后台使用原生 HTML、CSS 和 JavaScript，后端使用 Java 21、Spring Boot 和 SQLite。Maven 将页面、素材、API 和数据库初始化脚本打包为一个可执行 JAR。

[鸣添科技官网](https://mt.i-mingtian.com/) · [CMS 运行与联调指南](docs/CMS运行与联调.md)

## 当前功能

| 模块 | 使用场景 |
| --- | --- |
| 公司动态 | 在同一入口管理文章和分类。支持富文本、封面、实时预览、草稿、定时发布和下架。文章列表标记精选、首页推荐和置顶。保存新的精选后会自动替换原精选，全站最多保留一篇。 |
| 招聘职位 | 维护职位与投递方式。编辑器支持富文本、快捷要点、字数统计和实时预览。开放职位可以通过站内表单投递，简历可附 PDF，最多 5 MB。 |
| 站点配置与媒体库 | 维护首页轮播、导航、内页文案和图片。支持上传图片，以及替换企业简介的 MP4 视频，视频上限 20 MB。 |
| 鸡场与产业地图 | 按省维护鸡场、位置、鸡苗数和日常产量。官网首页从 CMS 读取按省汇总的数据，地图直标 34 个省级地区，悬浮或轻触可查看汇总数据。 |
| 合作意向与邮件 | 联系表单支持全国省、市、区县三级选择，提交后在后台查看与处理。配置 SMTP 后，合作意向和招聘申请由邮件队列分别投递到指定邮箱。 |
| App 下载 | 页首 App 下载入口按 iOS 和 Android 展示，下载地址或二维码可在站点配置维护。 |
| 智能伙伴 | 官网通过知识库匹配常见问答，后台可编辑问题、答案和关键词。 |

## 本地启动

准备 **JDK 21**、Bash、curl 和常用命令行工具。Windows 可在 WSL 中运行。已有 Maven 3.9 可直接使用，启动脚本也可以自动下载并校验 Maven。首次构建需要访问 Maven Central。

在项目根目录运行启动脚本。

```bash
bash scripts/start.sh
```

脚本首次运行时从 `.env.example` 创建 `.env`，编译后启动服务。SQLite 数据库默认在 `data/cms.sqlite3`，首启自动准备示例内容。

- 官网地址 `http://127.0.0.1:8765/`
- 后台地址 `http://127.0.0.1:8765/admin/`
- 本地示例账号 `admin`，初始密码 `Mingtian-Local-2026!`
- 健康检查 `http://127.0.0.1:8765/api/public/health`，正常时返回 `{"status":"ok"}`

| 配置项 | 用途 |
| --- | --- |
| `CMS_HOST` / `CMS_PORT` | 监听地址与端口。端口占用时可在 `.env` 中修改后重启。 |
| `CMS_DATA_DIR` | SQLite 持久目录。数据库还保存上传的图片和企业简介视频。 |
| `CMS_ADMIN_USERNAME` / `CMS_ADMIN_PASSWORD` | 初始化管理员。已有账号的重置流程见联调指南。 |
| `CMS_SECURE_COOKIE` | 本地 HTTP 使用 `false`，生产 HTTPS 使用 `true`。 |
| `CMS_INQUIRIES_ENABLED` | 控制官网是否接收合作意向。 |
| `SPRING_MAIL_*` / `CMS_MAIL_FROM` | 配置 SMTP 连接和发件地址。 |
| `CMS_INQUIRY_MAIL_TO` / `CMS_APPLICATION_MAIL_TO` | 分别设置合作意向和招聘申请的收件地址。 |

合作意向可单独开启并写入 CMS。开启招聘站内投递需要配置 SMTP 和招聘收件地址。邮件主题采用 `Cooperation-YYYYMMDD-001` 和 `Resume-YYYYMMDD-001`，按北京时间分渠道每日编号，发送重试沿用原编号。页面弹窗显示受理结果。

在「站点配置 → 企业简介 → 企业简介 · 介绍视频」可预览和替换视频、恢复默认、设置封面及停用播放器，保存后官网生效。视频支持 MP4，最多 20 MB。图片位与首页 Banner 在填写图片后可调整取景点，选择填满裁切或完整显示，原图保留在媒体库。二维码按完整图片展示。

## 配置智能伙伴

- 进入「智能伙伴知识库 → 上传资料」，上传 PDF、DOCX、TXT 或 Markdown，校对提取的正文后保存。单份最多 5 MB、60,000 字符，PDF 最多 120 页。扫描件需先做 OCR。系统保存来源文件名和提取后的文本，原文件在提取后不长期存放。已有知识继续保留。
- 点击「Agent 指令与约束」，可设置业务指令、回答风格、附加约束，或关闭行业常识回答。启用的资料会在提问时按相关度检索并提供给 DeepSeek，停用的资料不参与检索。上传不会训练模型，资料更新后可直接用于后续问答。
- 在服务器受保护的 `cms.env` 或本地 `.env` 配置 `CMS_DEEPSEEK_API_KEY` 后重启应用。默认模型为 `deepseek-flash`，可通过 `CMS_DEEPSEEK_MODEL` 切换到账号可用且支持 JSON 输出的 DeepSeek 模型。生产服务器需要能通过 HTTPS 访问 `api.deepseek.com`。
- 服务使用 SQLite 保存后台设置和资料，模型推理由 DeepSeek 完成。请求模型时会发送本轮问题、最多两轮上下文、管理员指令以及检索到的最多五段公开资料。聊天记录保留在页面内存中。仅录入可对外提供的资料，指令也请勿包含账号密码等信息。
- 默认全站每分钟最多调用 20 次、每天 300 次，另有来源频次和三路并发限制。可用 `CMS_DEEPSEEK_REQUESTS_PER_MINUTE` 和 `CMS_DEEPSEEK_REQUESTS_PER_DAY` 调整。计数在应用内存中，重启会重置。无密钥、停用模型、达到限额或调用异常时，官网回退到后台已录入的问答。

## 项目结构

| 路径 | 内容 |
| --- | --- |
| [`dist/`](dist/) | 门户页面、样式、前端交互与素材。新闻、招聘、地图和表单等功能使用同源 API。 |
| [`admin/`](admin/) | CMS 登录、列表、编辑器与实时预览。 |
| [`src/main/java/com/mingtian/cms/`](src/main/java/com/mingtian/cms/) | Spring Boot API、登录与权限、内容管理、上传和邮件队列。 |
| [`src/main/resources/db/`](src/main/resources/db/) | SQLite 建表、数据迁移及种子数据。 |
| [`scripts/`](scripts/) | 本地启动与联调脚本。 |
| [`docs/`](docs/) | 配置项与数据模型清单、运行与联调文档。 |

`dist/` 是门户前端源码目录。完整开发和联调使用 Java 服务。Node.js 仅用于可选的前端格式检查等开发工具。

## 测试

启动独立本地实例后，用 Python 3.9 或更新版本执行 API 回归脚本。脚本会提示输入管理员密码，并在结束后清理测试记录。测试实例请使用独立 SQLite 数据目录，邮件可留空或接入测试邮箱。

```bash
python3 scripts/smoke-test.py --base-url http://127.0.0.1:8765 --username admin
```

回归覆盖登录与权限、文章草稿和发布、招聘、首页图片和合作意向。可从后台编辑一篇文章，保存为草稿后检查官网可见性，再发布并查看结果。[API 与联调说明](docs/CMS运行与联调.md)

## 生产部署

使用 JDK 21 和 Maven 构建生产包。

```bash
mvn -B clean package
```

产物为 `target/mingtian-cms-1.0.0.jar`。当前生产部署采用 **Nginx HTTPS → Spring Boot 服务 → 持久化 SQLite** 的单实例架构。

- 使用 systemd 管理 Java 进程。应用在服务器本机监听，Nginx 转发官网、后台、API 和上传资源。
- 将 JAR、持久数据目录和服务环境文件分开管理。生产配置使用独立管理员密码，SMTP 专用密码写入受保护的环境文件。
- 如需通过 Nginx 上传 20 MB 的企业简介视频，站点的 `client_max_body_size` 可设为 `21m`。
- 当前服务器的自动部署由 systemd 定时检查 GitHub 的 `main`。发现新提交后，服务器拉取代码、构建 JAR、替换程序并重启服务。可用 `journalctl -u mingtian-deploy.service -n 30 --no-pager` 查看构建和部署结果。

[生产配置、数据备份与 SMTP 指南](docs/CMS运行与联调.md) · [静态页面配置项与数据模型清单](docs/静态页面可配置项与数据模型清单.md)
