# 📖 Dokumentasi Lengkap API SAJADA
### *Sistem Administrasi Jamaah Zawiyah — Tarekat Idrisiyyah*

---

## 📌 Ringkasan & Arsitektur API

* **Framework**: Next.js 16 App Router (Route Handlers)
* **Base URL**:
  * **Lokal**: `http://localhost:3000`
  * **Produksi**: `https://sajada.idrisiyyah.or.id`
* **Format Data**: JSON (`Content-Type: application/json`)
* **Metode Autentikasi Fleksibel (Multi-Mode Auth)**:
  Sistem SAJADA mendukung 3 mekanisme autentikasi untuk berbagai kebutuhan integrasi:

  | Metode | Header / Media | Penggunaan Utama | Hak Akses Default |
  | :--- | :--- | :--- | :--- |
  | **1. Static API Key** | `x-api-key: <KEY>` | Server-to-Server (GAMIS, cron job, script sync) | `SUPER_ADMIN` (`api_integration`) |
  | **2. Bearer Token (JWT)** | `Authorization: Bearer <TOKEN>` | Mobile App, Frontend eksternal, Postman | Sesuai akun login (Super Admin / Admin Zawiyah) |
  | **3. Session Cookie** | Cookie: `zawiyah_session` | Web Browser internal (Portal Admin SAJADA) | Sesuai sesi login browser |

* **Hak Akses & Role (RBAC)**:
  1. `SUPER_ADMIN`: Akses penuh ke seluruh fitur, semua cabang, penetapan ketua, dan audit logs.
  2. `ADMIN_EKSEKUTIF`: Akses analitik tingkat tinggi (Pimpinan/BPH).
  3. `ADMIN_ZAWIYAH`: Pengurus cabang lokal — data dibatasi (*scoped*) hanya untuk zawiyah cabangnya.
  4. `ADMIN_DIVISI`: Pengurus divisi khusus (misal: Agnia Care).
* **Fitur Ketahanan (Fail-Safe Offline Mode)**:
  * Semua endpoint membaca data langsung dari database MySQL / TiDB Cloud (`dashboard_zawiyah`).
  * Jika server database lokal tidak aktif, endpoint mendukung parameter `?offline=true` untuk menyajikan *snapshot fallback* data secara elegan tanpa crash.

---

## 🔑 Panduan Integrasi Aplikasi Eksternal (GAMIS, Mobile App, Script)

### Opsi 1: Integrasi Server-to-Server Menggunakan `x-api-key` (Paling Praktis)
Jika Anda mengembangkan backend aplikasi lain (seperti server GAMIS atau microservice lain) yang ingin membaca atau menulis data SAJADA tanpa perlu proses login:

1. Konfigurasikan API Key di environment server:
   ```env
   SAJADA_API_KEY="sajada-api-key-idrisiyyah-2026"
   ```
2. Sertakan header `x-api-key` pada setiap HTTP request:
   ```bash
   curl -X GET "https://sajada.idrisiyyah.or.id/api/jamaah" \
        -H "x-api-key: sajada-api-key-idrisiyyah-2026"
   ```
   *Keuntungan*: Tidak perlu menyimpan/memperbarui session cookie atau login ulang saat expired.

---

### Opsi 2: Integrasi Mobile / Frontend Eksternal Menggunakan Bearer Token (JWT)
Jika Anda membangun aplikasi mobile (Flutter, React Native) atau frontend yang login dengan kredensial pengguna:

1. **Login untuk mendapatkan JWT Token**:
   * Endpoint: `POST /api/auth/login`
   * Body:
     ```json
     { "username": "superadmin", "password": "admin123" }
     ```
   * Response:
     ```json
     {
       "success": true,
       "message": "Login berhasil.",
       "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
       "user": { ... }
     }
     ```
2. **Kirim Bearer Token pada Request Selanjutnya**:
   * Header: `Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...`
   * Contoh:
     ```bash
     curl -X GET "https://sajada.idrisiyyah.or.id/api/jamaah/search?q=Asep" \
          -H "Authorization: Bearer <TOKEN_DARI_LOGIN>"
     ```

---

## 🧪 Testing Otomatis (Automated Test Suite)

Proyek ini telah dilengkapi dengan runner pengujian otomatis lengkap:
```bash
# Pengujian pada localhost
node scripts/test-api.mjs http://localhost:3000

# Pengujian pada server live produksi
node scripts/test-api.mjs https://sajada.idrisiyyah.or.id
```

Script ini menguji **16 skenario pengujian komprehensif**:
1. `GET /api/db-test` (Koneksi database)
2. `GET /api/stats` (Agregasi metrik analitik)
3. `GET /api/zawiyah` (Daftar 86 cabang zawiyah)
4. `GET /api/donatur` (Direktori donatur)
5. `POST /api/auth/login` (Login & perolehan Cookie + Bearer JWT Token)
6. `GET /api/auth/me` (Verifikasi login via cookie)
7. `GET /api/users` (Daftar akun admin)
8. `GET /api/jamaah/search` (Pencarian jamaah)
9. `GET /api/jamaah` (Listing data jamaah)
10. `POST /api/auth/logout` (Logout & penghapusan cookie)
11. `GET /api/auth/me` (Verifikasi proteksi 401 Unauthorized setelah logout)
12. `GET /api/auth/me` (Verifikasi autentikasi Bearer Token tanpa cookie)
13. `GET /api/jamaah/search` (Akses endpoint terproteksi via Bearer Token)
14. `GET /api/auth/me` (Verifikasi autentikasi static `x-api-key`)
15. `GET /api/jamaah/search` (Akses endpoint terproteksi via `x-api-key`)
16. `GET /api/auth/me` (Proteksi penolakan API Key palsu / tidak valid -> 401)

---

## 📑 Daftar Endpoint Lengkap

### 1. Modul Autentikasi (`/api/auth/*`)

#### 1.1 `POST /api/auth/login`
Memverifikasi kredensial akun, mencatat audit log MySQL, menerbitkan HttpOnly cookie `zawiyah_session`, dan mengembalikan JWT token string.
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
    "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.ey...",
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

#### 1.2 `GET /api/auth/me`
Mengecek identitas dan sesi pengguna aktif via Cookie, Bearer Token, atau API Key.
* **Header yang Didukung**:
  * `Cookie: zawiyah_session=...`
  * `Authorization: Bearer <token>`
  * `x-api-key: <api_key>`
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
      "divisi_id": null,
      "authType": "bearer"
    }
  }
  ```

#### 1.3 `POST /api/auth/logout`
Menghapus cookie sesi `zawiyah_session`.

---

### 2. Modul Analitik & Statistik (`/api/stats`)

#### 2.1 `GET /api/stats`
Mengambil KPI analitik (total jamaah, total zawiyah, santri, dhuafa, dll).
* **Query Parameters**:
  * `global=true` *(opsional)*: Ringkasan nasional.
  * `zawiyah_id=ZW-xxx` *(opsional)*: Filter ke cabang tertentu.
  * `offline=true` *(opsional)*: Gunakan snapshot offline jika database tidak dapat dijangkau.

---

### 3. Modul Cabang Zawiyah (`/api/zawiyah`)

#### 3.1 `GET /api/zawiyah`
Mengambil daftar 86 cabang zawiyah se-Nusantara.

#### 3.2 `POST /api/zawiyah`
Mendaftarkan cabang zawiyah baru (*Requires `SUPER_ADMIN`*).

#### 3.3 `PUT /api/zawiyah`
Memperbarui metadata cabang zawiyah (*Requires `SUPER_ADMIN` / `ADMIN_ZAWIYAH`*).

#### 3.4 `DELETE /api/zawiyah?id={id}`
Menghapus cabang zawiyah (*Requires `SUPER_ADMIN`*).

#### 3.5 `POST /api/zawiyah/assign-ketua`
Menunjuk jamaah sebagai Ketua Cabang Zawiyah (*Requires `SUPER_ADMIN`*).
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
Mengambil data master anggota jamaah.
* **Query Parameters**: `limit=50`, `zawiyah_id=ZW-xxx`, `offline=true`

#### 4.2 `POST /api/jamaah`
Mendaftarkan jamaah baru (*Requires `SUPER_ADMIN` / `ADMIN_ZAWIYAH`*).
* **Request Body**:
  ```json
  {
    "nama": "Ahmad Subagio",
    "nik": "3201234567890001",
    "no_telp": "081234567890",
    "jenis_kelamin": "Laki-laki",
    "alamat": "Jl. Raya Ciawi No. 12",
    "zawiyah_id": "ZW-001",
    "status_jamaah": "Aktif"
  }
  ```

#### 4.3 `PUT /api/jamaah`
Memperbarui biodata jamaah (*Requires `SUPER_ADMIN` / `ADMIN_ZAWIYAH`*).

#### 4.4 `DELETE /api/jamaah?id={id}&hard={false|true}`
Soft-delete atau hard-delete anggota jamaah (*Requires `SUPER_ADMIN` / `ADMIN_ZAWIYAH`*).

#### 4.5 `GET /api/jamaah/search`
Pencarian cepat nama jamaah untuk autocomplete.
* **Query Parameters**: `q=nama_jamaah`, `limit=20`

---

### 5. Modul Donatur (`/api/donatur`)
* `GET /api/donatur?q=keyword&limit=10`: Menampilkan data donatur dan afiliasi cabang zawiyah.

---

### 6. Modul Akun Pengguna (`/api/users`)
* `GET /api/users`: Daftar akun admin pengurus.
* `POST /api/users`: Pendaftaran akun admin baru dengan password hashing otomatis.

---

### 7. Modul Diagnostik Database (`/api/db-test`)
* `GET /api/db-test`: Pemeriksaan konektivitas pool MySQL 3306 / TiDB Cloud dan hitungan baris tabel.

---

## 💻 Contoh Kode Integrasi (JavaScript / Node.js)

```javascript
// Contoh 1: Menggunakan x-api-key (Paling mudah untuk Server-to-Server / GAMIS)
async function getJamaahWithApiKey() {
  const response = await fetch('https://sajada.idrisiyyah.or.id/api/jamaah?limit=10', {
    headers: {
      'x-api-key': 'sajada-api-key-idrisiyyah-2026',
    },
  });
  const result = await response.json();
  console.log('Data Jamaah:', result.data);
}

// Contoh 2: Menggunakan Bearer Token (Mobile / Dynamic Login)
async function getJamaahWithBearer() {
  // 1. Login
  const loginRes = await fetch('https://sajada.idrisiyyah.or.id/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'superadmin', password: 'admin123' }),
  });
  const { token } = await loginRes.json();

  // 2. Request Data dengan Bearer Token
  const res = await fetch('https://sajada.idrisiyyah.or.id/api/jamaah/search?q=Asep', {
    headers: {
      'Authorization': `Bearer ${token}`,
    },
  });
  const data = await res.json();
  console.log('Hasil Pencarian:', data);
}
```
