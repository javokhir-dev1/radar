-- RadarUZ — boshlang'ich sxema
-- PostGIS geography(4326) ishlatiladi: masofalar metrda, hisob-kitob sfera bo'yicha.

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ---------------------------------------------------------------- foydalanuvchilar
CREATE TABLE users (
    id             BIGSERIAL PRIMARY KEY,
    phone          TEXT UNIQUE NOT NULL,          -- E.164: +998901234567
    display_name   TEXT,
    lang           TEXT NOT NULL DEFAULT 'uz',    -- uz | ru
    reputation     REAL NOT NULL DEFAULT 1.0,     -- ovoz vazni, 0.0..5.0
    role           TEXT NOT NULL DEFAULT 'user',  -- user | moderator | admin
    is_banned      BOOLEAN NOT NULL DEFAULT false,
    banned_until   TIMESTAMPTZ,
    device_id      TEXT,
    push_token     TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen_at   TIMESTAMPTZ
);

CREATE TABLE otp_codes (
    phone       TEXT PRIMARY KEY,
    code_hash   TEXT NOT NULL,
    attempts    SMALLINT NOT NULL DEFAULT 0,
    expires_at  TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------- hududlar
-- 12 viloyat + Qoraqalpog'iston Respublikasi + Toshkent shahri
CREATE TABLE regions (
    code        TEXT PRIMARY KEY,               -- 'samarqand', 'toshkent-shahri'
    name_uz     TEXT NOT NULL,
    name_ru     TEXT NOT NULL,
    osm_id      BIGINT,
    geom        GEOGRAPHY(MULTIPOLYGON, 4326),  -- import:regions to'ldiradi
    bbox        GEOGRAPHY(POLYGON, 4326)        -- geom qurilmasa — zaxira variant
);
CREATE INDEX regions_geom_idx ON regions USING GIST (geom);

-- ---------------------------------------------------------------- kameralar
CREATE TABLE cameras (
    id               BIGSERIAL PRIMARY KEY,
    geom             GEOGRAPHY(POINT, 4326) NOT NULL,

    -- fixed        — statsionar tezlik kamerasi
    -- mobile       — patrul / ko'chma radar (vaqtinchalik)
    -- red_light    — svetofor nazorati
    -- avg_start    — o'rtacha tezlik zonasi boshi
    -- avg_end      — o'rtacha tezlik zonasi oxiri
    -- other        — boshqa (gabarit, og'irlik, yo'lak)
    type             TEXT NOT NULL DEFAULT 'fixed',

    maxspeed         SMALLINT,                   -- km/h, NULL = noma'lum
    direction        SMALLINT,                   -- 0..359 azimut; NULL = noma'lum
    direction_raw    TEXT,                       -- OSM'dagi asl qiymat ('forward', '270', 'both')
    direction_source TEXT,                       -- osm_degrees | osm_way_relative | user | matched
    bidirectional    BOOLEAN NOT NULL DEFAULT false,

    -- pending  — foydalanuvchi qo'shdi, tasdiq kutmoqda
    -- verified — tasdiqlangan, hammaga ko'rinadi
    -- rejected — rad etilgan
    -- expired  — muddati o'tgan (mobil radarlar)
    status           TEXT NOT NULL DEFAULT 'pending',
    confidence       REAL NOT NULL DEFAULT 0,    -- ovozlar yig'indisi (reputatsiya vaznli)

    source           TEXT NOT NULL DEFAULT 'user', -- osm | user | official
    osm_id           BIGINT,
    osm_type         TEXT,                       -- node | way | relation

    region_code      TEXT REFERENCES regions(code),
    road_ref         TEXT,                       -- '4P-1', 'M-39'
    name             TEXT,
    note             TEXT,

    expires_at       TIMESTAMPTZ,                -- mobil radarlar uchun
    created_by       BIGINT REFERENCES users(id) ON DELETE SET NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    deleted_at       TIMESTAMPTZ,

    CONSTRAINT cameras_type_chk   CHECK (type IN ('fixed','mobile','red_light','avg_start','avg_end','other')),
    CONSTRAINT cameras_status_chk CHECK (status IN ('pending','verified','rejected','expired')),
    CONSTRAINT cameras_dir_chk    CHECK (direction IS NULL OR (direction >= 0 AND direction <= 359))
);

CREATE UNIQUE INDEX cameras_osm_uniq ON cameras (osm_type, osm_id) WHERE osm_id IS NOT NULL;
CREATE INDEX cameras_geom_idx    ON cameras USING GIST (geom);
-- delta-sync uchun: mobil ilova faqat o'zgarganlarni so'raydi
CREATE INDEX cameras_updated_idx ON cameras (updated_at);
CREATE INDEX cameras_status_idx  ON cameras (status) WHERE deleted_at IS NULL;
CREATE INDEX cameras_expires_idx ON cameras (expires_at) WHERE expires_at IS NOT NULL;

-- ---------------------------------------------------------------- ovozlar
CREATE TABLE camera_votes (
    camera_id   BIGINT NOT NULL REFERENCES cameras(id) ON DELETE CASCADE,
    user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    vote        SMALLINT NOT NULL,              -- +1 tasdiq, -1 rad
    -- ovoz berilgan joy: anti-abuse — kamera yonidan o'tmagan odam ovoz bera olmaydi
    at_geom     GEOGRAPHY(POINT, 4326),
    at_speed    REAL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (camera_id, user_id),
    CONSTRAINT camera_votes_chk CHECK (vote IN (-1, 1))
);
CREATE INDEX camera_votes_user_idx ON camera_votes (user_id, created_at DESC);

-- ---------------------------------------------------------------- o'rtacha tezlik zonalari
CREATE TABLE avg_speed_zones (
    id           BIGSERIAL PRIMARY KEY,
    geom         GEOGRAPHY(LINESTRING, 4326) NOT NULL,
    maxspeed     SMALLINT,
    length_m     INTEGER,
    road_ref     TEXT,
    name         TEXT,
    osm_id       BIGINT,
    osm_type     TEXT DEFAULT 'relation',
    region_code  TEXT REFERENCES regions(code),
    status       TEXT NOT NULL DEFAULT 'verified',
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX avg_zones_osm_uniq ON avg_speed_zones (osm_type, osm_id) WHERE osm_id IS NOT NULL;
CREATE INDEX avg_zones_geom_idx ON avg_speed_zones USING GIST (geom);

-- ---------------------------------------------------------------- chat
CREATE TABLE chat_rooms (
    id           BIGSERIAL PRIMARY KEY,
    kind         TEXT NOT NULL,                 -- region | route
    slug         TEXT UNIQUE NOT NULL,          -- 'samarqand', 'toshkent-samarqand'
    title_uz     TEXT NOT NULL,
    title_ru     TEXT NOT NULL,
    region_code  TEXT REFERENCES regions(code), -- kind='region' uchun
    road_refs    TEXT[],                        -- kind='route' uchun: {'4P-1','M-39'}
    -- Avtomatik qo'shilish geometriyasi:
    --   region → viloyat poligoni,  route → trassa chizig'i (buffer bilan)
    geom         GEOGRAPHY,
    buffer_m     INTEGER NOT NULL DEFAULT 3000,
    sort_order   INTEGER NOT NULL DEFAULT 100,
    is_active    BOOLEAN NOT NULL DEFAULT true,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chat_rooms_kind_chk CHECK (kind IN ('region','route'))
);
CREATE INDEX chat_rooms_geom_idx ON chat_rooms USING GIST (geom);

CREATE TABLE chat_messages (
    id          BIGSERIAL PRIMARY KEY,
    room_id     BIGINT NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
    user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body        TEXT NOT NULL,
    -- ixtiyoriy geo-biriktirma: "shu yerda radar bor" turidagi xabarlar
    geom        GEOGRAPHY(POINT, 4326),
    reply_to    BIGINT REFERENCES chat_messages(id) ON DELETE SET NULL,
    is_hidden   BOOLEAN NOT NULL DEFAULT false,
    report_count SMALLINT NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chat_body_chk CHECK (char_length(body) BETWEEN 1 AND 2000)
);
CREATE INDEX chat_messages_room_idx ON chat_messages (room_id, id DESC);

CREATE TABLE chat_reports (
    message_id  BIGINT NOT NULL REFERENCES chat_messages(id) ON DELETE CASCADE,
    user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    reason      TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (message_id, user_id)
);

-- ---------------------------------------------------------------- updated_at avtomatik
CREATE OR REPLACE FUNCTION touch_updated_at() RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER cameras_touch  BEFORE UPDATE ON cameras
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER avg_zones_touch BEFORE UPDATE ON avg_speed_zones
    FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
