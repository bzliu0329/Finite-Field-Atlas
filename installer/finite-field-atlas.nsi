Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "MUI2.nsh"

!define PRODUCT_NAME "Finite Field Atlas"
!define PRODUCT_VERSION "1.0.0"
!define PRODUCT_PUBLISHER "Finite Field Atlas contributors"
!define PRODUCT_EXE "finite-field-atlas.exe"
!define PRODUCT_UNINST_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FiniteFieldAtlas"

Name "${PRODUCT_NAME}"
OutFile "..\release\Finite-Field-Atlas-Setup-1.0.0.exe"
InstallDir "$LOCALAPPDATA\Programs\Finite Field Atlas"
InstallDirRegKey HKCU "Software\Finite Field Atlas" "InstallLocation"
Icon "..\src-tauri\icons\icon.ico"
UninstallIcon "..\src-tauri\icons\icon.ico"

!define MUI_ABORTWARNING
!define MUI_ICON "..\src-tauri\icons\icon.ico"
!define MUI_UNICON "..\src-tauri\icons\icon.ico"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "Finite Field Atlas" SEC_MAIN
  SetOutPath "$INSTDIR"
  File "..\src-tauri\target\x86_64-pc-windows-gnu\release\finite-field-atlas.exe"
  File "..\src-tauri\target\x86_64-pc-windows-gnu\release\WebView2Loader.dll"

  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "Software\Finite Field Atlas" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${PRODUCT_UNINST_KEY}" "DisplayName" "${PRODUCT_NAME}"
  WriteRegStr HKCU "${PRODUCT_UNINST_KEY}" "DisplayVersion" "${PRODUCT_VERSION}"
  WriteRegStr HKCU "${PRODUCT_UNINST_KEY}" "Publisher" "${PRODUCT_PUBLISHER}"
  WriteRegStr HKCU "${PRODUCT_UNINST_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${PRODUCT_UNINST_KEY}" "DisplayIcon" "$INSTDIR\${PRODUCT_EXE}"
  WriteRegStr HKCU "${PRODUCT_UNINST_KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${PRODUCT_UNINST_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${PRODUCT_UNINST_KEY}" "NoRepair" 1

  CreateDirectory "$SMPROGRAMS\Finite Field Atlas"
  CreateShortcut "$SMPROGRAMS\Finite Field Atlas\Finite Field Atlas.lnk" "$INSTDIR\${PRODUCT_EXE}"
  CreateShortcut "$SMPROGRAMS\Finite Field Atlas\Uninstall Finite Field Atlas.lnk" "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Uninstall"
  Delete "$INSTDIR\${PRODUCT_EXE}"
  Delete "$INSTDIR\WebView2Loader.dll"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\Finite Field Atlas\Finite Field Atlas.lnk"
  Delete "$SMPROGRAMS\Finite Field Atlas\Uninstall Finite Field Atlas.lnk"
  RMDir "$SMPROGRAMS\Finite Field Atlas"

  DeleteRegKey HKCU "${PRODUCT_UNINST_KEY}"
  DeleteRegKey HKCU "Software\Finite Field Atlas"
SectionEnd
