# This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
# If a copy of the MPL was not distributed with this file, You can obtain one at
# https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0
<#
  Build a signed APK using only the Android SDK command-line tools and the JDK.
  No Gradle, no Android Studio, no paid service.

  Usage:
    powershell -ExecutionPolicy Bypass -File android\build-apk.ps1
    $env:ONLYLY_STORE_PASS = "your-pass"; .\android\build-apk.ps1
#>
param([switch]$Clean)

$ErrorActionPreference = "Stop"

$sdk = $env:ANDROID_HOME
if (-not $sdk) { $sdk = Join-Path $env:LOCALAPPDATA "Android\Sdk" }

$androidJar = Join-Path $sdk "platforms\android-35\android.jar"
$buildTools = Join-Path $sdk "build-tools\35.0.1"
$aapt2 = Join-Path $buildTools "aapt2.exe"
$d8 = Join-Path $buildTools "d8.bat"
$apksigner = Join-Path $buildTools "apksigner.bat"
$zipalign = Join-Path $buildTools "zipalign.exe"

foreach ($required in @($androidJar, $aapt2, $d8, $apksigner, $zipalign)) {
    if (-not (Test-Path $required)) { throw "Missing Android SDK tool: $required" }
}

$javaHome = $env:JAVA_HOME
if ($javaHome -and (Test-Path (Join-Path $javaHome "bin\javac.exe"))) {
    $javaBin = Join-Path $javaHome "bin"
} elseif ($javaHome -and (Test-Path (Join-Path $javaHome "javac.exe"))) {
    # Some environments set JAVA_HOME to <jdk>\bin instead of <jdk>.
    $javaBin = $javaHome
    $javaHome = Split-Path $javaBin -Parent
} else {
    $javaBin = Split-Path (Get-Command javac -ErrorAction Stop).Source -Parent
    if ((Split-Path $javaBin -Leaf) -eq "bin") { $javaHome = Split-Path $javaBin -Parent }
    else { $javaHome = $javaBin }
}
$env:JAVA_HOME = $javaHome

$java = Join-Path $javaBin "java.exe"
$javac = Join-Path $javaBin "javac.exe"
$jar = Join-Path $javaBin "jar.exe"
$keytool = Join-Path $javaBin "keytool.exe"
foreach ($required in @($javac, $jar, $keytool)) {
    if (-not (Test-Path $required)) { throw "Missing JDK tool: $required" }
}

$build = Join-Path $PSScriptRoot "build"
if ($Clean -and (Test-Path $build)) { Remove-Item $build -Recurse -Force }
$compiled = Join-Path $build "compiled"
$generated = Join-Path $build "generated"
$classes = Join-Path $build "classes"
$dexDir = Join-Path $build "dex"
$keystoreDir = Join-Path $PSScriptRoot "keystore"
foreach ($dir in @($compiled, $generated, $classes, $dexDir, $keystoreDir)) {
    New-Item -ItemType Directory -Force -Path $dir | Out-Null
}

$resourceZip = Join-Path $compiled "res.zip"
$baseApk = Join-Path $build "base.apk"
$alignedApk = Join-Path $build "aligned.apk"
$apk = Join-Path $build "1ly-v0.2.0.apk"

Write-Host "==> Compiling resources"
& $aapt2 compile --dir (Join-Path $PSScriptRoot "res") -o $resourceZip
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

Write-Host "==> Linking APK and generating R.java"
& $aapt2 link `
    -o $baseApk `
    -I $androidJar `
    --manifest (Join-Path $PSScriptRoot "AndroidManifest.xml") `
    --java $generated `
    -R $resourceZip `
    --auto-add-overlay `
    --min-sdk-version 21 `
    --target-sdk-version 35 `
    --version-code 2 `
    --version-name "0.2.0"
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "==> Compiling Java"
$sources = @(
    (Join-Path $generated "com\safealigoog\onlyly\R.java"),
    (Join-Path $PSScriptRoot "src\com\safealigoog\onlyly\MainActivity.java")
)
foreach ($source in $sources) {
    if (-not (Test-Path $source)) { throw "Missing source: $source" }
}
& $javac -encoding UTF-8 -source 17 -target 17 -classpath $androidJar -d $classes $sources
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "==> Converting classes to DEX"
$classFiles = @(Get-ChildItem -Path $classes -Recurse -Filter *.class | ForEach-Object { $_.FullName })
if ($classFiles.Count -eq 0) { throw "No .class files produced" }
& $d8 --lib $androidJar --min-api 21 --output $dexDir $classFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Write-Host "==> Adding classes.dex"
Push-Location $dexDir
try { & $jar uf $baseApk "classes.dex" } finally { Pop-Location }
if ($LASTEXITCODE -ne 0) { throw "jar update failed" }

Write-Host "==> Aligning"
& $zipalign -f -p 4 $baseApk $alignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

$storePass = if ($env:ONLYLY_STORE_PASS) { $env:ONLYLY_STORE_PASS } else { "1ly-demo-2026" }
$keyPass = if ($env:ONLYLY_KEY_PASS) { $env:ONLYLY_KEY_PASS } else { $storePass }
$keystore = Join-Path $keystoreDir "release.jks"

if (-not (Test-Path $keystore)) {
    Write-Host "==> Creating local signing key"
    & $keytool -genkeypair -v `
        -keystore $keystore `
        -alias onlyly `
        -keyalg RSA -keysize 2048 -validity 10000 `
        -storepass $storePass `
        -keypass $keyPass `
        -dname "CN=1.ly, OU=Community, O=1.ly, L=Tripoli, ST=Tripoli, C=LY"
    if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

Write-Host "==> Signing"
& $apksigner sign `
    --ks $keystore `
    --ks-key-alias onlyly `
    --ks-pass "pass:$storePass" `
    --key-pass "pass:$keyPass" `
    --out $apk `
    $alignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner failed" }

Write-Host "==> Verifying"
& $apksigner verify --verbose $apk
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

$hash = (Get-FileHash $apk -Algorithm SHA256).Hash.ToLowerInvariant()
$info = [ordered]@{
    apk = $apk
    version = "0.2.0"
    versionCode = 2
    sha256 = $hash
    builtAt = (Get-Date).ToUniversalTime().ToString("o")
}
$info | ConvertTo-Json | Set-Content -Path (Join-Path $build "build-info.json") -Encoding UTF8

Write-Host ""
Write-Host "APK: $apk"
Write-Host "SHA-256: $hash"
