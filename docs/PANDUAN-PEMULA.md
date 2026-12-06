# Panduan Langkah demi Langkah (untuk non-programmer)

Panduan ini membawa Anda dari kode di GitHub sampai aplikasi **KKMP Risiko** bisa dibuka di
internet. Semua langkah dilakukan lewat **browser** dan **tidak perlu mengetik perintah apa pun**.

- **Waktu yang dibutuhkan:** sekitar 45–60 menit.
- **Yang perlu disiapkan:**
  - Akun Google, misalnya Gmail.
  - Akun GitHub. Repositori `xapta/kkmp-risk` sudah ada.
  - **Kartu debit/kredit** untuk mengaktifkan paket Firebase **Blaze**. Cloud Functions hanya
    tersedia di paket ini. Paket Blaze punya kuota gratis bulanan yang biasanya cukup untuk
    koperasi kecil. Biaya baru muncul bila pemakaian melewati kuota. Di Langkah 4 kita pasang
    peringatan anggaran agar tidak ada kejutan.

> Tips: buka dua tab browser. Tab pertama untuk panduan ini, tab kedua untuk Firebase/GitHub.
> Nama tombol di layar mungkin berbahasa Inggris. Panduan ini menuliskan nama aslinya **dalam
> huruf tebal**.

---

## Bagian A — Membuat proyek Firebase

### Langkah 1. Buat proyek
1. Buka **https://console.firebase.google.com** dan masuk dengan akun Google Anda.
2. Klik **Create a project** (atau **Add project**).
3. Isi nama proyek, misalnya `kkmp-risiko`. Di bawah nama akan muncul **Project ID**, misalnya
   `kkmp-risiko-a1b2c`. **Catat Project ID ini.** Anda akan memakainya beberapa kali.
4. Google Analytics boleh dimatikan. Klik **Create project** dan tunggu sampai selesai, lalu klik
   **Continue**.

### Langkah 2. Aktifkan paket Blaze
1. Di kiri bawah ada tulisan **Spark** (paket gratis). Klik **Upgrade**.
2. Pilih **Blaze**, lalu ikuti petunjuk untuk menambahkan akun penagihan (*billing account*) dan kartu.
3. Bila ditanya batas anggaran, isi angka yang wajar, misalnya setara Rp150.000 per bulan.

### Langkah 3. Buat database Firestore
1. Menu kiri: **Build → Firestore Database → Create database**.
2. **Location**: pilih **asia-southeast2 (Jakarta)**. Lokasi ini tidak dapat diubah kemudian.
3. Pilih **Start in production mode**, lalu klik **Create**.

### Langkah 4. Aktifkan cara masuk (login)
1. Menu kiri: **Build → Authentication → Get started**.
2. Pada tab **Sign-in method**:
   - Klik **Email/Password**, aktifkan (**Enable**), lalu klik **Save**.
   - Klik **Add new provider → Google**, aktifkan, pilih email dukungan (email Anda), lalu klik **Save**.

### Langkah 5. Aktifkan Hosting
1. Menu kiri: **Build → Hosting → Get started**.
2. Klik **Next** terus sampai selesai. Perintah yang ditampilkan **tidak perlu** dijalankan,
   karena GitHub yang akan melakukannya.

### Langkah 6. Daftarkan aplikasi web dan salin konfigurasinya
1. Klik ikon roda gigi ⚙️ di samping **Project Overview**, lalu pilih **Project settings**.
2. Gulir ke bagian **Your apps** dan klik ikon **`</>`** (Web).
3. Isi nama aplikasi, misalnya `kkmp-web`. **Jangan** centang Firebase Hosting di sini. Klik
   **Register app**.
4. Akan muncul kode berisi `firebaseConfig`, kira-kira seperti ini:
   ```
   apiKey: "AIza....",
   authDomain: "kkmp-risiko-a1b2c.firebaseapp.com",
   projectId: "kkmp-risiko-a1b2c",
   storageBucket: "kkmp-risiko-a1b2c.firebasestorage.app",
   messagingSenderId: "1234567890",
   appId: "1:1234567890:web:abcd..."
   ```
   **Salin keenam nilai ini ke Notepad**, tanpa tanda kutip. Anda akan memakainya di Bagian C.

---

## Bagian B — Membuat "kunci akses" untuk GitHub

Agar GitHub boleh memasang aplikasi ke Firebase, kita membuat **akun layanan** (*service account*)
beserta kuncinya.

### Langkah 7. Buat akun layanan
1. Buka **https://console.cloud.google.com/iam-admin/serviceaccounts**.
2. Di bagian atas, pastikan proyek yang terpilih adalah proyek Anda (`kkmp-risiko-...`).
3. Klik **+ Create service account**.
   - **Name**: `github-deploy`. Klik **Create and continue**.
   - **Role**: pilih **Basic → Owner**, lalu klik **Continue** dan **Done**.

> Peran *Owner* dipakai agar langkahnya sederhana dan pasti berhasil. Konsekuensinya, kunci ini
> sangat berkuasa. Simpan hanya di GitHub Secrets (Langkah 9) dan **jangan pernah dikirim ke
> siapa pun**. Programmer dapat mempersempit perannya nanti.

### Langkah 8. Unduh kuncinya
1. Klik akun `github-deploy` yang baru dibuat, lalu buka tab **Keys**.
2. Klik **Add key → Create new key**, pilih **JSON**, lalu klik **Create**. Sebuah berkas `.json`
   akan terunduh ke komputer Anda.
3. Buka berkas itu dengan Notepad. Isinya diawali `{ "type": "service_account", ...`. Biarkan
   terbuka untuk Langkah 9.

---

## Bagian C — Mengisi pengaturan di GitHub

### Langkah 9. Simpan kunci sebagai *Secret*
1. Buka **https://github.com/xapta/kkmp-risk/settings/secrets/actions**.
2. Pada tab **Secrets**, klik **New repository secret**.
   - **Name**: `FIREBASE_SERVICE_ACCOUNT`
   - **Secret**: tempel **seluruh isi** berkas JSON dari Langkah 8, dari `{` sampai `}`.
   - Klik **Add secret**.
3. Setelah itu, **hapus berkas JSON** dari folder Unduhan komputer Anda.

### Langkah 10. Isi enam *Variables*
Masih di halaman yang sama, buka tab **Variables** dan klik **New repository variable** untuk
setiap baris berikut. Nilainya diambil dari Notepad di Langkah 6.

| Name (ketik persis) | Value (dari `firebaseConfig`) |
|---|---|
| `VITE_FIREBASE_API_KEY` | nilai `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | nilai `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | nilai `projectId` |
| `VITE_FIREBASE_STORAGE_BUCKET` | nilai `storageBucket` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | nilai `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | nilai `appId` |

Pastikan tidak ada spasi atau tanda kutip yang ikut tersalin.

---

## Bagian D — Memasang aplikasi

### Langkah 11. Gabungkan (merge) pull request
1. Buka **https://github.com/xapta/kkmp-risk/pull/1**.
2. Gulir ke bawah, klik **Merge pull request**, lalu **Confirm merge**.
3. Penggabungan ini otomatis menjalankan workflow **Deploy**. Pantau di tab **Actions**. Prosesnya
   sekitar 5–10 menit. Pada deploy pertama, workflow ini juga:
   - mengaktifkan layanan Google Cloud yang diperlukan; dan
   - membuat **kunci enkripsi data nasabah** (`PII_KEY`) secara acak, yang tersimpan aman di
     Google Secret Manager.

   **Jangan pernah menghapus atau mengganti `PII_KEY`.** Bila kunci itu hilang atau berubah, data
   nasabah yang sudah tersimpan tidak bisa dibuka lagi.
4. Bila muncul ✅ hijau, aplikasi Anda sudah online di:
   **`https://<Project-ID>.web.app`**, misalnya `https://kkmp-risiko-a1b2c.web.app`.

> **Deploy pertama gagal (❌)?** Hal ini cukup umum, karena Google butuh beberapa menit untuk
> menyiapkan izin pada proyek baru. Tunggu 5 menit, buka run yang gagal, lalu klik **Re-run jobs →
> Re-run all jobs**. Bila masih gagal, lihat Bagian G.

---

## Bagian E — Masuk pertama kali dan menjadi admin

### Langkah 12. Masuk dengan Google
1. Buka `https://<Project-ID>.web.app`.
2. Klik **Masuk dengan Google** dan pilih akun Anda.
3. Akan muncul pesan **"Menunggu peran"**. Ini normal, karena akun baru belum punya peran.

### Langkah 13. Jalankan "2 - Jadikan admin"
1. Buka **https://github.com/xapta/kkmp-risk/actions** dan pilih **2 - Jadikan admin**.
2. Klik **Run workflow**, isi kolom **email** dengan email Google yang Anda pakai di Langkah 12,
   lalu klik **Run workflow**.
3. Setelah muncul ✅, kembali ke aplikasi. Klik **Keluar**, lalu masuk lagi. Anda sekarang
   **Administrator**.

---

## Bagian F — Menambahkan pengurus, bendahara, pengawas, dan lainnya

Admin TI sengaja **tidak bisa melihat data nasabah**. Karena itu, buat akun terpisah untuk setiap
pengurus sesuai perannya.

1. Di aplikasi, buka menu **Pengguna & peran**, lalu klik **Undang pengguna**.
2. Isi email dan nama, pilih peran (Ketua pengurus, Bendahara, Pengawas, dan seterusnya), lalu
   klik **Simpan**.
3. Beri tahu orang tersebut untuk membuka alamat aplikasi dan memilih salah satu cara masuk:
   - **Masuk dengan Google**, bila emailnya adalah akun Google; atau
   - mengetik emailnya, lalu klik **Lupa kata sandi?**. Firebase akan mengirim email untuk membuat
     kata sandi.
4. Peran dapat diubah atau akun dinonaktifkan kapan saja dari menu yang sama.

Setelah itu, data awal diisi dari aplikasi:
- **Bendahara** mengisi posisi kas di menu **Kapasitas, selera, toleransi**.
- **Petugas administrasi** atau **Manajer** menambahkan warung di menu **Debitur / warung**.
- **Ketua** atau **Pengurus usaha** mengisi **Lingkup, konteks, kriteria** dan **Register risiko**.

Batas risiko bawaan mengikuti buku ajar: selera 100 jt, toleransi 115 jt, konsentrasi 5/10 jt,
dan tempo maksimal 14 hari. Batas ini dapat diubah lewat **Usulan & keputusan → Usulkan perubahan
batas**.

---

## Bagian G — Bila ada masalah

| Gejala | Penyebab paling mungkin & solusinya |
|---|---|
| Workflow **Deploy** atau **Pratinjau** berstatus *skipped* (abu-abu) | Variabel `VITE_FIREBASE_PROJECT_ID` belum diisi. Ulangi Langkah 10. |
| ❌ dengan tulisan `Permission denied` atau `403` | Akun layanan belum berperan *Owner* (Langkah 7), atau isi secret JSON terpotong (Langkah 9). |
| ❌ dengan tulisan `billing` | Paket Blaze belum aktif (Langkah 2). |
| ❌ dengan tulisan `Firestore database ... does not exist` | Database belum dibuat (Langkah 3). |
| ❌ pada deploy pertama tanpa alasan jelas | Tunggu 5 menit, lalu **Re-run all jobs**. |
| Aplikasi menampilkan halaman kosong | Salah satu dari enam variabel di Langkah 10 keliru. Perbaiki, lalu buka **Actions → Deploy → Run workflow**. |
| "Akun belum ditemukan" saat menjalankan **2 - Jadikan admin** | Masuk dulu ke aplikasi dengan email tersebut (Langkah 12), lalu jalankan ulang. |
| Login Google gagal dengan pesan `unauthorized-domain` | **Authentication → Settings → Authorized domains**: pastikan `<Project-ID>.web.app` ada di daftar. |

Saat melapor ke programmer atau meminta bantuan, sertakan **tangkapan layar halaman run yang gagal**
di tab **Actions**. Jangan sertakan isi kunci JSON.

---

## Opsional (bisa menyusul)

- **Notifikasi WhatsApp/SMS ke debitur.** Tanpa pengaturan ini, pesan tercatat dengan status
  *simulasi* dan tidak benar-benar terkirim.
  1. Berlanggananlah ke penyedia gerbang WhatsApp/SMS yang menerima permintaan HTTP.
  2. Isi variabel GitHub `WA_GATEWAY_URL` dengan alamat dari penyedia. Isi `WA_GATEWAY_AUTH_HEADER`
     bila penyedia memakai nama header selain `Authorization`.
  3. Ganti nilai rahasia `WA_GATEWAY_TOKEN` di **Google Cloud Console → Secret Manager** dengan
     token dari penyedia (**New version**).
  4. Jalankan ulang workflow **Deploy**.
- **Email ke debitur dan undangan pengguna.** Pasang ekstensi **Trigger Email** dari menu
  **Extensions** di Firebase, dengan koleksi `mail`. Ekstensi ini memerlukan akun pengirim email
  (SMTP).
- **Repositori privat.** Kode ini tidak berisi rahasia, jadi aman dibiarkan publik. Bila ingin
  privat, buka **Settings → General → Danger Zone → Change visibility**. Repositori privat
  mendapat 2.000 menit GitHub Actions gratis per bulan.
