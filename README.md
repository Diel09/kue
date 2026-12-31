<p align="center">
  <img src="./resources/icon.png" alt="KUE Icon" width="112" />
</p>

<h1 align="center">KUE</h1>

<p align="center">
  Offline-first dual-HDMI church presentation, live cueing, and LAN tablet remote control system.
</p>

---

## Overview

**KUE** is an Electron desktop host (`electron-vite` + `pnpm` + TypeScript) designed for reliable worship and event presentation over dual extended HDMI displays and local Wi-Fi — with **no internet connection required** during services.

The Electron Main Process acts as the single source of truth for presentation state, SQLite storage (`WAL` + `FTS5`), HDMI window orchestration, document conversion, and an embedded **Fastify + native WebSocket** server (`:4820`) that serves a touch-optimized **React 19** web remote to tablets and iPads.

---

## Features

- **Dual-HDMI Core & Live Engine** — Separate **Audience** (HDMI 1) and **Stage / Confidence** (HDMI 2) outputs with hot-plug recovery, **Preview / Live** workflow, **Cut / Fade** transitions, and instant safety toggles (**Clear**, **Black**, **Logo**, **Freeze**).
- **Songs & Lyrics Engine** — Song CRUD, custom sections & arrangements, auto-split slides, `<50 ms` FTS5 search, and `.txt`, **ChordPro** (chords stripped on Audience / optional on Stage), and **OpenLyrics XML** importers.
- **Bible Scripture Engine** — Bundled public-domain **KJV** (plus optional downloads/imports of JSON/XML translations), fast reference parser (e.g., `jn 3:16-18`, `1 cor 13:4-7`), FTS5 verse search, and instant translation switching.
- **Media, Timers & Alerts** — Local media library with thumbnails, looping motion backgrounds, synced foreground video transport with a **single-layer video guard** (pauses background video while foreground video plays), countdown timers (duration & wall-clock), Audience banners, and Stage-only alerts.
- **LAN Tablet / iPad Remote** — Embedded Fastify + `ws` server serving `/pair`, `/operator`, `/presenter`, and `/stage` with QR/PIN pairing, rate limiting, role-based access control (**Operator** vs. **Presenter**), **Operator Lock**, device revocation, wake-lock, and automatic reconnect hydration.
- **PDF & PPTX Slide Decks** — Offline PDF rasterization via `pdfjs-dist` and PPTX conversion via **Windows PowerPoint COM** or **LibreOffice** headless fallback.
- **Portable `.cscreen` Service Bundles** — Streaming ZIP export/import containing schedule, speaker notes, themes, songs, media, and decks with SHA-256 verification and content-hash deduplication.
- **Crash Recovery** — Unclean exit detection with a non-blocking **Resume Session / Start Fresh** banner backed by debounced SQLite snapshots.

---

## Requirements

- **OS:** Windows 10/11 (primary) or macOS 12+
- **Node.js:** v20 LTS or newer (v22 recommended)
- **Package Manager:** `pnpm` (`npm install -g pnpm`)
- **Optional (for `.pptx` import):**
  - **Windows:** Microsoft PowerPoint desktop app (uses PowerPoint COM automatically)
  - **Windows / macOS:** [LibreOffice](https://www.libreoffice.org/) (`soffice` on `PATH` for headless conversion)
  - Without either installed, `.pdf` import works out of the box.

---

## Installation & Development Setup

### 1. Clone the repository

```bash
git clone https://github.com/<your-org>/kue.git
cd kue
```

### 2. Install dependencies

```bash
pnpm install
```

> **Windows PowerShell note:** If `pnpm` is blocked by execution policy (`pnpm.ps1 cannot be loaded`), run commands with `pnpm.cmd` instead (e.g., `pnpm.cmd install`, `pnpm.cmd dev`).

### 3. Run in development mode

```bash
pnpm dev
```

This launches the Electron **Operator Console** with hot reload for Main, Preload, Host Renderers, and the Remote Web SPA.

---

## Scripts & Verification

| Command | Description |
| :--- | :--- |
| `pnpm dev` | Start Electron in development mode with HMR |
| `pnpm build` | Build Main, Preload, Renderers, and the Remote Web SPA (`out/`) |
| `pnpm typecheck` | Run TypeScript strict checks (`tsconfig.node.json` & `tsconfig.web.json`) |
| `pnpm test` | Run Vitest unit & integration tests (`tests/unit/`) |
| `pnpm test:e2e` | Run Playwright E2E tests (`tests/e2e/`) against the built Remote SPA & LAN server |
| `pnpm dist:win` | Build & package unsigned Windows NSIS installer (`release/KUE-Setup-0.1.0.exe`) |
| `pnpm dist:mac` | Build & package unsigned macOS DMG (`release/`) — must run on macOS |

### First-Time Playwright E2E Setup

Before running `pnpm test:e2e` the first time, install Chromium:

```bash
pnpm exec playwright install chromium
pnpm build
pnpm test:e2e
```

### Native Module Note (`better-sqlite3`)

`electron-builder` rebuilds `better-sqlite3` against Electron's Node ABI (`NODE_MODULE_VERSION 132`), whereas Vitest runs against your system Node.js ABI. If you run `pnpm test` after packaging and hit a `NODE_MODULE_VERSION` mismatch, rebuild for Node:

```bash
pnpm rebuild better-sqlite3
pnpm test
```

---

## Packaging the Installer

### Windows (NSIS `.exe`)

```bash
pnpm dist:win
```

Output: `release/KUE-Setup-<version>.exe` (unsigned for v1).

### macOS (`.dmg`)

Run on a macOS machine or macOS CI runner:

```bash
pnpm dist:mac
```

---

## How to Use KUE

### 1. Launch KUE
- **Installed app:** Run `release/KUE-Setup-0.1.0.exe` and open **KUE** from the Start Menu or Desktop.
- **From source:** Run `pnpm dev` (or `pnpm.cmd dev` on Windows PowerShell) inside the project folder.

### 2. Set Up Your Screens (Dual HDMI)
1. Connect your projector/TV (**Audience**) and optional confidence monitor (**Stage**) as **Extended Displays** in your OS display settings.
2. Click **Displays** in the top toolbar of the KUE Operator Console.
3. Assign **Audience Display** and **Stage Display** (or open a **Test Window** while prepping without HDMI plugged in).

### 3. Build Your Service (Left Sidebar Tabs)
- **Schedule:** Click **+ Schedule** in the top bar (e.g., *Sunday 10 AM*), add items with **+ Item** or send items from the other tabs, reorder with **↑ / ↓**, and add **Speaker Notes** for the stage monitor.
- **Songs:** Add songs manually or import `.txt`, **ChordPro** (chords stripped on Audience / optional on Stage), or **OpenLyrics `.xml`** files. Search instantly, load into **Preview**, or add to **Schedule**.
- **Bible:** Type references like `jn 3:16-18` or `ps 23`, or search keywords. Switch between **KJV** and any other downloaded/imported translations.
- **Media:** Import images or videos. Set a looping **Motion Background** or play a **Foreground Video** (KUE automatically pauses the background video loop while a foreground video plays).
- **Decks:** Click **+ PDF / PPTX** to import slide decks. PDFs render offline automatically; PPTX uses Microsoft PowerPoint (Windows COM) or LibreOffice.

### 4. Run the Service Live
- Click any item in your **Schedule** or library to load it into **Preview** (not visible to the congregation yet).
- Click **Go Live** to push it to the **Audience** and **Stage** screens.
- Choose **Cut / Fade** transition presets to control slide transitions.
- **Safety Toggles** (right panel):
  - **Clear** — hides slide text while keeping the background.
  - **Black** — instantly cuts the Audience screen to black.
  - **Logo** — displays the **KUE** logo screen.
  - **Freeze** — holds the current Audience frame while you browse elsewhere.
- **Timers & Alerts** (right panel): Run a countdown or wall-clock timer, display an **Audience Alert** banner (top/bottom), or send a private **Stage Alert** only visible on the platform/worship monitor.

### 5. Connect an iPad or Tablet Remote (LAN)
1. Connect the host laptop and tablets/iPads to the **same local Wi-Fi network** (internet access is not required).
2. On Windows, allow **port `4820`** (TCP) on **Private Networks** only in Windows Defender Firewall.
3. Click **Remote** in the top toolbar of the KUE Operator Console.
4. Scan the QR code (or browse to `http://<host-lan-ip>:4820/pair`) and enter either:
   - **Operator PIN** — full remote control (slides, safety toggles, timers, alerts, Bible/song quick load).
   - **Presenter PIN** — restricted to slide navigation on the active item (blocked from Blackout/Clear).
5. Use **Lock Remote** in the Host Console to temporarily block all remote mutations while keeping tablets synced in read-only mode.

### 6. Back Up or Move a Service (`.cscreen`)
- Click **Export** in the top schedule bar to save a single portable `.cscreen` file containing the schedule, songs, themes, media, decks, and speaker notes.
- Click **Import** on another laptop (such as the church booth PC) to restore everything offline.

---

## Project Structure

```text
├── src/
│   ├── main/                 # Electron Main process (LiveStateStore, SQLite, Fastify/WS, services, IPC)
│   ├── preload/              # Typed contextBridge API (window.churchScreen)
│   ├── renderer/
│   │   ├── console/          # Operator Console UI (Schedule, Songs, Bible, Media, Decks, Controls)
│   │   ├── audience/         # Audience HDMI 1 output window
│   │   ├── stage/            # Stage / Confidence HDMI 2 output window
│   │   └── components/       # Shared SlideCanvas, transitions, overlays, video layer
│   ├── remote/               # Standalone React 19 tablet/iPad SPA served over LAN
│   └── shared/               # Zod schemas, parsers, LiveState reducer, RBAC matrix
├── resources/
│   ├── bibles/               # Bundled public-domain KJV JSON
│   └── icon.png              # 512x512 app icon
├── tests/
│   ├── unit/                 # Vitest unit & integration suite
│   └── e2e/                  # Playwright E2E suite (pairing, RBAC, lock, reconnect, deck auth)
├── docs/
│   ├── PRD.md                # Product Requirements Document
│   ├── TRD.md                # Technical Requirements Document
│   └── PHASE5_QA.md          # Hardware QA & 2-hour 1080p60 soak test checklist
└── electron-builder.yml      # Windows NSIS & macOS DMG packaging config
```

---

## Documentation

- [Technical Requirements Document (TRD)](./docs/TRD.md)
- [Product Requirements Document (PRD)](./docs/PRD.md)
- [Phase 5 Hardware QA & Soak Test Checklist](./docs/PHASE5_QA.md)
