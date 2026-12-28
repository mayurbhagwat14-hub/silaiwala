<#
  Builds an installable Android APK on Windows.

  Why a script: building inside the project folder fails with "ninja: error: mkdir(...)",
  because the C++ build creates paths longer than Windows allows. This copies the app to a short
  folder (C:\sw etc.), builds there, and puts the APK in <project>\apk\.
  The short folder is only a build copy: never edit code there, it is overwritten on each run.

  Usage:  powershell -ExecutionPolicy Bypass -File scripts\build-apk.ps1 -App mobile-user
#>
param(
  [ValidateSet('mobile-user', 'mobile-tailor', 'mobile-delivery', 'mobile-measurement')]
  [string]$App = 'mobile-user',
  # arm64-v8a covers practically all current phones; add ",armeabi-v7a" for old ones or ",x86_64" for an emulator
  [string]$Arch = 'arm64-v8a'
)
$ErrorActionPreference = 'Stop'
$short = @{ 'mobile-user' = 'w'; 'mobile-tailor' = 't'; 'mobile-delivery' = 'd'; 'mobile-measurement' = 'm' }[$App]
$root = Split-Path $PSScriptRoot -Parent
$src = Join-Path $root $App
$dst = "C:\s$short"
$staging = if ($short -eq 'w') { 'C:/x' } else { "C:/x$short" }
$marker = Join-Path $dst '.claude-build-copy'

if (-not (Test-Path "$src\node_modules")) { throw "Run 'npm install' in $App first." }
if (-not (Test-Path "$src\android")) { throw "Run 'npx expo prebuild --platform android' in $App first." }
# Never overwrite a folder that this script (or the earlier build copy) did not create
if ((Test-Path $dst) -and -not (Test-Path $marker)) { throw "$dst already exists and is not a build copy. Move it away first." }
New-Item -ItemType Directory -Force $dst | Out-Null
if (-not (Test-Path $marker)) { New-Item -ItemType File $marker | Out-Null }

function Copy-Tree([string[]]$RoboArgs) {
  & robocopy @RoboArgs /MT:16 /R:1 /W:1 /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "Copy failed (robocopy code $LASTEXITCODE)" }
}

# Packages are large: copy them only when they changed
$lock = "$src\package-lock.json"
$doneLock = "$dst\.packages-lock"
if (-not (Test-Path "$dst\node_modules") -or -not (Test-Path $doneLock) -or (Get-FileHash $lock).Hash -ne (Get-FileHash $doneLock).Hash) {
  Write-Host "Copying packages to $dst ..."
  Copy-Tree @("$src\node_modules", "$dst\node_modules", '/MIR', '/XD', '.cxx')
  Copy-Item $lock $doneLock -Force
}
Write-Host "Copying latest $App code to $dst ..."
Copy-Tree @($src, $dst, '/MIR', '/XF', '.claude-build-copy', '.packages-lock', '/XD',
  "$src\node_modules", "$dst\node_modules", "$src\.expo", "$dst\.expo",
  "$src\android\build", "$dst\android\build", "$src\android\app\build", "$dst\android\app\build",
  "$src\android\app\.cxx", "$dst\android\app\.cxx", "$src\android\.gradle", "$dst\android\.gradle",
  "$src\android\.kotlin", "$dst\android\.kotlin")

# Keep the C++ working folder short as well
$gradle = "$dst\android\app\build.gradle"
$text = [IO.File]::ReadAllText($gradle)
if ($text -notmatch 'buildStagingDirectory') {
  $text = ([regex]'(?m)^android \{').Replace($text, "android {`n    externalNativeBuild { cmake { buildStagingDirectory `"$staging`" } }", 1)
  [IO.File]::WriteAllText($gradle, $text)
}

if (-not $env:ANDROID_HOME) { $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk" }
[IO.File]::WriteAllText("$dst\android\local.properties", "sdk.dir=$($env:ANDROID_HOME -replace '\\', '/')`n")
if (-not $env:JAVA_HOME) {
  $jdk = Get-ChildItem "$env:USERPROFILE\.jdks" -Directory -Filter 'openjdk-26*' -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $jdk) { throw 'Set JAVA_HOME to a JDK first.' }
  $env:JAVA_HOME = $jdk.FullName
}
$env:NODE_ENV = 'production'

Push-Location "$dst\android"
try {
  & .\gradlew.bat ':app:assembleRelease' "-PreactNativeArchitectures=$Arch" '--console=plain'
  if ($LASTEXITCODE -ne 0) { throw "Build failed (code $LASTEXITCODE). The reason is printed above." }
} finally { Pop-Location }

New-Item -ItemType Directory -Force "$root\apk" | Out-Null
$out = "$root\apk\$App.apk"
Copy-Item "$dst\android\app\build\outputs\apk\release\app-release.apk" $out -Force
Write-Host "Done: $out"
