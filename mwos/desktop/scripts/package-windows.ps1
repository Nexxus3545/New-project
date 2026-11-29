param(
  [Parameter(Mandatory)][string]$ElectronArchive,
  [Parameter(Mandatory)][string]$MakeNsis,
  [switch]$InternetInstaller
)

# Package the prebuilt renderer when electron-builder's binary cache is unavailable.
$ErrorActionPreference = 'Stop'
$desktop = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$package = Get-Content -LiteralPath (Join-Path $desktop 'package.json') -Raw | ConvertFrom-Json
$electron = & node -p "require(process.argv[1]).packages['node_modules/electron'].version" (Join-Path $desktop 'package-lock.json')
$expected = 'e91986dd243d55947e6c5d3fad21795562ec21fa0eec5e95f7e28c830571467f'
if ($electron -ne '31.7.7' -or (Get-FileHash -LiteralPath $ElectronArchive -Algorithm SHA256).Hash -ne $expected) {
  throw 'Use the official Windows x64 archive for the locked Electron version.'
}
$bundle = Get-Item -LiteralPath (Join-Path $desktop 'renderer/app.bundle.js')
if ($bundle.LastWriteTimeUtc -lt (Get-Item (Join-Path $desktop 'renderer/app.js')).LastWriteTimeUtc) {
  throw 'Rebuild the desktop renderer before packaging.'
}
$output = New-Item -ItemType Directory -Force -Path (Join-Path $desktop 'release')
$work = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ('mwos-desktop-build-' + [Guid]::NewGuid()))
$payload = New-Item -ItemType Directory -Path (Join-Path $work 'payload')
try {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path -LiteralPath $ElectronArchive).Path, $payload.FullName)
  Rename-Item -LiteralPath (Join-Path $payload 'electron.exe') -NewName 'MWOS Desktop.exe'
  Remove-Item -LiteralPath (Join-Path $payload 'resources/default_app.asar') -ErrorAction SilentlyContinue
  $app = New-Item -ItemType Directory -Path (Join-Path $payload 'resources/app')
  foreach ($file in @('main.js','preload.js','apiTransport.cjs','package.json')) {
    Copy-Item -LiteralPath (Join-Path $desktop $file) -Destination $app
  }
  Copy-Item -LiteralPath (Join-Path $desktop 'assets') -Destination $app -Recurse
  $renderer = New-Item -ItemType Directory -Path (Join-Path $app 'renderer')
  foreach ($file in @('index.html','styles.css','app.bundle.js','assets')) {
    Copy-Item -LiteralPath (Join-Path $desktop "renderer/$file") -Destination $renderer -Recurse
  }
  # Delete only known package files during uninstall, preserving unrelated user files.
  $removeList = Join-Path $work 'uninstall-files.nsh'
  $ownedFiles = Get-ChildItem -LiteralPath $payload -Recurse -File | ForEach-Object {
    'Delete "$INSTDIR\' + $_.FullName.Substring($payload.FullName.Length + 1) + '"'
  }
  $ownedDirs = Get-ChildItem -LiteralPath $payload -Recurse -Directory | Sort-Object { $_.FullName.Length } -Descending | ForEach-Object {
    'RMDir "$INSTDIR\' + $_.FullName.Substring($payload.FullName.Length + 1) + '"'
  }
  ($ownedFiles + $ownedDirs) | Set-Content -LiteralPath $removeList -Encoding ascii
  $options = @()
  $edition = 'Setup'
  if ($InternetInstaller) {
    $edition = 'Internet-Setup'
    $helper = Join-Path $work 'FetchElectron.exe'
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    & $compiler /nologo /optimize+ /reference:System.IO.Compression.dll /reference:System.IO.Compression.FileSystem.dll "/out:$helper" (Join-Path $PSScriptRoot 'FetchElectron.cs')
    if ($LASTEXITCODE -ne 0) { throw 'Could not build the verified runtime downloader.' }
    $options = @("/DFETCH_RUNTIME=$helper")
  }
  $name = "MWOS-Desktop-$($package.version)-Windows-x64-$edition.exe"
  $candidate = Join-Path $work $name
  & $MakeNsis /V2 @options "/DVERSION=$($package.version)" "/DPAYLOAD=$($payload.FullName)" "/DREMOVE_FILES=$removeList" "/DOUTPUT=$candidate" (Join-Path $PSScriptRoot 'windows-setup.nsi')
  if ($LASTEXITCODE -ne 0 -or !(Test-Path -LiteralPath $candidate)) { throw 'Windows installer compilation failed.' }
  Copy-Item -LiteralPath $candidate -Destination (Join-Path $output $name)
  Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $output $name)
} finally {
  $tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath()).TrimEnd('\')
  $actual = (Resolve-Path -LiteralPath $work.FullName).Path
  if ([IO.Path]::GetDirectoryName($actual) -eq $tempRoot -and [IO.Path]::GetFileName($actual) -match '^mwos-desktop-build-[0-9a-f-]{36}$') {
    Remove-Item -LiteralPath $actual -Recurse -Force
  }
}
