export interface Migration {
  id: string
  sql: string
}

export const MIGRATIONS: Migration[] = [
  {
    id: '001_initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS themes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        config_json TEXT NOT NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS songs (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT DEFAULT '',
        ccli_number TEXT DEFAULT '',
        default_key TEXT DEFAULT '',
        bpm INTEGER,
        copyright TEXT DEFAULT '',
        notes TEXT DEFAULT '',
        default_theme_id TEXT REFERENCES themes(id) ON DELETE SET NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS song_sections (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        label TEXT NOT NULL,
        content TEXT NOT NULL,
        sort_order INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS song_arrangements (
        id TEXT PRIMARY KEY,
        song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        section_order_json TEXT NOT NULL
      );

      CREATE VIRTUAL TABLE IF NOT EXISTS songs_fts USING fts5(
        song_id UNINDEXED,
        title,
        author,
        lyrics
      );

      CREATE TABLE IF NOT EXISTS bible_translations (
        id TEXT PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        language TEXT NOT NULL DEFAULT 'en',
        license_info TEXT NOT NULL DEFAULT '',
        is_default INTEGER NOT NULL DEFAULT 0
      );

      CREATE TABLE IF NOT EXISTS bible_verses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        translation_id TEXT NOT NULL REFERENCES bible_translations(id) ON DELETE CASCADE,
        book TEXT NOT NULL,
        chapter INTEGER NOT NULL,
        verse INTEGER NOT NULL,
        text TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_bible_lookup
        ON bible_verses (translation_id, book, chapter, verse);

      CREATE VIRTUAL TABLE IF NOT EXISTS bible_verses_fts USING fts5(
        verse_id UNINDEXED,
        translation_id UNINDEXED,
        reference,
        text
      );

      CREATE TABLE IF NOT EXISTS media_assets (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL CHECK (type IN ('image', 'video')),
        name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        thumbnail_path TEXT,
        duration_sec REAL,
        width INTEGER,
        height INTEGER,
        file_size_bytes INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS decks (
        id TEXT PRIMARY KEY,
        source_type TEXT NOT NULL CHECK (source_type IN ('pdf', 'pptx')),
        name TEXT NOT NULL,
        slide_count INTEGER NOT NULL,
        slides_dir TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS schedules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        service_date TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS schedule_items (
        id TEXT PRIMARY KEY,
        schedule_id TEXT NOT NULL REFERENCES schedules(id) ON DELETE CASCADE,
        item_type TEXT NOT NULL CHECK (item_type IN ('song', 'scripture', 'media', 'deck', 'timer', 'heading')),
        ref_id TEXT,
        payload_json TEXT,
        title_override TEXT,
        theme_override_id TEXT REFERENCES themes(id) ON DELETE SET NULL,
        speaker_notes TEXT DEFAULT '',
        sort_order INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_schedule_items_order
        ON schedule_items (schedule_id, sort_order);

      CREATE TABLE IF NOT EXISTS remote_sessions (
        id TEXT PRIMARY KEY,
        device_label TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('operator', 'presenter')),
        token_hash TEXT NOT NULL UNIQUE,
        last_ip TEXT,
        last_seen_at INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        revoked_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS app_state_snapshots (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        live_state_json TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
    `
  },
  {
    id: '002_content_indexes',
    sql: `
      CREATE INDEX IF NOT EXISTS idx_song_sections_song
        ON song_sections (song_id, sort_order);

      CREATE INDEX IF NOT EXISTS idx_song_arrangements_song
        ON song_arrangements (song_id);
    `
  }
]
