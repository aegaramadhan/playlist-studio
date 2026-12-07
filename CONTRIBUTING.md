# Contributing & Setup Guide / Panduan Kontribusi & Instalasi

> Bilingual contributor notes for **Playlist Studio** (**English** & **Bahasa Indonesia**).

---

## English

### 1. Prerequisites

- **Spotify Desktop** ([spotify.com](https://www.spotify.com/))
- **Spicetify CLI** `v2.x` ([spicetify.app](https://spicetify.app/))
- **Node.js** `v18+` and `npm`

---

### 2. Linux Setup

#### A. Spotify Permissions (Native Installs)

On native Linux installs (for example `/opt/spotify/` on Arch/Debian/Ubuntu), Spicetify needs write access to Spotify's installation directory before `backup` or `apply` can run:

```bash
sudo chmod a+wr /opt/spotify
sudo chmod a+wr /opt/spotify/Apps -R
```

> **Note (Flatpak / custom installs):** Flatpak Spotify stores its app files under `~/.var/app/com.spotify.Client/`. Make sure `spotify_path` and `prefs_path` in `~/.config/spicetify/config-xpui.ini` match your installation.

#### B. Initialize Spicetify (First-Time Users)

If you have never backed up Spotify with Spicetify on this machine:

```bash
spicetify backup apply
```

#### C. Clone, Type-Check, and Deploy

```bash
git clone https://github.com/aegaramadhan/playlist-studio.git
cd playlist-studio
npm install
npm run typecheck
npm run deploy
```

`build.mjs` automatically detects your Spicetify `CustomApps` path via `spicetify path userdata` (falling back to `$XDG_CONFIG_HOME/spicetify/CustomApps` or `~/.config/spicetify/CustomApps`). You can override the target folder with `SPICETIFY_CUSTOM_APPS_DIR`.

#### D. Register and Apply in Spicetify

```bash
spicetify config custom_apps playlist-studio
spicetify apply
```

If Spotify is already running and you want to apply without restarting it immediately:

```bash
spicetify -n apply
```

Restart Spotify Desktop manually afterward to load **Playlist Studio** in the left sidebar.

#### E. Linux Paths Reference

| Purpose | Path |
| --- | --- |
| Spicetify config | `~/.config/spicetify/config-xpui.ini` |
| Deployed Custom App | `~/.config/spicetify/CustomApps/playlist-studio/` |
| Patched Spotify routes | `/opt/spotify/Apps/xpui/spicetify-routes-playlist-studio.*` |

#### F. Linux Troubleshooting

- **Permission denied on `/opt/spotify`:** Re-run `sudo chmod a+wr /opt/spotify && sudo chmod a+wr /opt/spotify/Apps -R` (Spotify updates can reset permissions).
- **`You haven't backed up` error:** Run `spicetify backup apply` first.
- **App missing from sidebar after `npm run deploy`:** Confirm `playlist-studio` is listed under `custom_apps` (`spicetify config custom_apps`), confirm `index.js`, `style.css`, and `manifest.json` exist in `~/.config/spicetify/CustomApps/playlist-studio/`, then run `spicetify apply` and restart Spotify.
- **Open DevTools in Spotify on Linux:** Run `spicetify enable-devtools`, restart Spotify, and press `Ctrl+Shift+I`.

---

### 3. Windows Setup

#### A. Clone, Type-Check, and Deploy

```powershell
git clone https://github.com/aegaramadhan/playlist-studio.git
cd playlist-studio
npm install
npm run typecheck
npm run deploy
```

If PowerShell execution policy blocks `npm` or `npx` (`.ps1` scripts):

```powershell
npm.cmd install
.\node_modules\.bin\tsc.cmd --noEmit
node build.mjs --deploy
```

`build.mjs` resolves `%APPDATA%\spicetify\CustomApps\playlist-studio` automatically via `spicetify path userdata` (or `APPDATA` / `USERPROFILE` fallback).

#### B. Register and Apply in Spicetify

```powershell
spicetify config custom_apps playlist-studio
spicetify apply
```

> If this is your first time using Spicetify on Windows, run `spicetify backup apply` first. To apply without restarting Spotify, use `spicetify -n apply`. To inspect UI issues in Spotify on Windows, run `spicetify enable-devtools` and press `Ctrl+Shift+I`.

---

### 4. Development Workflow (Live Rebuild)

Use two terminals to iterate quickly on both Linux and Windows:

```bash
# Terminal 1: watch src/, style.css, and manifest.json and redeploy to CustomApps
npm run watch

# Terminal 2: watch CustomApps and live-reload Spotify
spicetify watch -a
```

Before opening a pull request or committing changes, run:

```bash
npm run typecheck
npm run build
```

---

### 5. Where to Start in the Codebase

| File | Responsibility |
| --- | --- |
| [src/index.tsx](src/index.tsx) | Spicetify Custom App entry point (`render()`). |
| [src/App.tsx](src/App.tsx) | Top-level state, undo/redo stack, keyboard shortcuts, workflow execution loop. |
| [src/types.ts](src/types.ts) | TypeScript definitions for nodes, edges, tracks, and settings. |
| [src/storage.ts](src/storage.ts) | `localStorage` persistence, default node data, starter workflow templates. |
| [src/engine.ts](src/engine.ts) | Topological graph execution, set operations, metadata/date filters, sort/limit. |
| [src/spotifyApi.ts](src/spotifyApi.ts) | `Spicetify.Platform` and `Spicetify.GraphQL` wrappers + fallback query hashes. |
| [src/i18n.ts](src/i18n.ts) | English (`en`) and Bahasa Indonesia (`id`) UI strings. |
| [src/components/NodeCanvas.tsx](src/components/NodeCanvas.tsx) | Interactive blueprint canvas (pan/zoom, drag-and-drop, wires, minimap). |
| [src/components/NodeInspector.tsx](src/components/NodeInspector.tsx) | Configuration form for the currently selected node. |
| [src/components/ResultView.tsx](src/components/ResultView.tsx) | Track preview table, play/queue actions, and playlist export. |
| [src/components/Modals.tsx](src/components/Modals.tsx) | Workflow library, save playlist, node inspector modal, help, and settings. |
| [src/style.css](src/style.css) | Blueprint theme styles and animations. |

**Checklist for adding a new node type:**
1. Add the node type and data interface in [src/types.ts](src/types.ts).
2. Add default data in `createDefaultNodeData` in [src/storage.ts](src/storage.ts).
3. Implement execution behavior in [src/engine.ts](src/engine.ts).
4. Add inspector controls in [src/components/NodeInspector.tsx](src/components/NodeInspector.tsx).
5. Add English and Indonesian labels/descriptions in [src/i18n.ts](src/i18n.ts).

---

## Bahasa Indonesia

### 1. Prasyarat

- **Spotify Desktop** ([spotify.com](https://www.spotify.com/))
- **Spicetify CLI** `v2.x` ([spicetify.app](https://spicetify.app/))
- **Node.js** `v18+` dan `npm`

---

### 2. Instalasi di Linux

#### A. Izin Direktori Spotify (Instalasi Native)

Pada instalasi Linux native (misalnya `/opt/spotify/` di Arch/Debian/Ubuntu), Spicetify membutuhkan izin tulis ke folder instalasi Spotify sebelum menjalankan `backup` atau `apply`:

```bash
sudo chmod a+wr /opt/spotify
sudo chmod a+wr /opt/spotify/Apps -R
```

> **Catatan (Flatpak / instalasi kustom):** Spotify versi Flatpak menyimpan file aplikasinya di `~/.var/app/com.spotify.Client/`. Pastikan `spotify_path` dan `prefs_path` di `~/.config/spicetify/config-xpui.ini` sudah sesuai dengan lokasi instalasi Anda.

#### B. Inisialisasi Spicetify (Pengguna Baru)

Jika Anda belum pernah mencadangkan (backup) Spotify dengan Spicetify di perangkat ini:

```bash
spicetify backup apply
```

#### C. Clone, Type-Check, dan Deploy

```bash
git clone https://github.com/aegaramadhan/playlist-studio.git
cd playlist-studio
npm install
npm run typecheck
npm run deploy
```

`build.mjs` otomatis mendeteksi direktori `CustomApps` Spicetify melalui `spicetify path userdata` (dengan fallback ke `$XDG_CONFIG_HOME/spicetify/CustomApps` atau `~/.config/spicetify/CustomApps`). Anda dapat menimpa folder tujuan dengan variabel lingkungan `SPICETIFY_CUSTOM_APPS_DIR`.

#### D. Daftarkan dan Terapkan di Spicetify

```bash
spicetify config custom_apps playlist-studio
spicetify apply
```

Jika Spotify sedang berjalan dan Anda ingin menerapkan perubahan tanpa langsung me-restart Spotify:

```bash
spicetify -n apply
```

Setelah itu, restart Spotify Desktop secara manual agar **Playlist Studio** muncul di sidebar kiri.

#### E. Referensi Path di Linux

| Keperluan | Path |
| --- | --- |
| Konfigurasi Spicetify | `~/.config/spicetify/config-xpui.ini` |
| Hasil deploy Custom App | `~/.config/spicetify/CustomApps/playlist-studio/` |
| File route Spotify hasil patch | `/opt/spotify/Apps/xpui/spicetify-routes-playlist-studio.*` |

#### F. Troubleshooting Linux

- **Permission denied di `/opt/spotify`:** Jalankan ulang `sudo chmod a+wr /opt/spotify && sudo chmod a+wr /opt/spotify/Apps -R` (pembaruan Spotify dapat mereset izin folder).
- **Error `You haven't backed up`:** Jalankan `spicetify backup apply` terlebih dahulu.
- **Aplikasi tidak muncul di sidebar setelah `npm run deploy`:** Pastikan `playlist-studio` terdaftar di `custom_apps` (`spicetify config custom_apps`), pastikan `index.js`, `style.css`, dan `manifest.json` ada di `~/.config/spicetify/CustomApps/playlist-studio/`, lalu jalankan `spicetify apply` dan restart Spotify.
- **Membuka DevTools di Spotify Linux:** Jalankan `spicetify enable-devtools`, restart Spotify, lalu tekan `Ctrl+Shift+I`.

---

### 3. Instalasi di Windows

#### A. Clone, Type-Check, dan Deploy

```powershell
git clone https://github.com/aegaramadhan/playlist-studio.git
cd playlist-studio
npm install
npm run typecheck
npm run deploy
```

Jika execution policy PowerShell memblokir `npm` atau `npx` (skrip `.ps1`):

```powershell
npm.cmd install
.\node_modules\.bin\tsc.cmd --noEmit
node build.mjs --deploy
```

`build.mjs` otomatis mengarah ke `%APPDATA%\spicetify\CustomApps\playlist-studio` melalui `spicetify path userdata` (atau fallback `APPDATA` / `USERPROFILE`).

#### B. Daftarkan dan Terapkan di Spicetify

```powershell
spicetify config custom_apps playlist-studio
spicetify apply
```

> Jika ini pertama kalinya Anda memakai Spicetify di Windows, jalankan `spicetify backup apply` terlebih dahulu. Gunakan `spicetify -n apply` untuk menerapkan tanpa me-restart Spotify. Untuk debugging UI di Windows, jalankan `spicetify enable-devtools` lalu tekan `Ctrl+Shift+I`.

---

### 4. Alur Pengembangan (Live Rebuild)

Gunakan dua terminal untuk pengembangan cepat di Linux maupun Windows:

```bash
# Terminal 1: rebuild & redeploy otomatis saat src/, style.css, atau manifest.json berubah
npm run watch

# Terminal 2: pantau CustomApps dan reload otomatis di Spotify
spicetify watch -a
```

Sebelum melakukan commit atau pull request, pastikan kedua pemeriksaan ini lolos:

```bash
npm run typecheck
npm run build
```

---

### 5. Panduan Awal Kode Sumber

| File | Tanggung Jawab |
| --- | --- |
| [src/index.tsx](src/index.tsx) | Titik masuk Spicetify Custom App (`render()`). |
| [src/App.tsx](src/App.tsx) | State utama, undo/redo, pintasan keyboard, dan eksekusi workflow. |
| [src/types.ts](src/types.ts) | Definisi TypeScript untuk node, edge, track, dan pengaturan. |
| [src/storage.ts](src/storage.ts) | Penyimpanan `localStorage`, data default node, dan template awal. |
| [src/engine.ts](src/engine.ts) | Eksekusi graf topologis, operasi himpunan, filter metadata/tanggal, sort/limit. |
| [src/spotifyApi.ts](src/spotifyApi.ts) | Pembungkus `Spicetify.Platform` & `Spicetify.GraphQL` beserta fallback hash. |
| [src/i18n.ts](src/i18n.ts) | Teks antarmuka bahasa Inggris (`en`) dan bahasa Indonesia (`id`). |
| [src/components/NodeCanvas.tsx](src/components/NodeCanvas.tsx) | Kanvas blueprint interaktif (pan/zoom, drag-and-drop, kabel, minimap). |
| [src/components/NodeInspector.tsx](src/components/NodeInspector.tsx) | Formulir konfigurasi untuk node yang sedang dipilih. |
| [src/components/ResultView.tsx](src/components/ResultView.tsx) | Tabel pratinjau track, aksi putar/antrean, dan ekspor playlist. |
| [src/components/Modals.tsx](src/components/Modals.tsx) | Modal pustaka workflow, simpan playlist, inspeksi node, bantuan, dan pengaturan. |
| [src/style.css](src/style.css) | Gaya tema blueprint dan animasi. |

**Checklist menambah tipe node baru:**
1. Tambahkan tipe dan antarmuka datanya di [src/types.ts](src/types.ts).
2. Tambahkan nilai default di `createDefaultNodeData` pada [src/storage.ts](src/storage.ts).
3. Implementasikan logika eksekusi di [src/engine.ts](src/engine.ts).
4. Tambahkan kontrol konfigurasi di [src/components/NodeInspector.tsx](src/components/NodeInspector.tsx).
5. Tambahkan label dan deskripsi bahasa Inggris & Indonesia di [src/i18n.ts](src/i18n.ts).
