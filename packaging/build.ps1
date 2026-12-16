[CmdletBinding()]
param(
    [switch]$Verify,
    [string]$BaselineVersion = '',
    [switch]$TestOnly,
    [string]$Distro = 'Ubuntu'
)
$ErrorActionPreference = 'Stop'
$studio = Split-Path -Parent $PSScriptRoot
$buildRoot = Join-Path $studio '.build'
$package = Get-Content -LiteralPath (Join-Path $studio 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $package.version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw "Expected a three-part release version, got $version" }
$suffix = [string]$package.versionSuffix
if ($suffix -and $suffix -notmatch '^[-_][A-Za-z0-9]+(?:-[A-Za-z0-9]+)*$') { throw "Invalid display version suffix: $suffix" }
$displayVersion = "$version$suffix"
$VerifyUpgrade = $BaselineVersion.Length -gt 0
if ($VerifyUpgrade -and $BaselineVersion -notmatch '^\d+\.\d+\.\d+-ui-cp2k$') { throw 'Invalid baseline version.' }
if ($VerifyUpgrade -and [version]$version -le [version]($baselineVersion.Split('-')[0])) {
    throw "Set the release version above $baselineVersion before publishing or verifying an upgrade."
}
$release = Join-Path $studio 'release'
$archives = [ordered]@{
    'CP2K-Studio-Setup.exe' = "CP2K-Studio-$displayVersion-Setup.exe"
    'CP2K-Studio-Portable.zip' = "CP2K-Studio-$displayVersion-Portable.zip"
}
if ($VerifyUpgrade) {
    $Verify = $true
    $baseline = Join-Path $release "CP2K-Studio-$baselineVersion-Setup.exe"
    $oldInfo = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($baseline)
    if ($oldInfo.ProductName -ne 'CP2K Studio' -or $oldInfo.ProductVersion -ne $baselineVersion) {
        throw "Upgrade check requires the previous $baselineVersion installer."
    }
}
$buildName = 'pack-' + [guid]::NewGuid().ToString('N').Substring(0,12)
$work = Join-Path $buildRoot $buildName

function Invoke-BuilderTool {
    param([string] $Program, [string[]] $Parameters)
    & $Program @Parameters
    if ($LASTEXITCODE -ne 0) { throw "$Program failed with exit code $LASTEXITCODE" }
}

function Invoke-IsolatedInstaller {
    param([string]$File, [string[]]$Parameters)
    $info = [Diagnostics.ProcessStartInfo]::new()
    $info.FileName = $File
    $info.WorkingDirectory = $work
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.WindowStyle = 'Hidden'
    foreach ($item in $Parameters) { $info.ArgumentList.Add($item) }
    $p = [Diagnostics.Process]::Start($info)
    if (-not $p.WaitForExit(180000)) { throw "Installer timeout for $File" }
    if ($p.ExitCode -ne 0) { throw "Installer exited with code $($p.ExitCode)" }
}
function Test-StudioInstall {
    param([string]$Setup, [switch]$Upgrade)
    $testDir = Join-Path (Split-Path -Parent $Setup) 'qa-target'
    if (Test-Path -LiteralPath $testDir) { throw "Test target already exists: $testDir" }
    $canary = Join-Path $testDir 'user-owned-check.txt'
    if ($Upgrade) {
        # Both installers resolve /STUDIO_QA under their own directory.
        # Run a same-filesystem copy so the release folder remains read-only.
        $qaBaseline = Join-Path $work "previous-$baselineVersion.exe"
        Copy-Item -LiteralPath $baseline -Destination $qaBaseline
        Invoke-IsolatedInstaller $qaBaseline @('/S','/STUDIO_QA')
        $oldExe = Join-Path $testDir 'CP2K Studio.exe'
        if ([System.Diagnostics.FileVersionInfo]::GetVersionInfo($oldExe).ProductVersion -ne $baselineVersion) {
            throw "The QA baseline is not $baselineVersion."
        }
        Set-Content -LiteralPath $canary -Value 'Preserve across upgrade and uninstall.'
    }
    Invoke-IsolatedInstaller $setup @('/S','/STUDIO_QA')
    $installedExe = Join-Path $testDir 'CP2K Studio.exe'
    $installedVersion = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($installedExe).ProductVersion
    if ($installedVersion -cne $displayVersion) { throw "Installed $installedVersion, expected $displayVersion" }
    if ($Upgrade) {
        if ((Get-Content -LiteralPath $canary -Raw).Trim() -ne 'Preserve across upgrade and uninstall.') {
            throw 'Upgrade changed an unrelated file.'
        }
        Write-Host "Verified isolated upgrade from $baselineVersion to $displayVersion."
    }
    $manifest = Get-Content -LiteralPath (Join-Path $work 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    foreach ($name in $manifest.files) {
        $out = Get-Item -LiteralPath (Join-Path $testDir $name)
        $src = Get-Item -LiteralPath (Join-Path (Join-Path $work 'payload') $name)
        if ($out.Length -ne $src.Length) { throw "Installation size mismatch: $name" }
    }
    $marker = Get-Content -LiteralPath (Join-Path $testDir '.cp2k-studio.install') -Raw
    if ($marker -ne 'CP2K-Studio-2026-X64-1') { throw 'Missing QA-mode installation marker' }
    if (!$Upgrade) { Set-Content -LiteralPath $canary -Value 'Keep this file for the uninstallation test.' }
    $uninstall = Join-Path $testDir 'Uninstall.exe'
    Invoke-IsolatedInstaller $uninstall @('/S',"_?=$testDir")
    if ((Test-Path -LiteralPath (Join-Path $testDir 'CP2K Studio.exe')) -or !(Test-Path -LiteralPath $canary)) {
        throw 'Uninstall check failed'
    }
    Write-Host "Verified isolated install and uninstall. Preserved an unrelated file."
}

Push-Location -LiteralPath $studio
try {
    Invoke-BuilderTool -Program 'wsl.exe' -Parameters @('-d',$Distro,'--exec','node','packaging/stage.cjs',$buildName)
    $edit = Join-Path $buildRoot 'node_modules\rcedit\bin\rcedit-x64.exe'
    $exe = Join-Path $work 'payload\CP2K Studio.exe'
    $icon = Join-Path $studio 'assets\mark.ico'
    Invoke-BuilderTool -Program $edit -Parameters @($exe,'--set-icon',$icon,
        '--set-version-string','FileDescription','CP2K Studio',
        '--set-version-string','ProductName','CP2K Studio',
        '--set-version-string','CompanyName','CP2K Studio',
        '--set-version-string','InternalName','CP2K Studio',
        '--set-version-string','OriginalFilename','CP2K Studio.exe',
        '--set-product-version',$version,'--set-file-version',$version,
        '--set-version-string','ProductVersion',$displayVersion,
        '--set-version-string','FileVersion',$displayVersion)
    $info = [System.Diagnostics.FileVersionInfo]::GetVersionInfo($exe)
    if ($info.ProductName -ne 'CP2K Studio' -or $info.ProductVersion -cne $displayVersion -or
        $info.FileVersion -cne $displayVersion -or $info.ProductVersionRaw.ToString(3) -ne $version) {
        throw "Application resource update failed for $displayVersion"
    }
    if (!$TestOnly) {
        $manifest = Get-Content -LiteralPath (Join-Path $work 'manifest.json') -Raw | ConvertFrom-Json
        foreach ($expected in @('/domain/bundled.xml.gz','/domain/imports.js','/domain/schema.js')) {
            if ($expected -notin $manifest.archived) { throw "Missing application module $expected" }
        }
    }
    Invoke-BuilderTool -Program 'wsl.exe' -Parameters @('-d',$Distro,'--exec','python3','packaging/archive.py',$buildName)
    if ($Verify) {
        $setup = Join-Path $work 'CP2K-Studio-Setup.exe'
        if ([System.Diagnostics.FileVersionInfo]::GetVersionInfo($setup).ProductVersion -cne $displayVersion) {
            throw "Unexpected installer version for $displayVersion"
        }
        if ($VerifyUpgrade) {
            # Each NSIS /STUDIO_QA target is relative to the executable, so isolate the two runs.
            $fresh = New-Item -ItemType Directory -Path (Join-Path $work 'fresh')
            $freshSetup = Join-Path $fresh.FullName 'CP2K-Studio-Setup.exe'
            Copy-Item -LiteralPath $setup -Destination $freshSetup
            Test-StudioInstall -Setup $freshSetup
            Test-StudioInstall -Setup $setup -Upgrade
        } else {
            Test-StudioInstall -Setup $setup
        }
    }
    if ($TestOnly) {
        Write-Host "Candidate only: $work"
    } else {
        New-Item -ItemType Directory -Force -Path $release | Out-Null
        foreach ($artifact in $archives.Keys) {
            $destination = Join-Path $release $archives[$artifact]
            Copy-Item -LiteralPath (Join-Path $work $artifact) -Destination $destination -Force
            Get-Item -LiteralPath $destination | Select-Object FullName, Length
        }
    }
} finally {
    Pop-Location
}
