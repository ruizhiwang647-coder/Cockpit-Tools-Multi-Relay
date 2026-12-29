# Exercise the installed NSIS hooks without touching the user's shortcuts or registry.
param([string] $MakeNSIS = "$env:LOCALAPPDATA\tauri\NSIS\makensis.exe")
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot
$config = Get-Content "$root\src-tauri\tauri.conf.json" -Raw | ConvertFrom-Json
$windows = $config.bundle.windows.nsis
if ($windows.installerHooks -ne 'windows/nsis/installer-hooks.nsh') { throw 'Installer hooks are disabled' }
$icon = Join-Path "$root\src-tauri" $windows.installerIcon
$bytes = [IO.File]::ReadAllBytes($icon)
$widths = for ($i = 0; $i -lt [BitConverter]::ToUInt16($bytes, 4); $i++) { $bytes[6 + 16 * $i] }
foreach ($size in 16, 24, 32, 48, 64, 72, 96, 128, 0) {
  if ($widths -notcontains $size) { throw "Missing ICO frame $size (0 denotes 256px)" }
}
$dir = Join-Path ([IO.Path]::GetTempPath()) ("Cockpit shortcut test " + [guid]::NewGuid())
New-Item -ItemType Directory -Path $dir | Out-Null
try {
  foreach ($folder in 'Desktop', 'Programs', 'windows\nsis', 'icons') {
    New-Item -ItemType Directory -Path (Join-Path $dir $folder) -Force | Out-Null
  }
  Copy-Item -LiteralPath $icon -Destination "$dir\icons\windows-hd.ico"
  Copy-Item -LiteralPath "$env:SystemRoot\System32\where.exe" -Destination "$dir\cockpit.exe"
  $hooks = [IO.File]::ReadAllText((Join-Path "$root\src-tauri" $windows.installerHooks))
  $hooks = $hooks.Replace('$PROFILE\', '$EXEDIR\').Replace('$DESKTOP\', '$EXEDIR\Desktop\').Replace('$SMPROGRAMS\', '$EXEDIR\Programs\')
  if ($hooks -match '\$(PROFILE|DESKTOP|SMPROGRAMS)\b') { throw 'Unmapped shell path in test' }
  [IO.File]::WriteAllText("$dir\windows\nsis\installer-hooks.nsh", $hooks)
  $fixture = @'
Unicode true
RequestExecutionLevel user
SilentInstall silent
OutFile "icon-test.exe"
!include LogicLib.nsh
!include Win\COM.nsh
!include "windows\nsis\installer-hooks.nsh"
!define PRODUCTNAME "Cockpit Shortcut Test"
!define MAINBINARYNAME "cockpit"
!define UNINSTKEY "Software\CockpitShortcutSmokeTest"
Var UpdateMode
Var NoShortcutMode
Function CreateOrUpdateDesktopShortcut
  CreateShortcut "$INSTDIR\Desktop\${PRODUCTNAME}.lnk" "$INSTDIR\cockpit.exe"
FunctionEnd
Function CreateOrUpdateStartMenuShortcut
  CreateShortcut "$INSTDIR\Programs\${PRODUCTNAME}.lnk" "$INSTDIR\cockpit.exe"
FunctionEnd
Section
  StrCpy $INSTDIR "$EXEDIR"
  StrCpy $UpdateMode 1
  StrCpy $NoShortcutMode 0
  !insertmacro NSIS_HOOK_PREINSTALL
  !insertmacro NSIS_HOOK_POSTINSTALL
  IfFileExists "$INSTDIR\simulate-finish" 0 +3
    Call CreateOrUpdateDesktopShortcut
    Call .onGUIEnd
SectionEnd
'@
  [IO.File]::WriteAllText("$dir\test.nsi", $fixture)
  & $MakeNSIS /V2 "$dir\test.nsi"
  if ($LASTEXITCODE) { throw 'NSIS fixture compilation failed' }
  function Invoke-InstallFixture {
    $p = Start-Process -FilePath "$dir\icon-test.exe" -PassThru -Wait -WindowStyle Hidden
    if ($p.ExitCode) { throw "Test installer failed with exit code $($p.ExitCode)" }
  }
  $ws = New-Object -ComObject WScript.Shell
  $desktop = "$dir\Desktop\Cockpit Shortcut Test.lnk"
  $menu = "$dir\Programs\Cockpit Shortcut Test.lnk"
  $expected = "$dir\.cockpit_tools\icons\Cockpit-HD.ico"
  foreach ($file in $desktop, $menu) {
    $link = $ws.CreateShortcut($file)
    $link.TargetPath = "$dir\cockpit.exe"
    $link.WorkingDirectory = $dir
    $link.Arguments = '--keep'
    $link.Save()
  }
  Invoke-InstallFixture
  if ((Get-FileHash $icon).Hash -ne (Get-FileHash $expected).Hash) { throw 'Wrong installed icon' }
  foreach ($file in $desktop, $menu) {
    $link = $ws.CreateShortcut($file)
    if ($link.IconLocation -ne "$expected,0" -or $link.TargetPath -ne "$dir\cockpit.exe" -or
        $link.Arguments -ne '--keep' -or $link.WorkingDirectory -ne $dir) { throw "Upgrade broke $file" }
  }

  Remove-Item -LiteralPath $desktop
  $link = $ws.CreateShortcut($menu)
  $link.TargetPath = "$env:SystemRoot\System32\where.exe"
  $link.Save()
  $before = (Get-FileHash $menu).Hash
  Invoke-InstallFixture
  if ((Test-Path $desktop) -or (Get-FileHash $menu).Hash -ne $before) { throw 'Unexpected shortcut changes' }

  New-Item -ItemType File -Path "$dir\simulate-finish" | Out-Null
  Invoke-InstallFixture
  if ($ws.CreateShortcut($desktop).IconLocation -ne "$expected,0") { throw 'Finish page missed the icon' }
  Write-Output 'PASS: icon sizes, upgrade, missing and unrelated links, Finish page'
} finally {
  $resolved = (Resolve-Path -LiteralPath $dir).Path
  if ($resolved -eq [IO.Path]::GetFullPath($dir) -and
      (Split-Path $resolved -Leaf) -match '^Cockpit shortcut test [0-9a-f-]{36}$') {
    Remove-Item -LiteralPath $resolved -Force -Recurse
  }
}
