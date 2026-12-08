@echo off
rem PROFI3D for PRO100: uploads the latest PRO100 OBJ export to the PROFI3D site.
powershell -NoProfile -ExecutionPolicy Bypass -Command "$f='%~f0'; iex ((Get-Content -LiteralPath $f -Raw -Encoding UTF8) -split '#=PS=#',3)[2]"
exit /b
#=PS=#
# ---------------------------------------------------------------------------------------------
# «PROFI3D для PRO100» — программа-помощник.
# 1) Находит последний экспорт OBJ из PRO100 (Рабочий стол, Документы, Загрузки) или даёт выбрать файл.
# 2) Раздаёт .obj, .mtl и текстуры только на этом компьютере (http://localhost:<порт>/<ключ>/).
# 3) Открывает сайт PROFI3D — сайт сам забирает файлы, собирает модель и сохраняет в «Мои работы».
# ---------------------------------------------------------------------------------------------
$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8 } catch {}
$Host.UI.RawUI.WindowTitle = 'PROFI3D для PRO100'
Add-Type -AssemblyName System.Windows.Forms
$SITE = if ($env:PROFI3D_SITE) { $env:PROFI3D_SITE } else { 'https://truejoke123.github.io/bazis-qr/' }

function Say($t) { Write-Host $t }
function Fail($t) { [Windows.Forms.MessageBox]::Show($t, 'PROFI3D для PRO100', 'OK', 'Error') | Out-Null; exit 1 }

# --- 1. Свежий OBJ ---------------------------------------------------------------------------
Say 'Ищу последний экспорт PRO100 (*.obj)…'
$roots = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('MyDocuments'), (Join-Path $env:USERPROFILE 'Downloads'))
if ($env:OneDrive) { $roots += (Join-Path $env:OneDrive 'Desktop'), (Join-Path $env:OneDrive 'Documents') }
$cands = foreach ($r in ($roots | Select-Object -Unique)) {
  if (Test-Path -LiteralPath $r) { Get-ChildItem -LiteralPath $r -Filter *.obj -File -Recurse -Depth 3 -ErrorAction SilentlyContinue }
}
$obj = $cands | Sort-Object LastWriteTime -Descending | Select-Object -First 1
$pick = $true
if ($env:PROFI3D_OBJ) { $obj = Get-Item -LiteralPath $env:PROFI3D_OBJ; $pick = $false }
elseif ($obj -and $obj.LastWriteTime -gt (Get-Date).AddHours(-12)) {
  $q = "Загрузить на сайт последний экспорт PRO100?`n`n$($obj.Name)`n$($obj.DirectoryName)`nсохранён $($obj.LastWriteTime.ToString('dd.MM HH:mm'))`n`nДа — загрузить, Нет — выбрать другой файл."
  $a = [Windows.Forms.MessageBox]::Show($q, 'PROFI3D для PRO100', 'YesNoCancel', 'Question')
  if ($a -eq 'Cancel') { exit 0 }
  $pick = ($a -eq 'No')
}
if ($pick) {
  $dlg = New-Object Windows.Forms.OpenFileDialog
  $dlg.Title = 'Файл OBJ, выгруженный из PRO100 (Файл → Экспорт → OBJ…)'
  $dlg.Filter = 'OBJ из PRO100 (*.obj)|*.obj'
  if ($obj) { $dlg.InitialDirectory = $obj.DirectoryName }
  if ($dlg.ShowDialog() -ne 'OK') { exit 0 }
  $obj = Get-Item -LiteralPath $dlg.FileName
}

# --- 2. Файлы: .obj, .mtl, текстуры ----------------------------------------------------------
$files = New-Object System.Collections.ArrayList
[void]$files.Add($obj.FullName)
$dir = $obj.DirectoryName
$mtl = Join-Path $dir ($obj.BaseName + '.mtl')
if (-not (Test-Path -LiteralPath $mtl)) {
  $line = Get-Content -LiteralPath $obj.FullName -TotalCount 50 -Encoding UTF8 | Where-Object { $_ -match '^mtllib\s+(.+)$' } | Select-Object -First 1
  if ($line -match '^mtllib\s+(.+)$') { $mtl = Join-Path $dir $Matches[1].Trim() }
}
if (Test-Path -LiteralPath $mtl) {
  [void]$files.Add((Get-Item -LiteralPath $mtl).FullName)
  foreach ($l in (Get-Content -LiteralPath $mtl -Encoding UTF8)) {
    if ($l -match '^\s*map_Kd\s+(.+)$') {
      $rel = $Matches[1].Trim() -replace '/', '\'
      $p = Join-Path $dir $rel
      if (-not (Test-Path -LiteralPath $p)) { $p = Join-Path (Join-Path $dir ($obj.BaseName + '_textures')) (Split-Path $rel -Leaf) }
      if ((Test-Path -LiteralPath $p) -and -not ($files -contains (Get-Item -LiteralPath $p).FullName)) { [void]$files.Add((Get-Item -LiteralPath $p).FullName) }
    }
  }
} else { Say 'Файл .mtl не найден — модель будет без материалов.' }
$mb = [Math]::Round((($files | ForEach-Object { (Get-Item -LiteralPath $_).Length }) | Measure-Object -Sum).Sum / 1MB, 1)
Say "Файлов: $($files.Count), $mb МБ"

# --- 3. Раздача только для этого компьютера ---------------------------------------------------
$key = -join ((48..57) + (97..122) | Get-Random -Count 24 | ForEach-Object { [char]$_ })
$http = $null
foreach ($port in (Get-Random -InputObject (49200..49800) -Count 20)) {
  try { $h = New-Object Net.HttpListener; $h.Prefixes.Add("http://localhost:$port/"); $h.Start(); $http = $h; break } catch { }
}
if (-not $http) { Fail 'Не удалось открыть локальный порт. Загрузите вручную: сайт → «Мои работы» → «Из PRO100».' }

$url = $SITE + '?p100=' + $port + '&k=' + $key
Say 'Открываю сайт PROFI3D… (это окно закроется само после загрузки)'
if (-not $env:PROFI3D_NOOPEN) { Start-Process $url } else { Say $url }
$list = '[' + (($files | ForEach-Object { '{"name":' + (ConvertTo-Json (Split-Path $_ -Leaf)) + '}' }) -join ',') + ']'

$deadline = (Get-Date).AddMinutes(10); $done = $false; $doneAt = $null
while ((Get-Date) -lt $deadline) {
  $ar = $http.BeginGetContext($null, $null)
  while (-not $ar.AsyncWaitHandle.WaitOne(500)) {
    if ((Get-Date) -gt $deadline -or ($doneAt -and (Get-Date) -gt $doneAt)) { break }
  }
  if (-not $ar.IsCompleted) { break }
  $ctx = $http.EndGetContext($ar); $req = $ctx.Request; $res = $ctx.Response
  try {
    $res.AddHeader('Access-Control-Allow-Origin', '*')
    $res.AddHeader('Access-Control-Allow-Private-Network', 'true')
    $res.AddHeader('Access-Control-Allow-Headers', '*')
    $path = $req.Url.AbsolutePath
    if ($req.HttpMethod -eq 'OPTIONS') { $res.StatusCode = 204 }
    elseif (-not $path.StartsWith("/$key/")) { $res.StatusCode = 404 }
    else {
      $cmd = $path.Substring($key.Length + 2)
      if ($cmd -eq 'list') {
        $b = [Text.Encoding]::UTF8.GetBytes($list); $res.ContentType = 'application/json; charset=utf-8'
        $res.ContentLength64 = $b.Length; $res.OutputStream.Write($b, 0, $b.Length)
        Say 'Сайт подключился, передаю файлы…'
      } elseif ($cmd -match '^f/(\d+)$' -and [int]$Matches[1] -lt $files.Count) {
        $fs = [IO.File]::OpenRead($files[[int]$Matches[1]])
        try { $res.ContentType = 'application/octet-stream'; $res.ContentLength64 = $fs.Length; $fs.CopyTo($res.OutputStream) } finally { $fs.Close() }
      } elseif ($cmd -eq 'done') {
        $res.StatusCode = 204; $done = $true; $doneAt = (Get-Date).AddSeconds(3)
        Say 'Готово: сайт собирает модель и откроет её сам.'
      } else { $res.StatusCode = 404 }
    }
  } catch { } finally { try { $res.Close() } catch { } }
}
$http.Stop()
if (-not $done) {
  Say 'Сайт не забрал файлы. Открываю папку экспорта — перетащите её в окно «Из PRO100» на сайте.'
  Start-Process explorer.exe "/select,`"$($obj.FullName)`""
  Start-Sleep -Seconds 4
}
