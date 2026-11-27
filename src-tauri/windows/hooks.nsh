; Переход со старого названия «Helper» (1.0–1.1) на «Majestic Helper» (1.2+).
; Установщик Tauri ставит программу в папку и раздел реестра по названию продукта, поэтому без этого
; хука новая версия встала бы рядом со старой. Здесь старая копия тихо удаляется.
; Данные (настройки, журнал, кэш базы) лежат по идентификатору com.majestic.helper — их не трогаем:
; при тихом удалении галочка «удалить данные» не стоит.

Var OldHelperMigrated
Var OldHelperDesktop

!macro NSIS_HOOK_PREINSTALL
  StrCpy $OldHelperMigrated 0
  StrCpy $OldHelperDesktop 0
  ReadRegStr $R7 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\Helper" "MainBinaryName"
  ReadRegStr $R8 HKCU "Software\majestic\Helper" ""
  ; только наша программа: тот же exe и та же «фирма» в реестре
  ${If} $R7 == "majestic-helper.exe"
  ${AndIf} $R8 != ""
  ${AndIf} ${FileExists} "$R8\uninstall.exe"
    ${If} ${FileExists} "$DESKTOP\Helper.lnk"
      StrCpy $OldHelperDesktop 1
    ${EndIf}
    ExecWait '"$R8\uninstall.exe" /S _?=$R8'
    Delete "$R8\uninstall.exe"
    RMDir "$R8"
    DeleteRegKey HKCU "Software\majestic\Helper"
    StrCpy $OldHelperMigrated 1
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; при автообновлении установщик ярлыки не создаёт — а старые удалились вместе с «Helper»
  ${If} $OldHelperMigrated = 1
    ${IfNot} ${FileExists} "$SMPROGRAMS\${PRODUCTNAME}.lnk"
      CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    ${EndIf}
    ${If} $OldHelperDesktop = 1
    ${AndIfNot} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
      CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
    ${EndIf}
  ${EndIf}
!macroend
