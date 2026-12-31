# Product Requirements Document (PRD): Church Screen Presentation & Remote Control System

**Document Status:** Draft v1.0 (Post-Discovery)  
**Target Platform:** Windows-first Desktop Host (with macOS support) + Browser-based Tablet/iPad Remote (LAN)  
**Primary Connectivity:** Offline-first Local Area Network (LAN / Wi-Fi) + HDMI Extended Displays  
**Comparable Benchmark:** EasyWorship, ProPresenter, FreeShow  

---

## 1. Executive Summary & Vision

**Church Screen** is an offline-first, dual-display presentation and live control system designed for churches. A primary desktop host (laptop or PC) drives both the **Audience Screen** (projector/LED wall) and the **Stage/Confidence Monitor** over **HDMI**, while one or more secondary devices (**iPads, Android tablets, or laptops**) connect over the church's local Wi-Fi network to provide synchronized remote control via a standard web browser—no mobile app installation required.

The system eliminates reliance on internet connectivity during live worship services, keeps hardware requirements modest, and ensures safe multi-operator collaboration through a **Preview + Live** workflow, **QR + PIN role-based pairing**, and a master **Operator Lock**.

---

## 2. Goals & Non-Goals

### 2.1 Goals (v1 / MVP)
- **Zero-Internet Reliability:** Run 100% locally on the church PC and local Wi-Fi router during services.
- **Native Dual-HDMI Output:** Automatically detect and drive frameless fullscreen windows to extended HDMI displays for both the **Audience Screen** and the **Stage/Confidence Monitor**.
- **Seamless Tablet/iPad Remote:** Provide instant, low-latency (`<100 ms`) remote control from any tablet browser via QR code + PIN pairing.
- **EasyWorship-Class Core Features:** Support Songs/Lyrics, Bible Scriptures, Images & Videos (including motion backgrounds), Service Schedules, Countdown Timers/Alerts, and PowerPoint/PDF slide imports.
- **Safe Multi-Device Collaboration:** Offer **Preview + Live** staging, role-based access (**Full Operator** vs. **Presenter/Worship**), real-time state sync, and a host-side **Operator Lock**.
- **Portable Service Prep:** Allow volunteers to prepare schedules at home and transfer them to the church PC via a single self-contained export/import bundle (`.cscreen` / `.zip`).

### 2.2 Non-Goals (Out of Scope for v1)
- Cloud hosting, real-time multi-campus sync, or always-online user accounts.
- Dedicated native iOS/Android App Store binaries (PWA/browser remote covers v1).
- Livestream lower-thirds overlay, NDI output, or alpha-keyed SDI/OBS browser sources (planned for v2).
- Built-in CCLI SongSelect API integration or proprietary EasyWorship/ProPresenter `.ewsx` importers (planned for v2).
- Multi-language live translation split-screen overlays (planned for v2).
- Audio mixing, DMX lighting, or MIDI/OSC stage automation (planned for v2).

---

## 3. Target Users & Personas

| Persona | Device | Primary Needs |
| :--- | :--- | :--- |
| **Media / AV Operator (Primary)** | Main Church PC (Dual HDMI) | Manage service schedule, stage items in Preview before pushing Live, adjust themes/backgrounds, control video playback, toggle Black/Clear/Logo, lock out remote devices if needed. |
| **Rover / Backup Operator** | iPad / Tablet (Full Operator Role) | Help run slides from the sound booth or floor, search ad-hoc Bible verses or songs, trigger emergency nursery/parking alerts, adjust countdown timers. |
| **Worship Leader / Pastor** | iPad / Tablet (Presenter Role) | Advance or step back through the current song or sermon deck, view Stage/Confidence Monitor cues (current + next slide, timer, speaker notes) without risk of accidentally blacking out the screen or reordering the schedule. |
| **Service Planner (Volunteer)** | Home Laptop / Church PC | Build Sunday's order of service, import songs/PDFs/PPTX decks, and export a portable service package for Sunday morning. |

---

## 4. System Architecture

### 4.1 High-Level Topology

```mermaid
flowchart LR
    subgraph HostPC["Primary Host PC (Windows / macOS)"]
        UI["Operator Console UI (React + TS)"]
        Core["Desktop Shell (Electron / Tauri)"]
        Server["Embedded HTTP + WebSocket Server (Node.js)"]
        DB[("SQLite Database + Local Media Store")]
        OutAud["Audience Window (HDMI 1)"]
        OutStg["Stage Monitor Window (HDMI 2)"]
    end

    subgraph LAN["Local Church Wi-Fi / LAN (Offline)"]
        TabOp["Tablet / iPad (Full Operator Web App)"]
        TabPr["Tablet / iPad (Presenter / Stage Web App)"]
    end

    UI <--> Core
    Core <--> Server
    Server <--> DB
    Core --> OutAud
    Core --> OutStg
    Server <-->|"WebSocket (<100 ms) + QR/PIN Auth"| TabOp
    Server <-->|"WebSocket (<100 ms) + QR/PIN Auth"| TabPr
```

### 4.2 Recommended Technical Stack
- **Desktop Wrapper:** **Electron** (preferred for mature multi-display HDMI window management, GPU video decoding, and Node.js server integration on Windows) or **Tauri v2** (lighter memory footprint; requires a sidecar Node/Rust HTTP+WS server).
- **Frontend (Host Console, Outputs, Tablet Web Remote):** React 19 + TypeScript + Vite + Tailwind CSS.
- **Realtime Sync & Local Server:** Embedded HTTP server (Fastify or Express) serving the built tablet web remote + static/ranged local media streaming, paired with a WebSocket server (`ws` or `socket.io`) as the single source of truth for live presentation state.
- **Persistence:** **SQLite** (`better-sqlite3` with WAL mode) for songs, Bible verses, schedules, themes, and app settings; local filesystem directory for videos, images, and converted slide decks.
- **Document Conversion:**
  - **PDF:** Native rendering via **PDF.js** (canvas/image caching at target output resolution).
  - **PPTX:** Headless conversion to slide images via **LibreOffice** (bundled or detected) or **Microsoft PowerPoint COM automation** on Windows (preserves animations/fonts when PowerPoint is installed). Fallback warning if neither is available.

### 4.3 Multi-Display HDMI Handling
- Enumerate all connected monitors via OS display APIs (`electron.screen.getAllDisplays()`).
- Provide explicit display assignment dropdowns in **Settings → Displays**:
  - **Control Console** (Primary laptop screen)
  - **Audience Screen** (HDMI Output 1 — fullscreen, frameless, always-on-top, hidden cursor)
  - **Stage / Confidence Monitor** (HDMI Output 2 — fullscreen, frameless, always-on-top, hidden cursor)
- Listen for hot-plug display events (connect/disconnect/resolution change). If an HDMI cable is bumped and reconnected, automatically re-attach and restore the output window without dropping live state.
- Provide a **Windowed Preview / Test Mode** when running on a single-screen laptop during prep.

---

## 5. Functional Requirements

### 5.1 Display Outputs & Live Safety Controls
| ID | Requirement | Priority |
| :--- | :--- | :--- |
| **OUT-1** | **Audience Output:** Renders active slide content (lyrics, scripture, image, video, PPTX/PDF slide, countdown) over the active background theme with crisp typography, text shadow/outline, and safe-margin scaling. | P0 |
| **OUT-2** | **Stage / Confidence Monitor:** Displays high-contrast layout with: Current Slide text, Next Slide preview, optional Speaker/Cue Notes, local wall clock, active Countdown Timer, and Stage Alert banner. | P0 |
| **OUT-3** | **Browser Stage View:** Stage Monitor must also be viewable on any paired tablet via a dedicated route (`/stage`) for churches without a second physical HDMI run. | P1 |
| **OUT-4** | **Live Safety Toggles:** Instant one-click/hotkey toggles synced across host and Full Operator tablets: **Clear Text** (keeps background/video playing), **Blackout** (solid black screen), **Logo/Theme** (displays church logo/idle slide), **Freeze** (holds current live frame while operator prepares next change). | P0 |
| **OUT-5** | **Transitions:** Support instant **Cut** and smooth **Cross-Fade** (configurable duration, e.g., 200–800 ms) between slides and backgrounds. | P0 |

### 5.2 Live Workflow & Multi-Device Synchronization
| ID | Requirement | Priority |
| :--- | :--- | :--- |
| **SYNC-1** | **Preview + Live Panes:** Main PC (and Full Operator tablets) feature distinct **Preview** (staging area) and **Live** (currently projected) panes. Selecting an item loads it into Preview; pressing **Go Live** (or double-clicking / pressing `Enter`) pushes it to HDMI outputs. | P0 |
| **SYNC-2** | **Real-Time State Engine:** Host acts as the single source of truth. Every state change (active schedule item, slide index, live mode toggle, alert, timer, media playback state) broadcasts over WebSocket to all outputs and connected remotes within `<100 ms` on LAN. | P0 |
| **SYNC-3** | **Operator Lock:** A prominent toggle on the Host PC header. When enabled, all remote control mutations from tablets are temporarily rejected (read-only view remains active) with a clear banner on remote screens: *"Locked by Main Operator"*. | P0 |
| **SYNC-4** | **Automatic Reconnection:** If a tablet sleeps or briefly drops Wi-Fi, the web app automatically reconnects and hydrates the latest live state immediately without disrupting the HDMI outputs. | P0 |

### 5.3 Tablet / iPad Remote Access & Role-Based Pairing
| ID | Requirement | Priority |
| :--- | :--- | :--- |
| **REM-1** | **QR Code & LAN URL Pairing:** Host PC displays a pairing modal with the local LAN URL (e.g., `http://192.168.1.50:4820`), a scannable **QR code**, and separate **4–6 digit PINs** for each role. | P0 |
| **REM-2** | **Role: Full Operator:** Can view Preview + Live, advance/jump slides, search Songs/Bible, load items into the schedule, reorder schedule items, trigger Clear/Black/Logo/Alerts, and control video playback/timers. Cannot change host HDMI settings or unlock Operator Lock. | P0 |
| **REM-3** | **Role: Presenter / Worship:** Optimized touch UI showing Current Slide, Next Slide, Speaker Notes, Timer, and large **Previous / Next** swipe/tap buttons. Explicitly blocked from Blackout, Clear, Logo, Library edits, and Schedule reordering. | P0 |
| **REM-4** | **Connected Devices Panel:** Host PC lists active connected remotes (device label, role, IP, status) with a one-click **Disconnect / Revoke** button and a **Regenerate PINs** action. | P1 |
| **REM-5** | **PWA / Touch Ergonomics:** Tablet UI is responsive for iPad (landscape & portrait) and phones, supports wake-lock (`navigator.wakeLock`) to prevent dimming during service, and meets a minimum `44x44px` tap target size. | P1 |

### 5.4 Core Content Types (MVP)

#### Songs & Lyrics
- Store songs in SQLite with metadata: Title, Author/Artist, CCLI #, Key, BPM, Tags, Copyright line, and structured sections (`Verse 1`, `Chorus`, `Pre-Chorus`, `Bridge`, `Tag`, `Intro`, `Outro`).
- Support custom **Arrangements** (e.g., `V1 → C → V2 → C → B → C → C`) without duplicating lyric text.
- Auto-split long sections into multiple readable slides based on configurable lines-per-slide or explicit blank-line separators.
- Fast fuzzy search by title, lyrics snippet, or author.
- **Importers (v1):** Plain text (`.txt` / copy-paste with section headers), **ChordPro** (`.cho` / `.chopro` — strips chords for Audience Screen, optionally shows chords on Stage Monitor), and **OpenLyrics XML** (`.xml`).

#### Bible Scriptures
- Local SQLite storage supporting **open/public-domain Bible XML/JSON imports** (e.g., **KJV, WEB, ASV** bundled by default; ability to import additional licensed/open XML/JSON files locally).
- Instant reference lookup parser (e.g., typing `jn 3:16`, `john 3:16-18`, `ps 23`, or `1 cor 13:4-7`).
- Multi-verse projection: either 1 verse per slide or configurable verses/lines per slide with automatic verse-number superscripts and reference footer (e.g., *John 3:16 (WEB)*).
- Full-text keyword search across the active translation.
- Quick translation switcher without losing the selected verse.

#### Images, Videos & Motion Backgrounds
- Support static images (`.jpg`, `.png`, `.webp`) and videos (`.mp4`, `.webm`, `.mov`) stored in the managed local media folder.
- **Motion Backgrounds:** Seamless looping background video layer behind lyrics/scriptures, independent of text slides.
- **Foreground Media (Sermon / Announcement Videos):** Transport controls (**Play, Pause, Restart, Scrub bar, Mute, Volume**) synced between Host and Full Operator tablet. Optional auto-advance or fade-to-black on video end.
- Byte-range HTTP streaming from the embedded server so Full Operator tablets can preview thumbnails/media without overloading memory.

#### Service Schedule (Order of Service)
- Create, save, load, duplicate, and rename named service schedules (e.g., *Sunday Morning — Jan 3, 2027*).
- Drag-and-drop ordering of mixed item types (Songs, Scriptures, Images, Videos, PPTX/PDF decks, Timers, Headings/Dividers).
- Optional per-item override theme/background and private **Cue / Speaker Notes** (visible only to Operator & Stage Monitor).
- **Portable Export/Import (`.cscreen` / `.zip`):** Packages the schedule JSON plus referenced songs and media files (with deduplication/size warning) for moving between home prep and church PC.

#### Countdown Timers & Stage Alerts
- **Countdown Timer:** Target duration (e.g., `5:00` pre-service) or target wall-clock time (e.g., `10:00 AM`). Can display fullscreen over a background image/video or as a subtle corner overlay, plus mirror on the Stage Monitor.
- **Audience Alerts (Banner/Ticker):** Instant emergency/nursery/parking alert banner (e.g., *"Parent of badge #204, please visit the Nursery"*) displayed on Audience Screen with configurable position (top/bottom), auto-dismiss timer, or manual clear.
- **Stage-Only Messages:** Direct private message from operator to Stage Monitor (e.g., *"Wrap up — 2 mins left"*, *"Mic 2 battery low"*) never visible to the congregation.

#### PowerPoint (`.pptx`) & PDF (`.pdf`) Slide Deck Import
- **PDF Import:** Native rendering via **PDF.js**; extracts each page as a cached high-resolution image (1080p/4K matching output aspect ratio) for instant zero-lag switching.
- **PPTX Import:** Converts `.pptx` decks into cached slide images via **Microsoft PowerPoint COM automation** (Windows, if installed) or **LibreOffice headless** (`soffice --headless --convert-to pdf`, then PDF.js).
- Clear inline status/error messaging if neither PowerPoint nor LibreOffice is installed on the host machine when importing a `.pptx` file.
- Per-slide thumbnail strip in Preview/Live and on the tablet remote.

### 5.5 Themes & Typography
- Reusable **Themes** defining: font family (bundled open fonts + system fonts), font size, auto-shrink to fit, alignment, drop shadow/stroke/text box backing, safe margins (title/action safe), background (solid color, gradient, image, or looping video), and copyright/reference footer styling.
- Global default theme with optional per-item or per-song overrides.

---

## 6. Keyboard Shortcuts (Host Console)

| Shortcut | Action |
| :--- | :--- |
| `Right Arrow` / `Down Arrow` / `Space` | Next slide (in Live) |
| `Left Arrow` / `Up Arrow` | Previous slide (in Live) |
| `Enter` | Push currently selected Preview item/slide to Live |
| `B` | Toggle **Blackout** |
| `C` | Toggle **Clear Text** |
| `L` | Toggle **Logo / Theme Screen** |
| `F` | Toggle **Freeze** |
| `Ctrl/Cmd + F` | Quick-focus Library / Bible reference search |
| `Escape` | Close active modal / dismiss active Alert |

---

## 7. Non-Functional Requirements

| Category | Requirement | Target / Baseline |
| :--- | :--- | :--- |
| **Target Hardware** | Modest church laptop/desktop | Dual-core+ x64 CPU, **8 GB RAM**, integrated graphics (Intel UHD / Iris / Vega / Apple Silicon) |
| **Display Output** | Smooth dual-output rendering | **1080p @ 60 fps** baseline; **4K (3840×2160)** pass-through support for images/video |
| **LAN Latency** | Remote command → HDMI update | **`< 100 ms`** end-to-end on typical local Wi-Fi/Ethernet |
| **Cold Start Time** | Launch to ready state | `< 5 seconds` with 5,000+ songs and full Bible loaded |
| **Crash Recovery** | Resilience during live service | SQLite WAL mode + auto-save active schedule state every change; reopen directly to last live state after unexpected restart |
| **Security (LAN)** | Prevent unauthorized congregation control | No open unauthenticated control endpoints; pairing PINs stored as salted hashes/tokens, session tokens revocable from host, optional LAN interface selector |
| **Accessibility** | Readability & contrast | High-contrast dark-mode Operator UI (for dim sound booths) and high-legibility Stage Monitor defaults |

---

## 8. Key Data Entities (SQLite Schema Overview)

- **`songs`**: `id`, `title`, `author`, `ccli_number`, `default_key`, `bpm`, `copyright`, `notes`, `default_theme_id`, `created_at`, `updated_at`
- **`song_sections`**: `id`, `song_id`, `label` (e.g. `Verse 1`), `content`, `sort_order`
- **`song_arrangements`**: `id`, `song_id`, `name`, `section_order_json`
- **`bible_translations`**: `id`, `code` (e.g. `WEB`), `name`, `language`, `license_info`, `is_default`
- **`bible_verses`**: `id`, `translation_id`, `book`, `chapter`, `verse`, `text` (indexed on `translation_id, book, chapter, verse` + FTS5 full-text index)
- **`media_assets`**: `id`, `type` (`image` | `video`), `name`, `file_path`, `thumbnail_path`, `duration_sec`, `width`, `height`, `created_at`
- **`decks`**: `id`, `source_type` (`pdf` | `pptx`), `name`, `slide_count`, `slides_dir`, `created_at`
- **`themes`**: `id`, `name`, `config_json` (typography, margins, shadows, background ref, footer rules)
- **`schedules`**: `id`, `name`, `service_date`, `created_at`, `updated_at`
- **`schedule_items`**: `id`, `schedule_id`, `item_type` (`song` | `scripture` | `media` | `deck` | `timer` | `heading`), `ref_id`, `title_override`, `theme_override_id`, `speaker_notes`, `sort_order`
- **`remote_sessions`**: `id`, `device_label`, `role` (`operator` | `presenter`), `token_hash`, `last_seen_at`, `revoked_at`

---

## 9. Phased Delivery Roadmap

### Phase 1: Foundation & Dual-HDMI Core
- Electron + React/TS scaffold, SQLite schema, local media store.
- Multi-display HDMI detection, **Audience** and **Stage** fullscreen windows.
- **Preview + Live** state machine, safety toggles (**Clear / Black / Logo / Freeze**), and keyboard shortcuts.
- Basic **Themes** editor and **Service Schedule** CRUD.

### Phase 2: Content Engines (MVP)
- **Songs & Lyrics** editor, arrangements, fuzzy search, and `.txt` / ChordPro / OpenLyrics importers.
- **Bible Scriptures** with bundled public-domain translations (KJV, WEB, ASV), instant reference lookup, and FTS5 search.
- **Images, Videos & Motion Backgrounds** with synced playback transport controls.
- **Countdown Timers**, Audience Alerts, and Stage-Only Messages.

### Phase 3: Tablet/iPad Remote & Multi-Device Sync
- Embedded HTTP + WebSocket server on local LAN.
- QR code + role-based PIN pairing UI and **Connected Devices** management.
- Touch-optimized **Full Operator** and **Presenter/Worship** remote web views + `/stage` browser view.
- **Operator Lock** toggle, auto-reconnect, and latency tuning (`<100 ms`).

### Phase 4: Document Imports, Portability & Hardening
- **PDF** import via PDF.js and **PPTX** import via PowerPoint COM / LibreOffice headless.
- `.cscreen` portable service bundle export/import.
- HDMI hot-plug recovery, crash-recovery state restoration, and 1080p60 soak testing on 8 GB RAM integrated-GPU hardware.

---

## 10. Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **PPTX Fidelity Differences** (missing fonts, animations, LibreOffice not installed) | High | Prefer Windows PowerPoint COM automation when available; fall back to LibreOffice headless; show clear guidance recommending PDF export for 100% layout fidelity. |
| **Weak Church Wi-Fi / AP Client Isolation** | High | Document router setup (disable AP isolation, use 5 GHz band); HDMI host always operates independently if Wi-Fi drops, and tablets auto-reconnect gracefully. |
| **Windows Firewall Blocking Local Port** | Medium | Display a one-click troubleshooting prompt on first launch when starting the local server (e.g., port `4820`) for private networks only. |
| **Accidental Congregation Disruption from Tablets** | High | Default tablet PINs separated by role; **Presenter** role cannot trigger Blackout/Clear/Schedule changes; host has instant **Operator Lock** and **Revoke Device**. |
| **Heavy Video Decoding on 8 GB Integrated GPU** | Medium | Prefer hardware-accelerated H.264/MP4 playback, limit concurrent live video layers (1 background loop OR 1 foreground video), and generate lightweight thumbnails for tablets. |
| **Bible Copyright Restrictions** | Medium | Bundle only public-domain translations (KJV, WEB, ASV); allow users to import their own legally licensed XML/JSON files locally. |

---

## 11. Success Metrics (Acceptance Criteria for v1)

- A first-time volunteer can pair an iPad via QR code and advance slides in **< 30 seconds**.
- Slide-switch latency from tablet tap to HDMI Audience Screen update is consistently **< 100 ms** on a local Wi-Fi network.
- A full 2-hour simulated service (songs, scriptures, looping video background, sermon video, PDF/PPTX deck, alerts, timers) runs at **1080p60** on an 8 GB RAM laptop with **zero dropped frames on text transitions and zero crashes**.
- Pulling the Ethernet/internet cable from the router has **zero effect** on any core workflow.
- Enabling **Operator Lock** blocks 100% of mutating commands from all connected tablets within 1 second while preserving live viewing.
