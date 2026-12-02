# Smart Irrigation Dashboard — Tanaman Tomat

Frontend dashboard statis dengan tampilan mengikuti referensi, lima kartu sensor, grafik tren, prediksi LSTM, riwayat, status sistem, dan kontrol pompa ON/OFF.

## Menjalankan
- Buka `index.html` langsung di browser untuk melihat tampilan demo.
- Untuk hosting, unggah seluruh isi folder ini ke GitHub Pages atau deploy folder ini ke Vercel sebagai static site.

## Konfigurasi Supabase
Edit `config.js`:
- `SUPABASE_URL`: Project URL Supabase.
- `SUPABASE_ANON_KEY`: anon/public key (jangan gunakan service_role key).
- Nama tabel dapat diubah sesuai tabel database milik Anda.

Frontend mengasumsikan tabel berikut:
1. `sensor_readings`: `created_at`, `soil_moisture`, `soil_temperature`, `air_temperature`, `air_humidity`, `light_intensity`.
2. `irrigation_predictions`: `created_at`, `prediction_class` (atau `prediction`), `probability`, `soil_moisture`, `pump_status`.
3. `pump_status`: `updated_at`, `state` (ON/OFF) atau `pump_status`, `mode` (AUTO/MANUAL).

Aktifkan Realtime untuk ketiga tabel di Supabase dan atur Row Level Security (RLS) agar anon key hanya dapat membaca data yang memang boleh ditampilkan.

## Integrasi tombol ON/OFF
Isi `API_BASE_URL` pada `config.js`. Frontend mengirim:
`POST /api/pump`
```json
{"state":"ON","mode":"MANUAL","source":"web_dashboard"}
```
atau
```json
{"mode":"AUTO","state":"OFF","source":"web_dashboard"}
```
Backend harus memvalidasi perintah, menyimpan command untuk ESP32, dan mengembalikan JSON status. ESP32 perlu mengambil command dari backend (misalnya polling endpoint atau mekanisme MQTT) lalu mengendalikan relay. Tombol tidak akan menghidupkan pompa fisik jika backend/ESP32 belum diintegrasikan.

## Catatan
Nilai awal yang terlihat saat mode demo adalah ilustrasi, bukan data sensor aktual. Jangan menaruh secret key di file frontend.
