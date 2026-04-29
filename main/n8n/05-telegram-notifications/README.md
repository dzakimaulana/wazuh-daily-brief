# Telegram Notifications

Folder ini berisi panduan konfigurasi node Telegram di n8n untuk mengirimkan laporan keamanan harian Wazuh AI Reporter.

---

## 1. Kapan Menggunakan Caption

Ada dua pendekatan pengiriman ke Telegram:

| Mode | Kapan Digunakan | Node Telegram |
|------|----------------|---------------|
| **PDF + Caption** | Kirim laporan lengkap sebagai file PDF | Resource: `Document` → Operation: `Send` |
| **Pesan Teks + Caption** | Kirim ringkasan singkat saja (tanpa PDF) | Resource: `Message` → Operation: `Send Message` |

---

## 2. Caption untuk Mode PDF (Ringkasan Singkat)

Digunakan saat mengirim file PDF laporan. Caption memberi konteks langsung tanpa harus membuka file.

Node sebelum Telegram: `[AI Agent]` → `[Structured Output Parser]` → `[Code: HTML Report]` → `[Gotenberg/PDF]` → `[Telegram]`

### Trik Warna di Telegram via Expression (Tanpa Node Code)

Telegram tidak mendukung warna teks (`HTML/CSS`). Sebagai solusinya, kita menggunakan mapping JSON inline di dalam Expression `{{ }}` untuk merubah *threat level* menjadi emoji peringatan:
`🔴` (Critical), `🟠` (High), `🟡` (Medium), `🟢` (Low).

Paste langsung teks ini ke field **Caption** di node Telegram Anda:

```text
🛡️ *Wazuh AI SOC — Laporan Harian*
📅 Tanggal: {{ $now.setZone('Asia/Jakarta').toFormat('dd MMMM yyyy') }}
🕐 Waktu: {{ $now.setZone('Asia/Jakarta').toFormat('HH:mm') }} WIB

━━━━━━━━━━━━━━━━━━━━━
📋 *Ringkasan Eksekutif:*
{{ $json.executive_summary }}

━━━━━━━━━━━━━━━━━━━━━
{{ ({'Critical':'🔴', 'High':'🟠', 'Medium':'🟡', 'Low':'🟢'})[$json.overall_threat_level] || '⚪' }} *Tingkat Ancaman:* {{ $json.overall_threat_level }}
🖥️ *Endpoint Dipantau:* {{ $json.endpoint_reports.length }}

📄 Laporan lengkap terlampir. Silakan review rekomendasi remediasi.
```

> **Catatan:** Ganti `$json` dengan nama node hulu jika posisinya terpisah dari node AI, misalnya `$('Structured Output Parser').item.json.overall_threat_level`. Pastikan menggunakan opsi parse mode **Markdown** (bukan MarkdownV2).

---

### Contoh Tampilan di Telegram

```
🛡️ Wazuh AI SOC — Laporan Harian
📅 Sabtu, 05 April 2026 · 06:00 WIB

━━━━━━━━━━━━━━━━━━━━━
📋 Ringkasan Eksekutif:
Tidak ada aktivitas penyerangan signifikan dalam 24 jam terakhir.
Terdapat kerentanan kritis pada beberapa image container.

━━━━━━━━━━━━━━━━━━━━━
🟡 Tingkat Ancaman: MEDIUM
🖥️ Endpoint Dipantau: 2

📄 Laporan lengkap terlampir. Silakan review rekomendasi remediasi.
```

---

## 3. Pesan Teks Lengkap (Tanpa PDF)

Digunakan jika tidak ada Gotenberg/PDF converter. Mengirim ringkasan langsung ke chat Telegram sebagai pesan teks.

Node sebelum Telegram: `[AI Agent]` → `[Structured Output Parser]` → `[Telegram]`

```
🛡️ *Wazuh AI SOC — Laporan Keamanan Harian*
📅 {{ $now.setZone('Asia/Jakarta').toFormat('dd MMMM yyyy, HH:mm') }} WIB

━━━━━━━━━━━━━━━━━━━━━
📋 *STATUS LINGKUNGAN: {{ $json.overall_threat_level.toUpperCase() }}*

{{ $json.executive_summary }}

━━━━━━━━━━━━━━━━━━━━━
🖥️ *RINGKASAN ENDPOINT:*
{{ $json.endpoint_reports.map(ep => `• ${ep.agent_name} → ${ep.threat_level}`).join('\n') }}

━━━━━━━━━━━━━━━━━━━━━
🔇 *Background Noise:*
{{ $json.background_noise }}

━━━━━━━━━━━━━━━━━━━━━
_Pesan ini dibuat otomatis oleh Wazuh AI SOC Assistant._
```

---

## 4. Pesan Teks Rinci per Endpoint (Loop)

Untuk tim yang ingin detail per endpoint dikirim satu per satu. Gunakan node **Split In Batches** atau **Loop Over Items** sebelum Telegram.

```
📍 *Endpoint: {{ $json.agent_name }}*
🔴 Tingkat Ancaman: *{{ $json.threat_level }}*

{{ $json.endpoint_summary }}

{{ $json.attackers && $json.attackers.length > 0
  ? '⚠️ *Penyerang Terdeteksi:*\n' + $json.attackers.map(a => `• ${a.attacker_id} — ${a.what_they_did}`).join('\n')
  : '✅ Tidak ada penyerang aktif.' }}

{{ $json.vulnerabilities && $json.vulnerabilities.length > 0
  ? '🔍 *Kerentanan:*\n' + $json.vulnerabilities.map(v => `• ${v.image_or_service}`).join('\n')
  : '' }}

{{ $json.recommendations && $json.recommendations.length > 0
  ? '📌 *Rekomendasi:*\n' + $json.recommendations.map((r, i) => `${i+1}. ${r}`).join('\n')
  : '' }}
```

> **Setup Loop di n8n:**
> 1. Tambahkan node **Code** setelah AI Agent untuk memisahkan `endpoint_reports` menjadi items individual:
>    ```javascript
>    return $input.item.json.endpoint_reports.map(ep => ({ json: ep }));
>    ```
> 2. Hubungkan ke node Telegram.

---

## 5. Nama File PDF (Rekomendasi)

Nama file yang dapat diurutkan dan deskriptif:

- `Wazuh_Security_Report_{{ $now.format('yyyy-MM-dd') }}.pdf`
- `Daily_Threat_Analysis_{{ $now.format('yyyy-MM-dd') }}.pdf`
- `SOC_Report_{{ $now.format('yyyyMMdd_HHmm') }}.pdf` *(jika laporan lebih dari sekali sehari)*

---

## 6. Konfigurasi Node Telegram di n8n

### Mode PDF (Kirim File)

| Parameter | Nilai |
|-----------|-------|
| Resource | `Document` |
| Operation | `Send Document` |
| Chat ID | `<ID Grup/Channel Telegram>` |
| Binary Property | `data` *(nama field binary dari node PDF)* |
| Caption | Tempel teks dari **Section 2** di atas |
| Parse Mode | **`Markdown`** *(Bukan MarkdownV2)* |

### Mode Teks (Kirim Pesan)

| Parameter | Nilai |
|-----------|-------|
| Resource | `Message` |
| Operation | `Send Message` |
| Chat ID | `<ID Grup/Channel Telegram>` |
| Text | Tempel teks dari **Section 3 atau 4** di atas |
| Parse Mode | **`Markdown`** |

---

## 7. Tips

- Gunakan **Parse Mode: `Markdown`** agar `*teks*` menjadi **tebal** dan `_teks_` menjadi *miring*.
- Batasi panjang pesan Telegram maksimal **4.096 karakter** — jika laporan panjang, lebih baik gunakan mode PDF.
- Untuk mengambil data dari node AI sebelumnya, gunakan ekspresi seperti:
  - `{{ $('Structured Output Parser').item.json.executive_summary }}`
  - `{{ $('Code — HTML Report').item.json.overall_threat_level }}`
