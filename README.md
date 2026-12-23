# 💉 Darvina — 3D Tattoo Preview

A 3D tattoo preview web app ([Three.js](https://threejs.org)) with a **PHP + MySQL backend**:
admin panel, user account panel, and an interactive editor + gallery.

Built entirely with vanilla JS (no framework) and a purpose-built PHP API.

---

## ✨ Features

- **3D body model** with positionable, scalable, rotatable tattoos printed into the skin texture (glTF model + custom skin shader)
- **Tattoo gallery** — built-in SVGs plus database-driven designs (with graceful fallback when there is no DB)
- **Editor** — smooth body-focus ghost fade, skin texture options, undo/reset, save & reopen (`#saved=ID`)
- **Admin Panel** (`admin/`) — dashboard stats, designs & categories, uploaded files, users & roles,
  user requests, site content, settings, backup/restore (export/import JSON)
- **User Panel** (`account/`) — profile, my designs, favorites, my requests
- **Site info page** (`site/`)
- **Security defaults** — bcrypt/argon2 password hashing, HttpOnly + SameSite sessions,
  CSRF tokens on all mutating requests, PDO prepared statements, upload validation

---

## ⚙️ Tech Stack

- **Frontend:** Vanilla JS (ES modules), Three.js (r1xx, bundled under `vendor/`)
- **Backend:** PHP 8+ (`pdo_mysql`), MySQL 5.7+ / MariaDB
- No build step — clone and serve.

---

## 🚀 Quick Start (local — XAMPP)

```bash
git clone https://github.com/satouhacker369/apptatoo.git
# put the folder contents into your webroot, e.g. C:\xampp\htdocs\apptatoo
```

1. Make sure the `api/` and `uploads/` folders are writable by PHP.
2. Open `http://localhost/apptatoo/api/install.php` in your browser.
3. Enter your database credentials (or enable *auto-create database*) → **Connect & continue**.
4. Create the first admin (name / email / password) → **Install & create admin**.
5. **Delete `api/install.php` after install** (security).
6. Admin: `http://localhost/apptatoo/admin/`  ·  User: `http://localhost/apptatoo/account/`

### Without XAMPP — one command

```bash
node tools/run.mjs      # Windows: .\run.cmd
```

Starts the front end and, if PHP 8+ is installed, the PHP backend behind the same address
(default `http://127.0.0.1:8080/`, next free port if busy). Needs Node.js. MySQL must already be running.
Options: `--port 9000`, `--no-open`; set `PHP_BIN` to choose a specific PHP. For local development only.

### Without XAMPP — PHP built-in server

```bash
php -S localhost:8080
# then open http://localhost:8080/api/install.php
```

---

## ☁️ Deploying on a shared PHP host

1. Upload all files (do **not** upload an existing `api/config.local.php` if any).
2. Make `api/` and `uploads/` writable (e.g. 755/764).
3. Open `api/install.php` and follow the same install steps, using your host's DB host instead of `127.0.0.1`.
4. Delete `api/install.php` afterwards.

> The app works in **fallback mode** without a database — the gallery and editor still run standalone.

---

## 🔐 Configuration

- The installer writes `api/config.local.php` (git-ignored).
- Without it, values come from environment variables:
  `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASS`, `APP_ENV`.
- Example file: `api/config.sample.local.php`.

---

## 🧪 QA / Tests

```bash
# PHP lint
php -l api/*.php

# API smoke test (needs curl + jq or python3)
bash tests/api.sh http://localhost/apptatoo/api admin@example.com "Admin123" user@example.com "User123"
```

---

## 📚 Docs

- [LOCAL_SETUP.md](LOCAL_SETUP.md) — full Persian installation & deployment guide (install, DB config, security, manual QA checklist)
- Pull-request/feature status & history: `DARVINA_*` markdown files in the repo root.

## 🙏 Credits

- Body meshes, rig, skins, hair: [MakeHuman / MPFB](https://github.com/makehumancommunity/mpfb2), CC0 1.0. Built by `tools/body-builder` (sources and hashes in `sources.json`).
- `assets/models/standing_man.glb` (no longer used by the app): "Standing Man" by zhuoyi0904, [Sketchfab](https://sketchfab.com/3d-models/standing-man-8401da7cb2564fc08681836cbeff39bc), CC BY 4.0.
- Sample designs in `assets/tattoos/*.webp`: original, drawn by `tools/designs`.

## 📄 License

All rights reserved — personal/project use. Contact the owner for reuse.
