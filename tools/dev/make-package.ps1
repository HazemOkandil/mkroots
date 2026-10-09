# DentFlow release package (spec 17.22). Run it from the repository:
#   powershell -NoProfile -File tools\dev\make-package.ps1
# 1. It runs server-setup\check-assets.js and stops, making nothing, if that reports a problem.
# 2. It writes dist\dentflow-<version>.zip (version from APP_VERSION in server.js) with one top folder, dentflow-<major.minor>.
# 3. It prints "SHA256 <hex>" of the zip and "COMMIT <hash>" (git HEAD). The SHA is recorded in docs\release\1.2.0-checksum.txt,
#    the one file left out of the package (a zip cannot contain its own checksum); the release notes point to that file.
# The zip is deterministic: two builds of the same files give the same SHA256. Entries are in sorted order, every entry
# carries the same fixed time (the HEAD commit time, not the files' own times), and the compression level is fixed, so
# a checkout, a copy or a touched file never changes the checksum; only a changed file does.
# It refuses when `git status --porcelain --ignored` lists a change or an ignored file that would go into the package (anything not left out below),
# because such a zip matches no commit. -AllowDirty builds it anyway, with a warning, for local trials only:
#   powershell -NoProfile -File tools\dev\make-package.ps1 -AllowDirty
# -OutDir <folder> writes the zip there instead of dist\ (the automated tests build into a temp folder).
# To compare two packages file by file: powershell -NoProfile -File tools\dev\package-manifest.ps1 -Zip <zip> [-Against <zip>]
# The package is built from the working tree. A path is left out when it, or a folder above it, is -like one of the
# patterns in $Exclude (relative to the repository, case-insensitive). server-setup\check-assets.js reads this same list
# and checks that it still leaves out data, data-*, tests, dist, .git, .superpowers, .claude, docs\superpowers, node_modules,
# tools\dev and docs\release\1.2.0-checksum.txt, so keep it one literal @( ... ) of quoted strings.
param([switch]$AllowDirty, [string]$OutDir = '')
$ErrorActionPreference = 'Stop'
$Exclude = @('data*', 'tests', 'dist', 'node_modules', '.*', 'docs\superpowers', 'tools\dev', '*.db', '*.db-wal', '*.db-shm', 'docs\release\1.2.0-checksum.txt')

$root = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..')).ProviderPath.TrimEnd('\')

function Test-Excluded([string]$rel) {
  $prefix = ''
  foreach ($part in $rel.Split('\')) {
    if ($prefix) { $prefix = $prefix + '\' + $part } else { $prefix = $part }
    foreach ($pattern in $Exclude) { if ($prefix -like $pattern) { return $true } }
  }
  return $false
}

function Add-Folder([string]$dir, $list) {
  foreach ($e in @(Get-ChildItem -LiteralPath $dir -Force)) {
    $rel = $e.FullName.Substring($root.Length).TrimStart('\')
    if (Test-Excluded $rel) { continue }
    if ($e.PSIsContainer) { Add-Folder $e.FullName $list } else { $list.Add($rel) }
  }
}

Push-Location -LiteralPath $root
try {
  # the tree must be committed: every change that would ship is listed and the build stops (unless -AllowDirty)
  $git = $null
  $cmd = Get-Command git -ErrorAction SilentlyContinue
  if ($cmd) { $git = $cmd.Source } elseif (Test-Path -LiteralPath 'C:\Program Files\Git\cmd\git.exe') { $git = 'C:\Program Files\Git\cmd\git.exe' }
  $commit = 'unknown'
  $dirty = @()
  if (-not $git) {
    if (-not $AllowDirty) { Write-Host 'git was not found, so the working tree cannot be checked. No package was made (use -AllowDirty for a local trial).'; exit 1 }
    Write-Host 'WARNING: git was not found; the working tree was not checked.'
  } else {
    $commit = (& $git -C $root rev-parse HEAD).Trim()
    if ($LASTEXITCODE -ne 0) { Write-Host 'git rev-parse HEAD failed. No package was made.'; exit 1 }
    # --ignored also lists files git ignores ("!!"): a .gitignore line must not let a stray file slip into the package
    $status = @(& $git -C $root status --porcelain --untracked-files=all --ignored)
    if ($LASTEXITCODE -ne 0) { Write-Host 'git status failed. No package was made.'; exit 1 }
    foreach ($line in $status) {
      if (-not $line) { continue }
      $path = $line.Substring(3)
      if ($path.Contains(' -> ')) { $path = $path.Substring($path.IndexOf(' -> ') + 4) }
      $path = $path.Trim('"').Replace('/', '\').TrimEnd('\')
      if (-not (Test-Excluded $path)) { $dirty += $line }
    }
    if ($dirty.Count -gt 0) {
      Write-Host 'These files are not committed (?? new, M changed, !! ignored by git) and would go into the package:'
      foreach ($d in $dirty) { Write-Host ('  ' + $d) }
      if (-not $AllowDirty) { Write-Host 'Commit them, or remove the ignored ones, first. No package was made (use -AllowDirty for a local trial).'; exit 1 }
      Write-Host 'WARNING: -AllowDirty: this package does not match any commit. Never use it as a release.'
    }
  }

  & node server-setup/check-assets.js
  if ($LASTEXITCODE -ne 0) { Write-Host 'check-assets found problems, so no package was made.'; exit 1 }

  $src = [IO.File]::ReadAllText((Join-Path $root 'server.js'))
  $m = [regex]::Match($src, "APP_VERSION\s*=\s*'([0-9]+\.[0-9]+)\.([0-9]+)'")
  if (-not $m.Success) { Write-Host 'APP_VERSION was not found in server.js, so no package was made.'; exit 1 }
  $version = $m.Groups[1].Value + '.' + $m.Groups[2].Value
  $top = 'dentflow-' + $m.Groups[1].Value

  if ($OutDir) { $dist = [IO.Path]::GetFullPath($OutDir) } else { $dist = Join-Path $root 'dist' }
  New-Item -ItemType Directory -Force -Path $dist | Out-Null
  $zipPath = Join-Path $dist ('dentflow-' + $version + '.zip')
  if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }

  $files = New-Object System.Collections.Generic.List[string]
  Add-Folder $root $files
  # ordinal order (not the computer's language rules), so every computer lists the entries the same way
  $sorted = $files.ToArray()
  [Array]::Sort($sorted, [StringComparer]::Ordinal)

  # one fixed time for every entry: the HEAD commit time in UTC (or 2026-01-01 without git), never the files' own times
  $stamp = New-Object DateTimeOffset(2026, 1, 1, 0, 0, 0, [TimeSpan]::Zero)
  if ($git) {
    $ct = (& $git -C $root log -1 --format=%ct HEAD).Trim()
    if ($LASTEXITCODE -eq 0 -and $ct -match '^\d+$') { $u = [DateTimeOffset]::FromUnixTimeSeconds([int64]$ct); $stamp = New-Object DateTimeOffset($u.UtcDateTime.Ticks, [TimeSpan]::Zero) }
  }

  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [IO.Compression.ZipFile]::Open($zipPath, [IO.Compression.ZipArchiveMode]::Create)
  try {
    foreach ($rel in $sorted) {
      # entry names always use forward slashes, so the zip opens the same way everywhere
      $entry = $zip.CreateEntry(($top + '/' + $rel.Replace('\', '/')), [IO.Compression.CompressionLevel]::Optimal)
      $entry.LastWriteTime = $stamp
      $out = $entry.Open()
      try { $in = [IO.File]::OpenRead((Join-Path $root $rel)); try { $in.CopyTo($out) } finally { $in.Dispose() } } finally { $out.Dispose() }
    }
  } finally { $zip.Dispose() }

  $hash = (Get-FileHash -Algorithm SHA256 -LiteralPath $zipPath).Hash.ToLowerInvariant()
  Write-Host ('Package: ' + $zipPath + ' (' + $sorted.Count + ' files, top folder ' + $top + ')')
  Write-Output ('SHA256 ' + $hash)
  if ($dirty.Count -gt 0 -or $commit -eq 'unknown') { Write-Output ('COMMIT ' + $commit + ' plus uncommitted changes (NOT A RELEASE BUILD)') } else { Write-Output ('COMMIT ' + $commit) }
} finally { Pop-Location }
