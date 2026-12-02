'use strict';

const fs = require('fs');
const path = require('path');

/** Escape a value for safe insertion into HTML. */
function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Escape a single CSV field. */
function csvField(v) {
  if (v === null || v === undefined) return '';
  const s = String(v).replace(/"/g, '""');
  return /[",\n\r]/.test(s) ? `"${s}"` : s;
}

function rowsToCsv(headers, rows) {
  const out = [headers.map(csvField).join(',')];
  for (const r of rows) {
    out.push(headers.map((h) => csvField(r[h])).join(','));
  }
  return out.join('\r\n');
}

function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleString();
}

function timestampSlug(iso) {
  const d = iso ? new Date(iso) : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Build a self-contained, viewable HTML report from a diagnostic object. */
function buildHtml(report) {
  const s = report.summary || {};
  const sys = (report.probes && report.probes.system && report.probes.system.data) || {};
  const bsod = (report.probes && report.probes.bsod && report.probes.bsod.data) || [];
  const whea = (report.probes && report.probes.whea && report.probes.whea.data) || [];
  const freq = (report.probes && report.probes.stopCodeFrequency && report.probes.stopCodeFrequency.data) || [];
  const dumps = (report.probes && report.probes.minidumps && report.probes.minidumps.data && report.probes.minidumps.data.minidumps) || [];
  const crit = (report.probes && report.probes.criticalEvents && report.probes.criticalEvents.data) || [];
  const disks = (report.probes && report.probes.disks && report.probes.disks.data) || [];
  const devices = (report.probes && report.probes.problemDevices && report.probes.problemDevices.data) || [];
  const findings = report.findings || [];

  const verdictColor = { healthy: '#2bc4d4', warning: '#f0a93b', critical: '#f85149' }[report.verdict] || '#8b949e';
  const verdictLabel = { healthy: 'HEALTHY', warning: 'NEEDS ATTENTION', critical: 'CRITICAL' }[report.verdict] || 'UNKNOWN';

  const findingRows = findings.map((f) => `
      <li class="finding ${esc(f.severity)}">
        <span class="sev">${esc((f.severity || '').toUpperCase())}</span>
        <div><strong>${esc(f.title)}</strong><p>${esc(f.detail)}</p></div>
      </li>`).join('');

  const bsodRows = bsod.slice(0, 50).map((b) => `
      <tr>
        <td class="nowrap">${esc(fmtDate(b.time))}</td>
        <td class="mono crit">${esc(b.stopCode)}</td>
        <td class="mono msg">${esc(b.dumpFile)}</td>
      </tr>`).join('') || `<tr><td colspan="3" class="empty">No blue-screen events recorded.</td></tr>`;

  const freqRows = freq.map((f) => `
      <tr><td class="mono">${esc(f.code)}</td><td>${esc(f.count)}</td></tr>`).join('')
      || `<tr><td colspan="2" class="empty">None</td></tr>`;

  const wheaRows = whea.map((w) => `
      <tr><td class="nowrap">${esc(fmtDate(w.time))}</td><td>${esc(w.severity)}</td><td class="msg">${esc(w.message || '')}</td></tr>`).join('')
      || `<tr><td colspan="3" class="empty">No WHEA hardware errors.</td></tr>`;

  const diskRows = disks.map((d) => {
    const bad = d.healthStatus && d.healthStatus !== 'Healthy';
    return `<tr>
        <td>${esc(d.friendlyName)}</td>
        <td>${esc(d.mediaType)}</td>
        <td class="${bad ? 'crit' : 'ok'}">${esc(d.healthStatus)}</td>
        <td>${esc(d.sizeGB)} GB</td>
      </tr>`;
  }).join('') || `<tr><td colspan="4" class="empty">No disks reported.</td></tr>`;

  const devRows = devices.map((d) => `
      <tr><td class="warn">${esc(d.status)}</td><td>${esc(d.class)}</td><td>${esc(d.friendlyName)}</td></tr>`).join('')
      || `<tr><td colspan="3" class="empty">All devices OK.</td></tr>`;

  const critRows = crit.map((c) => `
      <tr>
        <td class="nowrap">${esc(fmtDate(c.time))}</td>
        <td>${esc(c.log)}</td>
        <td>${esc(c.level)}</td>
        <td class="mono">${esc(c.id)}</td>
        <td>${esc(c.provider)}</td>
        <td class="msg">${esc(c.message || '')}</td>
      </tr>`).join('') || `<tr><td colspan="6" class="empty">No critical events.</td></tr>`;

  const dumpRows = dumps.map((d) => `
      <tr><td class="mono">${esc(d.name)}</td><td>${esc(fmtDate(d.written))}</td><td>${esc(d.sizeMB)} MB</td></tr>`).join('')
      || `<tr><td colspan="3" class="empty">No minidump files found.</td></tr>`;

  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="UTF-8">
<title>WinCoroner Report — ${esc(fmtDate(report.generatedAt))}</title>
<style>
  :root{--bg:#0a0c10;--surface:#12161c;--surface2:#1a2029;--border:#2a313c;--text:#e6edf3;--muted:#8b949e;--accent:#7c9cff;--mono:'JetBrains Mono','Cascadia Code','Consolas',monospace;--sans:'Inter','Segoe UI',system-ui,sans-serif;}
  *{box-sizing:border-box;margin:0;padding:0;scrollbar-width:thin;scrollbar-color:#5a4fc2 transparent}
  ::-webkit-scrollbar{width:11px;height:11px}
  ::-webkit-scrollbar-track{background:transparent}
  ::-webkit-scrollbar-corner{background:transparent}
  ::-webkit-scrollbar-thumb{background:linear-gradient(180deg,rgba(124,156,255,.55),rgba(90,79,194,.55));border:3px solid transparent;background-clip:padding-box;border-radius:8px;min-height:36px}
  ::-webkit-scrollbar-thumb:hover{background:#7c9cff;background-clip:padding-box}
  body{background:var(--bg);color:var(--text);font-family:var(--sans);font-size:14px;line-height:1.55;padding:32px;max-width:1100px;margin:0 auto;-webkit-font-smoothing:antialiased}
  h1{font-size:22px;letter-spacing:-.4px;display:flex;align-items:center;gap:12px}
  h2{font-size:15px;margin:28px 0 10px;color:var(--accent);text-transform:uppercase;letter-spacing:.6px;font-weight:700}
  .verdict{display:inline-flex;align-items:center;gap:8px;padding:4px 14px;border-radius:20px;font-weight:800;font-size:12px;letter-spacing:1px;color:#0a0c10;background:${verdictColor}}
  .meta{color:var(--muted);font-size:12px;margin-top:8px}
  .cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-top:20px}
  .card{background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:14px}
  .card .n{font-size:26px;font-weight:800;line-height:1}
  .card .l{font-size:11px;color:var(--muted);margin-top:4px;text-transform:uppercase;letter-spacing:.5px}
  ul.findings{list-style:none;display:flex;flex-direction:column;gap:8px}
  .finding{display:flex;gap:12px;align-items:flex-start;background:var(--surface);border:1px solid var(--border);border-left-width:4px;border-radius:6px;padding:10px 14px}
  .finding.critical{border-left-color:#f85149}.finding.warning{border-left-color:#d29922}.finding.ok{border-left-color:#3fb950}
  .finding .sev{font-size:10px;font-weight:800;letter-spacing:.5px;padding:2px 8px;border-radius:10px;background:var(--surface2);white-space:nowrap}
  .finding.critical .sev{color:#f85149}.finding.warning .sev{color:#d29922}.finding.ok .sev{color:#3fb950}
  .finding p{color:var(--muted);font-size:12px}
  table{width:100%;border-collapse:collapse;background:var(--surface);border:1px solid var(--border);border-radius:8px;overflow:hidden;font-size:12.5px;margin-top:4px}
  th{text-align:left;padding:8px 12px;background:var(--surface2);color:var(--muted);font-size:11px;text-transform:uppercase;letter-spacing:.4px}
  td{padding:8px 12px;border-top:1px solid var(--border);vertical-align:top}
  .mono{font-family:var(--mono);font-size:12px}
  .crit{color:#ff7b72;font-weight:700}.warn{color:#d29922}.ok{color:#3fb950}
  .empty{color:var(--muted);text-align:center;font-style:italic}
  .nowrap{white-space:nowrap}
  .msg{white-space:pre-wrap;word-break:break-word;max-width:640px;font-family:var(--mono);font-size:11.5px;line-height:1.5;color:var(--muted)}
  .sysgrid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px 24px;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:16px}
  .sysgrid div{font-size:12.5px}.sysgrid b{color:var(--muted);font-weight:600}
  footer{margin-top:36px;color:var(--muted);font-size:11px;text-align:center}
</style></head><body>
  <h1>⟡ WinCoroner <span class="verdict">${esc(verdictLabel)}</span></h1>
  <div class="meta">Generated ${esc(fmtDate(report.generatedAt))} · Range: last ${esc(report.rangeDays)} days · ${report.elevated ? 'Elevated (admin)' : 'Standard user'} · ${esc(sys.computerName)}</div>

  <div class="cards">
    <div class="card"><div class="n crit">${esc(s.bsodCount || 0)}</div><div class="l">BSOD crashes</div></div>
    <div class="card"><div class="n crit">${esc(s.wheaCount || 0)}</div><div class="l">WHEA faults</div></div>
    <div class="card"><div class="n warn">${esc(s.criticalCount || 0)}</div><div class="l">Critical events</div></div>
    <div class="card"><div class="n">${esc(s.minidumpCount || 0)}</div><div class="l">Minidumps</div></div>
    <div class="card"><div class="n">${esc(s.unhealthyDisks || 0)}</div><div class="l">Unhealthy disks</div></div>
    <div class="card"><div class="n">${esc(s.problemDevices || 0)}</div><div class="l">Problem devices</div></div>
  </div>

  <h2>Findings</h2>
  <ul class="findings">${findingRows}</ul>

  <h2>System</h2>
  <div class="sysgrid">
    <div><b>OS</b> ${esc(sys.osName)} (build ${esc(sys.osBuild)})</div>
    <div><b>Machine</b> ${esc(sys.manufacturer)} ${esc(sys.model)}</div>
    <div><b>CPU</b> ${esc(sys.cpu)}</div>
    <div><b>Cores / Threads</b> ${esc(sys.cpuCores)} / ${esc(sys.cpuThreads)}</div>
    <div><b>RAM</b> ${esc(sys.totalRamGB)} GB</div>
    <div><b>BIOS</b> ${esc(sys.biosVersion)}</div>
    <div><b>Last boot</b> ${esc(fmtDate(sys.lastBootUpTime))}</div>
    <div><b>Uptime</b> ${esc(sys.uptimeHours)} h</div>
  </div>

  <h2>Blue-screen crashes</h2>
  <table><thead><tr><th>Time</th><th>Stop code</th><th>Dump file</th></tr></thead><tbody>${bsodRows}</tbody></table>

  <h2>Stop-code frequency</h2>
  <table><thead><tr><th>Stop code</th><th>Count</th></tr></thead><tbody>${freqRows}</tbody></table>

  <h2>WHEA hardware errors</h2>
  <table><thead><tr><th>Time</th><th>Severity</th><th>Message</th></tr></thead><tbody>${wheaRows}</tbody></table>

  <h2>Minidump files</h2>
  <table><thead><tr><th>Name</th><th>Written</th><th>Size</th></tr></thead><tbody>${dumpRows}</tbody></table>

  <h2>Disk health (SMART)</h2>
  <table><thead><tr><th>Drive</th><th>Type</th><th>Health</th><th>Size</th></tr></thead><tbody>${diskRows}</tbody></table>

  <h2>Problem devices</h2>
  <table><thead><tr><th>Status</th><th>Class</th><th>Device</th></tr></thead><tbody>${devRows}</tbody></table>

  <h2>Critical &amp; error events</h2>
  <table><thead><tr><th>Time</th><th>Log</th><th>Level</th><th>ID</th><th>Provider</th><th>Message</th></tr></thead><tbody>${critRows}</tbody></table>

  <footer>Produced by WinCoroner · schema v${esc(report.schemaVersion)} · Point-in-time diagnostic snapshot of the host system.</footer>
</body></html>`;
}

/**
 * Write the full set of report artifacts for a run.
 * @param {string} exportDir
 * @param {object} report
 * @returns {{dir:string, html:string, json:string, bsodCsv:string, eventsCsv:string, slug:string}}
 */
function writeReports(exportDir, report) {
  const slug = timestampSlug(report.generatedAt);
  const runDir = path.join(exportDir, `report_${slug}`);
  fs.mkdirSync(runDir, { recursive: true });

  const htmlPath = path.join(runDir, 'report.html');
  const jsonPath = path.join(runDir, 'report.json');
  const bsodCsvPath = path.join(runDir, 'bsod_events.csv');
  const eventsCsvPath = path.join(runDir, 'critical_events.csv');

  fs.writeFileSync(htmlPath, buildHtml(report), 'utf8');
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), 'utf8');

  const bsod = (report.probes && report.probes.bsod && report.probes.bsod.data) || [];
  fs.writeFileSync(
    bsodCsvPath,
    rowsToCsv(['time', 'stopCode', 'param1', 'param2', 'param3', 'param4', 'dumpFile'], bsod),
    'utf8'
  );

  const crit = (report.probes && report.probes.criticalEvents && report.probes.criticalEvents.data) || [];
  fs.writeFileSync(
    eventsCsvPath,
    rowsToCsv(['time', 'log', 'level', 'id', 'provider', 'message'], crit),
    'utf8'
  );

  return {
    dir: runDir,
    html: htmlPath,
    json: jsonPath,
    bsodCsv: bsodCsvPath,
    eventsCsv: eventsCsvPath,
    slug
  };
}

module.exports = { writeReports, buildHtml };
