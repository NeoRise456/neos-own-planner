; What the app tells Windows about its notifications (src/reminders.rs, `register`).
!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    DeleteRegKey HKCU "Software\Classes\AppUserModelId\${BUNDLEID}"
    DeleteRegKey HKCU "Software\Classes\${BUNDLEID}"
  ${EndIf}
!macroend
