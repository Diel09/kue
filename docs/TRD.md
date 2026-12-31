# Technical Requirements Document (TRD): Church Screen Presentation & Remote Control System

**Document Status:** Approved v1.0  
**Related Document:** [PRD.md](./PRD.md)  
**Target Platform:** Windows-first Desktop Host (with macOS support) + Browser-based Tablet/iPad Remote (LAN)  
**Primary Connectivity:** Offline-first Local Area Network (LAN / Wi-Fi) + Dual HDMI Extended Displays  

---

## 1. Executive Technical Summary

**Church Screen** is architected as a single-repository **Electron** application (`electron-vite` + `pnpm`) written end-to-end in **TypeScript**. The Electron **Main Process** serves as the single source of truth for presentation state, database persistence (**SQLite** via `better-sqlite3`), HDMI window orchestration, document conversion, and an embedded **Fastify + native `ws`** server that exposes a touch-optimized **React 19** web remote to tablets and iPads over the local Wi-Fi network.

All real-time commands and events share a single **Zod**-validated contract in `src/shared`, guaranteeing strict type safety and runtime validation across IPC, WebSocket, and REST boundaries.

---

## 2. Locked Technical Stack

| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Desktop Runtime** | **Electron** (latest LTS) | Mature multi-display HDMI window APIs (`screen`), hardware-accelerated Chromium video decoding, single Node.js main process for server + SQLite + PowerPoint COM. |
| **Build & Tooling** | **`electron-vite` + `pnpm`** | Unified fast HMR builds for Main, Preload, Host Renderers, and Remote Web SPA within one repository. |
| **Frontend UI** | **React 19 + TypeScript + Tailwind CSS** | Shared component primitives across Host Console, HDMI Outputs, and Tablet Remote; high-contrast dark mode defaults. |
| **State Management** | **Zustand** | Lightweight deterministic stores hydrated from Main Process `LiveState` snapshots over IPC/WebSocket. |
| **Contracts & Validation** | **Zod** | Single source of truth for runtime validation and static TS types for WS messages, IPC payloads, themes, and `.cscreen` bundles. |
| **Embedded HTTP Server** | **Fastify** (`0.0.0.0:4820`, configurable) | Low overhead, fast static asset serving for the remote SPA, native support for `206 Partial Content` byte-range video streaming, and rate limiting. |
| **Real-Time Transport** | **Native `ws`** (`/ws`) | Minimal latency (`<100 ms`), zero abstraction bloat, deterministic custom heartbeat (`ping`/`pong`) and reconnect hydration. |
| **Database** | **SQLite** (`better-sqlite3`) | Synchronous, embedded, zero-config reliability with `WAL` journal mode and `FTS5` full-text search for songs and scriptures. |
| **PDF Rendering** | **`pdfjs-dist`** | Native offline PDF-to-image rasterization cached at target output resolution. |
| **PPTX Conversion** | **PowerPoint COM (Win) → LibreOffice headless fallback** | Preserves Windows font/layout fidelity when PowerPoint is installed; falls back cleanly to `soffice --headless --convert-to pdf` + PDF.js. |
| **Testing** | **Vitest** + **Playwright** | Fast unit/DB/protocol tests via Vitest; multi-context Host ↔ Tablet remote sync E2E tests via Playwright. |
| **Packaging** | **`electron-builder`** | Unsigned **NSIS `.exe`** installer (Windows) and **`.dmg`** (macOS) for v1. Code signing and auto-updater deferred to v2. |

---

## 3. System Architecture & Process Model

```mermaid
flowchart TB
    subgraph Main["Electron Main Process (Single Source of Truth)"]
        State["LiveStateStore (In-Memory + Auto-Snapshot)"]
        DB["SQLite (better-sqlite3, WAL + FTS5)"]
        FS["Media & Decks Store (userData/media, decks)"]
        HTTP["Fastify HTTP Server (:4820)"]
        WS["ws WebSocket Server (/ws)"]
        Disp["DisplayManager (HDMI Enum + Hot-Plug)"]
        Conv["DeckConverter (PDF.js + PPTX COM / LibreOffice)"]
        Bundle["BundleService (.cscreen ZIP Export/Import)"]
    end

    Console["Renderer: Operator Console"] <-->|Typed Electron IPC| Main
    Main -->|IPC Push| Aud["Renderer: Audience (HDMI 1)"]
    Main -->|IPC Push| Stg["Renderer: Stage Monitor (HDMI 2)"]

    HTTP -->|Static SPA + Range Media| TabOp["Tablet / iPad (/operator)"]
    HTTP -->|Static SPA + Range Media| TabPr["Tablet / iPad (/presenter, /stage)"]
    WS <-->|"Zod JSON Envelope (<100 ms)"| TabOp
    WS <-->|"Zod JSON Envelope (<100 ms)"| TabPr

    State --- DB
    HTTP --- FS
    Conv --- FS
    Bundle --- DB
    Bundle --- FS
```

### 3.1 Process Responsibilities
- **Main Process (`src/main`):**
  - Owns `LiveStateStore`, SQLite connection, Fastify HTTP server, `ws` server, `DisplayManager`, `MediaManager`, `DeckConverter`, `BundleService`, and `RecoveryService`.
  - Runs the authoritative command dispatcher: every mutation—whether from the Host Console (IPC) or a paired tablet (WebSocket)—passes through the same reducer and permission/lock guard before broadcasting to all listeners.
- **Preload Script (`src/preload`):**
  - Runs with `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.
  - Exposes a minimal, strongly typed `window.churchScreen` API via `contextBridge.exposeInMainWorld`.
- **Host Renderers (`src/renderer`):**
  - `console`: Operator control window on the primary laptop screen.
  - `audience`: Frameless, fullscreen, always-on-top, hidden-cursor window bound to HDMI Display 1.
  - `stage`: Frameless, fullscreen, always-on-top, hidden-cursor window bound to HDMI Display 2.
- **Remote Web App (`src/remote`):**
  - Built as a standalone static SPA served by Fastify over the LAN.
  - Client routes: `/pair`, `/operator`, `/presenter`, `/stage`.
  - Implements PWA manifest metadata and `navigator.wakeLock` to prevent tablet screens from dimming during worship.

---

## 4. Repository & Directory Layout

```text
church_screen/
├── src/
│   ├── main/
│   │   ├── index.ts                # App lifecycle, single-instance lock, crash recovery boot
│   │   ├── state/                  # LiveStateStore, command dispatcher, RBAC & Operator Lock middleware
│   │   ├── db/                     # SQLite init, migrations, FTS5 queries, Bible seed loader, repositories
│   │   ├── server/                 # Fastify app, REST routes, byte-range media streaming, ws gateway, PIN auth
│   │   ├── services/               # DisplayManager, MediaManager, DeckConverter, BundleService, TimerService
│   │   └── ipc/                    # Typed ipcMain.handle wrappers & window broadcast helpers
│   ├── preload/
│   │   └── index.ts                # contextBridge typed API (window.churchScreen)
│   ├── renderer/
│   │   ├── console/                # Operator UI (Schedule, Library, Preview/Live, Controls, Settings)
│   │   ├── audience/               # Audience HDMI 1 output renderer (transitions, layers, themes)
│   │   ├── stage/                  # Stage/Confidence HDMI 2 output renderer
│   │   └── components/             # Shared slide canvas, transition wrapper, video layer
│   ├── remote/
│   │   ├── pages/                  # PairPage, OperatorPage, PresenterPage, StagePage
│   │   ├── hooks/                  # useRemoteSocket (heartbeat, backoff, hydration), useWakeLock
│   │   └── store/                  # Zustand remote state slice
│   └── shared/
│       ├── schemas/                # Zod schemas (LiveState, Theme, Song, Bible, Schedule, WS messages)
│       ├── parsers/                # Bible reference parser, ChordPro parser, OpenLyrics XML parser, slide splitter
│       └── state/                  # Pure LiveState reducer & RBAC permission matrix
├── resources/
│   ├── bibles/                     # Bundled public-domain XML/JSON (KJV, WEB, ASV)
│   ├── fonts/                      # Bundled open-source presentation fonts
│   └── defaults/                   # Default logo & fallback theme assets
├── tests/
│   ├── unit/                       # Vitest: reducer, RBAC, parsers, SQLite migrations & FTS5, protocol
│   └── e2e/                        # Playwright: console ↔ audience ↔ remote sync, reconnect, lock
├── electron.vite.config.ts
├── electron-builder.yml
├── playwright.config.ts
├── vitest.config.ts
├── docs/
│   ├── PRD.md
│   └── TRD.md
├── package.json
```

---

## 5. Real-Time State Machine & WebSocket Protocol

### 5.1 Authoritative `LiveState` Shape

```ts
export interface LiveState {
  version: number;                       // Strictly monotonic integer incremented on every mutation
  updatedAt: number;                     // Unix epoch ms
  operatorLock: boolean;                 // Host-only toggle blocking all remote mutations
  activeScheduleId: string | null;

  preview: {
    itemId: string | null;               // Schedule item ID or ad-hoc reference
    itemType: ContentItemType | null;
    slideIndex: number;
    slides: RenderedSlide[];
    title: string;
  };

  live: {
    itemId: string | null;
    itemType: ContentItemType | null;
    slideIndex: number;
    slides: RenderedSlide[];
    title: string;
    speakerNotes: string;
    activeThemeId: string;
    backgroundMediaId: string | null;    // Looping motion background or static image
    transition: { type: 'cut' | 'fade'; durationMs: number };
  };

  safety: {
    clearText: boolean;
    blackout: boolean;
    logo: boolean;
    freeze: boolean;
  };

  media: {
    activeAssetId: string | null;        // Foreground video only (mutually exclusive with bg video)
    status: 'idle' | 'playing' | 'paused';
    positionSec: number;
    durationSec: number;
    volume: number;                      // 0.0 - 1.0
    muted: boolean;
    onEnd: 'stop' | 'blackout' | 'next';
  };

  timer: {
    mode: 'none' | 'duration' | 'wall_clock';
    label: string;
    targetTimestamp: number | null;      // Epoch ms when timer hits 00:00
    remainingSec: number;
    running: boolean;
    showOnAudience: boolean;
    showOnStage: boolean;
  };

  alerts: {
    audience: { text: string; position: 'top' | 'bottom'; expiresAt: number | null } | null;
    stage: { text: string; expiresAt: number | null } | null;
  };
}
```

### 5.2 WebSocket Envelope (`ws://HOST:4820/ws`)

Every message sent or received is a JSON object validated by Zod:

```ts
// Client -> Server
export interface WsCommandEnvelope {
  id: string;                            // Client UUID for ack/error correlation
  type: WsCommandType;
  payload: Record<string, unknown>;
  timestamp: number;
}

// Server -> Client
export interface WsEventEnvelope {
  type: 'state.snapshot' | 'state.patch' | 'command.ack' | 'command.error' | 'auth.revoked' | 'devices.updated' | 'pong';
  version?: number;
  refId?: string;                        // Correlates to client command id
  payload: unknown;
  timestamp: number;
}
```

### 5.3 Heartbeat & Reconnection Policy
- Server sends/expects heartbeat every **5 seconds**; connections silent for **15 seconds** are closed and marked offline.
- Remote clients reconnect with exponential backoff (`250 ms` → `500 ms` → `1 s` → `2 s` → `5 s` cap) and immediately send `auth.resume` with their stored session token.
- Upon valid `auth.resume`, server emits a full `state.snapshot` so the tablet never drifts out of sync.

### 5.4 Command Catalog & RBAC Permission Matrix

| Command Type | Payload Summary | Host IPC | Remote `operator` | Remote `presenter` | Blocked by `operatorLock` |
| :--- | :--- | :---: | :---: | :---: | :---: |
| `live.next` / `live.prev` | `{}` | Yes | Yes | **Yes** | Yes (remote) |
| `live.gotoSlide` | `{ index: number }` | Yes | Yes | **Yes** (active item only) | Yes (remote) |
| `preview.load` | `{ scheduleItemId \| adhocRef }` | Yes | Yes | No | Yes (remote) |
| `live.push` | `{}` or `{ slideIndex }` | Yes | Yes | No | Yes (remote) |
| `live.setSafety` | `{ clearText?, blackout?, logo?, freeze? }` | Yes | Yes | No | Yes (remote) |
| `media.control` | `{ action: 'play'\|'pause'\|'seek'\|'volume'\|'mute', value? }` | Yes | Yes | No | Yes (remote) |
| `timer.control` | `{ action: 'start'\|'pause'\|'reset'\|'configure', ... }` | Yes | Yes | No | Yes (remote) |
| `alert.audience` | `{ text, position, durationSec? }` | Yes | Yes | No | Yes (remote) |
| `alert.stage` | `{ text, durationSec? }` | Yes | Yes | No | Yes (remote) |
| `alert.clear` | `{ target: 'audience'\|'stage'\|'all' }` | Yes | Yes | No | Yes (remote) |
| `schedule.reorder` | `{ scheduleId, orderedItemIds: string[] }` | Yes | Yes | No | Yes (remote) |
| `schedule.addItem` | `{ scheduleId, itemType, refId, insertIndex? }` | Yes | Yes | No | Yes (remote) |
| `schedule.removeItem` | `{ scheduleId, itemId }` | Yes | Yes | No | Yes (remote) |
| `host.setOperatorLock` | `{ locked: boolean }` | **Yes** | No | No | N/A |
| `host.revokeDevice` | `{ deviceId: string }` | **Yes** | No | No | N/A |
| `host.regeneratePins` | `{ role?: 'operator'\|'presenter' }` | **Yes** | No | No | N/A |
| `host.setDisplays` | `{ audienceDisplayId, stageDisplayId }` | **Yes** | No | No | N/A |

**Error Codes Returned in `command.error`:**
- `UNAUTHORIZED` — Missing or invalid session token.
- `FORBIDDEN_ROLE` — Caller role lacks permission for the requested command.
- `OPERATOR_LOCKED` — Host has enabled Operator Lock; message: `"Locked by Main Operator"`.
- `VALIDATION_ERROR` — Payload failed Zod schema validation.
- `NOT_FOUND` — Referenced schedule item, song, or media asset does not exist.

---

## 6. Embedded HTTP REST API (Fastify `:4820`)

All `/api/*` endpoints except `/api/pair` and `/api/health` require `Authorization: Bearer <sessionToken>`.

| Method & Path | Auth | Description |
| :--- | :--- | :--- |
| `GET /api/health` | None | Returns `{ status: 'ok', version, appName }` for LAN diagnostics. |
| `POST /api/pair` | PIN | Body: `{ pin, deviceLabel }`. Rate-limited (5 req / 30 s per IP). Returns `{ token, deviceId, role }`. |
| `GET /api/state` | Bearer | Full `LiveState` snapshot + active schedule summary for hydration. |
| `GET /api/songs?q=` | Operator | Fuzzy/FTS5 song search (limit 50). |
| `GET /api/bible/lookup?ref=&tr=` | Operator | Parses references like `jn 3:16-18` and returns formatted verses. |
| `GET /api/bible/search?q=&tr=` | Operator | FTS5 full-text scripture search (limit 50). |
| `GET /api/media/:id` | Bearer | Streams image/video with HTTP **`206 Partial Content`** byte-range support; strict resolved-path check inside `userData/media`. |
| `GET /api/media/:id/thumb` | Bearer | Returns lightweight cached thumbnail (JPEG/WebP). |
| `GET /api/decks/:id/slides/:index` | Bearer | Returns cached rendered slide PNG/WebP for PDF/PPTX decks. |
| `GET /`, `/pair`, `/operator`, `/presenter`, `/stage` | None | Serves built `src/remote` SPA with fallback to `index.html`. |

---

## 7. SQLite Database Schema

Database file location: `<appData>/church_screen/church_screen.db`.  
On connection initialization, enforce:
```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
PRAGMA synchronous = NORMAL;
PRAGMA temp_store = MEMORY;
```

### 7.1 Core Tables

```sql
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS themes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  config_json TEXT NOT NULL,               -- fonts, sizes, margins, shadow/stroke, bg ref, footer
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
  label TEXT NOT NULL,                     -- Verse 1, Chorus, Bridge, etc.
  content TEXT NOT NULL,                   -- Raw lyrics (may include ChordPro [G] markers)
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS song_arrangements (
  id TEXT PRIMARY KEY,
  song_id TEXT NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  section_order_json TEXT NOT NULL         -- JSON array of song_sections.id
);

CREATE VIRTUAL TABLE IF NOT EXISTS songs_fts USING fts5(
  song_id UNINDEXED,
  title,
  author,
  lyrics
);

CREATE TABLE IF NOT EXISTS bible_translations (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,               -- KJV, WEB, ASV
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
  file_path TEXT NOT NULL,                 -- Relative to userData/media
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
  slides_dir TEXT NOT NULL,                -- Relative to userData/decks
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
  payload_json TEXT,                       -- e.g., scripture range, timer duration, arrangementId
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
  token_hash TEXT NOT NULL UNIQUE,         -- SHA-256 hex digest of raw token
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
```

---

## 8. Typed Electron IPC Surface (`window.churchScreen`)

```ts
export interface ChurchScreenBridge {
  state: {
    getSnapshot(): Promise<LiveState>;
    dispatch(command: HostOrClientCommand): Promise<CommandResult>;
    onUpdate(listener: (state: LiveState) => void): () => void;
  };
  displays: {
    list(): Promise<DisplayInfo[]>;
    assign(config: { audienceDisplayId: number | null; stageDisplayId: number | null }): Promise<void>;
    openTestWindow(target: 'audience' | 'stage'): Promise<void>;
    onChange(listener: (displays: DisplayInfo[]) => void): () => void;
  };
  remote: {
    getServerInfo(): Promise<{ urls: string[]; port: number; operatorPin: string; presenterPin: string; qrDataUrl: string }>;
    regeneratePins(role?: 'operator' | 'presenter'): Promise<{ operatorPin: string; presenterPin: string }>;
    listDevices(): Promise<ConnectedDevice[]>;
    revokeDevice(deviceId: string): Promise<void>;
    onDevicesChange(listener: (devices: ConnectedDevice[]) => void): () => void;
  };
  library: {
    importSongFile(): Promise<ImportResult>;
    importMediaFile(): Promise<MediaAsset[]>;
    importDeckFile(): Promise<DeckImportResult>;
    exportBundle(scheduleId: string): Promise<string>;
    importBundle(): Promise<BundleImportResult>;
  };
}
```

---

## 9. Display Management, Hot-Plug & Crash Recovery

1. **Display Enumeration:** `DisplayManager` wraps `electron.screen.getAllDisplays()` and persists selected `audienceDisplayId` / `stageDisplayId` in `settings`.
2. **Window Creation:** Output windows are created with `frame: false`, `fullscreen: true`, `alwaysOnTop: true` (`'screen-saver'` level on macOS), `backgroundColor: '#000000'`, and cursor hidden via injected CSS (`cursor: none`).
3. **Hot-Plug Events:** Subscribe to `display-added`, `display-removed`, and `display-metrics-changed` with a **250 ms debounce**.
   - On `display-removed`: safely hide/close the orphaned output window **without modifying `LiveState`**.
   - On `display-added`: match the persisted display ID (or fallback to first unassigned non-primary display), recreate/re-position the window, and hydrate it immediately from `LiveStateStore`.
4. **Single-Layer Video Guard:** Starting a foreground sermon/announcement video automatically pauses/unloads any active looping motion background video layer so modest 8 GB integrated GPUs never decode two simultaneous 1080p/4K video streams.
5. **Crash Recovery:** Enforce `app.requestSingleInstanceLock()`. Persist `LiveState` into `app_state_snapshots` (debounced 200 ms) on every mutation. On restart, if a previous session exited uncleanly, offer a one-click banner (or automatic restore setting) to resume the exact schedule, item, slide index, and safety state.

---

## 10. Document Conversion & Bundle Pipeline

- **PDF Import (`pdfjs-dist`):** Render each page offscreen onto a canvas scaled to fit `1920x1080` (configurable up to `3840x2160`), save as PNG/WebP under `userData/decks/<deckId>/slide-001.webp`, and record metadata in `decks`.
- **PPTX Import:**
  1. On **Windows**, check availability of `PowerPoint.Application` via a minimal PowerShell COM helper script. If present, export slides directly to PNG via `Presentation.SaveAs(..., ppSaveAsPNG)`.
  2. Otherwise, check for **LibreOffice** (`soffice` binary). If present, run `soffice --headless --convert-to pdf --outdir <temp> <file>` and pass the generated PDF through the PDF.js pipeline.
  3. If neither is available, return `{ code: 'PPTX_CONVERTER_MISSING', message: 'Install LibreOffice or Microsoft PowerPoint to import .pptx files, or export your slides as PDF.' }`.
- **Portable Service Bundle (`.cscreen`):** Standard `.zip` archive containing:
  - `manifest.json` (schema version, schedule metadata, referenced SHA-256 checksums)
  - `schedule.json` (ordered items + speaker notes + themes)
  - `songs.json` (referenced songs, sections, arrangements)
  - `media/` and `decks/` assets deduplicated by content hash.

---

## 11. Security Model (Local LAN)

- **PIN Auth:** Independent random 4–6 digit PINs for `operator` and `presenter`. Stored hashed (`crypto.scryptSync` + per-PIN salt) and compared using `crypto.timingSafeEqual`. Host Console displays the current plaintext PIN in memory inside the Pairing Modal.
- **Session Tokens:** 256-bit cryptographically random tokens (`crypto.randomBytes(32).toString('base64url')`). Only SHA-256 digests are persisted in `remote_sessions`.
- **Revocation:** Calling `host.revokeDevice` sets `revoked_at` in SQLite, terminates the active WebSocket immediately with `auth.revoked`, and rejects any subsequent REST calls.
- **Path Traversal Guard:** All file-serving routes resolve `path.resolve(baseDir, relativePath)` and assert `resolved.startsWith(baseDir + path.sep)`.
- **Network Scope:** Default Fastify binding on `0.0.0.0:4820` with an optional interface picker in **Settings → Network** so operators can pin the server strictly to the church Wi-Fi LAN interface. First-launch helper instructs operators to allow port `4820` on **Private Networks** only in Windows Defender Firewall.
- **Renderer Hardening:** Strict Content Security Policy (`default-src 'self'; img-src 'self' data: http://127.0.0.1:*; media-src 'self' http://127.0.0.1:*;`).

---

## 12. Phased Development Roadmap

| Phase | Name | Key Tasks & Deliverables | Exit Gate / Acceptance Criteria |
| :--- | :--- | :--- | :--- |
| **Phase 0** | **Scaffold & Contracts** | Initialize `electron-vite` + `pnpm` + TS strict + Tailwind + Zustand; configure Vitest & Playwright; author `src/shared` Zod schemas, `LiveState` reducer, and RBAC matrix; set up SQLite WAL migrations & `app_state_snapshots`. | `pnpm typecheck`, `pnpm test`, and blank Electron shell launch cleanly. |
| **Phase 1** | **Dual-HDMI Core & Live Engine** | Build `DisplayManager` (enumeration, assign, hot-plug recovery, windowed prep mode); build `console`, `audience`, and `stage` windows; **Preview + Live** workflow; safety toggles (**Clear / Black / Logo / Freeze**); **Cut / Fade** transitions; keyboard shortcuts; **Themes** editor; **Service Schedule** CRUD. | Dual HDMI outputs stay synchronized; unplug/replug restores windows with live state intact; Vitest reducer tests pass. |
| **Phase 2** | **Songs & Bible Content Engines** | Song CRUD, sections, custom arrangements, auto-split slides, FTS5 search; `.txt`, **ChordPro** (chord stripping on Audience / optional chords on Stage), and **OpenLyrics XML** importers; Bible XML/JSON loader (bundle **KJV, WEB, ASV**), reference parser (`jn 3:16-18`), FTS5 search, translation switcher. | Search returns `<50 ms` on 5,000+ songs and full Bible; ChordPro and OpenLyrics parser unit tests pass. |
| **Phase 3** | **Media, Timers & Alerts** | Local media store + thumbnail generation; looping motion backgrounds; foreground video player with synced transport controls (**Play/Pause/Scrub/Mute/Volume**); single-layer video guard; Countdown Timers (duration & wall-clock); Audience Alert banner & Stage-Only Messages. | Smooth 1080p60 playback on 8 GB integrated GPU; foreground video cleanly pauses background video loop. |
| **Phase 4** | **LAN Server & Tablet/iPad Remote** | Embedded Fastify server + `ws` gateway; byte-range media streaming; `/api/pair` rate-limiting & QR/PIN modal; Connected Devices panel + Revoke; `src/remote` SPA (`/pair`, `/operator`, `/presenter`, `/stage`); wake-lock; **Operator Lock**; exponential-backoff reconnect & state hydration. | QR pairing `<30s`; tablet tap → HDMI `<100 ms`; Presenter role blocked from Blackout/Clear; Operator Lock blocks 100% of remote mutations. |
| **Phase 5** | **PDF/PPTX, Bundles & Packaging** | `pdfjs-dist` importer; PPTX converter (Windows PowerPoint COM + LibreOffice headless fallback); `.cscreen` portable ZIP export/import; crash-recovery prompt; 2-hour 1080p60 soak test; `electron-builder` NSIS `.exe` + macOS `.dmg` builds. | All unit + Playwright E2E suites pass; offline installer runs cleanly on a fresh Windows machine. |

---

## 13. Verification & Testing Strategy

### 13.1 Automated Testing
- **Unit & Integration (`pnpm test` — Vitest):**
  - `LiveState` reducer transitions & monotonic `version` increment.
  - RBAC permission matrix & `operatorLock` enforcement.
  - Bible reference parser edge cases (`jn 3:16`, `1 cor 13:4-7`, `ps 23`, invalid inputs).
  - ChordPro chord-stripping vs. stage-chord retention; OpenLyrics XML import.
  - SQLite migrations, cascade deletes, and FTS5 ranking/latency (`<50 ms`).
  - Zod WS envelope validation & error code formatting.
- **End-to-End (`pnpm test:e2e` — Playwright):**
  - Console loads a schedule → pushes Live → Audience & Stage render expected text.
  - Simulated `/operator` tablet pairs via PIN, triggers slide next, toggles Clear/Blackout, confirms Audience updates.
  - Simulated `/presenter` tablet advances slides, is rejected on Blackout (`FORBIDDEN_ROLE`).
  - Host toggles **Operator Lock** → remote commands return `OPERATOR_LOCKED` while read-only view stays updated.
  - Simulated WebSocket drop → auto-reconnect resumes exact `LiveState`.

### 13.2 Manual Hardware QA (Pre-Release Gate)
1. **Dual-HDMI Hot-Plug Test:** Unplug Audience HDMI during active song; reconnect; verify automatic restoration within 2 seconds without losing active slide.
2. **Real Device Pairing Test:** Pair iPad Safari and Android Chrome over 5 GHz local Wi-Fi (with internet cable unplugged from router); verify wake-lock keeps screen awake and `<100 ms` visual response.
3. **2-Hour Soak Test:** Run full simulated service (songs, scriptures, looping motion background, sermon video, PDF/PPTX deck, alerts, countdown timer) at 1080p60 on an 8 GB RAM integrated-GPU laptop. Confirm zero crashes and no sustained memory growth.

---

## 14. PRD Traceability Matrix

| PRD Requirement | TRD Section | Delivery Phase |
| :--- | :--- | :--- |
| **OUT-1..5** (Audience, Stage, `/stage`, Safety Toggles, Transitions) | §3, §5.1, §9 | Phase 1 (Core), Phase 4 (`/stage`) |
| **SYNC-1..4** (Preview/Live, `<100 ms` WS, Operator Lock, Reconnect) | §5.1–§5.4 | Phase 1 (Engine), Phase 4 (LAN WS) |
| **REM-1..5** (QR/PIN, Operator/Presenter Roles, Devices Panel, PWA) | §3, §5.4, §6, §11 | Phase 4 |
| **Songs & Lyrics** (Arrangements, `.txt`, ChordPro, OpenLyrics) | §7.1 (`songs*`), §13.1 | Phase 2 |
| **Bible Scriptures** (KJV/WEB/ASV XML/JSON, lookup, FTS5) | §7.1 (`bible*`), §13.1 | Phase 2 |
| **Images, Videos & Motion Backgrounds** (Range streaming, single-layer guard) | §6, §7.1 (`media_assets`), §9 | Phase 3 |
| **Service Schedule & `.cscreen` Bundles** | §7.1 (`schedules*`), §10 | Phase 1 (CRUD), Phase 5 (Bundle) |
| **Countdown Timers & Audience/Stage Alerts** | §5.1, §5.4 | Phase 3 |
| **PDF / PPTX Slide Deck Import** | §6, §7.1 (`decks`), §10 | Phase 5 |
| **NFRs** (8 GB RAM, 1080p60/4K, `<100 ms`, Crash Recovery, LAN Security) | §2, §9, §11, §13.2 | Phases 0–5 |
