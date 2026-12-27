#requires -Version 5.1
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)][string]$Installer,
    [string]$KeyFile = (Join-Path $HOME '.tauri\cockpit-multi-relay-updater.dpapi')
)
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path "$PSScriptRoot\..\..").Path
$config = Get-Content "$root\src-tauri\tauri.conf.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$version = $config.version
$name = "Cockpit-Tools-Multi-Relay-$version-x64-setup.exe"
$file = Get-Item -LiteralPath $Installer
if ($file.Name -cne $name -or $version -notmatch '^\d+\.\d+\.\d+$') {
    throw "Expected $name"
}
$manifest = Join-Path $file.DirectoryName 'latest.json'
$sig = "$($file.FullName).sig"
if ((Test-Path -LiteralPath $manifest) -or (Test-Path -LiteralPath $sig)) {
    throw 'Use a clean release directory to prevent overwriting an existing signature or manifest.'
}
$cli = Join-Path $root 'node_modules\@tauri-apps\cli\tauri.js'
$localKey = -not $env:TAURI_SIGNING_PRIVATE_KEY
try {
    if ($localKey) {
        $public = [IO.Path]::ChangeExtension($KeyFile, 'pub')
        if ((Get-Content -LiteralPath $public -Raw).Trim() -cne $config.plugins.updater.pubkey) {
            throw 'The local public key does not match the updater configuration.'
        }
        $secret = ConvertTo-SecureString (Get-Content -LiteralPath $KeyFile -Raw)
        $env:TAURI_SIGNING_PRIVATE_KEY = [Net.NetworkCredential]::new('', $secret).Password
    }
    $null = node $cli signer sign --app-version $version $file.FullName 2>&1
    if ($LASTEXITCODE -ne 0) { throw 'Tauri signing failed.' }
} finally {
    if ($localKey) { $env:TAURI_SIGNING_PRIVATE_KEY = $null }
}
$signature = (Get-Content -LiteralPath $sig -Raw).Trim()
$comment = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($signature)).Split([char]10)[2]
if (-not ($comment.Trim().Split([char]9) -ccontains "version:$version")) {
    throw 'The Tauri CLI must support --app-version.'
}
$url = "https://github.com/ruizhiwang647-coder/Cockpit-Tools-Multi-Relay/releases/download/v$version/$name"
$json = [ordered]@{
    version = $version
    platforms = @{ 'windows-x86_64' = @{ signature = $signature; url = $url } }
} | ConvertTo-Json -Depth 5
[IO.File]::WriteAllText($manifest, $json, [Text.UTF8Encoding]::new($false))
Get-FileHash -Algorithm SHA256 -LiteralPath $file.FullName, $sig, $manifest
