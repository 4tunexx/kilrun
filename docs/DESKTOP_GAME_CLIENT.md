# Kilrun desktop game client (`game-desktop/`)

A Tauri 2 shell (Rust + WebView2) that opens the live Kilrun platform in a fullscreen-capable window tuned for a real-time 3D game. It is separate from **Kilrun Engine** (the editor in `desktop/`); the website no longer treats the game executable as the Engine editor.

- **Window**: 1600×900 start (maximized), minimum 1024×600, GPU flags (D3D11 ANGLE, rasterization, no background throttling, autoplay allowed), devtools off.
- **Behaviour** (`src-tauri/src/lib.rs`): reads the platform origin, remembers fullscreen between launches (settings file), `F11` / `Alt+Enter` toggle fullscreen on the launcher and on the live site, commands `launch_info`, `toggle_fullscreen`, `quit_game`, `open_launcher`.
- **Launcher UI**: `game-desktop/ui/index.html`.
- **Build**: `npm run game:build` (NSIS installer). The platform URL comes from `KILRUN_PLATFORM_URL` or `NEXT_PUBLIC_SITE_URL`; localhost is never baked in. The script adds the origin to `capabilities/default.json` remote URLs for the build and restores the file. Dev: `npm run game:dev`.
- **Not code-signed**: SmartScreen warns on first run until a certificate is wired in.
- Version: `game-desktop/src-tauri/Cargo.toml` (0.1.0); `KILRUN_GAME_VERSION` in `src/lib/engine/version.ts`.
