<#
    WinCoroner diagnostic engine
    ----------------------------
    Runs a suite of Windows BSOD / system-health forensic checks and emits a
    single structured JSON object to stdout. The Electron app consumes that JSON
    to render the UI and build exportable reports.

    Usage:
        powershell -NoProfile -ExecutionPolicy Bypass -File diag.ps1 [-Days 30]

    Notes:
    - Designed to degrade gracefully: every probe is wrapped so a single failure
      (e.g. missing WMI class, no admin rights) never aborts the whole run.
    - Some probes return richer data when run elevated, but none require it.
#>

[CmdletBinding()]
param(
    [int]$Days = 30
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

$since = (Get-Date).AddDays(-$Days)

function Invoke-Probe {
    param(
        [string]$Name,
        [scriptblock]$Script
    )
    $result = [ordered]@{
        name    = $Name
        ok      = $true
        error   = $null
        data    = $null
    }
    try {
        $result.data = & $Script
    }
    catch {
        $result.ok = $false
        $result.error = $_.Exception.Message
        $result.data = $null
    }
    return $result
}

# ── Identity / environment ────────────────────────────────────────────────
$isAdmin = $false
try {
    $id = [System.Security.Principal.WindowsIdentity]::GetCurrent()
    $principal = New-Object System.Security.Principal.WindowsPrincipal($id)
    $isAdmin = $principal.IsInRole([System.Security.Principal.WindowsBuiltInRole]::Administrator)
} catch { $isAdmin = $false }

# ── System overview ───────────────────────────────────────────────────────
$sysInfo = Invoke-Probe 'system' {
    $os = Get-CimInstance Win32_OperatingSystem
    $cs = Get-CimInstance Win32_ComputerSystem
    $cpu = Get-CimInstance Win32_Processor | Select-Object -First 1
    $bios = Get-CimInstance Win32_BIOS
    [ordered]@{
        computerName   = $env:COMPUTERNAME
        osName         = $os.Caption
        osVersion      = $os.Version
        osBuild        = $os.BuildNumber
        installDate    = ($os.InstallDate).ToString('o')
        lastBootUpTime = ($os.LastBootUpTime).ToString('o')
        uptimeHours    = [math]::Round(((Get-Date) - $os.LastBootUpTime).TotalHours, 1)
        manufacturer   = $cs.Manufacturer
        model          = $cs.Model
        cpu            = $cpu.Name
        cpuCores       = $cpu.NumberOfCores
        cpuThreads     = $cpu.NumberOfLogicalProcessors
        totalRamGB     = [math]::Round($cs.TotalPhysicalMemory / 1GB, 2)
        biosVersion    = ($bios.SMBIOSBIOSVersion)
    }
}

# ── BSOD BugCheck events (ID 1001) ────────────────────────────────────────
$bsod = Invoke-Probe 'bsod' {
    $events = @()
    try {
        $events = Get-WinEvent -FilterHashtable @{LogName='System'; Id=1001} -ErrorAction Stop
    } catch { $events = @() }

    $parsed = foreach ($e in $events) {
        $p = $e.Properties
        [ordered]@{
            time     = $e.TimeCreated.ToString('o')
            stopCode = if ($p.Count -ge 1) { "$($p[0].Value)" } else { $null }
            param1   = if ($p.Count -ge 2) { "$($p[1].Value)" } else { $null }
            param2   = if ($p.Count -ge 3) { "$($p[2].Value)" } else { $null }
            param3   = if ($p.Count -ge 4) { "$($p[3].Value)" } else { $null }
            param4   = if ($p.Count -ge 5) { "$($p[4].Value)" } else { $null }
            dumpFile = if ($p.Count -ge 7) { "$($p[6].Value)" } else { $null }
            message  = $e.Message
        }
    }
    @($parsed | Sort-Object { $_.time } -Descending)
}

# ── Stop-code frequency ───────────────────────────────────────────────────
$stopCodeFreq = Invoke-Probe 'stopCodeFrequency' {
    $events = @()
    try { $events = Get-WinEvent -FilterHashtable @{LogName='System'; Id=1001} -ErrorAction Stop } catch { $events = @() }
    $groups = $events | ForEach-Object { if ($_.Properties.Count -ge 1) { "$($_.Properties[0].Value)" } } |
        Group-Object | Sort-Object Count -Descending
    @($groups | ForEach-Object { [ordered]@{ code = $_.Name; count = $_.Count } })
}

# ── Minidump files ────────────────────────────────────────────────────────
$dumps = Invoke-Probe 'minidumps' {
    $path = 'C:\Windows\Minidump'
    $items = @()
    if (Test-Path $path) {
        $items = Get-ChildItem $path -Filter '*.dmp' -ErrorAction SilentlyContinue |
            Sort-Object LastWriteTime -Descending |
            ForEach-Object {
                [ordered]@{
                    name    = $_.Name
                    path    = $_.FullName
                    written = $_.LastWriteTime.ToString('o')
                    sizeMB  = [math]::Round($_.Length / 1MB, 2)
                }
            }
    }
    $memDump = $null
    if (Test-Path 'C:\Windows\MEMORY.DMP') {
        $m = Get-Item 'C:\Windows\MEMORY.DMP'
        $memDump = [ordered]@{ path = $m.FullName; written = $m.LastWriteTime.ToString('o'); sizeMB = [math]::Round($m.Length/1MB,2) }
    }
    [ordered]@{ minidumps = @($items); fullDump = $memDump }
}

# ── Kernel-Power dirty shutdowns (ID 41) ──────────────────────────────────
$kernelPower = Invoke-Probe 'kernelPower' {
    $events = @()
    try {
        $events = Get-WinEvent -FilterHashtable @{LogName='System'; Id=41; ProviderName='Microsoft-Windows-Kernel-Power'; StartTime=$since} -ErrorAction Stop
    } catch { $events = @() }
    @($events | Sort-Object TimeCreated -Descending | Select-Object -First 100 | ForEach-Object {
        [ordered]@{
            time         = $_.TimeCreated.ToString('o')
            bugcheckCode = if ($_.Properties.Count -ge 1) { "$($_.Properties[0].Value)" } else { $null }
            message      = if ($_.Message) { $_.Message } else { '' }
        }
    })
}

# ── WHEA hardware errors ──────────────────────────────────────────────────
# Keep a full count but only materialize the newest slice: on some machines
# correctable WHEA events number in the thousands and would bloat the payload.
$wheaTotal = 0
$whea = Invoke-Probe 'whea' {
    $events = @()
    try {
        $events = Get-WinEvent -FilterHashtable @{LogName='System'; ProviderName='Microsoft-Windows-WHEA-Logger'; StartTime=$since} -ErrorAction Stop
    } catch { $events = @() }
    $script:wheaTotal = @($events).Count
    @($events | Sort-Object TimeCreated -Descending | Select-Object -First 200 | ForEach-Object {
        [ordered]@{
            time     = $_.TimeCreated.ToString('o')
            id       = $_.Id
            severity = $_.LevelDisplayName
            message  = if ($_.Message) { $_.Message } else { '' }
        }
    })
}

# ── Critical + error events (System + Application) ────────────────────────
$critical = Invoke-Probe 'criticalEvents' {
    $events = @()
    try {
        $events = Get-WinEvent -FilterHashtable @{LogName='System','Application'; Level=1,2; StartTime=$since} -ErrorAction Stop
    } catch { $events = @() }
    @($events | Sort-Object TimeCreated -Descending | Select-Object -First 500 | ForEach-Object {
        $msg = if ($_.Message) { $_.Message } else { '' }
        [ordered]@{
            time     = $_.TimeCreated.ToString('o')
            log      = $_.LogName
            level    = $_.LevelDisplayName
            id       = $_.Id
            provider = $_.ProviderName
            message  = $msg
        }
    })
}

# ── Disk health (SMART) ───────────────────────────────────────────────────
$disks = Invoke-Probe 'disks' {
    $phys = @()
    try {
        $phys = Get-PhysicalDisk -ErrorAction Stop | ForEach-Object {
            [ordered]@{
                friendlyName      = $_.FriendlyName
                mediaType         = "$($_.MediaType)"
                healthStatus      = "$($_.HealthStatus)"
                operationalStatus = "$($_.OperationalStatus)"
                sizeGB            = [math]::Round($_.Size / 1GB, 0)
            }
        }
    } catch { $phys = @() }
    @($phys)
}

# ── Devices with errors (Device Manager) ──────────────────────────────────
$devices = Invoke-Probe 'problemDevices' {
    $bad = @()
    try {
        $bad = Get-PnpDevice -ErrorAction Stop | Where-Object { $_.Status -ne 'OK' } | ForEach-Object {
            [ordered]@{
                status       = "$($_.Status)"
                class        = "$($_.Class)"
                friendlyName = "$($_.FriendlyName)"
                instanceId   = "$($_.InstanceId)"
            }
        }
    } catch { $bad = @() }
    @($bad)
}

# ── Recently installed 3rd-party drivers ──────────────────────────────────
$drivers = Invoke-Probe 'drivers' {
    $drv = @()
    try {
        $drv = Get-WindowsDriver -Online -ErrorAction Stop |
            Where-Object { $_.ProviderName -notlike '*Microsoft*' } |
            Sort-Object Date -Descending |
            Select-Object -First 50 |
            ForEach-Object {
                [ordered]@{
                    driver       = "$($_.Driver)"
                    provider     = "$($_.ProviderName)"
                    originalName = "$($_.OriginalFileName)"
                    version      = "$($_.Version)"
                    date         = if ($_.Date) { ($_.Date).ToString('o') } else { $null }
                }
            }
    } catch { $drv = @() }
    @($drv)
}

# ── Memory / RAM modules ──────────────────────────────────────────────────
$memory = Invoke-Probe 'memory' {
    $mods = @()
    try {
        $mods = Get-CimInstance Win32_PhysicalMemory -ErrorAction Stop | ForEach-Object {
            [ordered]@{
                bankLabel    = "$($_.BankLabel)"
                manufacturer = "$($_.Manufacturer)"
                capacityGB   = [math]::Round($_.Capacity / 1GB, 0)
                speedMHz     = $_.Speed
            }
        }
    } catch { $mods = @() }
    $os = Get-CimInstance Win32_OperatingSystem
    [ordered]@{
        modules     = @($mods)
        totalRamGB  = [math]::Round($os.TotalVisibleMemorySize / 1MB, 2)
        freeRamGB   = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
    }
}

# ── Reliability / stability score ─────────────────────────────────────────
$reliability = Invoke-Probe 'reliability' {
    $records = @()
    try {
        $records = Get-CimInstance Win32_ReliabilityStabilityMetrics -ErrorAction Stop |
            Sort-Object TimeGenerated -Descending | Select-Object -First 30 | ForEach-Object {
                [ordered]@{
                    date  = ([System.Management.ManagementDateTimeConverter]::ToDateTime($_.TimeGenerated)).ToString('o')
                    score = [math]::Round($_.SystemStabilityIndex, 2)
                }
            }
    } catch { $records = @() }
    @($records)
}

# ── Build a verdict / severity summary ────────────────────────────────────
$bsodCount   = if ($bsod.ok -and $bsod.data) { @($bsod.data).Count } else { 0 }
$wheaCount   = $wheaTotal
$critCount   = if ($critical.ok -and $critical.data) { @($critical.data).Count } else { 0 }
$badDiskCount = 0
if ($disks.ok -and $disks.data) {
    $badDiskCount = @($disks.data | Where-Object { $_.healthStatus -and $_.healthStatus -ne 'Healthy' }).Count
}
$badDevCount = if ($devices.ok -and $devices.data) { @($devices.data).Count } else { 0 }

$findings = New-Object System.Collections.ArrayList
if ($bsodCount -gt 0)  { [void]$findings.Add([ordered]@{ severity='critical'; title="$bsodCount blue-screen crash(es) recorded"; detail="BugCheck (ID 1001) events found in the System log." }) }
if ($wheaCount -gt 0)  { [void]$findings.Add([ordered]@{ severity='critical'; title="$wheaCount WHEA hardware error(s)"; detail='Hardware-level faults reported by the CPU/PCIe/memory subsystem.' }) }
if ($badDiskCount -gt 0){ [void]$findings.Add([ordered]@{ severity='critical'; title="$badDiskCount disk(s) not reporting Healthy"; detail='A failing drive can cause NTFS/page-file BSODs. Back up and replace.' }) }
if ($badDevCount -gt 0) { [void]$findings.Add([ordered]@{ severity='warning'; title="$badDevCount device(s) with driver problems"; detail='Device Manager reports these devices are not functioning normally.' }) }
if ($critCount -gt 0)  { [void]$findings.Add([ordered]@{ severity='warning'; title="$critCount critical/error event(s) in last $Days days"; detail='Review the Events tab for service crashes and driver errors.' }) }
if ($findings.Count -eq 0) { [void]$findings.Add([ordered]@{ severity='ok'; title='No crashes or hardware faults detected'; detail="Clean bill of health across the last $Days days." }) }

$verdict = 'healthy'
if ($findings | Where-Object { $_.severity -eq 'warning' }) { $verdict = 'warning' }
if ($findings | Where-Object { $_.severity -eq 'critical' }) { $verdict = 'critical' }

# ── Assemble final report object ──────────────────────────────────────────
$report = [ordered]@{
    schemaVersion = 1
    generatedAt   = (Get-Date).ToString('o')
    rangeDays     = $Days
    elevated      = $isAdmin
    verdict       = $verdict
    summary       = [ordered]@{
        bsodCount        = $bsodCount
        wheaCount        = $wheaCount
        criticalCount    = $critCount
        unhealthyDisks   = $badDiskCount
        problemDevices   = $badDevCount
        minidumpCount    = if ($dumps.ok -and $dumps.data) { @($dumps.data.minidumps).Count } else { 0 }
    }
    findings      = @($findings)
    probes        = [ordered]@{
        system             = $sysInfo
        bsod               = $bsod
        stopCodeFrequency  = $stopCodeFreq
        minidumps          = $dumps
        kernelPower        = $kernelPower
        whea               = $whea
        criticalEvents     = $critical
        disks              = $disks
        problemDevices     = $devices
        drivers            = $drivers
        memory             = $memory
        reliability        = $reliability
    }
}

# Emit JSON (deep enough for the nested probe structure)
$report | ConvertTo-Json -Depth 8 -Compress
