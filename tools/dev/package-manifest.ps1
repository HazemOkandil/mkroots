# DentFlow package manifest (Task 36, the go-live checksum rule): the sha256 of every file inside a package zip.
#   powershell -NoProfile -File tools\dev\package-manifest.ps1 -Zip <dentflow-1.2.0.zip>
#     prints one line per file, "<sha256>  <path>", sorted by path (ordinal), the top folder left out.
#   powershell -NoProfile -File tools\dev\package-manifest.ps1 -Zip <new.zip> -Against <accepted.zip>
#     compares the two packages file by file and prints SAME, or each difference as "CHANGED|ADDED|REMOVED <path>".
#     Differences under docs\ are allowed (documentation only): it then ends with "DOCS ONLY" and exits 0.
#     Any other difference ends with "PROGRAM DIFFERS" and exits 1: that means a new test copy and a new acceptance (spec 13.1).
param([Parameter(Mandatory = $true)][string]$Zip, [string]$Against = '')
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Get-Manifest([string]$path) {
  $map = @{}
  $z = [IO.Compression.ZipFile]::OpenRead([IO.Path]::GetFullPath($path))
  try {
    $sha = [Security.Cryptography.SHA256]::Create()
    foreach ($e in $z.Entries) {
      if ($e.FullName.EndsWith('/')) { continue }
      $rel = $e.FullName.Substring($e.FullName.IndexOf('/') + 1)
      $s = $e.Open(); try { $h = $sha.ComputeHash($s) } finally { $s.Dispose() }
      $map[$rel] = (($h | ForEach-Object { $_.ToString('x2') }) -join '')
    }
  } finally { $z.Dispose() }
  return $map
}
function Sorted($keys) { $a = [string[]]@($keys); [Array]::Sort($a, [StringComparer]::Ordinal); return $a }

$m = Get-Manifest $Zip
if (-not $Against) {
  foreach ($k in (Sorted $m.Keys)) { Write-Output ($m[$k] + '  ' + $k) }
  exit 0
}
$a = Get-Manifest $Against
$diffs = @()
foreach ($k in (Sorted (@($m.Keys) + @($a.Keys) | Select-Object -Unique))) {
  if (-not $a.ContainsKey($k)) { $diffs += "ADDED $k" }
  elseif (-not $m.ContainsKey($k)) { $diffs += "REMOVED $k" }
  elseif ($a[$k] -ne $m[$k]) { $diffs += "CHANGED $k" }
}
if ($diffs.Count -eq 0) { Write-Output 'SAME'; exit 0 }
foreach ($d in $diffs) { Write-Output $d }
$program = @($diffs | Where-Object { -not (($_ -split ' ', 2)[1]).StartsWith('docs/') })
if ($program.Count -eq 0) { Write-Output 'DOCS ONLY'; exit 0 }
Write-Output 'PROGRAM DIFFERS'
exit 1
