; Instalador da S.D.A.: só para a pessoa que instala, sem pedir senha de administrador. Os livros nunca são tocados.
Unicode true
!include MUI2.nsh
!ifdef TESTE ; não encosta nos atalhos nem na instalação de verdade
!define ATALHOS "$INSTDIR-atalhos"
!define ATALHOS2 "$INSTDIR-atalhos\mesa"
!define CHAVE "Software\SDA-teste"
!else
!define ATALHOS "$SMPROGRAMS"
!define ATALHOS2 "$DESKTOP"
!define CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\SDA"
!endif
Name "S.D.A."
OutFile "${SAIDA}"
RequestExecutionLevel user
SetCompressor /SOLID lzma
InstallDir "$LOCALAPPDATA\Programs\SDA"
BrandingText "S.D.A. ${VERSAO}"
VIProductVersion "${VERSAO}.0"
!define MUI_ICON "..\programa\estante.ico"
!define MUI_UNICON "..\programa\estante.ico"
!define MUI_WELCOMEPAGE_TITLE "Sua estante 3D"
!define MUI_WELCOMEPAGE_TEXT "Livros, HQs e mangás numa estante que dá gosto de olhar.$\r$\n$\r$\nA instalação leva menos de um minuto e não precisa de mais nada. Clique em Instalar para começar."
!define MUI_FINISHPAGE_TITLE "Pronto!"
!define MUI_FINISHPAGE_TEXT "A S.D.A. está no Menu Iniciar e na área de trabalho."
!define MUI_FINISHPAGE_RUN "$INSTDIR\SDA.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir a S.D.A. agora"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "PortugueseBR"
VIAddVersionKey /LANG=1046 "ProductName" "S.D.A."
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador da S.D.A."
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "ProductVersion" "${VERSAO}"
VIAddVersionKey /LANG=1046 "LegalCopyright" "S.D.A."

!macro LIMPAR un
Function ${un}Limpar ; só o que o instalador colocou
  RMDir /r "$INSTDIR\locales"
  RMDir /r "$INSTDIR\resources"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\icudtl.dat"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\SDA.ico"
  Delete "$INSTDIR\SDA.exe"
FunctionEnd
Function ${un}Aberta
  denovo:
  IfFileExists "$INSTDIR\SDA.exe" 0 livre
  ClearErrors
  FileOpen $0 "$INSTDIR\SDA.exe" a
  IfErrors 0 fecha
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "A S.D.A. está aberta. Feche o programa e tente de novo." /SD IDCANCEL IDRETRY denovo
  Abort
  fecha:
  FileClose $0
  livre:
FunctionEnd
!macroend
!insertmacro LIMPAR ""
!insertmacro LIMPAR "un."

Section
  Call Aberta
  Call Limpar
  SetOutPath "$INSTDIR"
  File /r "${PASTA}\*.*"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  CreateDirectory "${ATALHOS2}"
  CreateShortcut "${ATALHOS}\S.D.A..lnk" "$INSTDIR\SDA.exe" "" "$INSTDIR\SDA.ico"
  CreateShortcut "${ATALHOS2}\S.D.A..lnk" "$INSTDIR\SDA.exe" "" "$INSTDIR\SDA.ico"
  WriteRegStr HKCU "${CHAVE}" "DisplayName" "S.D.A."
  WriteRegStr HKCU "${CHAVE}" "DisplayVersion" "${VERSAO}"
  WriteRegStr HKCU "${CHAVE}" "DisplayIcon" "$INSTDIR\SDA.ico"
  WriteRegStr HKCU "${CHAVE}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegStr HKCU "${CHAVE}" "QuietUninstallString" '"$INSTDIR\Desinstalar.exe" /S'
  WriteRegStr HKCU "${CHAVE}" "InstallLocation" "$INSTDIR"
  WriteRegDWORD HKCU "${CHAVE}" "NoModify" 1
  WriteRegDWORD HKCU "${CHAVE}" "NoRepair" 1
SectionEnd

Section Uninstall
  Call un.Aberta
  Call un.Limpar
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir "$INSTDIR"
  Delete "${ATALHOS}\S.D.A..lnk"
  Delete "${ATALHOS2}\S.D.A..lnk"
  DeleteRegKey HKCU "${CHAVE}"
SectionEnd
