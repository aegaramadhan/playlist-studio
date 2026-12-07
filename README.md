# Playlist Studio

Visual node-based playlist maker Custom App for **Spicetify** / Spotify Desktop (bilingual **English / Bahasa Indonesia**).

Build, filter, combine, deduplicate, shuffle, sort, and export custom Spotify playlists through an interactive blueprint node-graph editor inspired by *Upload Labs*.

---

## Features (English)

- **18 Node Types across 4 Categories:**
  - **Sources:** Liked Songs, Playlist, Album, Artist (`top` / `latest` / `albums`), Search, Selected Tracks (supports dragging tracks directly from Spotify), Queue, Recently Played.
  - **Filters:** Metadata Filter (title, artist, album include/exclude, duration range, release year range, explicit filter), Added Date Filter (last N days or custom date range).
  - **Processing:** Merge (Union), Intersection, Subtract (`A - B`), Deduplicate (`smart` title+artist or `URI`), Shuffle (optional deterministic seed), Sort (`addedAt`, `releaseDate`, `name`, `artist`, `album`, `duration`), Limit (count + offset).
  - **Output:** Preview tracks in the Result view, play immediately, add to queue, create a new Spotify playlist, or append/replace an existing playlist.
- **Interactive Blueprint Canvas:**
  - Pan, trackpad pinch-to-zoom / wheel zoom, 24px snap-to-grid, box-select (`Shift + Drag` or Select tool), orthogonal animated signal wires, and an interactive minimap.
  - Drag tracks, playlists, albums, or artists straight from Spotify into the canvas.
  - Inspect intermediate node outputs right after executing a workflow.
  - Undo/Redo stack (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`), Duplicate (`Ctrl+D`), Node Search (`Ctrl+F`), Auto-Layout, and local Workflow Library with JSON import/export + starter templates.

---

## Fitur (Bahasa Indonesia)

- **18 Tipe Node dalam 4 Kategori:**
  - **Sumber Lagu:** Liked Songs, Playlist, Album, Artis (`top` / `latest` / `albums`), Pencarian, Lagu Pilihan (mendukung drag-and-drop langsung dari Spotify), Antrean (Queue), Baru Diputar.
  - **Filter:** Filter Metadata (judul, artis, album, durasi, tahun rilis, explicit/clean), Filter Tanggal Ditambahkan (N hari terakhir atau rentang tanggal).
  - **Pemrosesan:** Gabung (Union), Irisan (Intersection), Kurangi (`A - B`), Hapus Duplikat (`smart` atau `URI`), Acak (Shuffle dengan seed opsional), Urutkan (Sort), Batasi (Limit & offset).
  - **Output:** Lihat hasil track, putar langsung, tambah ke antrean, simpan sebagai playlist baru, atau perbarui/timpa playlist yang sudah ada.
- **Kanvas Blueprint Interaktif:**
  - Geser kanvas, zoom trackpad/mouse wheel, tempel grid 24px, box-select (`Shift + Drag`), kabel ortogonal beranimasi, serta minimap interaktif.
  - Seret lagu, playlist, album, atau artis langsung dari Spotify ke kanvas.
  - Inspect hasil track di setiap node setelah workflow dijalankan.
  - Undo/Redo (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`), Duplikat (`Ctrl+D`), Cari Node (`Ctrl+F`), Auto-Layout, dan manajemen template/workflow JSON.

---

## Installation & Build

### Prerequisites
- [Spotify Desktop](https://www.spotify.com/) + [Spicetify CLI](https://spicetify.app/)
- [Node.js](https://nodejs.org/) (v18+ recommended)

### Linux

```bash
# 1. Grant write permissions for native Spotify installs (if not already done)
sudo chmod a+wr /opt/spotify
sudo chmod a+wr /opt/spotify/Apps -R

# 2. Initialize Spicetify backup (first-time Spicetify setup only)
spicetify backup apply

# 3. Install dependencies, type-check, and deploy to ~/.config/spicetify/CustomApps/playlist-studio
npm install
npm run typecheck
npm run deploy

# 4. Register and apply the Custom App
spicetify config custom_apps playlist-studio
spicetify apply
```

### Windows (PowerShell)

```powershell
# 1. Install dependencies, type-check, and deploy to %APPDATA%\spicetify\CustomApps\playlist-studio
npm install
npm run typecheck
npm run deploy

# (If .ps1 execution policy blocks npm/npx)
npm.cmd install
.\node_modules\.bin\tsc.cmd --noEmit
node build.mjs --deploy

# 2. Register and apply the Custom App
spicetify config custom_apps playlist-studio
spicetify apply
```

> Note: `build.mjs` automatically detects your Spicetify `CustomApps` directory via `spicetify path userdata` (falling back to `$XDG_CONFIG_HOME/spicetify/CustomApps` or `~/.config/spicetify/CustomApps` on Linux/macOS, and `%APPDATA%\spicetify\CustomApps` on Windows). Set `SPICETIFY_CUSTOM_APPS_DIR` to override the target directory.

### Contributor Notes / Panduan Kontributor

For detailed Linux & Windows setup, troubleshooting, live-reload development (`npm run watch` + `spicetify watch -a`), and codebase architecture (in **English & Bahasa Indonesia**), see [CONTRIBUTING.md](CONTRIBUTING.md).

Untuk panduan instalasi Linux & Windows lengkap, troubleshooting, alur pengembangan live-reload, dan arsitektur kode (**English & Bahasa Indonesia**), lihat [CONTRIBUTING.md](CONTRIBUTING.md).

---

## Project Structure

```text
playlist-studio/
├── src/
│   ├── components/
│   │   ├── Icons.tsx
│   │   ├── Modals.tsx
│   │   ├── NodeCanvas.tsx
│   │   ├── NodeInspector.tsx
│   │   └── ResultView.tsx
│   ├── App.tsx
│   ├── engine.ts
│   ├── i18n.ts
│   ├── index.tsx
│   ├── spotifyApi.ts
│   ├── storage.ts
│   ├── style.css
│   └── types.ts
├── CONTRIBUTING.md
├── build.mjs
├── manifest.json
├── package.json
├── package-lock.json
├── tsconfig.json
├── .gitignore
├── LICENSE
└── README.md
```

---

## License

MIT © 2026 [aegaramadhan](https://github.com/aegaramadhan)
