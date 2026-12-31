# 鸣添科技 CMS 运行与联调

## 项目结构

| 目录或文件 | 用途 |
| --- | --- |
| `dist/` | 原门户页面、CSS、脚本和素材。可配置项通过已有布局和新增的 DOM 挂钩渲染。 |
| `admin/` | 登录页、工作台、文章、栏目、招聘、媒体和咨询管理。 |
| `src/main/java/com/mingtian/cms/` | Java 21 / Spring Boot API、会话鉴权、业务校验和资源服务。 |
| `src/main/resources/db/` | SQLite 业务表和初始化数据。首启自动创建并导入。 |
| `scripts/start.sh` | 本地构建并启动。 |
| `scripts/smoke-test.py` | 端到端 API 验证。创建测试记录，并在结束时清理。 |
| `.env.example` | 本地配置示例。 |
| `pom.xml` | 将后端、门户和管理台打包成同一个可执行 JAR。 |

## 本地启动

需要 **JDK 21**、Bash、curl 和常用命令行工具。系统没有 Maven 时，启动脚本会从 Maven Central 下载并校验 Maven 3.9.11，也可用已安装的 Maven 3.9。首次构建需要 Maven Central HTTPS 访问。若网络要求出站代理，将代理填入 Maven `settings.xml`，或通过 `MAVEN_ARGS="-s /path/to/settings.xml"` 指定配置。确认 `JAVA_HOME` 与 `java`、`javac` 都指向 JDK 21。Windows 可在 WSL 中运行。

```bash
./scripts/start.sh
```

脚本首启复制 `.env.example` 到 `.env`。本地门户为 `http://127.0.0.1:8765/`，管理台为 `http://127.0.0.1:8765/admin/`，默认账号 `admin`，本地示例密码 `Mingtian-Local-2026!`。如果端口占用，在 `.env` 修改 `CMS_PORT` 后重启。SQLite 数据库默认保存在 `data/cms.sqlite3`；上传图片存于数据库并以 `/uploads/` URL 提供访问。

`CMS_ADMIN_PASSWORD` 用于创建初始管理员。针对已有数据库修改密码时，保留原用户名，临时设置 `CMS_RESET_ADMIN_PASSWORD=true` 并以新密码重启一次，随后移除该开关和初始化密码。数据库保留密码的 PBKDF2-HMAC-SHA256 盐和哈希。会话重启后失效。

## 官网访问路径

官网页面由 Spring Boot 提供无扩展名的网址，例如 `/solutions`、`/about`、`/news` 和 `/contact`。新闻详情使用 `/news/{slug}`，后台入口仍为 `/admin/`。旧的 `.html` 网址会永久跳转到相应的新地址，新闻详情保留分类和页码参数。

本地预览请启动 CMS 服务。生产 Nginx 应将这些页面路径转发给 Spring Boot，与官网其他请求使用同一反向代理。

## 接口约定

成功响应直接返回资源或集合。分页集合为 `{items,total,page,pageSize}`，错误为 `{code,message}`。公开内容发布日按上海日期计算，传参格式为 `YYYY-MM-DD`。管理接口使用会话 Cookie，写请求需携带 `X-CSRF-Token`。

| 接口 | 用途 |
| --- | --- |
| `GET /api/public/health`、`GET /api/public/site` | 检查服务和数据库，获取站点配置。 |
| `GET /api/public/categories`、`GET /api/public/news` | 新闻分类及已发布新闻列表。支持 `category`、`page`、`pageSize`。 |
| `GET /api/public/news/featured`、`/news/recommended`、`/news/{slug}`、`/news/{slug}/related` | 精选、首页推荐、详情和相关文章。均属于 `/api/public`。 |
| `GET /api/public/inquiries/settings`、`POST /api/public/inquiries` | 查询咨询开关及提交已同意隐私说明的合作意向。 |
| `POST /api/admin/login`、`GET /api/admin/session`、`POST /api/admin/logout` | 登录、恢复会话和退出。登录响应包含 `csrfToken`。 |
| `GET /api/admin/overview` | 工作台数据概览。 |
| `/api/admin/{articles,categories,site}` | 集合 GET/POST，项目 PUT/DELETE。按模块支持关键词、类型或状态筛选。 |
| `GET/POST /api/admin/media`、`DELETE /api/admin/media/{id}` | 分页素材列表、multipart `file` 上传、删除无引用素材。支持 JPEG/PNG/GIF/WebP，最多 1600 万像素。 |
| `GET /api/admin/inquiries`、`PUT/DELETE /api/admin/inquiries/{id}` | 查询合作意向、修改处理状态或删除。 |

文章状态为 `draft`、`published`、`offline`。岗位状态为 `draft`、`open`、`closed`，结束岗位从列表移除，原详情链接仍显示结束说明。资讯正文及岗位富文本支持经服务端净化的 HTML。站点配置沿用清单中的键与字段。新增 Banner 和导航可直接添加记录。新增一种静态页面挂钩时，需在页面上加对应的配置键。

## 招聘联系方式

进入「站点配置 → 加入我们」，分别编辑招聘二维码、邮箱和手机号。二维码可从媒体库选择或上传，官网按完整图片展示。邮箱和手机号会生成可点击的邮件与电话链接。只有已启用且内容有效的方式会显示。旧职位详情地址会跳转到招聘联系方式。

## 完整联调

1. 登录 **内容管理**，在 **文章管理** 新建文章，选择分类，填写文章标识、摘要、正文，并选择当天或更早的发布日期。保存为草稿，打开前台新闻页确认文章尚未列出，再发布并刷新前台。点击标题确认详情、正文和封面正确。下架后，从列表和详情撤下。
2. 在 **站点配置** 编辑已有首页 Banner 或内页图片位，上传图片或选择媒体库图片并保存。打开对应前台页面或刷新，确认图片立即更新。原素材可在图片位中保留或恢复。若有多个启用 Banner，按排序值切换。
3. 在 **站点配置 → 加入我们** 保存招聘联系方式。打开官网「加入我们」确认二维码可扫描、邮箱和电话可点击。停用一项后，确认该项隐藏。
4. 若 `CMS_INQUIRIES_ENABLED=true`，在「联系我们」填写表单并同意隐私说明。在后台 **合作咨询** 查看和处理该记录。本地测试使用示例信息。
5. 用 Python 3.9 或更新版本，在独立本地数据库运行回归脚本。脚本读取 `CMS_ADMIN_PASSWORD`，未设置时会提示在终端输入密码。

```bash
python3 scripts/smoke-test.py --base-url http://127.0.0.1:8765 --username admin
```

## 单机服务器部署

在 CI 或构建机用 JDK 21 执行 `mvn -B clean package`，将 `target/mingtian-cms-1.0.0.jar` 交给服务器上的 Java 21 运行时。服务器上建议由专用低权限用户运行应用，将 `CMS_DATA_DIR` 指向用户可写的持久目录，服务由 systemd 或已有进程管理器接管。通过同域 HTTPS 反向代理转发门户、管理台、API 和上传 URL；保持 `CMS_HOST=127.0.0.1`，启用 `CMS_SECURE_COOKIE=true`。反向代理为官网后台上传取消请求体大小上限，并在入口按访问者配置登录和咨询限流。如需应用使用客户端地址和原始 HTTPS 协议，仅在应用端口可由可信反向代理访问、且代理覆盖来自客户端的转发头时，配置 `SERVER_FORWARD_HEADERS_STRATEGY=framework`。

首启从服务器密钥管理或受保护的环境文件设置独立管理员密码，审核并下架示例新闻和示例岗位。咨询收集默认关闭。对外开启前，先确认联系方式、隐私说明和处理流程已由站点运营者审核。SQLite 与上传图片应通过 SQLite 在线备份工具或在停服时备份数据目录。当前部署按单应用实例设计。

## 企业简介视频

进入 **站点配置 → 企业简介 → 介绍视频 → 更换视频**，选择 MP4 后点击「上传并替换」。默认视频随程序部署，后台替换的视频存入持久数据库，支持进度条拖动。可以在该行的「编辑」设置封面和显示开关。建议导出为 H.264/AAC，并启用 Web 优化（Fast Start）。应用不再设置上传文件字节上限。生产 Nginx 在官网 HTTPS `server` 块内设置 `client_max_body_size 0;`，并检查转发后台 API 的 `location` 是否另有限额。运行 `sudo nginx -t && sudo systemctl reload nginx` 使配置生效。视频和图片写入 SQLite，实际可上传大小受服务器内存、磁盘及 SQLite 容量影响。

## 表单邮件

合作意向继续保存到 CMS。配置邮箱后，每次有效提交都会将对应表单内容寄到业务邮箱。邮件采用后台队列发送。暂时发送失败时会定时重试，访客页面显示受理编号。

提交成功后页面弹窗显示受理编号。发送邮件时，主题和回执共用同一个编号，例如 `Cooperation-20261209-001` 或 `Resume-20261209-001`。两个渠道分别以北京时间每日从 001 计数，编号随邮件入队写入数据库，重试沿用原编号。合作意向未配置邮箱时继续返回内部受理编号。地区选项随站点离线提供，来自 `@vant/area-data` 2.2.0，许可文件位于 `dist/assets/contact/`。

使用腾讯企业邮箱时，在受保护的服务器配置文件 `/etc/mingtian/cms.env` 中添加：

```ini
SPRING_MAIL_HOST=smtp.exmail.qq.com
SPRING_MAIL_PORT=465
SPRING_MAIL_USERNAME=zhihuipingtai@i-mingtian.com
SPRING_MAIL_PASSWORD=填写腾讯企业邮箱客户端专用密码
CMS_SMTP_AUTH=true
CMS_SMTP_SSL=true
CMS_MAIL_FROM=zhihuipingtai@i-mingtian.com
CMS_INQUIRY_MAIL_TO=zhihuipingtai@i-mingtian.com
```

在腾讯企业邮箱开启 SMTP/客户端访问并获取客户端专用密码，在服务器配置文件内设置该密码，保持文件权限为 600。使用 `systemctl restart mingtian` 重新读取配置。测试时提交一条合作意向，然后登录指定邮箱核对邮件。邮件发送重试可查看 `journalctl -u mingtian`。未配置发信时，合作意向仍能写入 CMS。合作意向表单由 `CMS_INQUIRIES_ENABLED` 单独控制。

## GitHub Actions 自动部署与手动部署

`main` 分支更新后，GitHub Actions 使用 JDK 21 执行 `mvn -B clean verify` 并保留构建产物。生产部署开启后，工作流通过 SSH 上传 JAR，替换线上 JAR、重启 systemd 服务并检查应用健康。服务重启或健康检查失败时，脚本恢复上一个 JAR 并再次重启。此回退只涉及 JAR，数据库和上传文件仍位于现有持久目录。

### 首次接入

1. 在 GitHub 仓库 **Settings → Environments** 创建 `production`，限制可部署分支为 `main`。
2. 添加下面的环境 Secrets 和 Variables。SSH 主机公钥须与服务器管理员确认。供 GitHub Actions 使用的部署用户须能写入 JAR 及其所在目录，并具备对指定 systemd 服务执行免密码 `sudo systemctl restart` 的权限。服务器需安装 Bash、flock 和 curl。工作流使用 SSH 默认端口 22，服务器需能从运行器访问。
3. 最后在 **Settings → Secrets and variables → Actions → Variables** 创建仓库级变量 `PRODUCTION_DEPLOY_ENABLED=true`。未启用时工作流只构建产物。
4. 在 **Actions → Deploy production website → Run workflow** 选择 `main`，运行一次并核对构建、重启和健康检查。随后检查生产首页及后台。

| 配置类型 | 名称 | 内容 |
| --- | --- | --- |
| Secret | `PRODUCTION_SSH_TARGET` | 部署账号与服务器，例如 `deploy@server.example.com` |
| Secret | `PRODUCTION_SSH_KEY` | 专用部署 SSH 私钥 |
| Secret | `PRODUCTION_KNOWN_HOSTS` | 经核验的服务器 SSH known_hosts 记录 |
| Variable | `PRODUCTION_JAR_PATH` | 现有 systemd 服务所用的 JAR 绝对路径 |
| Variable | `PRODUCTION_SYSTEMD_UNIT` | 现有服务名称，例如 `mingtian.service` |
| Variable | `PRODUCTION_HEALTH_URL` | 服务器本机应用健康地址，例如 `http://127.0.0.1:8765/api/public/health` |

### 手动部署

可以通过 Actions 的 **Run workflow** 手动部署当前 `main`。需要在生产服务器直接部署时，保留原有 JAR 手动部署方式。也可以先将新的 JAR 上传到不同位置，在服务器上运行同一个脚本来获得健康检查和 JAR 回退。

```bash
bash scripts/deploy-production.sh /tmp/new.jar /实际目录/mingtian-cms-1.0.0.jar mingtian.service http://127.0.0.1:8765/api/public/health
```
