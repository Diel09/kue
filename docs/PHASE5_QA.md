# Phase 5 Pre-Release Hardware QA & Soak Test Checklist

This checklist covers the manual hardware gates defined in [TRD.md §13.2](./TRD.md#L535-L539).

## 1. PDF & PPTX Deck Import
- [ ] Import a 15+ page **PDF** in **Decks → + PDF / PPTX**. Verify slides rasterize at `1920×1080`, appear with thumbnails, load into **Preview**, and push **Live** to Audience HDMI and paired tablet Remote.
- [ ] Import a **PPTX** on Windows with Microsoft PowerPoint installed (PowerPoint COM). Verify slides export cleanly without launching visible PowerPoint windows.
- [ ] Test on a machine without PowerPoint or LibreOffice: confirm the app displays the friendly `PPTX_CONVERTER_MISSING` message.

## 2. Portable `.cscreen` Service Bundles
- [ ] Create a service schedule containing a song, scripture, image/video media asset, and PDF/PPTX deck with speaker notes.
- [ ] Click **Export** and save `.cscreen`.
- [ ] Import into a clean profile (or delete local schedule first). Confirm all items, media, decks, and speaker notes restore intact.
- [ ] Re-import the same `.cscreen` and confirm assets are reused without duplicating disk files.

## 3. Crash Recovery Prompt
- [ ] Push a song slide live, then force-terminate the Electron process (Task Manager / `kill -9`).
- [ ] Relaunch the app. Confirm the amber **Resume Session / Start Fresh** banner appears at the top of the Operator Console.
- [ ] Click **Resume Session** and confirm the exact live title and slide index restore.

## 4. Dual-HDMI Hot-Plug & LAN Pairing
- [ ] Unplug Audience HDMI during an active song; reconnect; verify automatic window restoration within 2 seconds with live state intact.
- [ ] Pair an iPad (Safari) and Android tablet (Chrome) over offline 5 GHz Wi-Fi (internet disconnected). Verify `<100 ms` tap-to-HDMI latency and screen wake-lock.

## 5. 2-Hour 1080p60 Soak Test (8 GB RAM Integrated GPU)
Record baseline and final metrics in Task Manager / Activity Monitor:
- Start Time: `________`  |  Baseline RAM: `______ MB`
- Run full simulated service rotation for **120 minutes**:
  - Songs with looping 1080p motion background
  - Bible scripture lookups & live pushes
  - Foreground 1080p sermon video (confirm background video pauses automatically)
  - PDF/PPTX deck navigation
  - Countdown timer & Audience/Stage alerts
  - Operator Lock toggle & tablet remote commands
- End Time: `________`  |  Final RAM: `______ MB`
- [ ] Zero crashes, zero dropped HDMI windows, zero sustained memory leak (>250 MB growth after warmup).

## 6. Clean Windows Installer Verification
- [ ] Install `release/KUE-Setup-0.1.0.exe` on a clean Windows machine (offline).
- [ ] Confirm bundled KJV Bible loads, LAN server starts on port `4820`, and Windows Firewall prompt references Private Networks.
