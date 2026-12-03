'use strict';

/* global coroner */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

const VIEW_TITLES = {
  dashboard: 'Dashboard',
  crashes: 'Crashes',
  events: 'Events',
  hardware: 'Hardware',
  history: 'History',
  settings: 'Settings'
};

let currentReport = null;

// ── helpers ───────────────────────────────────────────────────────────────
function esc(v) {
  if (v === null || v === undefined) return '';
  return String(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function fmt(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso) : d.toLocaleString();
}
function probe(report, name) {
  const p = report && report.probes && report.probes[name];
  return p && p.ok ? p.data : null;
}

let toastTimer;
function toast(msg, isErr) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.toggle('err', !!isErr);
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

function appendLog(line) {
  const box = $('#logbox');
  box.textContent += (box.textContent ? '\n' : '') + line;
  box.scrollTop = box.scrollHeight;
}

// ── navigation ──────────────────────────────────────────────────────────
function switchView(name) {
  $$('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === 'view-' + name));
  $('#viewTitle').textContent = VIEW_TITLES[name] || name;
}

$$('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => switchView(btn.dataset.view));
});

// ── rendering ─────────────────────────────────────────────────────────────
function setVerdict(verdict) {
  const chip = $('#verdictChip');
  const label = { healthy: 'HEALTHY', warning: 'NEEDS ATTENTION', critical: 'CRITICAL' }[verdict] || 'NO DATA';
  chip.textContent = label;
  chip.className = 'verdict-chip ' + (verdict || '');
}

function rows(tbodySel, html, cols, emptyMsg) {
  const tb = $(tbodySel + ' tbody');
  tb.innerHTML = html || `<tr><td class="empty" colspan="${cols}">${esc(emptyMsg || 'No data')}</td></tr>`;
}

function renderReport(report) {
  currentReport = report;
  const s = report.summary || {};

  // stats
  $('#statBsod').textContent = s.bsodCount ?? 0;
  $('#statWhea').textContent = s.wheaCount ?? 0;
  $('#statCrit').textContent = s.criticalCount ?? 0;
  $('#statDumps').textContent = s.minidumpCount ?? 0;
  $('#statDisks').textContent = s.unhealthyDisks ?? 0;
  $('#statDevs').textContent = s.problemDevices ?? 0;

  setVerdict(report.verdict);
  $('#lastRunMeta').textContent = 'Last run ' + fmt(report.generatedAt);

  // findings
  const findings = report.findings || [];
  $('#findings').innerHTML = findings.length
    ? findings.map((f) => `
        <li class="${esc(f.severity)}">
          <span class="sev">${esc((f.severity || '').toUpperCase())}</span>
          <div><strong>${esc(f.title)}</strong><p>${esc(f.detail)}</p></div>
        </li>`).join('')
    : '<li class="placeholder">No findings.</li>';

  // crashes
  const bsod = probe(report, 'bsod') || [];
  rows('#bsodTable', bsod.map((b) => `
    <tr><td class="nowrap">${esc(fmt(b.time))}</td><td class="mono crit">${esc(b.stopCode)}</td><td class="mono msg">${esc(b.dumpFile)}</td></tr>`).join(''), 3, 'No blue-screen events recorded.');

  const freq = probe(report, 'stopCodeFrequency') || [];
  rows('#freqTable', freq.map((f) => `<tr><td class="mono">${esc(f.code)}</td><td>${esc(f.count)}</td></tr>`).join(''), 2, 'None');

  const dumpData = probe(report, 'minidumps');
  const dumps = (dumpData && dumpData.minidumps) || [];
  rows('#dumpTable', dumps.map((d) => `<tr><td class="mono">${esc(d.name)}</td><td>${esc(fmt(d.written))}</td><td>${esc(d.sizeMB)} MB</td></tr>`).join(''), 3, 'No minidump files.');

  // events — show full, multi-line messages (no truncation)
  const whea = probe(report, 'whea') || [];
  rows('#wheaTable', whea.map((w) => `
    <tr><td class="nowrap">${esc(fmt(w.time))}</td><td class="warn">${esc(w.severity)}</td><td class="msg">${esc(w.message || '')}</td></tr>`).join(''), 3, 'No WHEA hardware errors.');

  const crit = probe(report, 'criticalEvents') || [];
  rows('#critTable', crit.map((c) => `
    <tr><td class="nowrap">${esc(fmt(c.time))}</td><td>${esc(c.log)}</td><td>${esc(c.level)}</td><td class="mono">${esc(c.id)}</td><td>${esc(c.provider)}</td><td class="msg">${esc(c.message || '')}</td></tr>`).join(''), 6, 'No critical events.');

  // hardware
  const sys = probe(report, 'system') || {};
  $('#sysGrid').innerHTML = `
    <div><b>OS</b> ${esc(sys.osName)} (build ${esc(sys.osBuild)})</div>
    <div><b>Machine</b> ${esc(sys.manufacturer)} ${esc(sys.model)}</div>
    <div><b>CPU</b> ${esc(sys.cpu)}</div>
    <div><b>Cores/Threads</b> ${esc(sys.cpuCores)} / ${esc(sys.cpuThreads)}</div>
    <div><b>RAM</b> ${esc(sys.totalRamGB)} GB</div>
    <div><b>BIOS</b> ${esc(sys.biosVersion)}</div>
    <div><b>Last boot</b> ${esc(fmt(sys.lastBootUpTime))}</div>
    <div><b>Uptime</b> ${esc(sys.uptimeHours)} h</div>`;

  const disks = probe(report, 'disks') || [];
  rows('#diskTable', disks.map((d) => {
    const bad = d.healthStatus && d.healthStatus !== 'Healthy';
    return `<tr><td>${esc(d.friendlyName)}</td><td>${esc(d.mediaType)}</td><td class="${bad ? 'crit' : 'ok'}">${esc(d.healthStatus)}</td><td>${esc(d.sizeGB)} GB</td></tr>`;
  }).join(''), 4, 'No disks reported.');

  const mem = probe(report, 'memory');
  const mods = (mem && mem.modules) || [];
  rows('#memTable', mods.map((m) => `<tr><td>${esc(m.bankLabel)}</td><td>${esc(m.manufacturer)}</td><td>${esc(m.capacityGB)} GB</td><td>${esc(m.speedMHz)} MHz</td></tr>`).join(''), 4, 'No modules reported.');

  const devs = probe(report, 'problemDevices') || [];
  rows('#devTable', devs.map((d) => `<tr><td class="warn">${esc(d.status)}</td><td>${esc(d.class)}</td><td>${esc(d.friendlyName)}</td></tr>`).join(''), 3, 'All devices OK.');
}

// ── history ─────────────────────────────────────────────────────────────
async function renderHistory() {
  const hist = await coroner.getHistory();
  const list = $('#historyList');
  if (!hist.length) {
    list.innerHTML = '<div class="placeholder">No runs recorded yet.</div>';
    return;
  }
  list.innerHTML = hist.map((h, i) => `
    <div class="history-row" data-i="${i}">
      <div class="hist-dot ${esc(h.verdict)}"></div>
      <div class="hist-main">
        <div class="hist-time">${esc(fmt(h.at))}</div>
        <div class="hist-sub">${esc(h.trigger || 'manual')} · ${esc(h.summary && h.summary.bsodCount || 0)} BSOD · ${esc(h.summary && h.summary.criticalCount || 0)} critical · verdict: ${esc(h.verdict)}</div>
      </div>
      <div class="hist-actions">
        <button class="mini-btn" data-act="html" data-i="${i}">Open Report</button>
        <button class="mini-btn" data-act="load" data-i="${i}">View In App</button>
        <button class="mini-btn" data-act="folder" data-i="${i}">Folder</button>
      </div>
    </div>`).join('');

  list.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const h = hist[parseInt(btn.dataset.i, 10)];
      if (!h || !h.files) return;
      if (btn.dataset.act === 'html') await coroner.openPath(h.files.html);
      else if (btn.dataset.act === 'folder') await coroner.openFolder(h.files.dir);
      else if (btn.dataset.act === 'load') {
        try {
          const report = await coroner.loadReport(h.files.json);
          renderReport(report);
          switchView('dashboard');
          toast('Loaded report from ' + fmt(h.at));
        } catch (err) { toast(err.message, true); }
      }
    });
  });
}

// ── settings ─────────────────────────────────────────────────────────────
async function loadSettings() {
  const s = await coroner.getSettings();
  $('#rangeDays').value = s.rangeDays;
  $('#autoEnabled').checked = !!(s.autoRun && s.autoRun.enabled);
  $('#autoTime').value = (s.autoRun && s.autoRun.time) || '09:00';
  $('#runOnLaunch').checked = !!s.runOnLaunch;
  $('#exportDir').value = s.exportDir || '';
  if (s.lastRunAt) $('#lastRunMeta').textContent = 'Last run ' + fmt(s.lastRunAt);
  await loadDisplaySettings(s.display || { mode: 'maximized', width: 1240, height: 820 });
}

// ── display settings ──────────────────────────────────────────────────────
let currentDisplay = { mode: 'maximized', width: 1240, height: 820 };

async function loadDisplaySettings(display) {
  currentDisplay = Object.assign({ mode: 'maximized', width: 1240, height: 820 }, display);

  // populate resolution <select> from the main-process preset list
  const sel = $('#resolution');
  if (sel && !sel.dataset.filled) {
    const presets = await coroner.getResolutions();
    sel.innerHTML = presets
      .map((r) => `<option value="${r.width}x${r.height}">${esc(r.label)}</option>`)
      .join('');
    sel.dataset.filled = '1';
  }
  if (sel) {
    const val = `${currentDisplay.width}x${currentDisplay.height}`;
    // if the saved size isn't a preset, add it so it shows selected
    if (![...sel.options].some((o) => o.value === val)) {
      const o = document.createElement('option');
      o.value = val; o.textContent = `${currentDisplay.width} × ${currentDisplay.height}`;
      sel.appendChild(o);
    }
    sel.value = val;
  }
  reflectDisplayMode(currentDisplay.mode);
}

function reflectDisplayMode(mode) {
  $$('#displayMode .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  // resolution only matters in windowed mode
  $('#resolutionField').classList.toggle('disabled', mode !== 'windowed');
}

async function applyDisplay(patch) {
  currentDisplay = Object.assign({}, currentDisplay, patch);
  reflectDisplayMode(currentDisplay.mode);
  await coroner.applyDisplay(currentDisplay);
}

$$('#displayMode .seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyDisplay({ mode: btn.dataset.mode });
    toast('Window mode: ' + btn.textContent);
  });
});

$('#resolution').addEventListener('change', (e) => {
  const [w, h] = e.target.value.split('x').map((n) => parseInt(n, 10));
  if (w && h) {
    applyDisplay({ width: w, height: h, mode: 'windowed' });
    toast('Resolution set to ' + e.target.value.replace('x', ' × '));
  }
});

$('#saveSettings').addEventListener('click', async () => {
  const patch = {
    rangeDays: Math.min(365, Math.max(1, parseInt($('#rangeDays').value, 10) || 30)),
    autoRun: { enabled: $('#autoEnabled').checked, time: $('#autoTime').value || '09:00' },
    runOnLaunch: $('#runOnLaunch').checked
  };
  await coroner.setSettings(patch);
  $('#saveNote').textContent = 'Saved ✓';
  setTimeout(() => ($('#saveNote').textContent = ''), 2500);
  await refreshNextFire();
  toast('Settings saved.');
});

$('#chooseDir').addEventListener('click', async () => {
  const next = await coroner.chooseExportDir();
  if (next) { $('#exportDir').value = next.exportDir; toast('Export folder updated.'); }
});
$('#openDir').addEventListener('click', async () => {
  const s = await coroner.getSettings();
  await coroner.openFolder(s.exportDir);
});
$('#openReportsBtn').addEventListener('click', async () => {
  const s = await coroner.getSettings();
  await coroner.openFolder(s.exportDir);
});

// ── run ─────────────────────────────────────────────────────────────────
async function runNow() {
  try {
    await coroner.runNow();
  } catch (err) {
    toast(err.message || 'Run failed', true);
  }
}
$('#runBtn').addEventListener('click', runNow);

$('#clearLog').addEventListener('click', () => { $('#logbox').textContent = ''; });
$('#clearHistory').addEventListener('click', async () => {
  await coroner.clearHistory();
  await renderHistory();
  toast('History cleared.');
});

async function refreshNextFire() {
  const next = await coroner.getNextFire();
  $('#nextFire').textContent = next ? fmt(next) : 'disabled';
}

// ── wire main → renderer events ───────────────────────────────────────────
coroner.on('log', (line) => appendLog(line));

coroner.on('run:state', ({ running }) => {
  const btn = $('#runBtn');
  btn.disabled = running;
  btn.classList.toggle('running', running);
  $('#runBtnLabel').textContent = running ? 'Running…' : 'Run Scan Now';
  $('#progressStrip').hidden = !running;
  if (!running) refreshNextFire();
});

coroner.on('run:progress', (p) => { $('#progressText').textContent = p.message || 'Working…'; });

coroner.on('run:done', async ({ report }) => {
  renderReport(report);
  await renderHistory();
  await refreshNextFire();
  toast('Scan complete — verdict: ' + (report.verdict || 'unknown'));
});

coroner.on('run:error', ({ message }) => { toast(message, true); });

// ── frameless titlebar controls ───────────────────────────────────────────
$('#winMin').addEventListener('click', () => coroner.winMinimize());
$('#winClose').addEventListener('click', () => coroner.winClose());
$('#winMax').addEventListener('click', async () => {
  await coroner.winMaximizeToggle();
});

// swap the maximize glyph between "maximize" (single square) and "restore"
// (two overlapping squares) to mirror the real window state
function setMaxIcon(maximized) {
  const el = $('#winMaxIcon');
  if (!el) return;
  el.innerHTML = maximized
    ? '<rect x="1.5" y="3" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1.1"/><rect x="3.5" y="1.5" width="6" height="6" fill="none" stroke="currentColor" stroke-width="1.1"/>'
    : '<rect x="1.5" y="1.5" width="8" height="8" fill="none" stroke="currentColor" stroke-width="1.2"/>';
}

coroner.on('window:state', (st) => {
  if (st && typeof st.maximized === 'boolean') setMaxIcon(st.maximized);
});

coroner.on('display:mode', (mode) => {
  // keep the Settings UI in sync if the mode was applied at launch
  if (mode) { currentDisplay.mode = mode; reflectDisplayMode(mode); }
});

// ── boot ─────────────────────────────────────────────────────────────────
(async function init() {
  // version badge in the titlebar
  try {
    const v = await coroner.appVersion();
    $('#tbVersion').textContent = 'v' + v;
  } catch (_) { /* ignore */ }

  // reflect initial maximize state on the titlebar button
  try { setMaxIcon(await coroner.winIsMaximized()); } catch (_) { /* ignore */ }

  const info = await coroner.platformInfo();
  if (!info.supported) {
    toast('WinCoroner runs live diagnostics on Windows only. You can still view saved reports.', true);
  }
  await loadSettings();
  await renderHistory();
  await refreshNextFire();

  // Load the most recent report, if any, so the dashboard isn't empty.
  const hist = await coroner.getHistory();
  if (hist.length && hist[0].files) {
    try {
      const report = await coroner.loadReport(hist[0].files.json);
      renderReport(report);
    } catch (_) { /* ignore */ }
  }
})();
