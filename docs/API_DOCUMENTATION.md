# 📖 Dokumentasi Lengkap API SAJADA
### *Sistem Administrasi Jamaah Zawiyah — Tarekat Idrisiyyah*

---

## 📌 Ringkasan & Arsitektur API

* **Framework**: Next.js 16 App Router (Route Handlers)
* **Base URL**:
  * **Lokal**: `http://localhost:3000`
  * **Produksi**: `https://sajada.idrisiyyah.or.id`
* **Format Data**: JSON (`Content-Type: application/json`)
* **Arsitektur Autentikasi**:
  * Menggunakan **JWT (JSON Web Token)** yang disimpan secara aman dalam cookie `HttpOnly` bernama **`zawiyah_session`** (masa aktif 24 jam).
  * Di-sign menggunakan algoritma `HS256` dengan rahasia `AUTH_SECRET` / `NEXTAUTH_SECRET`.
* **Hak Akses & Role (RBAC)**:
  1. `SUPER_ADMIN`: Akses penuh ke seluruh fitur, semua cabang, penetapan ketua, dan audit logs.
  2. `ADMIN_EKSEKUTIF`: Akses analitik tingkat tinggi (Pimpinan/BPH).
  3. `ADMIN_ZAWIYAH`: Pengurus cabang lokal — data dibatasi (*scoped*) hanya untuk zawiyah cabangnya.
  4. `ADMIN_DIVISI`: Pengurus divisi khusus (misal: Agnia Care).
* **Fitur Ketahanan (Fail-Safe Offline Mode)**:
  * Semua endpoint membaca data langsung dari database MySQL (`dashboard_zawiyah`).
  * Jika server MySQL lokal tidak aktif, endpoint mendukung parameter `?offline=true` untuk menyajikan *snapshot fallback* data secara elegan tanpa crash.

---

## 🧪 Testing Otomatis (Automated Testing Suite)

Proyek ini sudah dilengkapi dengan script pengujian otomatis end-to-end:
```bash
# Menjalankan pengujian terhadap server lokal
node scripts/test-api.mjs http://localhost:3000

# Menjalankan pengujian terhadap server produksi live
node scripts/test-api.mjs https://sajada.idrisiyyah.or.id
```

Script ini menguji **11 skenario kritis** secara otomatis:
1. `GET /api/db-test` (Koneksi database)
2. `GET /api/stats` (Agregasi metrik analitik)
3. `GET /api/zawiyah` (Daftar 86 cabang zawiyah)
4. `GET /api/donatur` (Direktori donatur Jawa Barat)
5. `POST /api/auth/login` (Autentikasi Super Admin & pembuatan cookie sesi)
6. `GET /api/auth/me` (Verifikasi sesi aktif via cookie JWT)
7. `GET /api/users` (Daftar admin pengguna)
8. `GET /api/jamaah/search` (Pencarian nama jamaah untuk ketua)
9. `GET /api/jamaah` (Listing data jamaah)
10. `POST /api/auth/logout` (Penghapusan cookie sesi)
11. `GET /api/auth/me` (Verifikasi proteksi 401 Unauthorized setelah logout)

---

## 📑 Daftar Endpoint & Spesifikasi

---

### 1. Modul Autentikasi (`/api/auth/*`)

#### 1.1 `POST /api/auth/login`
Melakukan verifikasi akun pengguna, mencatat audit log, dan menerbitkan cookie sesi `zawiyah_session`.
* **Akses**: Publik
* **Request Body**:
  ```json
  {
    "username": "superadmin",
    "password": "admin123"
  }
  ```
* **Response Sukses (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Login berhasil.",
    "user": {
      "id": 1,
      "username": "superadmin",
      "nama_lengkap": "Super Admin Yayasan",
      "email": "admin@idrisiyyah.org",
      "role": "SUPER_ADMIN",
      "zawiyah_id": null,
      "divisi_id": null
    }
  }
  ```
* **Response Gagal**: `400 Bad Request` (data tidak lengkap), `401 Unauthorized` (sandi/username salah), `403 Forbidden` (akun non-aktif).

#### 1.2 `GET /api/auth/me`
Membaca dan memverifikasi identitas pengguna dari cookie sesi yang sedang aktif.
* **Akses**: Memerlukan Cookie `zawiyah_session`
* **Response Sukses (200 OK)**:
  ```json
  {
    "success": true,
    "user": {
      "id": 1,
      "username": "superadmin",
      "nama_lengkap": "Super Admin Yayasan",
      "email": "admin@idrisiyyah.org",
      "role": "SUPER_ADMIN",
      "zawiyah_id": null,
      "divisi_id": null
    }
  }
  ```
* **Response Gagal (401 Unauthorized)**:
  ```json
  {
    "success": false,
    "user": null
  }
  ```

#### 1.3 `POST /api/auth/logout`
Menghapus cookie sesi `zawiyah_session` dari browser.
* **Akses**: Publik / Login
* **Response Sukses (200 OK)**:
  ```json
  {
    "success": true,
    "message": "Berhasil keluar."
  }
  ```

#### 1.4 `POST /api/auth/change-credentials`
Memperbarui kata sandi, username, atau kontak pengguna yang sedang login.
* **Akses**: Pengguna yang sedang login
* **Request Body**:
  ```json
  {
    "currentPassword": "passwordLama123",
    "newPassword": "passwordBaru456",
    "newUsername": "superadmin_baru",
    "newNoTelp": "081234567890"
  }
  ```

---

### 2. Modul Analitik & Statistik (`/api/stats`)

#### 2.1 `GET /api/stats`
Mengambil metrik statistik kejamaahan nasional atau ter-scope per cabang zawiyah.
* **Query Parameters**:
  * `global=true` *(opsional)*: Memaksa ringkasan metrik nasional.
  * `zawiyah_id=ZW-xxx` *(opsional)*: Filter ringkasan ke cabang tertentu.
  * `scoped=true` *(opsional)*: Otomatis mendeteksi cabang jika login sebagai `ADMIN_ZAWIYAH`.
  * `offline=true` *(opsional)*: Gunakan snapshot data offline jika DB mati.

---

### 3. Modul Cabang Zawiyah (`/api/zawiyah`)

#### 3.1 `GET /api/zawiyah`
Mengambil seluruh daftar cabang zawiyah se-Nusantara (termasuk Pusat, Utama, dan Cabang Daerah).

#### 3.2 `POST /api/zawiyah`
Mendaftarkan cabang zawiyah baru ke dalam sistem.
* **Hak Akses**: `SUPER_ADMIN`
* **Request Body**:
  ```json
  {
    "nama": "Zawiyah Cabang Bandung Barat",
    "tipe": "Cabang",
    "kota": "Bandung Barat",
    "pengurus": "Ust. Ahmad",
    "ketua_zawiyah": "Ust. Ahmad",
    "no_telp_ketua": "081298765432"
  }
  ```

#### 3.3 `PUT /api/zawiyah`
Memperbarui data cabang zawiyah (nama, kota, pimpinan, nomor kontak).
* **Hak Akses**: `SUPER_ADMIN` atau `ADMIN_ZAWIYAH` (cabang sendiri).

#### 3.4 `DELETE /api/zawiyah?id={id}`
Menghapus cabang zawiyah dari sistem.
* **Hak Akses**: `SUPER_ADMIN`

#### 3.5 `POST /api/zawiyah/assign-ketua`
Menunjuk anggota jamaah tertentu menjadi Ketua Cabang Zawiyah.
* **Hak Akses**: `SUPER_ADMIN`
* **Request Body**:
  ```json
  {
    "zawiyah_id": "ZW-004",
    "jamaah_id": "MBR000123"
  }
  ```

---

### 4. Modul Manajemen Jamaah (`/api/jamaah`)

#### 4.1 `GET /api/jamaah`
Mengambil data master anggota jamaah. Otomatis terfilter ke cabang binaan jika login sebagai `ADMIN_ZAWIYAH`.
* **Query Parameters**:
  * `limit=50`: Batas jumlah baris data.
  * `zawiyah_id=ZW-xxx`: Filter cabang spesifik.
  * `offline=true`: Mode snapshot offline.

#### 4.2 `POST /api/jamaah`
Mendaftarkan anggota jamaah baru ke database.
* **Hak Akses**: `SUPER_ADMIN` atau `ADMIN_ZAWIYAH`

#### 4.3 `PUT /api/jamaah`
Memperbarui biodata atau status kejamaahan.
* **Hak Akses**: `SUPER_ADMIN` atau `ADMIN_ZAWIYAH`

#### 4.4 `DELETE /api/jamaah?id={id}&hard={false|true}`
* `hard=false` (Default): Soft delete (status dinonaktifkan).
* `hard=true`: Hapus permanen dari baris tabel MySQL.

#### 4.5 `GET /api/jamaah/search`
Pencarian cepat nama jamaah untuk penetapan ketua atau dropdown autocomplete.
* **Query Parameters**: `q=nama_jamaah`, `limit=20`

---

### 5. Modul Donatur (`/api/donatur`)

#### 5.1 `GET /api/donatur`
Melihat daftar donatur Kanwil Jawa Barat dan keterhubungannya dengan cabang zawiyah / jamaah.
* **Query Parameters**: `q=keyword`, `limit=n`

---

### 6. Modul Pengguna / Akun Admin (`/api/users`)

#### 6.1 `GET /api/users`
Mengambil daftar akun pengurus yang memiliki hak akses sistem.

#### 6.2 `POST /api/users`
Membuat akun pengurus baru. Password akan otomatis di-hash menggunakan `bcryptjs` (salt 10).

---

### 7. Modul Diagnostik Database (`/api/db-test`)

#### 7.1 `GET /api/db-test`
Memeriksa status konektivitas pool MySQL 3306 serta jumlah baris aktif di tabel `jamaah`, `zawiyah`, dan `users`.

---

## 🛠️ Contoh Pengujian Manual Menggunakan cURL

```bash
# 1. Cek Koneksi Database
curl -X GET "https://sajada.idrisiyyah.or.id/api/db-test"

# 2. Login dan Simpan Cookie ke File 'cookies.txt'
curl -X POST "https://sajada.idrisiyyah.or.id/api/auth/login" \
     -H "Content-Type: application/json" \
     -c cookies.txt \
     -d '{"username":"superadmin","password":"admin123"}'

# 3. Cek Status Login dengan Cookie yang Tersimpan
curl -X GET "https://sajada.idrisiyyah.or.id/api/auth/me" \
     -b cookies.txt

# 4. Ambil Daftar Cabang Zawiyah
curl -X GET "https://sajada.idrisiyyah.or.id/api/zawiyah"

# 5. Cari Jamaah dengan Query 'Ahmad'
curl -X GET "https://sajada.idrisiyyah.or.id/api/jamaah/search?q=Ahmad" \
     -b cookies.txt

# 6. Logout dan Hapus Sesi
curl -X POST "https://sajada.idrisiyyah.or.id/api/auth/logout" \
     -b cookies.txt
```
