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

INSERT OR IGNORE INTO jobs(id, title, department_name, location, employment_type, salary, responsibilities,
                          requirements, cover_image, status, published_at, sort_order)
SELECT 'sample-position', '【示例】数字化运营', '数字化服务', '杭州', '全职', '面议',
       '<p>与鸣添共同推动蛋鸡产业数字化发展。</p>',
       '<p>期待有专业能力、创新精神与产业热情的你。</p>',
       '/assets/digital-applications/operation-desk.jpg', 'open', '2026-01-01', 10
WHERE NOT EXISTS (SELECT 1 FROM content_seed_versions WHERE version = 1);

INSERT OR IGNORE INTO content_seed_versions(version) VALUES (1);
