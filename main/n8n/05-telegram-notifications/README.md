# Telegram Notifications

This directory contains the configuration guide for the Telegram node in n8n, used to deliver the Wazuh AI Reporter daily security report.

---

## 1. Delivery Modes

There are two ways to send the report to Telegram:

| Mode | When to Use | Telegram Node |
|------|-------------|---------------|
| **PDF + Caption** | Send the full report as a PDF file | Resource: `Document` → Operation: `Send Document` |
| **Text Message** | Send a short summary only (no PDF) | Resource: `Message` → Operation: `Send Message` |

---

## 2. Caption Template (PDF Mode)

Used when sending the PDF report. The caption provides an at-a-glance summary without opening the file.

Node chain: `[AI Agent]` → `[Structured Output Parser]` → `[Code: HTML Report]` → `[Gotenberg/PDF]` → `[Telegram]`

### Threat Level Color Mapping via Expression

Telegram does not support text colors (HTML/CSS). Instead, use an inline JSON map inside an n8n expression `{{ }}` to convert the threat level string into a colored emoji indicator:
`🔴` (Critical), `🟠` (High), `🟡` (Medium), `🟢` (Low).

Paste the following directly into the **Caption** field of the Telegram node:

```text
🛡️ *Wazuh AI SOC — Daily Report*
📅 Date: {{ $now.toFormat('dd MMMM yyyy') }}
🕐 Time: {{ $now.toFormat('HH:mm') }}

━━━━━━━━━━━━━━━━━━━━━
📋 *Executive Summary:*
{{ $json.executive_summary }}

━━━━━━━━━━━━━━━━━━━━━
{{ ({'Critical':'🔴', 'High':'🟠', 'Medium':'🟡', 'Low':'🟢'})[$json.overall_threat_level] || '⚪' }} *Threat Level:* {{ $json.overall_threat_level }}
🖥️ *Monitored Endpoints:* {{ $json.endpoint_reports.length }}

📄 Full report attached. Please review the remediation recommendations.
```

> **Note:** Replace `$json` with the upstream node name if it is not directly connected to the AI node — e.g., `$('Structured Output Parser').item.json.overall_threat_level`. Make sure to set Parse Mode to **Markdown** (not MarkdownV2).

---

### Example Telegram Output

```
🛡️ Wazuh AI SOC — Daily Report
📅 Saturday, 05 April 2026 · 06:00

━━━━━━━━━━━━━━━━━━━━━
📋 Executive Summary:
No significant attack activity detected in the last 24 hours.
Critical vulnerabilities found in several container images.

━━━━━━━━━━━━━━━━━━━━━
🟡 Threat Level: MEDIUM
🖥️ Monitored Endpoints: 2

📄 Full report attached. Please review the remediation recommendations.
```

---

## 3. Full Text Message (No PDF)

Use this if Gotenberg is not available. Sends the full summary directly as a Telegram text message.

Node chain: `[AI Agent]` → `[Structured Output Parser]` → `[Telegram]`

```
🛡️ *Wazuh AI SOC — Daily Security Report*
📅 {{ $now.toFormat('dd MMMM yyyy, HH:mm') }}

━━━━━━━━━━━━━━━━━━━━━
📋 *ENVIRONMENT STATUS: {{ $json.overall_threat_level.toUpperCase() }}*

{{ $json.executive_summary }}

━━━━━━━━━━━━━━━━━━━━━
🖥️ *ENDPOINT SUMMARY:*
{{ $json.endpoint_reports.map(ep => `• ${ep.agent_name} → ${ep.threat_level}`).join('\n') }}

━━━━━━━━━━━━━━━━━━━━━
🔇 *Background Noise:*
{{ $json.background_noise }}

━━━━━━━━━━━━━━━━━━━━━
_This message was generated automatically by Wazuh AI SOC Assistant._
```

---

## 4. Per-Endpoint Detail Message (Loop Mode)

For teams that want each endpoint's detail sent as a separate message. Add a **Split In Batches** or **Loop Over Items** node before the Telegram node.

```
📍 *Endpoint: {{ $json.agent_name }}*
🔴 Threat Level: *{{ $json.threat_level }}*

{{ $json.endpoint_summary }}

{{ $json.attackers && $json.attackers.length > 0
  ? '⚠️ *Attackers Detected:*\n' + $json.attackers.map(a => `• ${a.attacker_id} — ${a.what_they_did}`).join('\n')
  : '✅ No active attackers.' }}

{{ $json.vulnerabilities && $json.vulnerabilities.length > 0
  ? '🔍 *Vulnerabilities:*\n' + $json.vulnerabilities.map(v => `• ${v.image_or_service}`).join('\n')
  : '' }}

{{ $json.recommendations && $json.recommendations.length > 0
  ? '📌 *Recommendations:*\n' + $json.recommendations.map((r, i) => `${i+1}. ${r}`).join('\n')
  : '' }}
```

> **Loop setup in n8n:**
> 1. Add a **Code** node after the AI Agent to split `endpoint_reports` into individual items:
>    ```javascript
>    return $input.item.json.endpoint_reports.map(ep => ({ json: ep }));
>    ```
> 2. Connect the output to the Telegram node.

---

## 5. Recommended PDF File Names

Sortable and descriptive naming conventions:

- `Wazuh_Security_Report_{{ $now.format('yyyy-MM-dd') }}.pdf`
- `Daily_Threat_Analysis_{{ $now.format('yyyy-MM-dd') }}.pdf`
- `SOC_Report_{{ $now.format('yyyyMMdd_HHmm') }}.pdf` *(if reports run more than once per day)*

---

## 6. Telegram Node Configuration in n8n

### PDF Mode (Send File)

| Parameter | Value |
|-----------|-------|
| Resource | `Document` |
| Operation | `Send Document` |
| Chat ID | `<Your Telegram Group or Channel ID>` |
| Binary Property | `data` *(binary field name from the PDF node)* |
| Caption | Paste the template from **Section 2** above |
| Parse Mode | **`Markdown`** *(not MarkdownV2)* |

### Text Mode (Send Message)

| Parameter | Value |
|-----------|-------|
| Resource | `Message` |
| Operation | `Send Message` |
| Chat ID | `<Your Telegram Group or Channel ID>` |
| Text | Paste the template from **Section 3 or 4** above |
| Parse Mode | **`Markdown`** |

---

## 7. Tips

- Use **Parse Mode: `Markdown`** so that `*text*` renders as **bold** and `_text_` renders as *italic*.
- Telegram message length is capped at **4,096 characters** — if the report is long, use PDF mode instead.
- To reference data from an upstream AI node, use expressions like:
  - `{{ $('Structured Output Parser').item.json.executive_summary }}`
  - `{{ $('Code — HTML Report').item.json.overall_threat_level }}`
