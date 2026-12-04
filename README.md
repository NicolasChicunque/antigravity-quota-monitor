# Antigravity Quota Monitor

A lightweight, native **MCP App** plugin for **Google Antigravity** that keeps your remaining **5-hour and weekly usage quotas** always visible in the right side pane (or full-page from the left sidebar) — without consuming tokens or opening any external app.

## Features

- **Always visible inside Antigravity:** Dock it in the right side pane (`Overview → Plugins → Quota` or `+ → Quota`) and resize it as narrow as you like.
- **Zero quota consumption:** Queries the official `agy -p "/usage"` CLI command in the background (no agent turns, no tokens spent, no chat history created).
- **Live countdowns & auto-refresh:** Tracks 5-hour and weekly limits for Gemini and Claude/GPT pools with color-coded rings (green / amber / red at ≤20%), live reset countdowns, and configurable auto-refresh (`1m`, `2m`, `5m`, or `Manual`).
- **Native light & dark theme:** Inherits Antigravity's theme and CSS variables automatically.
- **Automatic EN / ES interface:** Adapts automatically to Antigravity / OS locale (English by default, Spanish when locale starts with `es`).
- **Zero-dependency runtime:** Prebuilt `dist/server.mjs` and `dist/app.html` are included — no `npm install` needed to run.

## Requirements

- [Google Antigravity](https://antigravity.google/) (App) with the `agy` CLI installed and signed in.
- **Node.js 20+** available on `PATH`.

> **Note:** This panel displays your account **Usage** quotas (5-hour and weekly pools + reset timers). Per-conversation **Context Window** usage remains in Antigravity's built-in message box indicator (`Settings → Appearance / Advanced Settings`).

---

## Option 1: Quick Install (Plug & Play, no `npm install`)

Because `dist/` is prebuilt and self-contained, you only need to place the plugin inside Antigravity's global plugins folder:

### From GitHub (clone)

**Windows (PowerShell):**
```powershell
git clone https://github.com/NicolasChicunque/antigravity-quota-monitor.git "$env:USERPROFILE\.gemini\config\plugins\quota-monitor"
```

**macOS / Linux:**
```bash
git clone https://github.com/NicolasChicunque/antigravity-quota-monitor.git ~/.gemini/config/plugins/quota-monitor
```

### From a Release `.zip`

1. Download `quota-monitor-vX.Y.Z.zip` from **Releases**.
2. Extract its contents into:
   - **Windows:** `%USERPROFILE%\.gemini\config\plugins\quota-monitor\`
   - **macOS / Linux:** `~/.gemini/config/plugins/quota-monitor/`
3. Make sure `plugin.json` sits directly inside that `quota-monitor` folder.

### Opening the panel

1. In Antigravity, open **Overview → Plugins → Quota** or click **`+` → Quota** in the right side pane (or open **Quota** from the left sidebar).
2. *(Optional)* Verify the manifest anytime with:
   ```bash
   agy plugin validate ~/.gemini/config/plugins/quota-monitor
   ```

---

## Option 2: Build from Source (Developers)

If you want to inspect, modify, or rebuild the bundles yourself:

```bash
git clone https://github.com/NicolasChicunque/antigravity-quota-monitor.git
cd antigravity-quota-monitor
npm install
npm run build
```

Helpful scripts:

- `npm run build` — compiles `ui/app.ts` + `ui/template.html` into `dist/app.html`, and bundles `server/index.mjs` into `dist/server.mjs`.
- `npm run install-local` — copies only the clean runtime files (`plugin.json`, `mcp_config.json`, `assets/`, `dist/`) to `~/.gemini/config/plugins/quota-monitor/`.
- `npm run package` — creates a clean, ready-to-upload `.zip` under `release/` for GitHub Releases.

## Project Structure

```text
antigravity-quota-monitor/
├── plugin.json          # Antigravity plugin manifest
├── mcp_config.json      # MCP server registration (runs dist/server.mjs)
├── assets/logo.svg      # Plugin icon
├── server/index.mjs     # MCP server source (runs `agy -p "/usage"`)
├── ui/
│   ├── template.html    # Responsive container-query HTML/CSS shell
│   └── app.ts           # MCP App client (@modelcontextprotocol/ext-apps)
├── dist/                # Prebuilt self-contained runtime (zero npm install)
│   ├── server.mjs
│   └── app.html
├── build.mjs            # Dual esbuild bundler (UI + server)
└── scripts/
    ├── sync-local.mjs   # Sync runtime files to local Antigravity plugins dir
    └── package.mjs      # Build clean release .zip
```

## Troubleshooting

- **`agy` binary not found:** Set the `AGY_BIN` environment variable in `mcp_config.json` to the full path of your `agy` / `agy.exe` executable.
- **Panel not showing in `+` / `Plugins` immediately:** Reload or restart Antigravity once after installing.

## License

[MIT](LICENSE)
