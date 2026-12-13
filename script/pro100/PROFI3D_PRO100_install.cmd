@echo off
rem PROFI3D for PRO100: installs the PROFI3D plugin into PRO100\plugins.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$f='%~f0'; iex ((Get-Content -LiteralPath $f -Raw -Encoding UTF8) -split '#=PS=#',3)[2]"
exit /b
#=PS=#
# Установщик плагина PROFI3D для PRO100 6.x (64 бита).
# Скачивает с сайта profi3d.plg (плагин) и profi3d.cmd (помощник выгрузки) и кладёт их в папку plugins программы PRO100.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[Windows.Forms.Application]::EnableVisualStyles()
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$SITE = if ($env:PROFI3D_SITE) { $env:PROFI3D_SITE.TrimEnd('/') } else { 'https://truejoke123.github.io/bazis-qr' }
$TITLE = 'PROFI3D для PRO100 — установка'
function Say($t, $icon) { [Windows.Forms.MessageBox]::Show($t, $TITLE, 'OK', $icon) | Out-Null }

# 1. Где PRO100: запущенная программа, ярлыки, обычные папки — или спросить.
$dirs = New-Object System.Collections.ArrayList
foreach ($p in (Get-Process PRO100 -ErrorAction SilentlyContinue)) { try { [void]$dirs.Add((Split-Path $p.Path)) } catch {} }
$sh = New-Object -ComObject WScript.Shell
foreach ($root in @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('CommonDesktopDirectory'), [Environment]::GetFolderPath('StartMenu'), [Environment]::GetFolderPath('CommonStartMenu'))) {
  if ($root -and (Test-Path -LiteralPath $root)) {
    Get-ChildItem -LiteralPath $root -Filter *.lnk -Recurse -Depth 3 -ErrorAction SilentlyContinue | ForEach-Object {
      try { $t = $sh.CreateShortcut($_.FullName).TargetPath; if ($t -match '\\PRO100\.exe$') { [void]$dirs.Add((Split-Path $t)) } } catch {}
    }
    Get-ChildItem -LiteralPath $root -Filter PRO100.exe -Recurse -Depth 2 -File -ErrorAction SilentlyContinue | ForEach-Object { [void]$dirs.Add($_.DirectoryName) }
  }
}
foreach ($pf in @($env:ProgramFiles, ${env:ProgramFiles(x86)}, 'C:\')) {
  if ($pf -and (Test-Path -LiteralPath $pf)) {
    Get-ChildItem -LiteralPath $pf -Directory -Filter '*PRO100*' -ErrorAction SilentlyContinue | ForEach-Object {
      Get-ChildItem -LiteralPath $_.FullName -Filter PRO100.exe -Recurse -Depth 2 -File -ErrorAction SilentlyContinue | ForEach-Object { [void]$dirs.Add($_.DirectoryName) }
    }
  }
}
$dirs = @($dirs | Where-Object { Test-Path -LiteralPath (Join-Path $_ 'PRO100.exe') } | Select-Object -Unique)
$dir = $null
if ($dirs.Count -eq 1) {
  if ([Windows.Forms.MessageBox]::Show("Установить плагин PROFI3D в PRO100?`n`n$($dirs[0])", $TITLE, 'OKCancel', 'Question') -ne 'OK') { exit 0 }
  $dir = $dirs[0]
} else {
  $dlg = New-Object Windows.Forms.FolderBrowserDialog
  $dlg.Description = 'Выберите папку программы PRO100 (где лежит PRO100.exe)'
  if ($dirs.Count) { $dlg.SelectedPath = $dirs[0] }
  if ($dlg.ShowDialog() -ne 'OK') { exit 0 }
  $dir = $dlg.SelectedPath
  if (-not (Test-Path -LiteralPath (Join-Path $dir 'PRO100.exe'))) { Say "В папке нет PRO100.exe:`n$dir" 'Error'; exit 1 }
}
$plugins = Join-Path $dir 'plugins'
# Плагин 64-битный: в 32-битный PRO100 (5.x) он не загрузится.
$fs = [IO.File]::Open((Join-Path $dir 'PRO100.exe'), 'Open', 'Read', 'ReadWrite'); $br = New-Object IO.BinaryReader($fs)
$fs.Position = 0x3C; $fs.Position = $br.ReadInt32() + 4; $machine = $br.ReadUInt16(); $fs.Close()
if ($machine -ne 0x8664) { Say "Этот PRO100 — 32-битный, плагин работает только в 64-битном PRO100 6.x.`n`nМодель можно загрузить так: экспорт в OBJ, затем помощник PROFI3D_PRO100.cmd с сайта." 'Warning'; exit 1 }

# 2. Скачать плагин и помощник.
$tmp = Join-Path $env:TEMP ('profi3d_' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Force $tmp | Out-Null
try {
  $wc = New-Object Net.WebClient
  $stamp = [DateTime]::Now.Ticks
  $wc.DownloadFile("$SITE/script/pro100/profi3d.plg?t=$stamp", (Join-Path $tmp 'profi3d.plg'))
  $wc.DownloadFile("$SITE/script/pro100/profi3d.cmd?t=$stamp", (Join-Path $tmp 'profi3d.cmd'))
} catch { Say ("Не удалось скачать плагин с сайта:`n" + $_.Exception.Message) 'Error'; exit 1 }
if ((Get-Item (Join-Path $tmp 'profi3d.plg')).Length -lt 20000) { Say 'Скачанный плагин повреждён — попробуйте ещё раз.' 'Error'; exit 1 }

# 3. PRO100 держит плагин открытым — нужно закрыть программу.
while (Get-Process PRO100 -ErrorAction SilentlyContinue | Where-Object { try { $_.Path -like "$dir\*" } catch { $true } }) {
  if ([Windows.Forms.MessageBox]::Show("Закройте PRO100 (сохраните проект) и нажмите «Повторить».", $TITLE, 'RetryCancel', 'Warning') -ne 'Retry') { exit 0 }
}

# 4. Скопировать. В «Program Files» нужны права администратора — тогда спросим их.
$qp = $plugins.Replace("'", "''"); $qt = $tmp.Replace("'", "''")
$copy = "New-Item -ItemType Directory -Force '$qp' | Out-Null; Copy-Item -Force '$qt\profi3d.plg','$qt\profi3d.cmd' '$qp'"
try { Invoke-Expression $copy }
catch {
  try { Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile', '-Command', $copy } catch { Say 'Нет прав на запись в папку PRO100.' 'Error'; exit 1 }
}
$okCopy = $true
foreach ($n in 'profi3d.plg', 'profi3d.cmd') { $d = Join-Path $plugins $n; if (-not (Test-Path -LiteralPath $d) -or (Get-FileHash -LiteralPath $d).Hash -ne (Get-FileHash -LiteralPath (Join-Path $tmp $n)).Hash) { $okCopy = $false } }
if (-not $okCopy) { Say "Не удалось записать плагин в`n$plugins" 'Error'; exit 1 }
Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
Say ("Готово! Плагин PROFI3D установлен.`n`nЗапустите PRO100 — в строке меню появится кнопка «PROFI3D ▶ на сайт» " +
     "(и пункт «Файл → Экспорт → PROFI3D — выгрузить на сайт»). Нажмите её — модель выгрузится в ваш аккаунт PROFI3D и откроется на сайте.") 'Information'
