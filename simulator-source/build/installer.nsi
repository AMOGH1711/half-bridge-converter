; Half-Bridge Simulator, Windows installer (NSIS 3).
; Built by scripts/build-win-installer.py, which passes SRCDIR (the unpacked app), OUTFILE, ICON, VERSION,
; PLUGINS and writes installer-files.nsh (the uninstall list, so the uninstaller removes only its own files).
; Installs for the current user, with no administrator rights, into %LOCALAPPDATA%\Programs.

Unicode true
ManifestDPIAware true
SetCompressor /SOLID lzma
SetCompressorDictSize 64
RequestExecutionLevel user

!define APPNAME "Half-Bridge Simulator"
!define APPEXE "Half-Bridge Simulator.exe"
!define PUBLISHER "Half-Bridge Simulator"
!define APPID "com.hbsim.desktop"
!define UNINSTKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}"
!define PROGID "HalfBridgeSimulator.Project"
!define UNINSTEXE "Uninstall ${APPNAME}.exe"

!addplugindir /x86-unicode "${PLUGINS}"
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"

Name "${APPNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\${APPNAME}"
InstallDirRegKey HKCU "Software\${APPID}" "InstallDir"
BrandingText "${APPNAME} ${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "FileDescription" "${APPNAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "${PUBLISHER}"
VIAddVersionKey "LegalCopyright" "${PUBLISHER}"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TEXT "This installs ${APPNAME} ${VERSION} for your Windows account. It does not need administrator rights.$\r$\n$\r$\nClose ${APPNAME} if it is open, then click Next."
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APPEXE}"
!define MUI_FINISHPAGE_RUN_TEXT "Start ${APPNAME}"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

!macro WAIT_FOR_APP_CLOSED UN
Function ${UN}WaitForAppClosed
  retry:
    nsProcess::_FindProcess "${APPEXE}"
    Pop $R0
    ${If} $R0 = 0
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "${APPNAME} is open. Close it, then click Retry. Your work is kept: the app restores its last session when it starts." /SD IDCANCEL IDRETRY retry
      Abort
    ${EndIf}
FunctionEnd
!macroend
!insertmacro WAIT_FOR_APP_CLOSED ""
!insertmacro WAIT_FOR_APP_CLOSED "un."

Section "Install"
  Call WaitForAppClosed
  SetOutPath "$INSTDIR"
  ; files of an earlier version that this one may not overwrite
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  File /r "${SRCDIR}/*"
  WriteUninstaller "$INSTDIR\${UNINSTEXE}"

  CreateShortcut "$SMPROGRAMS\${APPNAME}.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
  WinShell::SetLnkAUMI "$SMPROGRAMS\${APPNAME}.lnk" "${APPID}"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${APPEXE}" "" "$INSTDIR\${APPEXE}" 0
  WinShell::SetLnkAUMI "$DESKTOP\${APPNAME}.lnk" "${APPID}"

  ; .hbsim project files open in the app
  WriteRegStr HKCU "Software\Classes\.hbsim" "" "${PROGID}"
  WriteRegStr HKCU "Software\Classes\${PROGID}" "" "${APPNAME} project"
  WriteRegStr HKCU "Software\Classes\${PROGID}\DefaultIcon" "" "$INSTDIR\${APPEXE},0"
  WriteRegStr HKCU "Software\Classes\${PROGID}\shell\open\command" "" '"$INSTDIR\${APPEXE}" "%1"'

  ; Apps & features entry
  WriteRegStr HKCU "Software\${APPID}" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTKEY}" "Publisher" "${PUBLISHER}"
  WriteRegStr HKCU "${UNINSTKEY}" "DisplayIcon" "$INSTDIR\${APPEXE},0"
  WriteRegStr HKCU "${UNINSTKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTKEY}" "UninstallString" '"$INSTDIR\${UNINSTEXE}"'
  WriteRegStr HKCU "${UNINSTKEY}" "QuietUninstallString" '"$INSTDIR\${UNINSTEXE}" /S'
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTKEY}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTKEY}" "EstimatedSize" "$0"

  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd

Section "Uninstall"
  Call un.WaitForAppClosed
  Delete "$SMPROGRAMS\${APPNAME}.lnk"
  Delete "$DESKTOP\${APPNAME}.lnk"
  !include "installer-files.nsh"
  Delete "$INSTDIR\${UNINSTEXE}"
  RMDir "$INSTDIR"

  ReadRegStr $0 HKCU "Software\Classes\.hbsim" ""
  ${If} $0 == "${PROGID}"
    DeleteRegKey HKCU "Software\Classes\.hbsim"
  ${EndIf}
  DeleteRegKey HKCU "Software\Classes\${PROGID}"
  DeleteRegKey HKCU "${UNINSTKEY}"
  DeleteRegKey HKCU "Software\${APPID}"
  ; settings, the API key and the last session stay in %APPDATA%\${APPNAME}; projects are your own files
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
SectionEnd
