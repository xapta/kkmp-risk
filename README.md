# KKMP Risiko — Sistem Pengelolaan Risiko Piutang

Aplikasi web untuk mengelola risiko piutang (penjualan bertempo ke warung anggota) pada
Koperasi Kelurahan Merah Putih. Aplikasi ini diturunkan dari buku ajar **Manajemen Risiko Sektor
Publik (STAN – STRASP – MRSP)** dan memakai contoh KKMP Sadar Sejahtera. Ada dua sisi:

- **Tata kelola risiko (risk governance).** Aplikasi mencakup kepemilikan risiko dan matriks
  kewenangan, kapasitas, selera, dan toleransi risiko, laporan tiga batas mingguan, eskalasi,
  serta pengawasan model tiga lini.
- **Register risiko.** Aplikasi mencakup konteks dan kriteria, penilaian K×D dengan aturan
  pengaman, kendali dan risiko residual, prioritas berlapis, perlakuan risiko, dan KRI.

Platform yang dipakai: Firebase (Auth, Firestore, Cloud Functions v2, Hosting, Secret Manager)
dan GitHub Actions (CI, pratinjau PR, deploy).

---

## Fitur dan rujukan buku ajar

| Kebutuhan | Implementasi | Rujukan |
|---|---|---|
| Kepemilikan risiko & kewenangan | Matriks *mengusulkan → memutuskan → mencatat → mengawasi*. Server menegakkan **pemisahan fungsi**: satu orang tidak boleh memegang dua peran pada satu keputusan. Keputusan bersyarat memuat syarat yang dapat diperiksa. | Tabel III.2 |
| Model tiga lini | Peran pengurus/manajer = lini 1, bendahara = lini 2, pengawas = lini 3, Rapat Anggota = badan pengatur. | Tabel V.2 |
| Kapasitas, selera, toleransi | Kapasitas likuiditas = kas − (opex + angsuran) + fasilitas belum dipakai. Kapasitas modal = ekuitas − simpanan pokok. Selera 100 jt, toleransi 115 jt, batas konsentrasi 5/10 jt, tempo maksimal 14 hari. | Tabel IV.2–IV.4 |
| Tiga batas mingguan | Piutang beredar, rasio lewat jatuh tempo > 14 hari, dan rasio cakupan kas. Zona kuning lebih dari 2 minggu berturut-turut diperlakukan merah. | Tabel IV.4, VI.2 |
| Eskalasi otomatis | Kuning: pengurus usaha, paling lambat 7 hari. Merah: rapat pengurus paling lambat 3 hari, dan **tempo baru dibekukan**. Tenggat yang terlewat memberi tahu pengawas. | Tabel IV.7, VI.5 |
| Temuan pengawas | Format kondisi–kriteria–sebab–akibat–rekomendasi. Temuan yang tidak berubah selama 2 laporan ditandai basi. | Tabel V.4 |
| Konteks & kriteria | 7 area dampak × 5 tingkat dan 5 tingkat kemungkinan. Matriks K×D: Rendah 1–7, Sedang 8–14, Tinggi 15–25. Kriteria sementara wajib punya tanggal tinjau. | Tabel VII.9–VII.14 |
| Register risiko | Risiko inheren → kendali (jenis, efektivitas 1–5, status bukti F/P/I/A) → residual yang dihitung server, prioritas berlapis, peta risiko, risiko positif (peluang), riwayat versi, dan tinjauan oleh orang lain. | Bab VII–VIII |
| Perlakuan & KRI | Opsi perlakuan, KRI mendahului dan tertinggal dengan batas aman, peringatan, dan atas, tindakan pertama, serta jadwal pelaporan. | Tabel IX.1–IX.7 |
| **Dasbor real-time** | Listener Firestore `onSnapshot`. Metrik dihitung ulang oleh trigger setiap kali piutang atau kas berubah. | — |
| **Dasbor eksekutif** | KPI, peta risiko inheren → residual, prioritas, tren, dan **ringkasan naratif otomatis**. | — |
| **Notifikasi otomatis debitur** | Pengingat H-3, jatuh tempo, lewat 1/7/14 hari, pembayaran diterima, tempo disetujui, dan janji bayar diingkari. Kanal WhatsApp/SMS (gerbang HTTP) dan email (ekstensi Trigger Email). Pengiriman dideduplikasi. | — |
| **AI prediktif gagal bayar** | Regresi logistik yang dapat dijelaskan, dengan 11 fitur termasuk KRI mendahului. Model dilatih dari riwayat koperasi tanpa kebocoran data, divalidasi pada holdout 80/20 (AUC dan Brier), dan hanya diadopsi bila tidak lebih buruk. Hasilnya probabilitas gagal bayar (PD) per debitur, kontribusi fitur, rekomendasi, dan perkiraan kerugian. | — |
| **Akses berbasis peran** | 9 peran (custom claims). Ada ACL per aksi di `rpc`, aturan Firestore yang hanya mengizinkan baca sesuai peran, dan penjaga rute di klien. Admin TI **tidak** dapat membaca data nasabah. | — |
| **Pelaporan** | Laporan eksekutif, bulanan, mingguan, umur piutang, register, dan pengawasan. Laporan disusun otomatis lewat jadwal (harian 06.00, mingguan Sabtu 18.00, bulanan tanggal 1 WIB). | Tabel IX.7 |
| **Ekspor audit** | CSV, XLSX, PDF, dan JSON. Setiap berkas memuat hash SHA-256, dan setiap ekspor tercatat di log audit. | — |
| **Enkripsi** | Data pribadi debitur (NIK, telepon, alamat, email) dienkripsi **AES-256-GCM per field** dengan kunci di Secret Manager. Pembukaan data wajib menyertakan alasan dan diaudit. Lalu lintas jaringan memakai TLS, dan Hosting memasang header keamanan dan CSP. | — |
| **Log aktivitas** | Semua aksi dan semua perubahan dokumen dicatat dalam **rantai hash SHA-256** (`auditLogs`). Keutuhan rantai dapat diverifikasi dari aplikasi. | — |
| **Integrasi API** | REST `/api/v1` dengan API key yang di-hash dan diberi scope, batas laju 60/menit, OpenAPI 3 (`docs/openapi.json`), serta **webhook bertanda tangan HMAC-SHA256** untuk 9 jenis peristiwa. | — |

> **Catatan jujur tentang enkripsi.** Enkripsi yang dipakai adalah enkripsi di sisi server per
> field ditambah TLS. Ini **bukan** enkripsi *end-to-end* dalam arti ketat, karena server harus
> membuka nomor telepon untuk mengirim notifikasi. Data pribadi tidak pernah tersimpan sebagai
> teks biasa di Firestore. Tidak ada peran klien yang dapat membacanya langsung, dan setiap
> pembukaan tercatat. Firestore juga mengenkripsi data saat disimpan (*at rest*).

## Arsitektur singkat

```
web/ (React + Vite) ──onSnapshot (baca, sesuai rules)──► Firestore
   │                                                     ▲
   └── httpsCallable rpc(action, data) ──► Cloud Functions (asia-southeast2)
                                            ├─ api/rpc.js      ACL peran → aksi (tulis + audit)
                                            ├─ api/rest.js     REST /api/v1 (API key + scope)
                                            ├─ triggers/       audit perubahan, metrik real-time, kirim outbox
                                            ├─ scheduled/      harian · mingguan · bulanan
                                            └─ domain/         logika murni dari buku ajar (dipakai juga oleh web)
```

Rincian lengkap ada di [docs/ARSITEKTUR.md](docs/ARSITEKTUR.md).

## Menjalankan secara lokal (Emulator Suite)

Prasyarat: Node 20+ dan Java 11+ (untuk emulator Firestore).

```bash
npm run install:all
```

```bash
printf 'PII_KEY=%s\nWA_GATEWAY_TOKEN=-\n' "$(openssl rand -base64 32)" > functions/.secret.local
```

```bash
cp web/.env.example web/.env.development.local
```

```bash
npx firebase emulators:start --only auth,firestore,functions --project demo-kkmp
```

Di terminal lain:

```bash
npm run seed
```

```bash
npm run web
```

Buka http://localhost:5173. Semua akun demo memakai kata sandi `kkmp12345`:

| Email | Peran |
|---|---|
| ketua@kkmp.test | Ketua pengurus |
| usaha@kkmp.test | Pengurus bidang usaha |
| bendahara@kkmp.test | Bendahara |
| manajer@kkmp.test | Manajer unit distribusi |
| penjualan@kkmp.test | Petugas penjualan |
| adm@kkmp.test | Petugas administrasi |
| pengawas@kkmp.test | Pengawas |
| auditor@kkmp.test | Auditor (baca saja) |
| admin@kkmp.test | Administrator TI |

Data contoh mengikuti simulasi buku ajar:

- 30 warung dengan piutang beredar sekitar 118–120 jt, sehingga melewati toleransi 115 jt.
- 7 laporan batas mingguan.
- Eskalasi dan temuan pengawas.
- Register risiko P1–P3 dan L1–L6.

Coba dua tombol berikut sebagai bendahara:

- "Jalankan pemantauan harian": mengirim pengingat ke debitur dan memberi skor AI.
- "Susun laporan batas minggu ini".

## Pengujian

```bash
npm --prefix functions test
```

Ini menjalankan 12 uji logika domain, dicocokkan dengan angka buku ajar: kapasitas 132/150 jt,
simulasi Juni H-K-M, aturan durasi kuning, residual L1–L6, dan prioritas L2–L3–L6.

```bash
npm run test:rules
```

Ini menjalankan 10 uji aturan keamanan Firestore di emulator.

```bash
npm run lint
```

Ini memeriksa sintaks dan memuat semua modul Functions.

## Deploy ke Firebase

> **Bukan programmer?** Ikuti [docs/PANDUAN-PEMULA.md](docs/PANDUAN-PEMULA.md). Semua langkah dilakukan lewat browser,
> dan workflow `Deploy` menyiapkan API serta rahasia `PII_KEY` secara otomatis. Langkah manual di bawah ini untuk programmer.

1. Buat proyek Firebase (paket Blaze, karena dibutuhkan untuk Functions dan Secret Manager).
   Aktifkan Authentication (Email/Password, dan Google bila perlu) serta Firestore. Isi
   `.firebaserc` (`staging`, `production`).
2. Buat rahasia server:

   ```bash
   npx firebase functions:secrets:set PII_KEY --project <id-proyek>
   ```

   Isi `PII_KEY` dengan keluaran `openssl rand -base64 32`. **Simpan cadangannya.** Data pribadi
   tidak dapat dibuka tanpa kunci ini.

   ```bash
   npx firebase functions:secrets:set WA_GATEWAY_TOKEN --project <id-proyek>
   ```

   Isi `WA_GATEWAY_TOKEN` dengan token gerbang WhatsApp/SMS, atau `-` bila belum ada.
3. Parameter non-rahasia ada di `functions/.env.<id-proyek>`:
   - `WA_GATEWAY_URL`: endpoint POST `{to, message, channel, reference}`. Bila kosong, pesan berstatus *simulasi*.
   - `WA_GATEWAY_AUTH_HEADER`: nama header untuk token.
4. Untuk email, pasang ekstensi **Trigger Email** (`firebase/firestore-send-email`) dengan koleksi `mail`.
5. Deploy:

   ```bash
   npm run build && npx firebase deploy --project <id-proyek>
   ```

6. Jadikan pengguna pertama admin. Jalankan skrip ini sekali dengan kredensial admin SDK:

   ```bash
   node -e "import('firebase-admin/app').then(async({initializeApp})=>{initializeApp();const{getAuth}=await import('firebase-admin/auth');const u=await getAuth().getUserByEmail(process.argv[1]);await getAuth().setCustomUserClaims(u.uid,{role:'admin'})})" email@anda
   ```

   Setelah itu, peran lain diatur dari menu **Pengguna & peran**.

## Alur kerja GitHub

| Workflow | Pemicu | Isi |
|---|---|---|
| `ci.yml` | PR dan push ke `main` | Lint, uji domain, uji aturan di emulator, build web, audit dependensi |
| `deploy-preview.yml` | PR | URL pratinjau Firebase Hosting (7 hari), dikomentari otomatis di PR |
| `deploy.yml` | push ke `main` → environment `production`; bisa juga dijalankan manual | Uji, build, `firebase deploy` untuk rules, indeks, Functions, dan Hosting |
| `make-admin.yml` | manual | Menjadikan akun yang sudah pernah masuk sebagai Administrator |
| `dependabot.yml` | mingguan | Pembaruan dependensi Firebase dan React |

Pengaturan di GitHub (**Settings → Secrets and variables → Actions**, tingkat repositori):

- **Secret** `FIREBASE_SERVICE_ACCOUNT`: JSON akun layanan. Workflow `Deploy` juga mengaktifkan API
  dan membuat rahasia di Secret Manager, sehingga akun ini memerlukan peran yang luas. Paling
  sederhana adalah *Owner*. Alternatifnya, gabungan berikut: Firebase Admin, Cloud Functions Admin,
  Cloud Run Admin, Secret Manager Admin, Service Usage Admin, Service Account User, dan Project IAM Admin.
- **Variables**:
  - `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
    `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.
  - Opsional: `WA_GATEWAY_URL` dan `WA_GATEWAY_AUTH_HEADER`.
  - Selama `VITE_FIREBASE_PROJECT_ID` kosong, workflow pratinjau dan deploy dilewati.
- Job deploy memakai environment GitHub `production`, yang dibuat otomatis oleh GitHub. Tambahkan
  *required reviewers* di **Settings → Environments → production** bila deploy perlu persetujuan.
- Proyek terpisah untuk staging (opsional): buat environment `staging` dengan variabel dan secret
  sendiri, lalu jalankan `Deploy` secara manual dengan target `staging`. Variabel tingkat environment
  menimpa variabel tingkat repositori saat job berjalan.

## Integrasi API (ringkas)

API key dibuat di menu **Integrasi API & webhook** (admin). Kunci hanya ditampilkan sekali dan
disimpan sebagai hash.

```bash
curl -H "x-api-key: kkmp_xxx" https://<domain>/api/v1/metrics
```

```bash
curl -H "x-api-key: kkmp_xxx" -H "content-type: application/json" \
  -d '{"invoiceId":"...","amount":500000,"externalRef":"BANK-123"}' https://<domain>/api/v1/payments
```

Webhook dikirim dengan header `x-kkmp-event`, `x-kkmp-timestamp: <ts>`, dan
`x-kkmp-signature: sha256=<hmac>`, dengan `hmac = HMAC-SHA256(secret, "<ts>.<body>")`. Verifikasi tanda tangan itu dan tolak *timestamp*
yang berusia lebih dari 5 menit. Spesifikasi lengkapnya ada di `docs/openapi.json` atau
`GET /api/v1/openapi.json`.

## Struktur folder

```
functions/          Cloud Functions (Node 20, ESM)
  src/domain/       logika buku ajar: kriteria, kendali, batas, piutang & kewenangan, prediktif, KRI
  src/actions/      aksi bisnis (dipanggil via rpc)
  src/api/          rpc (callable), REST, OpenAPI
  src/lib/          kripto, audit berantai, notifikasi, webhook, metrik
  src/triggers/     trigger Firestore
  src/scheduled/    tugas terjadwal
  test/             uji domain
web/                React + Vite (dasbor, register, tata kelola, laporan)
tests/              uji aturan Firestore
scripts/seed.mjs    data contoh untuk emulator
firestore.rules     RBAC baca-saja di klien
.github/            CI/CD, Dependabot, templat PR
```
