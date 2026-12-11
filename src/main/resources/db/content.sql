CREATE TABLE IF NOT EXISTS categories (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS articles (
    id TEXT PRIMARY KEY NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    category_id TEXT NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
    tags TEXT NOT NULL DEFAULT '[]',
    cover_image TEXT NOT NULL DEFAULT '',
    cover_alt TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'offline')),
    published_at TEXT NOT NULL DEFAULT '',
    is_featured INTEGER NOT NULL DEFAULT 0 CHECK (is_featured IN (0, 1)),
    is_recommended INTEGER NOT NULL DEFAULT 0 CHECK (is_recommended IN (0, 1)),
    is_pinned INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1))
);

CREATE INDEX IF NOT EXISTS article_publication_idx
    ON articles(status, published_at, is_pinned);
CREATE INDEX IF NOT EXISTS article_category_idx ON articles(category_id);

CREATE TABLE IF NOT EXISTS jobs (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    department_name TEXT NOT NULL DEFAULT '',
    location TEXT NOT NULL DEFAULT '',
    employment_type TEXT NOT NULL DEFAULT '',
    education TEXT NOT NULL DEFAULT '',
    experience TEXT NOT NULL DEFAULT '',
    salary TEXT NOT NULL DEFAULT '',
    responsibilities TEXT NOT NULL DEFAULT '',
    requirements TEXT NOT NULL DEFAULT '',
    bonus TEXT NOT NULL DEFAULT '',
    benefits TEXT NOT NULL DEFAULT '',
    recruitment_email TEXT NOT NULL DEFAULT '',
    cover_image TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL CHECK (status IN ('draft', 'open', 'closed')),
    published_at TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS job_publication_idx ON jobs(status, published_at, sort_order);

CREATE TABLE IF NOT EXISTS content_seed_versions (
    version INTEGER PRIMARY KEY
);

INSERT OR IGNORE INTO categories(id, name, sort_order)
SELECT 'company', '企业动态', 10 WHERE NOT EXISTS (SELECT 1 FROM content_seed_versions WHERE version = 1);
INSERT OR IGNORE INTO categories(id, name, sort_order)
SELECT 'industry', '产业生态', 20 WHERE NOT EXISTS (SELECT 1 FROM content_seed_versions WHERE version = 1);

INSERT OR IGNORE INTO articles(id, slug, title, summary, content, category_id, tags, cover_image, cover_alt,
                              status, published_at, is_featured, is_recommended, is_pinned)
SELECT 'sample-about', 'mingtian-introduction', '【示例】关于鸣添科技',
       '鸣添科技成立于2026年，是一家专注于蛋鸡全产业链数字化赋能的科技型企业。',
       '<p>依托对蛋鸡产业的深入理解，鸣添持续推动养殖生产、蛋品品质、销售流通与生态供应链的数字化协同，助力产业参与者提升经营效率，共建可持续发展的产业生态。</p>',
       'company', '["企业简介","数字化"]', '/assets/generated/brand-building.webp', '鸣添科技企业形象',
       'published', '2026-01-01', 1, 1, 1
WHERE NOT EXISTS (SELECT 1 FROM content_seed_versions WHERE version = 1);

INSERT OR IGNORE INTO articles(id, slug, title, summary, content, category_id, tags, cover_image, cover_alt,
                              status, published_at, is_featured, is_recommended, is_pinned)
SELECT 'sample-industry', 'industry-collaboration', '【示例】蛋鸡产业生态',
       '推动蛋鸡产业上下游协同发展。',
       '<p>依托对蛋鸡产业的深入理解，鸣添持续推动养殖生产、蛋品品质、销售流通与生态供应链的数字化协同。</p>',
       'industry', '["产业生态"]', '/assets/ecosystem/ecosystem-hero.jpg', '蛋鸡产业生态',
       'published', '2026-01-01', 0, 1, 0
WHERE NOT EXISTS (SELECT 1 FROM content_seed_versions WHERE version = 1);

INSERT OR IGNORE INTO content_seed_versions(version) VALUES (1);

-- Publish the industry overview once per database so CMS edits and deletions survive restarts.
BEGIN;
INSERT OR IGNORE INTO categories(id, name, sort_order)
SELECT 'industry-insights', '行业观察', 30
WHERE NOT EXISTS (SELECT 1 FROM content_seed_versions WHERE version = 2);

INSERT OR IGNORE INTO articles(id, slug, title, summary, content, category_id, tags, cover_image, cover_alt,
                              status, published_at, is_featured, is_recommended, is_pinned)
SELECT 'industry-laying-hen-challenges', 'laying-hen-industry-challenges', '蛋鸡行业的四个经营难题',
       '从补栏决策、投入成本到蛋品溢价和金融授信，梳理蛋鸡养殖场面临的四个经营难题。',
       '<p>什么时候补栏、什么时候淘汰，直接影响一个养殖周期的收益。除了行情，养殖场还要面对采购成本、蛋品定价和资金周转。根据鸣添企业介绍材料，我们梳理了四个相互关联的经营难题。</p>
<figure><img src="/assets/news/modern-layer-house.webp" alt="明亮的现代蛋鸡舍内，白羽蛋鸡在不锈钢料槽旁采食"><figcaption>现代蛋鸡舍 · AI 场景示意</figcaption></figure>
<h2>养殖数据不足，补栏与淘汰难把握</h2>
<p>在缺少统一、实时的行业监测和预警时，养殖场容易跟随行情集中补栏。产能集中释放后，蛋价更容易波动。中小养殖场也缺少数据判断合适的淘汰时间，可能同时遭遇蛋价和淘鸡价格下跌。</p>
<blockquote><p>鸣添企业介绍材料记录，<strong>2025 年有 11 个月处于持续亏损状态</strong>，全年平均利润为 <strong>−0.03 元/斤</strong>。这是材料中的统计口径。</p></blockquote>
<h2>采购分散，养殖成本难降</h2>
<p>单个中小养殖场的采购量有限，购买饲料、鸡苗和动保用品时较难获得批量议价优势。生产现场如果主要依靠经验管理，饲料损耗、防疫和人工成本也更难及时发现和控制。介绍材料将综合成本差距估计为 15%–20%，实际差距会随场区和经营条件变化。</p>
<h2>品质与追溯缺少统一标准，优质蛋难以溢价</h2>
<p>缺少一致的检测、分级标准和养殖追溯记录，采购方就难以比较同一规格蛋品的品质。养殖场也很难为品质更好的产品提供定价依据，价格竞争更容易取代品质竞争。</p>
<h2>经营数据不透明，正规授信难获得</h2>
<p>金融机构需要核查存栏、养殖周期、料蛋比、经营流水和生物资产。生产记录、票据、货物流和资金流如果分散，机构就难以评估经营状况和还款能力。资金周转受限，也会影响设备升级和扩产安排。</p>
<p>把生产记录、采购、品质检测和销售结算接起来，有助于让养殖决策、蛋品定价和融资审核有据可查。<a href="/solutions.html">了解鸣添 4+1 核心服务</a>。</p>
<p><em>资料来源：《聚力新生 奔赴鸣添：一站式蛋鸡智养数字平台》2.0，第 7–10 页。</em></p>',
       'industry-insights', '["行业观察","蛋鸡养殖"]', '/assets/news/modern-layer-house.webp', '明亮的现代蛋鸡舍内，白羽蛋鸡在不锈钢料槽旁采食',
       'published', '2026-12-08', 0, 0, 0
WHERE NOT EXISTS (SELECT 1 FROM content_seed_versions WHERE version = 2);

INSERT OR IGNORE INTO content_seed_versions(version) VALUES (2);
COMMIT;

-- Keep the same public selection on upgrade when legacy data contains multiple flags.
BEGIN;
UPDATE articles SET is_featured = 0
 WHERE is_featured = 1 AND id <> (
    SELECT id FROM articles WHERE is_featured = 1
    ORDER BY (status = 'published' AND published_at <= date('now', '+8 hours')) DESC,
             is_pinned DESC, published_at DESC, id DESC
    LIMIT 1
 );
CREATE UNIQUE INDEX IF NOT EXISTS article_single_featured_idx ON articles(is_featured) WHERE is_featured = 1;
COMMIT;

CREATE TABLE IF NOT EXISTS wechat_news_imports (
    account_id TEXT NOT NULL,
    source_article_id TEXT NOT NULL,
    item_position INTEGER NOT NULL CHECK (item_position > 0),
    cms_article_id TEXT REFERENCES articles(id) ON DELETE SET NULL,
    source_time INTEGER NOT NULL,
    PRIMARY KEY (account_id, source_article_id, item_position)
);

CREATE INDEX IF NOT EXISTS wechat_news_import_expiry_idx
    ON wechat_news_imports(account_id, source_time);

CREATE TABLE IF NOT EXISTS wechat_news_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    automatic INTEGER NOT NULL DEFAULT 0 CHECK (automatic IN (0, 1)),
    interval_minutes INTEGER NOT NULL DEFAULT 10 CHECK (interval_minutes BETWEEN 1 AND 1440),
    lookback_days INTEGER NOT NULL DEFAULT 30 CHECK (lookback_days BETWEEN 1 AND 3650),
    purge_expired INTEGER NOT NULL DEFAULT 0 CHECK (purge_expired IN (0, 1)),
    auto_publish INTEGER NOT NULL DEFAULT 0 CHECK (auto_publish IN (0, 1)),
    category_id TEXT NOT NULL DEFAULT 'company'
);

INSERT OR IGNORE INTO wechat_news_settings(id) VALUES (1);

-- Store the recovery preference separately so deployed sync settings and history keep their existing schema.
CREATE TABLE IF NOT EXISTS wechat_news_recovery (
    id INTEGER PRIMARY KEY REFERENCES wechat_news_settings(id) ON DELETE CASCADE,
    restore_deleted INTEGER NOT NULL DEFAULT 0 CHECK (restore_deleted IN (0, 1))
);

INSERT OR IGNORE INTO wechat_news_recovery(id) VALUES (1);
