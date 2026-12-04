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
