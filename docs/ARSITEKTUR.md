# Arsitektur KKMP Risiko

## 1. Prinsip desain

1. **Logika buku ajar ada di satu tempat.** Logika itu tinggal di `functions/src/domain/`. Isinya
   fungsi murni tanpa Firebase, diuji dengan angka buku. Klien web memakai modul yang sama lewat
   alias Vite `@domain`, untuk pratinjau seperti klasifikasi tempo dan matriks K×D. Server tetap
   menjadi sumber kebenaran.
2. **Klien hanya membaca.** Semua penulisan melewati callable `rpc`. `rpc` memeriksa peran (ACL),
   menegakkan matriks kewenangan dan pemisahan fungsi, lalu menulis log audit. Rules Firestore
   menolak semua penulisan dari klien.
3. **Real-time tanpa polling.** Klien memakai listener `onSnapshot`. Trigger `onInvoiceWrite` dan
   `onCashWrite` menghitung ulang `metrics/current` setiap kali data sumber berubah.
4. **Sinyal, bukan putusan otomatis.** Skor AI dan zona batas memicu notifikasi dan eskalasi.
   Keputusan tetap diambil pemilik risiko sesuai Tabel III.2. Sistem tidak pernah menolak tempo
   secara otomatis. Pembekuan tempo baru saat zona merah adalah keputusan kebijakan dari Tabel IV.7.

## 2. Koleksi Firestore

| Koleksi | Isi | Dibaca oleh |
|---|---|---|
| `debtors` (+ `promises`, `cashPurchases`) | Profil warung. `pii` = ciphertext AES-256-GCM. Ringkasan eksposur dan skor PD. | Peran bisnis |
| `invoices`, `payments` | Piutang dan pembayaran (idempoten per `externalRef`) | Peran bisnis |
| `decisions` | Usulan → keputusan → pencatatan, dengan identitas tiap pelaku | Peran bisnis |
| `metrics/current` | Portofolio, umur piutang, tiga batas, zona efektif, KRI mendahului, daftar pantau | Peran bisnis |
| `limitReports`, `escalations`, `findings` | Tata kelola mingguan dan pengawasan | Peran bisnis |
| `capacity`, `settings/*` | Kapasitas, posisi kas, batas aktif, bendera pembekuan | Manajemen |
| `riskContext`, `risks` (+ `versions`), `kris` (+ `readings`) | Register risiko | Peran bisnis (riwayat: manajemen) |
| `models`, `predictionRuns` | Model AI dan riwayat pelatihan | Manajemen |
| `reports` | Laporan tersusun (JSON) dan narasi otomatis | Manajemen |
| `outbox`, `mail` | Antrean pesan ke debitur | Manajemen / ekstensi |
| `notifications` | Notifikasi internal per peran | Peran yang dituju |
| `auditLogs`, `auditMeta/head` | Rantai hash audit | Admin, pengawas, auditor, ketua |
| `apiKeys`, `apiLogs`, `webhooks` (+ `deliveries`) | Integrasi | Admin (log: admin & auditor) |

## 3. Keamanan

- **Autentikasi.** Firebase Auth. Peran disimpan sebagai *custom claim* `role` dan diatur oleh
  admin lewat `users.setRole`. Saat peran berubah, *refresh token* dicabut.
- **Otorisasi berlapis.**
  1. Penjaga rute di UI.
  2. Rules Firestore yang hanya mengizinkan baca per peran.
  3. ACL aksi di `rpc`.
  4. Pemeriksaan pemisahan fungsi per keputusan.
- **Kerahasiaan data pribadi.**
  - Data pribadi dienkripsi AES-256-GCM dengan AAD konteks (`kkmp-pii`) dan `kid` (sidik kunci) untuk rotasi kunci.
  - `PII_KEY` tinggal di Secret Manager.
  - Pembukaan data hanya lewat `debtors.revealPII`. Aksi ini mewajibkan alasan, dibatasi
    perannya, dan diaudit.
  - REST API hanya mengembalikan data yang disamarkan.
- **Integritas log.** Setiap entri berisi `seq`, `prevHash`, dan
  `hash = SHA-256(prevHash + canonical(entry))`. Entri ditulis dalam transaksi bersama
  `auditMeta/head`. `audit.verify` menelusuri ulang rantai. Trigger `auditDataChange` mencatat
  setiap perubahan dokumen, termasuk perubahan dari luar `rpc`.
- **Transport & peramban.** HTTPS, HSTS, CSP, `X-Frame-Options: DENY`, `nosniff`, dan
  `Referrer-Policy` (lihat `firebase.json`).
- **API.** Kunci disimpan sebagai SHA-256 dan diberi scope. Batas laju 60 permintaan per menit
  per kunci. Setiap panggilan dicatat di `apiLogs`.

## 4. Model AI gagal bayar

- **Label.** Sebuah piutang dihitung gagal bayar bila dihapus, atau terlambat lebih dari 30 hari.
- **Fitur.** Ada 11 fitur, dihitung dari kondisi debitur *sebelum* piutang terbit:
  - Riwayat keterlambatan, perpanjangan tempo, dan janji bayar yang diingkari.
  - Pemakaian batas konsentrasi dan pertumbuhan eksposur.
  - Status warung baru, belum 3× beli tunai, dan tempo tanpa cek riwayat (KRI mendahului).
- **Model.** Regresi logistik dengan prior pakar sebagai titik awal. Pelatihan memakai *gradient
  descent* dengan regularisasi L2 ke arah prior.
- **Tata kelola model.**
  - Holdout 80/20 dengan ukuran AUC dan Brier.
  - Minimal 30 sampel dan 5 kasus positif.
  - Model baru hanya diadopsi bila AUC-nya tidak lebih buruk dari model aktif.
  - Pelatihan ulang dijadwalkan bulanan, dan setiap versi dicatat.
- **Keluaran.**
  - PD per debitur dan pita risiko (rendah, sedang, tinggi, sangat tinggi).
  - Pemicu utama, dari kontribusi fitur.
  - Rekomendasi tindakan.
  - Perkiraan kerugian Σ PD × eksposur.

## 5. Tugas terjadwal (WIB)

| Jadwal | Fungsi | Isi |
|---|---|---|
| Setiap hari 06.00 | `dailyMonitoring` | Pengingat debitur, janji bayar yang diingkari, tenggat eskalasi, skor ulang AI, hitung ulang metrik |
| Sabtu 18.00 | `weeklyLimitReport` | Laporan tiga batas dan eskalasi otomatis |
| Tanggal 1, 07.00 | `monthlyReporting` | Laporan bulanan dan eksekutif, pelatihan ulang model |

## 6. Peristiwa webhook

`limit.zone_changed`, `escalation.created`, `escalation.overdue`, `debtor.risk_band_changed`,
`payment.recorded`, `invoice.overdue`, `decision.recorded`, `risk.updated`, `report.generated`.
