CREATE TABLE IF NOT EXISTS site_entries (
    id TEXT PRIMARY KEY NOT NULL,
    kind TEXT NOT NULL CHECK (kind IN ('banner', 'nav', 'image', 'text', 'contact', 'section')),
    entry_key TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    subtitle TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    image_alt TEXT NOT NULL DEFAULT '',
    href TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE (kind, entry_key)
);

CREATE INDEX IF NOT EXISTS site_entries_display_order
    ON site_entries (kind, sort_order, entry_key);

CREATE TABLE IF NOT EXISTS site_seed_versions (
    version INTEGER PRIMARY KEY
);

CREATE TABLE IF NOT EXISTS inquiries (
    id TEXT PRIMARY KEY NOT NULL,
    contact_name TEXT NOT NULL,
    contact_phone TEXT NOT NULL,
    province TEXT NOT NULL,
    city TEXT NOT NULL,
    district TEXT NOT NULL,
    cooperation_intent TEXT NOT NULL CHECK (cooperation_intent IN ('farm', 'purchase', 'channel', 'supplier', 'other')),
    company_name TEXT NOT NULL DEFAULT '',
    inquiry_message TEXT NOT NULL DEFAULT '',
    privacy_agree INTEGER NOT NULL CHECK (privacy_agree = 1),
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'read', 'handled')),
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS inquiries_created_at ON inquiries (created_at DESC);
CREATE INDEX IF NOT EXISTS inquiries_status_created_at ON inquiries (status, created_at DESC);

-- Refresh only values that still match the original service defaults.
BEGIN;
WITH revised(entry_key, old_title, new_title, old_text, new_text) AS (VALUES
    ('home-warehouse-copy', '智能数字蛋仓', '智能硬件服务', '数字仓储，强化品质管理', '智能蛋仓、AI 数蛋器、智慧养殖机器人'),
    ('home-warehouse', '首页 · 智能数字蛋仓', '首页 · 智能硬件服务', '', ''),
    ('home-farming-copy', 'AI 养殖大脑', '养殖大脑服务', '数据驱动，辅助养殖管理', '养殖问问、专家咨询与生产研判'),
    ('home-farming', '首页 · AI 养殖大脑', '首页 · 养殖大脑服务', '', ''),
    ('home-procurement-copy', '原料集采', '生态集采服务', '集中采购，优化供应成本', '饲料、鸡苗和动保用品规模化采购'),
    ('home-procurement', '首页 · 原料集采', '首页 · 生态集采服务', '', ''),
    ('home-distribution-copy', '渠道跑店', '销售兜底服务', '连接产销，拓展销售渠道', '智能仓收购与自有渠道销售'),
    ('home-distribution', '首页 · 渠道跑店', '首页 · 销售兜底服务', '', ''),
    ('home-finance-copy', '供应链金融赋能', '供应链金融服务', '产业协同，支持资金周转', '对接银行授信、保理与担保'),
    ('home-finance', '首页 · 供应链金融赋能', '首页 · 供应链金融服务', '', ''),
    ('home-services-copy', '首页数字服务文案', '首页数字服务文案', '按养殖场的实际需要，从采购、生产管理、仓储和销售等环节选择服务。', '围绕蛋鸡养殖场的生产、采购、销售和资金周转，提供智能硬件、养殖大脑、生态集采、销售兜底与供应链金融五项服务。')
)
UPDATE site_entries AS entry
   SET title = CASE WHEN entry.title = revised.old_title THEN revised.new_title ELSE entry.title END,
       text = CASE WHEN entry.text = revised.old_text THEN revised.new_text ELSE entry.text END
  FROM revised
 WHERE entry.entry_key = revised.entry_key
   AND entry.kind = CASE WHEN revised.entry_key LIKE '%-copy' THEN 'text' ELSE 'image' END
   AND NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 2);

UPDATE site_entries
   SET image_url = '/assets/services/core-service-ecosystem.webp',
       image_alt = CASE WHEN image_alt = '4+1 数字服务生态，鸣鸣与五项服务能力' THEN '4+1 核心服务示意图，包含智能硬件、养殖大脑、生态集采、销售兜底和供应链金融' ELSE image_alt END
 WHERE kind = 'image' AND entry_key = 'home-services'
   AND image_url = '/assets/services/service-ecosystem.png'
   AND NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 2);

INSERT OR IGNORE INTO site_seed_versions(version) VALUES (2);
COMMIT;

-- Refresh the previous default while retaining any custom homepage banners.
BEGIN;
UPDATE site_entries
   SET text = '以数字技术连接养殖、仓储与销售，让蛋鸡产业管理更智能、协同更高效'
 WHERE kind = 'banner' AND entry_key = 'home-hero'
   AND text IN ('把养殖记录、蛋品仓储和产销对接放在同一个平台。', '把养殖记录、蛋品仓储和产销对接放在同一个平台')
   AND NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 3);
INSERT OR IGNORE INTO site_seed_versions(version) VALUES (3);
COMMIT;

CREATE TABLE IF NOT EXISTS farms (
    id TEXT PRIMARY KEY NOT NULL,
    province_code TEXT NOT NULL,
    name TEXT NOT NULL,
    location TEXT NOT NULL,
    chicks INTEGER NOT NULL CHECK (chicks BETWEEN 0 AND 1000000000),
    daily_eggs INTEGER NOT NULL CHECK (daily_eggs BETWEEN 0 AND 1000000000)
);
CREATE INDEX IF NOT EXISTS farms_province ON farms (province_code, name, id);

CREATE TABLE IF NOT EXISTS about_video (
    slot TEXT PRIMARY KEY CHECK (slot = 'intro'),
    version TEXT NOT NULL,
    bytes BLOB NOT NULL CHECK (length(bytes) BETWEEN 1 AND 20971520)
);

BEGIN;
DELETE FROM site_entries
 WHERE kind = 'contact' AND entry_key IN ('app-ios', 'app-android')
   AND NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 4);
INSERT OR IGNORE INTO site_seed_versions(version) VALUES (4);
COMMIT;

-- Restore the two header download slots. Version 4 retired these rows on older deployments.
BEGIN;
INSERT OR IGNORE INTO site_entries(id,kind,entry_key,title,enabled,sort_order)
SELECT 'download-ios','contact','app-ios','iOS 版本',0,10
WHERE NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 5);
INSERT OR IGNORE INTO site_entries(id,kind,entry_key,title,enabled,sort_order)
SELECT 'download-android','contact','app-android','Android 版本',0,20
WHERE NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 5);
INSERT OR IGNORE INTO site_seed_versions(version) VALUES (5);
COMMIT;

CREATE TABLE IF NOT EXISTS companion_knowledge (
    id TEXT PRIMARY KEY NOT NULL,
    question TEXT NOT NULL,
    keywords TEXT NOT NULL DEFAULT '',
    answer TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    sort_order INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS companion_knowledge_display ON companion_knowledge(enabled, sort_order, id);

BEGIN;
INSERT OR IGNORE INTO companion_knowledge(id,question,keywords,answer,sort_order)
SELECT 'seed-services','鸣添有哪些服务？','服务,产品,解决方案,4+1','鸣添提供智能硬件、养殖大脑、生态集采、销售兜底与供应链金融五项核心服务。可在产品与解决方案页了解各项服务。',10
WHERE NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 6);
INSERT OR IGNORE INTO companion_knowledge(id,question,keywords,answer,sort_order)
SELECT 'seed-contact','怎么联系鸣添合作？','联系,合作,商务,采购,供应商','请在联系我们页面选择合作意向，填写联系人、地区和需求后提交。提交后可保留受理编号。',20
WHERE NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 6);
INSERT OR IGNORE INTO companion_knowledge(id,question,keywords,answer,sort_order)
SELECT 'seed-recruitment','如何联系鸣添招聘？','招聘,职位,求职,简历,应聘','请前往「加入我们」查看鸣添已公开的招聘联系方式。',30
WHERE NOT EXISTS (SELECT 1 FROM site_seed_versions WHERE version = 6);
INSERT OR IGNORE INTO site_seed_versions(version) VALUES (6);
COMMIT;

CREATE TABLE IF NOT EXISTS site_image_framing (
    entry_id TEXT PRIMARY KEY NOT NULL REFERENCES site_entries(id) ON DELETE CASCADE,
    fit TEXT NOT NULL CHECK (fit IN ('cover', 'contain')),
    position_x INTEGER NOT NULL CHECK (position_x BETWEEN 0 AND 100),
    position_y INTEGER NOT NULL CHECK (position_y BETWEEN 0 AND 100)
);

-- The existing introduction row controls the video and its poster.
INSERT OR IGNORE INTO site_entries(id, kind, entry_key, title)
VALUES ('about-intro-video', 'image', 'about-intro', '企业简介 · 介绍视频');

CREATE TABLE IF NOT EXISTS companion_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    enabled INTEGER NOT NULL CHECK (enabled IN (0, 1)),
    industry_enabled INTEGER NOT NULL CHECK (industry_enabled IN (0, 1)),
    instructions TEXT NOT NULL DEFAULT '',
    constraints_text TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO companion_settings(id, enabled, industry_enabled)
VALUES (1, 1, 1);

CREATE TABLE IF NOT EXISTS companion_knowledge_material (
    entry_id TEXT PRIMARY KEY REFERENCES companion_knowledge(id) ON DELETE CASCADE,
    file_name TEXT NOT NULL
);


-- The recruitment page now shows configurable contact methods. Keep existing public email and historical records.
INSERT OR IGNORE INTO site_entries(id, kind, entry_key, title)
VALUES ('recruitment-email', 'contact', 'recruitment-email', '招聘邮箱'),
       ('recruitment-phone', 'contact', 'recruitment-phone', '招聘手机号'),
       ('recruitment-qr', 'contact', 'recruitment-qr', '招聘二维码');

UPDATE companion_knowledge
SET question = '如何联系鸣添招聘？',
    answer = '请前往「加入我们」查看鸣添已公开的招聘联系方式。'
WHERE id = 'seed-recruitment' AND question = '如何查看招聘职位？'
  AND answer = '请在加入我们页面查看招聘中的岗位。打开职位详情，可以查看任职要求和当前投递方式。';

INSERT OR IGNORE INTO site_entries(id, kind, entry_key, title)
VALUES ('wechat-official-qr', 'contact', 'wechat-official-qr', '微信公众号二维码');

-- Preserve saved filing numbers and visibility on subsequent starts.
INSERT OR IGNORE INTO site_entries(id, kind, entry_key, title)
VALUES ('footer-icp', 'contact', 'footer-icp', 'ICP备案号'),
       ('footer-police', 'contact', 'footer-police', '公安联网备案号');

INSERT OR IGNORE INTO site_entries(id, kind, entry_key, title)
VALUES ('website-privacy', 'contact', 'website-privacy', '官网页脚隐私政策'),
       ('companion-privacy', 'contact', 'companion-privacy', '智能伙伴隐私政策');

INSERT OR IGNORE INTO site_entries(id, kind, entry_key, title, text)
VALUES ('footer-company', 'contact', 'footer-company', '公司名称', '鸣添（杭州）数字技术有限公司'),
       ('footer-address', 'contact', 'footer-address', '联系地址', '');

INSERT OR IGNORE INTO site_entries(id, kind, entry_key, title, href)
VALUES ('download-farmer', 'contact', 'app-farmer', '鸣添智养下载', 'https://i-mingtian.com/resource/pkg/farmer.html'),
       ('download-sale', 'contact', 'app-sale', '鸣添好蛋下载', 'https://i-mingtian.com/resource/pkg/sale.html');
