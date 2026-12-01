# WinCoroner 🩺

A Windows **BSOD & system-health post-mortem** desktop app. It autopsies crashes, scans event logs and hardware, runs **automatically every day**, and generates **viewable reports** (HTML + JSON + CSV) you can open any time.

Built with **Electron** — it's a real desktop app, exportable as source and packageable into a Windows `.exe`.

---

## What it does

- **Live diagnostics** via a PowerShell engine (`scripts/diag.ps1`) covering:
  - Blue-screen BugCheck events (Event ID 1001) with stop codes & dump paths
  - Stop-code frequency ranking
  - Minidump inventory (`C:\Windows\Minidump`)
  - Kernel-Power dirty shutdowns (Event ID 41)
  - WHEA hardware errors (CPU/PCIe/memory faults)
  - Critical & error events (System + Application logs)
  - Disk SMART health, problem devices, recent 3rd-party drivers
  - RAM modules, reliability/stability score, system overview
- **Daily auto-run** at a time you choose, with catch-up if the app was closed past the slot.
- **Report export** — every run writes to your reports folder:
  - `report.html` — a standalone, styled, viewable report
  - `report.json` — the full structured data
  - `bsod_events.csv` and `critical_events.csv`
- **Verdict** per run: Healthy / Needs attention / Critical, with plain-language findings.
- **Runs in the tray** so the daily schedule keeps working in the background.
- **Modern carbon-dark UI** — woven carbon-fibre backdrop, hairline borders, electric-mint accent.

---

## Requirements

- **Windows 10/11** (live scans use Windows PowerShell + WMI/CIM).
- **[Node.js](https://nodejs.org/) 18+** and npm (to run from source or build the installer).

> Some probes return richer data when the app is launched **as Administrator** (e.g. full driver and event detail). It runs fine without elevation — just with less depth in a few areas.

---

## Run from source

```powershell
# from the project root
npm install
npm start
```

For development with DevTools open:

```powershell
npm run dev
```

---

## Build a Windows executable

```powershell
npm install
npm run build
```

Output lands in `dist/`:
- An **NSIS installer** (`WinCoroner Setup <version>.exe`)
- A **portable** single-file `.exe`

Build only the portable `.exe`:

```powershell
npm run build:portable
```

Unpacked (no installer, for quick testing):

```powershell
npm run pack
```

Add your own icon at `build/icon.ico` to brand the executable (optional — a default is used otherwise).

---

## Where reports are saved

By default: `%APPDATA%\WinCoroner\reports\report_<timestamp>\`

Change it in **Settings → Reports → Export folder**. Open any past run from the **History** tab (open the HTML, reload it into the app, or jump to its folder).

---

## Project layout

```
WinCoroner/
├── package.json            Electron + electron-builder config
├── scripts/diag.ps1        PowerShell diagnostic engine (emits JSON)
├── electron/
│   ├── main.js             App lifecycle, window, tray, IPC, run orchestration
│   ├── preload.js          Secure contextBridge API
│   ├── diagnostics.js      Spawns PowerShell, parses JSON
│   ├── report.js           HTML/JSON/CSV report generation
│   ├── scheduler.js        Daily auto-run (self-correcting, with catch-up)
│   └── store.js            Settings + run-history persistence
└── renderer/
    ├── index.html          UI shell
    ├── styles.css          Carbon-dark theme
    └── app.js              UI logic
```

---

## Notes & safety

- WinCoroner is **read-only / diagnostic**. The bundled engine only *reads* event logs and hardware status; it does not modify the system, run repairs, or change settings. Repair actions (SFC, DISM, chkdsk, Driver Verifier, etc.) are intentionally left to you to run deliberately in an elevated terminal.
- All data stays local. Nothing is uploaded anywhere.
