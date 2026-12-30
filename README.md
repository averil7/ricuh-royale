# 🎉 Ricuh Royale

Game party battle royale rintangan 3D yang berjalan langsung di browser (HP & PC).
**2–15 pemain** per room, kustomisasi karakter, dan **set cosplay anime khusus admin**.

- ✅ Gratis, tanpa API key, tanpa database, tanpa akun
- ✅ Ringan: grafis low-poly, tanpa file gambar/suara (semua dibuat lewat kode), ±200 KB setelah gzip
- ✅ Satu server Node.js kecil (HTTP + WebSocket) sekaligus menyajikan halaman game
- ✅ Kontrol keyboard/mouse & layar sentuh (joystick virtual)

## Cara main

| Aksi | PC | HP |
|---|---|---|
| Gerak | WASD / panah | Joystick (sentuh layar kiri) |
| Kamera | Klik layar lalu gerakkan mouse (Esc untuk lepas), atau seret | Seret layar kanan |
| Lompat | Spasi | Tombol ⤒ |
| Dive | Shift / E / klik kiri | Tombol DIVE |
| Emote | 1–4 | Tombol emoji |

**Alur show:** Lobby → Balapan (± 65% lolos) → (Balapan kedua jika ≥ 9 pemain) → Sapu Maut (bertahan) → Lantai Runtuh (final) → 👑 Juara.

- **Main Cepat**: masuk room publik, mulai otomatis 25 detik setelah ada 2 pemain.
- **Buat Room**: room privat dengan kode 4 huruf. Tekan **Salin** untuk membagikan link. Host menekan **Mulai** (sendirian = mode latihan).

## Kode admin & set cosplay

Di menu, tekan **🔑 Kode Admin**, masukkan kode, lalu buka tab **Cosplay ★** di menu Kostum.
Set yang terbuka: Shinobi Oranye, Petarung Aura Emas, Pendekar Haori, Kapten Topi Jerami, Guru Penutup Mata, Pelaut Bulan, Pendekar Jubah Hitam.

Kode dicek di **server**, jadi tidak bisa dibobol lewat inspect element. Atur kodenya lewat environment variable:

```
ADMIN_CODE=kode-rahasia-kamu
```

Kalau tidak diatur, kode bawaannya `RICUH-ADMIN-2026`. **Ganti sebelum deploy!**

## Jalankan di komputer sendiri

Butuh [Node.js](https://nodejs.org) 18 atau lebih baru.

```bash
npm install
npm start
```

Buka http://localhost:3000. Teman di WiFi yang sama bisa ikut lewat `http://IP-komputer-kamu:3000`.

## Deploy gratis

### Opsi 1: Hugging Face Spaces (gratis, tanpa kartu kredit)
1. Daftar di [huggingface.co](https://huggingface.co/join) (cukup email).
2. Buka [huggingface.co/new-space](https://huggingface.co/new-space):
   - **Space name**: `ricuh-royale`
   - **Space SDK**: pilih **Docker** → template **Blank**
   - **Space hardware**: CPU basic (FREE)
   - Visibility: **Public** (supaya teman bisa main)
3. Klik **Create Space**, lalu buka tab **Files** → **Add file → Upload files**.
   Seret semua isi folder proyek (kecuali `node_modules`) termasuk folder `public`, lalu **Commit**.
   File `README.md` bawaan Space jangan diganti dengan README proyek ini.
4. Tab **Settings → Variables and secrets → New secret**: nama `ADMIN_CODE`, isi kode rahasiamu.
5. Tunggu status **Running** (±2–3 menit). Link untuk teman:
   `https://NAMA-AKUN-ricuh-royale.hf.space` (lebih lega daripada membuka lewat halaman Space).

> Space gratis tidur setelah ±48 jam tanpa pengunjung dan bangun lagi saat dibuka.

### Opsi 2: Render.com
1. Upload folder ini ke repository GitHub.
2. Masuk ke [render.com](https://render.com) (gratis) → **New → Blueprint** → pilih repository tadi.
   Render membaca `render.yaml` otomatis.
3. Isi `ADMIN_CODE` saat diminta → **Apply**.
4. Selesai. Game bisa dibuka di `https://ricuh-royale-xxxx.onrender.com`.

> Render kadang meminta kartu kredit untuk verifikasi (sering terpicu oleh VPN). Kalau tidak mau, pakai Opsi 1.
> Paket gratis Render "tidur" setelah 15 menit tanpa pengunjung. Saat dibuka lagi, butuh ±30–60 detik untuk bangun (tulisan "Menghubungkan ke server..." di menu).

### Opsi 3: Hosting lain yang mendukung Node.js + WebSocket
Bisa juga di Koyeb, Fly.io, Railway, VPS, dan lain-lain. Perintahnya:
- Build: `npm install`
- Start: `npm start`
- Port: dibaca dari env `PORT` (bawaan 3000)

Sudah tersedia `Dockerfile` untuk hosting berbasis Docker.

> ⚠️ Hosting statis saja (GitHub Pages, Netlify, Vercel) **tidak cukup**, karena multiplayer butuh server WebSocket yang terus menyala.

## Struktur proyek

```
server.js              Server HTTP + WebSocket (room, ronde, eliminasi, kode admin)
public/index.html      Halaman game
public/style.css       Tampilan UI
public/shared/data.js  Data bersama: daftar kostum, ronde, validasi
public/js/main.js      Alur UI & jaringan
public/js/game.js      Render, kamera, interpolasi pemain
public/js/physics.js   Fisika ringan buatan sendiri
public/js/levels.js    Peta: Bukit Ricuh, Jembatan Goyang, Sapu Maut, Lantai Runtuh, Lobby
public/js/character.js Karakter + topi, aksesoris, cosplay
public/vendor/         three.js (sudah disertakan, tidak perlu CDN)
```

### Menambah kostum
Tambahkan item di `public/shared/data.js` (`HATS`, `EXTRAS`, atau `COSTUMES` dengan `admin: true`),
lalu bentuknya di `public/js/character.js` (`addHat`, `addExtra`, atau objek `COSTUME`).

## Catatan
- Set cosplay adalah versi "jelly" bergaya umum yang terinspirasi arketipe anime populer, tanpa logo atau nama karakter resmi. Kalau game ini dipublikasikan secara komersial, sebaiknya tetap pakai desain orisinal.
- Pergerakan pemain dihitung di perangkat masing-masing (seperti kebanyakan game party di browser), jadi game ini cocok untuk bermain dengan teman, bukan turnamen kompetitif yang butuh anti-cheat.
