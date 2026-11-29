Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!define UNINSTALL_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\TMCCopinoMWOSDesktop"
Name "MWOS Desktop"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\MWOS Desktop"
RequestExecutionLevel user
SetCompressor /SOLID lzma
Icon "${PAYLOAD}\resources\app\assets\tmc-copino-logo.ico"
UninstallIcon "${PAYLOAD}\resources\app\assets\tmc-copino-logo.ico"
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1033 "ProductName" "MWOS Desktop"
VIAddVersionKey /LANG=1033 "FileDescription" "TMC Copino MWOS Desktop Installer"
VIAddVersionKey /LANG=1033 "CompanyName" "TMC Copino Birthing Home and Medical Clinic"
VIAddVersionKey /LANG=1033 "LegalCopyright" "TMC Copino Birthing Home and Medical Clinic"
VIAddVersionKey /LANG=1033 "FileVersion" "${VERSION}"
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\MWOS Desktop.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "MWOS Desktop requires 64-bit Windows."
    Abort
  ${EndIf}
FunctionEnd

Section "MWOS Desktop"
  SetShellVarContext current
!ifdef FETCH_RUNTIME
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File "/oname=FetchElectron.exe" "${FETCH_RUNTIME}"
  DetailPrint "Downloading and verifying the Windows runtime (106 MB)."
  nsExec::ExecToLog '"$PLUGINSDIR\FetchElectron.exe" "$PLUGINSDIR" "$EXEDIR\electron-v31.7.7-win32-x64.zip"'
  Pop $0
  ${If} $0 != 0
    SetErrorLevel 1
    MessageBox MB_OK|MB_ICONSTOP "The Windows runtime could not be downloaded or verified. Check your internet connection and run setup again." /SD IDOK
    Abort
  ${EndIf}
  SetOutPath "$INSTDIR"
  nsExec::ExecToLog '"$SYSDIR\robocopy.exe" "$PLUGINSDIR\runtime" "$INSTDIR" /E /R:1 /W:1 /NFL /NDL /NJH /NJS'
  Pop $0
  ${If} $0 == "error"
  ${OrIf} $0 >= 8
    SetErrorLevel 1
    MessageBox MB_OK|MB_ICONSTOP "Could not install the Windows runtime. Close MWOS Desktop and try again." /SD IDOK
    Abort
  ${EndIf}
  SetOutPath "$INSTDIR\resources\app"
  File /r "${PAYLOAD}\resources\app\*"
!else
  SetOutPath "$INSTDIR"
  File /r "${PAYLOAD}\*"
!endif
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\MWOS Desktop.lnk" "$INSTDIR\MWOS Desktop.exe" "" "$INSTDIR\resources\app\assets\tmc-copino-logo.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayName" "MWOS Desktop"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "Publisher" "TMC Copino Birthing Home and Medical Clinic"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "DisplayIcon" "$INSTDIR\resources\app\assets\tmc-copino-logo.ico"
  WriteRegStr HKCU "${UNINSTALL_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_KEY}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\MWOS Desktop.lnk"
  !include "${REMOVE_FILES}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNINSTALL_KEY}"
SectionEnd
