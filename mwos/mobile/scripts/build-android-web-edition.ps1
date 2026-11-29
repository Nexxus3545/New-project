param(
  [string]$SdkRoot = $(if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA 'Android\Sdk' }),
  [string]$JavaRoot = $(if ($env:JAVA_HOME) { $env:JAVA_HOME } else { 'C:\Program Files\Android\Android Studio\jbr' }),
  [string]$SigningDirectory = $(Join-Path $env:LOCALAPPDATA 'MWOS\signing\android-web-edition'),
  [switch]$CreateSigningIdentity
)
$ErrorActionPreference = 'Stop'
$app = Split-Path -Parent $PSScriptRoot
$sources = Join-Path $app 'web-edition'
$output = Join-Path $app 'dist-export'
$signer = Join-Path $SigningDirectory 'web-release.p12'
$passwordFile = Join-Path $SigningDirectory 'web-release.dpapi'
$keytool = Join-Path $JavaRoot 'bin\keytool.exe'
$androidJar = Get-ChildItem (Join-Path $SdkRoot 'platforms') -Directory |
  Where-Object { $_.Name -match '^android-\d+(\.\d+)?$' -and [double]$_.Name.Substring(8) -ge 36 } |
  Sort-Object { [double]$_.Name.Substring(8) } -Descending |
  ForEach-Object { Join-Path $_.FullName 'android.jar' } | Select-Object -First 1
$buildTools = Get-ChildItem (Join-Path $SdkRoot 'build-tools') -Directory |
  Where-Object { $_.Name -match '^\d+\.\d+\.\d+$' } |
  Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1 -ExpandProperty FullName
if (!$androidJar -or !$buildTools -or !(Test-Path -LiteralPath $keytool)) {
  throw 'Install JDK 17 or newer, the Android 36 SDK platform and Android build tools.'
}
function Run-Tool($program, [string[]]$arguments) {
  & $program @arguments
  if ($LASTEXITCODE -ne 0) { throw "$(Split-Path -Leaf $program) returned $LASTEXITCODE" }
}

$build = Join-Path ([IO.Path]::GetTempPath()) ('mwos-web-apk-' + [guid]::NewGuid().ToString('N'))
$oldJava = $env:JAVA_HOME
$oldSecret = $env:MWOS_ANDROID_WEB_KEY_PASSWORD
try {
  $env:JAVA_HOME = $JavaRoot
  if ($CreateSigningIdentity) {
    if ((Test-Path -LiteralPath $signer) -or (Test-Path -LiteralPath $passwordFile)) {
      throw 'A signing identity already exists. Rebuild without -CreateSigningIdentity.'
    }
    New-Item -ItemType Directory -Force -Path $SigningDirectory | Out-Null
    $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
    Run-Tool 'icacls.exe' @($SigningDirectory, '/inheritance:r', '/grant:r', ("*${sid}:(OI)(CI)F"))
    $random = New-Object byte[] 40
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $rng.GetBytes($random) } finally { $rng.Dispose() }
    $env:MWOS_ANDROID_WEB_KEY_PASSWORD = [Convert]::ToBase64String($random)
    $protected = ConvertTo-SecureString $env:MWOS_ANDROID_WEB_KEY_PASSWORD -AsPlainText -Force
    ConvertFrom-SecureString $protected | Set-Content -Encoding ASCII -LiteralPath $passwordFile
    Run-Tool $keytool @('-genkeypair','-noprompt','-storetype','PKCS12','-keystore',$signer,
      '-storepass:env','MWOS_ANDROID_WEB_KEY_PASSWORD','-alias','mwos-web','-keyalg','RSA',
      '-keysize','3072','-validity','10000','-dname','CN=MWOS Android Web Edition')
  } else {
    if (!(Test-Path -LiteralPath $passwordFile) -or !(Test-Path -LiteralPath $signer)) {
      throw 'Provide the existing signing directory, or use -CreateSigningIdentity once for the first release.'
    }
    $protected = (Get-Content -Raw -LiteralPath $passwordFile).Trim() | ConvertTo-SecureString
    $env:MWOS_ANDROID_WEB_KEY_PASSWORD = [Net.NetworkCredential]::new('', $protected).Password
  }

  $res = Join-Path $build 'res\drawable-nodpi'
  $classes = Join-Path $build 'classes'
  $dex = Join-Path $build 'dex'
  foreach ($directory in @($res,$classes,$dex,$output)) {
    New-Item -ItemType Directory -Force -Path $directory | Out-Null
  }
  Copy-Item -LiteralPath (Join-Path $app 'assets\icon.png') -Destination (Join-Path $res 'mwos_icon.png')
  $resources = Join-Path $build 'resources.zip'
  $raw = Join-Path $build 'unsigned.apk'
  $aligned = Join-Path $build 'aligned.apk'
  $signed = Join-Path $build 'MWOS-Web-Android.apk'
  Run-Tool (Join-Path $buildTools 'aapt2.exe') @('compile','--dir',(Split-Path -Parent $res),'-o',$resources)
  Run-Tool (Join-Path $buildTools 'aapt2.exe') @('link','-o',$raw,'-I',$androidJar,
    '--manifest',(Join-Path $sources 'AndroidManifest.xml'),$resources)
  Run-Tool (Join-Path $JavaRoot 'bin\javac.exe') @('--release','8','-classpath',$androidJar,'-d',$classes,
    (Join-Path $sources 'PortalActivity.java'))
  $classFiles = @(Get-ChildItem -Recurse -File -Filter '*.class' -LiteralPath $classes | Select-Object -ExpandProperty FullName)
  Run-Tool (Join-Path $JavaRoot 'bin\java.exe') (@('-cp',(Join-Path $buildTools 'lib\d8.jar'),
    'com.android.tools.r8.D8','--release','--min-api','23','--lib',$androidJar,'--output',$dex) + $classFiles)
  Add-Type -AssemblyName System.IO.Compression,System.IO.Compression.FileSystem
  $archive = [IO.Compression.ZipFile]::Open($raw, [IO.Compression.ZipArchiveMode]::Update)
  try {
    [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,(Join-Path $dex 'classes.dex'),'classes.dex',
      [IO.Compression.CompressionLevel]::NoCompression) | Out-Null
  } finally { $archive.Dispose() }
  Run-Tool (Join-Path $buildTools 'zipalign.exe') @('-f','4',$raw,$aligned)
  $signCmd = @('-jar',(Join-Path $buildTools 'lib\apksigner.jar'))
  Run-Tool (Join-Path $JavaRoot 'bin\java.exe') ($signCmd + @('sign','--ks',$signer,
    '--ks-key-alias','mwos-web','--ks-pass','env:MWOS_ANDROID_WEB_KEY_PASSWORD','--out',$signed,$aligned))
  Run-Tool (Join-Path $JavaRoot 'bin\java.exe') ($signCmd + @('verify','--verbose','--print-certs',$signed))
  Run-Tool (Join-Path $buildTools 'zipalign.exe') @('-c','4',$signed)
  Copy-Item -Force -LiteralPath $signed -Destination $output
  Get-FileHash -Algorithm SHA256 -LiteralPath (Join-Path $output 'MWOS-Web-Android.apk')
} finally {
  $env:JAVA_HOME = $oldJava
  $env:MWOS_ANDROID_WEB_KEY_PASSWORD = $oldSecret
  if (Test-Path -LiteralPath $build) {
    $full = (Resolve-Path -LiteralPath $build).ProviderPath
    if ([IO.Path]::GetDirectoryName($full) -eq [IO.Path]::GetTempPath().TrimEnd('\') -and
        [IO.Path]::GetFileName($full) -match '^mwos-web-apk-[a-f0-9]{32}$') {
      Remove-Item -LiteralPath $full -Recurse -Force
    }
  }
}
