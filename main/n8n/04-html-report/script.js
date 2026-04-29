/**
 * n8n Code Node: Generate Professional HTML Security Report
 *
 * Instructions:
 * 1. Add a "Code" node AFTER the AI Agent / Structured Output Parser node.
 * 2. Set Mode to "Run Once for Each Item".
 * 3. Paste this entire script into the Code box.
 * 4. Connect the output `html_report` field to an Email node, Telegram, or a PDF converter.
 */

// --- 1. Parse Input ---
let rawData = $input.item.json.output || $input.item.json;
let aiData = {};
if (typeof rawData === 'string') {
  try {
    rawData = rawData.replace(/^```json\s*/i, '').replace(/\s*```$/i, '').trim();
    aiData = JSON.parse(rawData);
  } catch (e) {
    throw new Error("Failed to parse AI output into JSON. Ensure the AI node outputs strict JSON.");
  }
} else {
  aiData = rawData;
}

// --- 2. Helpers ---
const reportDate = new Date().toLocaleDateString('id-ID', {
  weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
});
const reportTime = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });

const threatColor = {
  Critical: { bg: '#FEF2F2', border: '#DC2626', badge: '#DC2626', text: '#FFFFFF' },
  High:     { bg: '#FFF7ED', border: '#F97316', badge: '#F97316', text: '#FFFFFF' },
  Medium:   { bg: '#FEFCE8', border: '#EAB308', badge: '#EAB308', text: '#FFFFFF' },
  Low:      { bg: '#ECFDF5', border: '#10B981', badge: '#10B981', text: '#FFFFFF' },
};
const getThreatColor = (level) => threatColor[level] || { bg: '#F8FAFC', border: '#CBD5E0', badge: '#64748B', text: '#FFFFFF' };

// Badge HTML helper
const badge = (level) => {
  const c = getThreatColor(level);
  return `<span style="display:inline-block;padding:3px 10px;font-size:11px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;background:${c.badge};color:${c.text};border-radius:3px;">${level || 'N/A'}</span>`;
};

// --- 3. Compute Summary Metrics ---
let totalAttackers = 0;
let totalVulnImages = 0;
let genuineThreats = 0;
let falsePositives = 0;
let critical = 0, high = 0, medium = 0, low = 0;

(aiData.endpoint_reports || []).forEach(ep => {
  const level = ep.threat_level || '';
  if (level === 'Critical') critical++;
  else if (level === 'High') high++;
  else if (level === 'Medium') medium++;
  else low++;
  (ep.attackers || []).forEach(a => {
    totalAttackers++;
    if (a.is_likely_false_positive) falsePositives++; else genuineThreats++;
  });
  totalVulnImages += (ep.vulnerabilities || []).length;
});
const totalEndpoints = (aiData.endpoint_reports || []).length;

// --- 4. Build Endpoint Sections HTML ---
let endpointsHtml = '';
(aiData.endpoint_reports || []).forEach((ep, epIdx) => {
  const tc = getThreatColor(ep.threat_level);

  // --- Attackers ---
  let attackersSection = `
    <div style="padding:16px 20px;font-size:13px;color:#94A3B8;font-style:italic;background:#F8FAFC;border-top:1px solid #E2E8F0;">
      ✓ Tidak ditemukan indikator penyerang aktif pada endpoint ini.
    </div>`;

  if (ep.attackers && ep.attackers.length > 0) {
    attackersSection = ep.attackers.map((a, idx) => {
      const isFP = a.is_likely_false_positive;
      const isSuccess = a.was_it_successful;
      const cardBorder = isFP ? '#F59E0B' : '#FF3B3B';
      const cardBg    = isFP ? '#FFFBEB' : '#FFF8F8';
      const statusLabel = isSuccess
        ? `<span style="color:#FF3B3B;font-weight:700;">⚠ Berhasil — Tindakan Segera Diperlukan</span>`
        : `<span style="color:#00C853;font-weight:600;">✓ Diblokir / Tidak Berhasil</span>`;
      const fpLabel = isFP
        ? `<span style="color:#F59E0B;font-weight:700;">⚠ Kemungkinan False Positive</span>`
        : `<span style="color:#FF3B3B;font-weight:700;">⚡ Ancaman Nyata</span>`;

      return `
        <div style="border:1px solid ${cardBorder};background:${cardBg};margin:12px 20px;border-radius:6px;overflow:hidden;">
          <div style="background:${cardBorder};padding:8px 16px;display:flex;justify-content:space-between;align-items:center;">
            <span style="color:#FFFFFF;font-size:12px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;">
              Penyerang #${idx + 1}
            </span>
            <span style="color:#FFFFFF;font-size:11px;opacity:0.9;font-family:'Courier New',monospace;">
              ${a.who_attacker_identity || 'Unknown Indicator'}
            </span>
          </div>
          <div style="padding:16px;">
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;">
              <div>
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#94A3B8;margin-bottom:4px;">Klasifikasi (WHAT)</div>
                <div style="font-size:13px;color:#1E293B;line-height:1.5;">${a.what_incident_classification || '—'}</div>
              </div>
              <div>
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#94A3B8;margin-bottom:4px;">Target Aset (WHERE)</div>
                <div style="font-size:13px;color:#1E293B;line-height:1.5;">${a.where_target_asset || '—'}</div>
              </div>
              <div style="grid-column:1 / -1;">
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#94A3B8;margin-bottom:4px;">Kronologi & Metode (HOW)</div>
                <div style="font-size:13px;color:#1E293B;line-height:1.5;">${a.how_attack_chronology || '—'}</div>
              </div>
              <div>
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#94A3B8;margin-bottom:4px;">Taktik MITRE (WHY)</div>
                <div style="font-size:12px;color:#4ADE80;background:#0F172A;padding:6px 10px;border-radius:4px;display:inline-block;">${a.why_mitre_objective || '—'}</div>
              </div>
              <div>
                <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#94A3B8;margin-bottom:4px;">Waktu Terdeteksi (WHEN)</div>
                <div style="font-size:13px;color:#1E293B;line-height:1.5;">${a.when_attack_timeline || '—'}</div>
              </div>
              <div style="grid-column:1 / -1;margin-top:4px;border-top:1px solid #E2E8F0;padding-top:12px;">
                <div style="display:flex;gap:16px;">
                  <div style="font-size:13px;">${statusLabel}</div>
                  <div style="font-size:13px;">${fpLabel}</div>
                </div>
              </div>
            </div>
            ${a.false_positive_reasoning ? `
            <div style="margin-top:10px;padding:10px 14px;background:rgba(0,0,0,0.04);border-radius:4px;font-size:12px;color:#64748B;line-height:1.5;">
              <strong>Analisis:</strong> ${a.false_positive_reasoning}
            </div>` : ''}
            ${a.success_reasoning ? `
            <div style="margin-top:6px;padding:10px 14px;background:rgba(0,0,0,0.04);border-radius:4px;font-size:12px;color:#64748B;line-height:1.5;">
              <strong>Penilaian Keberhasilan:</strong> ${a.success_reasoning}
            </div>` : ''}
          </div>
        </div>`;
    }).join('');
  }

  // --- Vulnerabilities ---
  let vulnSection = '';
  if (ep.vulnerabilities && ep.vulnerabilities.length > 0) {
    const vulnCards = ep.vulnerabilities.map(v => `
      <div style="padding:14px 20px;border-bottom:1px solid #FEE2E2;background:#FFF8F8;">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:8px;">
          <span style="font-family:'Courier New',monospace;font-size:12px;font-weight:700;color:#DC2626;background:#FEE2E2;padding:3px 8px;border-radius:3px;">
            ${v.image_or_service || '—'}
          </span>
        </div>
        <div style="font-size:13px;color:#374151;margin-bottom:10px;">${v.vulnerability_summary || '—'}</div>
        <div style="background:#0F172A;border-radius:4px;padding:8px 12px;font-family:'Courier New',monospace;font-size:11px;line-height:1.6;">
          <span style="color:#64748B;"># Wazuh Discover Query</span><br>
          <span style="color:#4ADE80;">${v.wazuh_query || '—'}</span>
        </div>
      </div>`).join('');
    vulnSection = `
      <div style="border-top:1px solid #E2E8F0;">
        <div style="padding:12px 20px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#DC2626;background:#FFF8F8;border-bottom:1px solid #FEE2E2;">
          🔴 Kerentanan Terdeteksi
        </div>
        ${vulnCards}
      </div>`;
  }

  // --- Recommendations ---
  let recsSection = '';
  if (ep.recommendations && ep.recommendations.length > 0) {
    const recItems = ep.recommendations.map((r, i) => `
      <div style="display:flex;gap:12px;padding:10px 0;border-bottom:1px solid #F1F5F9;align-items:flex-start;">
        <span style="flex-shrink:0;width:22px;height:22px;background:#0A1628;color:#FFFFFF;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:700;margin-top:1px;">${i + 1}</span>
        <span style="font-size:13px;color:#374151;line-height:1.5;">${r}</span>
      </div>`).join('');
    recsSection = `
      <div style="padding:16px 20px;border-top:1px solid #E2E8F0;background:#F8FAFC;">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#0A1628;margin-bottom:12px;">
          ✦ Rekomendasi Tindakan
        </div>
        ${recItems}
      </div>`;
  }

  endpointsHtml += `
    <div style="border:1px solid #E2E8F0;border-radius:8px;margin-bottom:20px;overflow:hidden;box-shadow:0 1px 4px rgba(0,0,0,0.06);">
      <div style="padding:14px 20px;background:${tc.bg};border-bottom:1px solid ${tc.border}22;display:flex;justify-content:space-between;align-items:center;">
        <div>
          <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:0.8px;color:#64748B;margin-bottom:3px;">Agent / Endpoint</div>
          <div style="font-size:16px;font-weight:700;color:#0A1628;">${ep.agent_name || 'Unknown'}</div>
        </div>
        <div style="text-align:right;">
          <div style="font-size:10px;text-transform:uppercase;letter-spacing:0.5px;color:#64748B;margin-bottom:4px;">Tingkat Ancaman</div>
          ${badge(ep.threat_level)}
        </div>
      </div>
      <div style="padding:14px 20px;background:#FFFFFF;font-size:13px;color:#374151;line-height:1.6;border-bottom:1px solid #F1F5F9;">
        ${ep.endpoint_summary || '—'}
      </div>
      ${attackersSection}
      ${vulnSection}
      ${recsSection}
    </div>`;
});

// --- 5. Assemble Full HTML ---
const fullHtml = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Laporan Keamanan Harian — Wazuh AI SOC</title>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800&display=swap" rel="stylesheet">

<style>
  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Inter', 'Helvetica Neue', Arial, sans-serif; background: #F0F4F8; color: #1E293B; -webkit-font-smoothing: antialiased; }
  .page { max-width: 960px; margin: 24px auto 40px; }

  /* Classification Banner */
  .banner { background: #0A1628; color: #94A3B8; font-size: 10px; font-weight: 600; letter-spacing: 1.5px; text-transform: uppercase; padding: 7px 32px; display: flex; justify-content: space-between; border-radius: 8px 8px 0 0; }
  .banner .tlp { color: #4ADE80; }

  /* Header */
  .header { background: #FFFFFF; padding: 28px 32px; display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #0A1628; }
  .header-brand { display: flex; align-items: center; gap: 16px; }
  .header-logo { width: 44px; height: 44px; background: #0A1628; border-radius: 8px; display: flex; align-items: center; justify-content: center; }
  .header-logo svg { width: 24px; height: 24px; }
  .header-title h1 { font-size: 20px; font-weight: 800; color: #0A1628; letter-spacing: -0.3px; }
  .header-title p { font-size: 11px; font-weight: 500; color: #64748B; text-transform: uppercase; letter-spacing: 1px; margin-top: 2px; }
  .header-meta { text-align: right; }
  .header-meta .report-date { font-size: 13px; font-weight: 600; color: #374151; }
  .header-meta .report-sub { font-size: 11px; color: #94A3B8; margin-top: 4px; }

  /* Content */
  .content { background: #FFFFFF; padding: 32px; border-radius: 0 0 8px 8px; }

  /* Section titles */
  .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #94A3B8; margin-bottom: 12px; margin-top: 32px; padding-bottom: 8px; border-bottom: 1px solid #F1F5F9; }
  .section-title:first-child { margin-top: 0; }

  /* Executive Summary */
  .exec-summary { background: #F8FAFC; border: 1px solid #E2E8F0; border-left: 4px solid #0A1628; border-radius: 0 6px 6px 0; padding: 18px 20px; font-size: 14px; line-height: 1.7; color: #374151; }

  /* Metric Cards */
  .metrics { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; margin-top: 0; }
  .metric-card { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 16px 18px; }
  .metric-card .metric-label { font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.8px; color: #94A3B8; margin-bottom: 8px; }
  .metric-card .metric-value { font-size: 28px; font-weight: 800; color: #0A1628; line-height: 1; }
  .metric-card .metric-sub { font-size: 11px; color: #94A3B8; margin-top: 4px; }
  .metric-card.level-card { border-top: 3px solid; }

  /* Charts */
  .charts-row { display: flex; gap: 24px; margin-top: 0; }
  .chart-card { flex: 1; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 18px; }
  .chart-card h4 { font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.8px; color: #64748B; text-align: center; margin-bottom: 14px; }
  .chart-wrap { position: relative; height: 200px; }

  /* Background noise */
  .noise-box { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px; padding: 16px 18px; font-size: 13px; color: #64748B; line-height: 1.7; }

  /* Footer */
  .footer { margin-top: 0; padding: 16px 32px; background: #F8FAFC; border-top: 1px solid #E2E8F0; border-radius: 0 0 8px 8px; display: flex; justify-content: space-between; align-items: center; }
  .footer-left { font-size: 11px; color: #94A3B8; }
  .footer-right { font-size: 11px; color: #94A3B8; text-align: right; }
  .footer strong { color: #0A1628; }

  @media print {
    body { background: #fff; }
    .page { margin: 0; box-shadow: none; }
  }
</style>
</head>
<body>
<div class="page">

  <!-- Classification Banner -->
  <div class="banner">
    <span class="tlp">TLP:WHITE</span>
    <span>Laporan Keamanan Otomatis — Hanya untuk Penggunaan Internal</span>
    <span>${reportDate}</span>
  </div>

  <!-- Header -->
  <div class="header">
    <div class="header-brand">
      <div class="header-logo">
        <svg viewBox="0 0 24 24" fill="none" stroke="#4ADE80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
        </svg>
      </div>
      <div class="header-title">
        <h1>Wazuh AI SOC Reporter</h1>
        <p>Security Operations Center — Laporan Harian Otomatis</p>
      </div>
    </div>
    <div class="header-meta">
      <div class="report-date">Periode: 24 Jam Terakhir</div>
      <div class="report-sub">Dibuat: ${reportTime}</div>
      <div style="margin-top:8px;">
        <span style="font-size:10px;font-weight:600;text-transform:uppercase;letter-spacing:0.5px;color:#64748B;">Tingkat Ancaman Keseluruhan: </span>
        ${badge(aiData.overall_threat_level)}
      </div>
    </div>
  </div>

  <div class="content">

    <!-- Executive Summary -->
    <div class="section-title">Ringkasan Eksekutif</div>
    <div class="exec-summary">${aiData.executive_summary || '—'}</div>

    <!-- Metrics -->
    <div class="section-title" style="margin-top:28px;">Metrik Utama</div>
    <div class="metrics">
      <div class="metric-card">
        <div class="metric-label">Endpoint Dipantau</div>
        <div class="metric-value">${totalEndpoints}</div>
        <div class="metric-sub">Agent aktif</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Indikator Penyerang</div>
        <div class="metric-value" style="color:${totalAttackers > 0 ? '#DC2626' : '#00C853'};">${totalAttackers}</div>
        <div class="metric-sub">${genuineThreats} ancaman nyata · ${falsePositives} false positive</div>
      </div>
      <div class="metric-card">
        <div class="metric-label">Image Rentan</div>
        <div class="metric-value" style="color:${totalVulnImages > 0 ? '#F59E0B' : '#00C853'};">${totalVulnImages}</div>
        <div class="metric-sub">Dari hasil scan Trivy</div>
      </div>
      <div class="metric-card level-card" style="border-top-color:${getThreatColor(aiData.overall_threat_level).badge};">
        <div class="metric-label">Status Lingkungan</div>
        <div style="margin-top:8px;">${badge(aiData.overall_threat_level)}</div>
        <div class="metric-sub" style="margin-top:6px;">${critical} kritis · ${high} tinggi · ${medium} sedang · ${low} rendah</div>
      </div>
    </div>



    <!-- Endpoint Breakdown -->
    <div class="section-title" style="margin-top:28px;">Analisis Detail per Endpoint</div>
    ${endpointsHtml || '<div style="color:#94A3B8;font-size:13px;font-style:italic;">Tidak ada data endpoint tersedia.</div>'}

    <!-- Background Noise -->
    <div class="section-title" style="margin-top:28px;">Background Noise & Telemetri Umum</div>
    <div class="noise-box">${aiData.background_noise || '—'}</div>

  </div>

  <!-- Footer -->
  <div class="footer">
    <div class="footer-left">
      Dibuat secara otomatis oleh <strong>Wazuh AI SOC Assistant</strong> via n8n<br>
      Laporan ini bersifat rahasia dan hanya untuk konsumsi internal tim keamanan.
    </div>
    <div class="footer-right">
      <strong>TLP:WHITE</strong> — Distribusi Terbatas<br>
      ${reportDate} · ${reportTime}
    </div>
  </div>

</div>


</body>
</html>`;

// 6. Return output
return {
  json: {
    ...aiData,
    html_report: fullHtml
  }
};
