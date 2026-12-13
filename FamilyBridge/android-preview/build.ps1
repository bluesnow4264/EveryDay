param(
    [Parameter(Mandatory = $true)][string]$SdkRoot,
    [Parameter(Mandatory = $true)][string]$JdkRoot
)

$ErrorActionPreference = 'Stop'
$env:JAVA_HOME = $JdkRoot
$tools = Join-Path $SdkRoot 'build-tools/35.0.0'
$java = Join-Path $JdkRoot 'bin'
$platform = Join-Path $SdkRoot 'platforms/android-35/android.jar'
$web = Join-Path (Split-Path $PSScriptRoot) 'public'
$build = Join-Path $PSScriptRoot 'build'
$assets = Join-Path $build 'assets'
$classes = Join-Path $build 'classes'
$dex = Join-Path $build 'dex'
$resources = Join-Path $build 'resources.zip'
$unsigned = Join-Path $build 'unsigned.apk'
$aligned = Join-Path $build 'aligned.apk'
$apk = Join-Path $build 'FamilyBridge-preview.apk'
$key = Join-Path $build 'preview.keystore'

function Invoke-BuildTool {
    param([string]$Executable, [string[]]$Arguments)

    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$(Split-Path -Leaf $Executable) failed with exit code $LASTEXITCODE"
    }
}

New-Item -ItemType Directory -Force -Path $assets, $classes, $dex | Out-Null
$html = Get-Content (Join-Path $web 'index.html') -Raw -Encoding utf8
$html.Replace('<script src="/supabase.js"></script>', '') |
    Set-Content (Join-Path $assets 'index.html') -Encoding utf8
Copy-Item (Join-Path $web 'client.js'), (Join-Path $PSScriptRoot 'preview-config.js') $assets

Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('compile', '--dir', (Join-Path $PSScriptRoot 'res'), '-o', $resources)
Invoke-BuildTool (Join-Path $tools 'aapt2.exe') @('link', '-I', $platform, '--manifest', (Join-Path $PSScriptRoot 'AndroidManifest.xml'), '-A', $assets, '-o', $unsigned, $resources)
Invoke-BuildTool (Join-Path $java 'javac.exe') @('--release', '8', '-cp', $platform, '-d', $classes, (Join-Path $PSScriptRoot 'PreviewActivity.java'))
$compiled = Get-ChildItem $classes -Recurse -Filter '*.class' | Select-Object -ExpandProperty FullName
Invoke-BuildTool (Join-Path $tools 'd8.bat') (@('--min-api', '26', '--lib', $platform, '--output', $dex) + $compiled)
Invoke-BuildTool (Join-Path $java 'jar.exe') @('--update', '--file', $unsigned, '-C', $dex, 'classes.dex')
Invoke-BuildTool (Join-Path $tools 'zipalign.exe') @('-f', '4', $unsigned, $aligned)
if (!(Test-Path -LiteralPath $key)) {
    Invoke-BuildTool (Join-Path $java 'keytool.exe') @('-genkeypair', '-keystore', $key, '-storepass', 'android', '-keypass', 'android', '-alias', 'androiddebugkey', '-dname', 'CN=FamilyBridge Preview', '-keyalg', 'RSA', '-keysize', '2048', '-validity', '10000')
}
Invoke-BuildTool (Join-Path $tools 'apksigner.bat') @('sign', '--ks', $key, '--ks-pass', 'pass:android', '--out', $apk, $aligned)
Invoke-BuildTool (Join-Path $tools 'apksigner.bat') @('verify', $apk)
Write-Output $apk
