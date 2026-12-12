# NoteBoard fork 发布脚本
#
# 用途：一条命令完成「校验工作区 → 创建 nb-v* 标签 → 推送分支与标签 → 等待 Fork Release 流水线」。
# 背景：本机 HTTPS token 不可用、22 端口被拒，统一走 SSH over 443 + 本机 id_rsa。
#
# 用法：
#   .\tools\release.ps1 -Version 0.9.8-fork.2
#   .\tools\release.ps1 -Version 0.9.8-fork.2 -Message "主题与体验批次" -DryRun
#   .\tools\release.ps1 -Version 0.9.8-fork.2 -SkipWait
#
# 参数：
#   -Version   必填，标签名去掉 nb-v 前缀的部分（如 0.9.8-fork.2）
#   -Message   标签说明，默认 "NoteBoard nb-v<Version>"
#   -DryRun    只做检查并打印计划，不创建标签、不推送
#   -SkipWait  推送后不等待流水线结束
#   -KeyPath   SSH 私钥路径（默认自动在用户目录与 C:\Users\Administrator 下查找 id_rsa）
#   -RepoSlug  仓库 slug（默认 SongerJia/NoteBoard）

param(
  [Parameter(Mandatory = $true)][string]$Version,
  [string]$Message = '',
  [switch]$DryRun,
  [switch]$SkipWait,
  [string]$KeyPath = '',
  [string]$RepoSlug = 'SongerJia/NoteBoard'
)

$ErrorActionPreference = 'Stop'

function Fail([string]$text) {
  Write-Host "[失败] $text" -ForegroundColor Red
  exit 1
}

function Info([string]$text) {
  Write-Host "[发布] $text" -ForegroundColor Cyan
}

# ── 1. 定位仓库 ─────────────────────────────────────────────
$repo = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $repo '.git'))) {
  Fail "脚本应放在仓库的 tools 目录下（未找到 $repo\.git）"
}

$tag = "nb-v$Version"
$branch = (& git -C $repo rev-parse --abbrev-ref HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or -not $branch) { Fail '读取当前分支失败' }
if ($branch -eq 'main' -or $branch -eq 'master') {
  Fail '当前在 main/master 分支：仓库约定 main 只做上游镜像，请在 feature/* 分支发版'
}

# ── 2. 工作区必须干净 ───────────────────────────────────────
$dirty = (& git -C $repo status --porcelain)
if ($dirty) {
  Fail "工作区有未提交改动，请先提交或还原：`n$dirty"
}

# ── 3. 标签不得已存在（本地/远端）────────────────────────────
& git -C $repo rev-parse -q --verify "refs/tags/$tag" *> $null
if ($LASTEXITCODE -eq 0) { Fail "本地标签已存在：$tag" }

$remoteTags = (& git -C $repo ls-remote --tags origin "refs/tags/$tag") 2>$null
if ($remoteTags) { Fail "远端已存在同名标签：$tag" }

# ── 4. 找到可用的 SSH 私钥 ──────────────────────────────────
$candidates = @()
if ($KeyPath) { $candidates += $KeyPath }
if ($env:USERPROFILE) { $candidates += (Join-Path $env:USERPROFILE '.ssh\id_rsa') }
$candidates += 'C:\Users\Administrator\.ssh\id_rsa'

$sshKey = $null
foreach ($candidate in $candidates) {
  if ($candidate -and (Test-Path $candidate)) { $sshKey = $candidate; break }
}
if (-not $sshKey) { Fail "未找到 SSH 私钥（尝试过：$($candidates -join '；')）" }

# ── 5. 打印计划 ─────────────────────────────────────────────
$messageText = if ($Message) { $Message } else { "NoteBoard $tag" }
$url = "ssh://git@ssh.github.com:443/$RepoSlug.git"

Info "仓库      : $repo"
Info "分支      : $branch"
Info "标签      : $tag（$messageText）"
Info "私钥      : $sshKey"
Info "推送地址  : $url（443 端口）"

if ($DryRun) {
  Info 'DryRun：仅检查，不创建标签、不推送'
  exit 0
}

# ── 6. 创建附注标签 ─────────────────────────────────────────
$gitName = (& git -C $repo config user.name).Trim()
$gitEmail = (& git -C $repo config user.email).Trim()
if (-not $gitName) { $gitName = 'SongerJia' }
if (-not $gitEmail) { $gitEmail = '35770363+SongerJia@users.noreply.github.com' }

& git -C $repo -c "user.name=$gitName" -c "user.email=$gitEmail" tag -a $tag -m $messageText
if ($LASTEXITCODE -ne 0) { Fail "创建标签失败：$tag" }
Info "已创建本地标签：$tag"

# ── 7. 推送分支与标签 ───────────────────────────────────────
$env:GIT_SSH_COMMAND = "ssh -o StrictHostKeyChecking=accept-new -o BatchMode=yes -o ConnectTimeout=20 -i `"$sshKey`""

Info '推送分支…'
& git -C $repo push $url "HEAD:refs/heads/$branch"
if ($LASTEXITCODE -ne 0) { Fail '推送分支失败' }

Info '推送标签（触发 Fork Release 流水线）…'
& git -C $repo push $url $tag
if ($LASTEXITCODE -ne 0) { Fail '推送标签失败' }

$releaseUrl = "https://github.com/$RepoSlug/releases/tag/$tag"
Info "Release 页面：$releaseUrl"

if ($SkipWait) { exit 0 }

# ── 8. 等待流水线 ───────────────────────────────────────────
$headers = @{ 'User-Agent' = 'NoteBoard-release-script'; 'Accept' = 'application/vnd.github+json' }
$run = $null
Info '查找 Fork Release 运行（最多 90 秒）…'
for ($i = 0; $i -lt 15; $i++) {
  try {
    $list = Invoke-RestMethod -Uri "https://api.github.com/repos/$RepoSlug/actions/runs?per_page=20&event=push" -Headers $headers -TimeoutSec 30
    $run = @($list.workflow_runs | Where-Object { $_.head_branch -eq $tag -and $_.name -like 'Fork Release*' } | Select-Object -First 1)
    if ($run.Count -gt 0) { $run = $run[0]; break }
  } catch {
    Write-Host "  查询失败（将重试）：$($_.Exception.Message)" -ForegroundColor DarkYellow
  }
  Start-Sleep -Seconds 6
}

if (-not $run) {
  Write-Host '[提示] 未在 90 秒内定位到运行记录；可手动查看 Actions 页面。' -ForegroundColor Yellow
  exit 0
}

Info "运行 ID：$($run.id)（$($run.html_url)）"
for ($i = 0; $i -lt 40; $i++) {
  try {
    $current = Invoke-RestMethod -Uri "https://api.github.com/repos/$RepoSlug/actions/runs/$($run.id)" -Headers $headers -TimeoutSec 30
    $stamp = Get-Date -Format 'HH:mm:ss'
    Write-Host "  [$stamp] status=$($current.status) conclusion=$($current.conclusion)"
    if ($current.status -eq 'completed') {
      if ($current.conclusion -eq 'success') {
        Info "流水线成功：$releaseUrl"
        exit 0
      }
      Fail "流水线结束但未成功（$($current.conclusion)）：$($current.html_url)"
    }
  } catch {
    Write-Host "  查询失败（将重试）：$($_.Exception.Message)" -ForegroundColor DarkYellow
  }
  Start-Sleep -Seconds 30
}

Write-Host '[提示] 等待超时，流水线可能仍在构建；请到 Actions 页面查看。' -ForegroundColor Yellow
exit 0