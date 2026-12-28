# NeoPlanner's setup window (`apps/setup`)

What people see when they install or update NeoPlanner: a black board with the logo on it. While it
installs, the logo lights up dot by dot; when it's done, it turns white.

```sh
pnpm build:setup    # → apps/setup/dist/NeoPlanner-<version>-setup.exe
```

**It's only the window.** The ordinary Tauri installer (NSIS) goes inside and does the work,
silently (`/S`, plus `/UPDATE` over an installed copy, which leaves the shortcuts as they are). So the
folder, the registry, the uninstaller and updates are exactly Tauri's, and the user's data in
`%APPDATA%\com.neo.planner` is never touched. No WebView2 on the PC → the ordinary installer opens
with its own windows and installs it.

- `src/main.rs`: what's installed, running the installer, opening the app. Success = the installer
  ended well **and** the program on disk is the new version (the installer says yes, and lists the new
  version in Windows, even when it wasn't allowed to replace the file).
- `ui/`: plain HTML, CSS and JS, no build step. `board.js` draws the board, `setup.js` has the words
  and the steps: new, update, same version, a newer one installed, error. Colors and type are
  DESIGN.md's; the fonts are copied from the desktop app when building.
- The dots go at their own pace (the installer doesn't report progress), but **the last one only
  lights once it has really finished**.
- It isn't in the pnpm workspace's checks: it has no `package.json`, and `cargo` shares the desktop
  app's `target` folder.

To try it without touching the installed app, make an ordinary installer with another product name
and build with `SETUP_PRODUCT` and `SETUP_PAYLOAD` pointing at it (`build.rs`).

Like the app, it isn't signed: Windows SmartScreen warns the first time.
