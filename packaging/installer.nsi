Unicode true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"

!define NAME "CP2K Studio"
!define EXE "CP2K Studio.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\CP2KStudio"
!define MARKER ".cp2k-studio.install"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXE}"
!define MUI_FINISHPAGE_RUN_TEXT "打开 CP2K Studio"
!define MUI_WELCOMEPAGE_TITLE "安装 CP2K Studio ${DISPLAYVERSION}"
!define MUI_WELCOMEPAGE_TEXT "Windows x64 桌面应用，含三维轨迹查看器、计算监控和官方 CP2K 2026.2 多线程程序。$\r$\n$\r$\n查看和编辑数据可直接运行。使用内置内核计算时需另备 WSL2 和 x86-64 Linux 发行版。$\r$\n$\r$\n请先退出正在运行的 CP2K Studio。"
!define MUI_FINISHPAGE_TEXT "安装已完成。桌面与开始菜单均可打开 CP2K Studio。内置 Linux 引擎的运行环境请参阅安装目录中的使用说明。"
!define MUI_UNCONFIRMPAGE_TEXT_TOP "将卸载 CP2K Studio。自建的工程、计算结果及用户设置将保留。"
!define MUI_DIRECTORYPAGE_TEXT_TOP "请选择一个空目录，或使用此安装程序创建过的 CP2K Studio 目录。请把计算工程另存于独立目录。"
!define ID "CP2K-Studio-2026-X64"
Name "${NAME} ${DISPLAYVERSION}"
OutFile "${WORK}/CP2K-Studio-Setup.exe"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\CP2K Studio"
SetCompressor zlib
SetCompress auto
ShowInstDetails nevershow
ShowUninstDetails nevershow
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "CP2K Studio Installer"
VIAddVersionKey "FileVersion" "${DISPLAYVERSION}"
VIAddVersionKey "ProductVersion" "${DISPLAYVERSION}"
VIAddVersionKey "LegalCopyright" "CP2K Studio"
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckDirectory
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

Var sandbox
Var args
Function .onInit
  SetShellVarContext current
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "需要 64 位 Windows 系统。" /SD IDOK
    SetErrorLevel 2
    Abort
  ${EndIf}
  StrCpy $sandbox "0"
  ${GetParameters} $args
  ClearErrors
  ${GetOptions} $args "/STUDIO_QA" $0
  ${IfNot} ${Errors}
    StrCpy $sandbox "1"
    StrCpy $INSTDIR "$EXEDIR\qa-target"
    SetSilent silent
  ${Else}
    ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
    StrCmp $0 "" +2
    StrCpy $INSTDIR "$0"
  ${EndIf}
FunctionEnd

Function CheckDirectory
  IfFileExists "$INSTDIR\${MARKER}" checkMarker 0
  FindFirst $0 $1 "$INSTDIR\*.*"
  loop:
    StrCmp $1 "" done
    StrCmp $1 "." next
    StrCmp $1 ".." next
    FindClose $0
    Goto bad
  next:
    FindNext $0 $1
    Goto loop
  done:
    FindClose $0
    Return
  checkMarker:
    ClearErrors
    FileOpen $0 "$INSTDIR\${MARKER}" r
    IfErrors bad
    FileRead $0 $1
    FileClose $0
    StrCmp $1 "${ID}-$sandbox" good bad
  bad:
    MessageBox MB_OK|MB_ICONSTOP "目标目录含有其他文件。请选择空目录。" /SD IDOK
    SetErrorLevel 3
    Abort
  good:
FunctionEnd

Section "CP2K Studio"
  Call CheckDirectory
  SetOutPath "$INSTDIR"
  SetOverwrite on
  ClearErrors
  File /r "${WORK}/payload/*"
  IfErrors failed
  FileOpen $0 "$INSTDIR\${MARKER}" w
  FileWrite $0 "${ID}-$sandbox"
  FileClose $0
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfErrors failed
  ${If} $sandbox == "0"
    CreateShortCut "$DESKTOP\CP2K Studio.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
    CreateShortCut "$SMPROGRAMS\CP2K Studio.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
    WriteRegStr HKCU "${REGKEY}" "DisplayName" "${NAME}"
    WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${DISPLAYVERSION}"
    WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
    WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\${EXE}"
    WriteRegStr HKCU "${REGKEY}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
    WriteRegStr HKCU "${REGKEY}" "QuietUninstallString" '$\"$INSTDIR\Uninstall.exe$\" /S'
    WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
    WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ${EndIf}
  SetErrorLevel 0
  Goto finished
  failed:
    SetErrorLevel 4
    MessageBox MB_OK|MB_ICONSTOP "安装出错。请确认目录可写，且程序已退出。" /SD IDOK
    Abort
  finished:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ClearErrors
  FileOpen $0 "$INSTDIR\${MARKER}" r
  IfErrors wrong
  FileRead $0 $1
  FileClose $0
  StrCmp $1 "${ID}-1" clean
  StrCmp $1 "${ID}-0" registered wrong
  registered:
    ReadRegStr $0 HKCU "${REGKEY}" "InstallLocation"
    StrCmp $0 "$INSTDIR" 0 clean
    Delete "$DESKTOP\CP2K Studio.lnk"
    Delete "$SMPROGRAMS\CP2K Studio.lnk"
    DeleteRegKey HKCU "${REGKEY}"
  clean:
    !include "${WORK}/uninstall-files.nsh"
    Delete "$INSTDIR\${MARKER}"
    Delete "$INSTDIR\Uninstall.exe"
    RMDir "$INSTDIR"
    SetErrorLevel 0
    Goto removed
  wrong:
    MessageBox MB_OK|MB_ICONSTOP "安装记录不匹配，已保留当前目录。" /SD IDOK
    SetErrorLevel 5
    Abort
  removed:
SectionEnd

