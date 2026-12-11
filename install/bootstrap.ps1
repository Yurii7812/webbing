# webbing を 1 行で入れる・最新にする(Windows 10 / 11)。PowerShell に貼る:
#   irm https://raw.githubusercontent.com/Yurii7812/webbing/main/install/bootstrap.ps1 | iex
# 作業フォルダ(%LOCALAPPDATA%\webbing)に取ってきて組み立て、スタートメニューに「webbing」を作る。
# もう一度同じ 1 行を実行すると最新になる。必要なもの: git と Node.js(npm)。
$ErrorActionPreference = 'Stop'
foreach ($c in 'git','node','npm') {
  if (-not (Get-Command $c -ErrorAction SilentlyContinue)) { throw "$c が必要です。先に入れてください(例: winget install Git.Git OpenJS.NodeJS.LTS)" }
}
$dir = Join-Path $env:LOCALAPPDATA 'webbing'
if (Test-Path (Join-Path $dir '.git')) { git -C $dir pull --ff-only } else { git clone --depth 1 https://github.com/Yurii7812/webbing.git $dir }
Push-Location $dir
npm install --no-audit --no-fund
if (-not (Test-Path 'node_modules\electron\dist\electron.exe')) { node node_modules/electron/install.js }
node build.mjs
Pop-Location
$exe = Join-Path $dir 'node_modules\electron\dist\electron.exe'
$lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'webbing.lnk'
$s = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk)
$s.TargetPath = $exe
$s.Arguments = '"' + $dir + '"'
$s.WorkingDirectory = $dir
$s.Save()
Write-Host '入れました。スタートメニューの webbing から開けます。'
