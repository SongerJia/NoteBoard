<#
.SYNOPSIS
  NoteBoard 进程组内存采样（缓存策略实验用）
.DESCRIPTION
  按父子进程关系统计 NoteBoard 主进程与其 WebView2 子进程（浏览器/渲染/GPU/utility）的
  Private Bytes 与 Working Set，按固定间隔采样并输出 CSV。
  只读操作：不结束、不注入、不修改任何进程或数据。
.EXAMPLE
  .\tools\perf-mem-probe.ps1 -Label "20tabs" -DurationSec 120 -OutCsv "test-results\performance\mem-20tabs.csv"
#>
param(
  [int]$DurationSec = 60,
  [int]$IntervalSec = 2,
  [string]$ExeName = 'noteboard',
  [string]$Label = 'run',
  [string]$OutCsv = ''
)

$ErrorActionPreference = 'Stop'

function Get-NoteBoardProcessGroup {
  param([string]$Name)
  $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, CommandLine |
    Where-Object { $_.Name -in @("$Name.exe", 'msedgewebview2.exe') }
  if (-not $all) { return @() }
  $roots = @($all | Where-Object { $_.Name -eq "$Name.exe" } | Select-Object -ExpandProperty ProcessId)
  if (-not $roots) { return @() }
  $byParent = @{}
  foreach ($p in $all) {
    if (-not $byParent.ContainsKey([int]$p.ParentProcessId)) { $byParent[[int]$p.ParentProcessId] = @() }
    $byParent[[int]$p.ParentProcessId] += $p
  }
  $result = New-Object System.Collections.Generic.List[object]
  $queue = New-Object System.Collections.Generic.Queue[int]
  foreach ($r in $roots) { $queue.Enqueue([int]$r) }
  $seen = @{}
  while ($queue.Count -gt 0) {
    $procId = $queue.Dequeue()
    if ($seen.ContainsKey($procId)) { continue }
    $seen[$procId] = $true
    $proc = $all | Where-Object { [int]$_.ProcessId -eq $procId } | Select-Object -First 1
    if ($proc) { $result.Add($proc) }
    if ($byParent.ContainsKey($procId)) { foreach ($c in $byParent[$procId]) { $queue.Enqueue([int]$c.ProcessId) } }
  }
  return $result
}

$samples = New-Object System.Collections.Generic.List[object]
$deadline = (Get-Date).AddSeconds($DurationSec)
$i = 0
Write-Host "采样开始：Label=$Label 时长=${DurationSec}s 间隔=${IntervalSec}s（Esc 可直接中断，不采样时不会写入任何文件）"

while ((Get-Date) -lt $deadline) {
  $i++
  $group = Get-NoteBoardProcessGroup -Name $ExeName
  if (-not $group -or $group.Count -eq 0) {
    Write-Warning "未找到 $ExeName 进程组（应用未运行？）"
    Start-Sleep -Seconds $IntervalSec
    continue
  }
  $prev = Get-Process -ErrorAction SilentlyContinue
  $main = @(); $renderer = @(); $gpu = @(); $utility = @(); $other = @()
  foreach ($p in $group) {
    $proc = $prev | Where-Object { $_.Id -eq $p.ProcessId } | Select-Object -First 1
    if (-not $proc) { continue }
    $row = [pscustomobject]@{
      Time       = (Get-Date).ToString('HH:mm:ss')
      Sample     = $i
      Pid        = $proc.Id
      Name       = $p.Name
      PrivateMB  = [math]::Round($proc.PrivateMemorySize64 / 1MB, 1)
      WorkingMB  = [math]::Round($proc.WorkingSet64 / 1MB, 1)
      Cmd        = ($p.CommandLine -as [string])
    }
    $cmdLower = ($p.CommandLine -as [string])
    if (-not $cmdLower) { $cmdLower = '' }
    switch -Regex ($p.Name) {
      "^$ExeName\.exe$" { $main += $row; break }
      'msedgewebview2' {
        if ($cmdLower -match '--type=renderer') { $renderer += $row }
        elseif ($cmdLower -match '--type=gpu-process') { $gpu += $row }
        elseif ($cmdLower -match '--type=utility') { $utility += $row }
        else { $other += $row }
        break
      }
      default { $other += $row }
    }
  }
  $sum = { param($list) if (-not $list -or $list.Count -eq 0) { 0 } else { [math]::Round(($list | Measure-Object PrivateMB -Sum).Sum, 1) } }
  $sumWs = { param($list) if (-not $list -or $list.Count -eq 0) { 0 } else { [math]::Round(($list | Measure-Object WorkingMB -Sum).Sum, 1) } }
  $samples.Add([pscustomobject]@{
    Label            = $Label
    Time             = (Get-Date).ToString('HH:mm:ss')
    Sample           = $i
    MainPrivateMB    = (& $sum $main)
    WebviewPrivateMB = (& $sum ($renderer + $gpu + $utility + $other))
    TotalPrivateMB   = [math]::Round((& $sum $main) + (& $sum ($renderer + $gpu + $utility + $other)), 1)
    MainWorkingMB    = (& $sumWs $main)
    WebviewWorkingMB = (& $sumWs ($renderer + $gpu + $utility + $other))
    RendererCount    = @($renderer).Count
    GpuMB            = (& $sum $gpu)
  })
  Start-Sleep -Seconds $IntervalSec
}

$samples | Format-Table Label, Time, MainPrivateMB, WebviewPrivateMB, TotalPrivateMB, RendererCount -AutoSize

if ($OutCsv) {
  $dir = Split-Path -Parent $OutCsv
  if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $samples | Export-Csv -Path $OutCsv -NoTypeInformation -Encoding UTF8
  Write-Host "CSV 已写入 $OutCsv"
}
