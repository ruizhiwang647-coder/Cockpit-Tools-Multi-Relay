; Tauri includes this file before it defines PRODUCTNAME / MAINBINARYNAME.
; Capture the source directory here, and bind the link paths in POSTINSTALL.
!define COCKPIT_ICON_SOURCE "${__FILEDIR__}\..\..\icons\windows-hd.ico"
!define COCKPIT_ICON_DIR "$PROFILE\.cockpit_tools\icons"
!define COCKPIT_ICON "${COCKPIT_ICON_DIR}\Cockpit-HD.ico"

Var CockpitDesktopLink
Var CockpitTarget
Var ShortcutRepairRequired

; Stack input: shortcut path. Change only IconLocation on our existing links.
; In particular, keep AppUserModelID, arguments and the working directory.
Function CockpitBindIcon
  Exch $0
  Push $1
  Push $2
  Push $3
  Push $4
  ${If} ${FileExists} "$0"
  ${AndIf} ${FileExists} "${COCKPIT_ICON}"
    !insertmacro ComHlpr_CreateInProcInstance ${CLSID_ShellLink} ${IID_IShellLink} r1 ""
    ${If} $1 P<> 0
      ${IUnknown::QueryInterface} $1 '("${IID_IPersistFile}", .r2)'
      ${If} $2 P<> 0
        ${IPersistFile::Load} $2 '("$0", ${STGM_READWRITE}).r3'
        ${If} $3 = 0
          ${IShellLink::GetPath} $1 '(.r4, ${NSIS_MAX_STRLEN}, 0, 0).r3'
          ${If} $3 = 0
          ${AndIf} $4 == $CockpitTarget
            ${IShellLink::SetIconLocation} $1 '("${COCKPIT_ICON}", 0).r3'
            ${If} $3 = 0
              ${IPersistFile::Save} $2 '("$0", 1).r3'
              ${If} $3 = 0
                ; SHCNE_UPDATEITEM, SHCNF_PATHW | SHCNF_FLUSHNOWAIT
                System::Call 'shell32::SHChangeNotify(i 0x2000, i 0x2005, w r0, p 0)'
              ${EndIf}
            ${EndIf}
          ${EndIf}
        ${EndIf}
        ${IUnknown::Release} $2 ""
      ${EndIf}
      ${IUnknown::Release} $1 ""
    ${EndIf}
  ${EndIf}
  Pop $4
  Pop $3
  Pop $2
  Pop $1
  Pop $0
FunctionEnd

; The interactive Finish page creates the optional desktop shortcut AFTER
; POSTINSTALL. Never synthesize a missing link or change a cancelled install.
Function .onGUIEnd
  ${If} $CockpitDesktopLink != ""
    Push "$CockpitDesktopLink"
    Call CockpitBindIcon
  ${EndIf}
FunctionEnd

!macro NSIS_HOOK_PREINSTALL
  StrCpy $ShortcutRepairRequired 0
  ; Only v1.3.15 removed both links during an updater run.
  ${If} $UpdateMode = 1
  ${AndIf} $NoShortcutMode != 1
    Push $R9
    ReadRegStr $R9 SHCTX "${UNINSTKEY}" "DisplayVersion"
    ${If} $R9 == "1.3.15"
    ${AndIfNot} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
    ${AndIfNot} ${FileExists} "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      StrCpy $ShortcutRepairRequired 1
    ${EndIf}
    Pop $R9
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ${If} $ShortcutRepairRequired = 1
    StrCpy $UpdateMode 0
    Call CreateOrUpdateStartMenuShortcut
    Call CreateOrUpdateDesktopShortcut
    StrCpy $UpdateMode 1
  ${EndIf}

  ; Explorer can show a blank page for icons under the install directory.
  ; Keep a stable, per-user path independent of the version and install mode.
  SetOutPath "${COCKPIT_ICON_DIR}"
  File /oname=Cockpit-HD.ico "${COCKPIT_ICON_SOURCE}"
  SetOutPath "$INSTDIR"
  StrCpy $CockpitTarget "$INSTDIR\${MAINBINARYNAME}.exe"
  Push "$SMPROGRAMS\${PRODUCTNAME}.lnk"
  Call CockpitBindIcon
  StrCpy $CockpitDesktopLink "$DESKTOP\${PRODUCTNAME}.lnk"
  ; Silent installers have no GUI callback. /UPDATE preserves existing links.
  Push "$CockpitDesktopLink"
  Call CockpitBindIcon
!macroend
