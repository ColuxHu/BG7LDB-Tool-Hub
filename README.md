# BG7LDB Tools

BG7LDB web tools monorepo. This repository keeps every independently deployable web app under `apps/` and leaves the root for workspace configuration, documentation, and repository-level maintenance.

## Apps

| App | Package | Path | Type |
| --- | --- | --- | --- |
| Tool Hub | `@bg7ldb/tool-hub` | `apps/tool-hub` | Static web app |
| Luggage Tag | `@bg7ldb/luggage-tag` | `apps/luggage-tag` | Static web app |
| Table Tennis Doubles | `@bg7ldb/table-tennis-doubles` | `apps/table-tennis-doubles` | Static PWA |
| Chinese Telecode | `@bg7ldb/chinese-telecode` | `apps/chinese-telecode` | Vite app |

Chinese Telecode supports automatic character construction for characters missing from the codebook. It can encode and decode domestic and international construction notes, copy complete telegrams, and include notes in PNG exports. [Chinese Telecode usage](apps/chinese-telecode/README.md#作字)

## Repository Layout

```text
.
|-- apps/                  # Independently runnable web apps
|   |-- tool-hub/
|   |-- luggage-tag/
|   |-- table-tennis-doubles/
|   `-- chinese-telecode/
|-- docs/                  # Repository-level documentation
|-- package.json           # npm workspace entry
|-- .gitignore
`-- README.md
```

## Local Development

Install dependencies once from the repository root:

```bash
npm install
```

Run the full local site:

```bash
npm run dev
```

Open:

```text
http://127.0.0.1:5173/
```

This site-level dev server supports navigation between apps and injects the optional private footer from `.env`.

Any folder under `apps/` that contains an `index.html` is mapped automatically. For example, `apps/morse-code/index.html` is available at:

```text
http://127.0.0.1:5173/morse-code/
```

Run a single app when you only need that workspace:

```bash
npm run dev:hub
npm run dev:luggage
npm run dev:table-tennis
npm run dev:telecode
```

Build all apps that expose a build script:

```bash
npm run build
```

The build output for each app is written to its own `apps/<app>/dist/` directory.

Build a deployable site tree:

```bash
npm run build:site
```

The deployable output is written to `dist/site/`. The `tool-hub` app becomes the site root, and every other app is copied to `dist/site/<app-folder>/`.

## Server Deployment

### One-time setup or migration (Linux / Nginx)

The deployment host needs GNU coreutils, Bash, Git, `flock` (util-linux), `curl`, Node.js 18+ and npm 9+. From the server checkout, pull the version with managed releases first:

```bash
git switch main
git pull --ff-only origin main
test -f .env || cp .env.example .env
```

Set `DEPLOY_URL` in the server's ignored `.env` to the actual HTTPS base URL (including a mount path if applicable). `DEPLOY_COPY_TO` is no longer used; remove it to avoid confusion. The script does not modify or delete the old web root.

1. Run `npm run deploy -- --prepare`. This builds and validates the first managed release without changing the old web root or contacting the live site for verification.
2. Change only this site's Nginx document root to the prepared path printed by the command, for example `/opt/BG7LDB-Tool-Hub/dist/deploy/current`. Use the `current` path, not the resolved release directory. Keep the same URL routing and HTTPS settings. Nginx must be able to traverse the release directories and follow their symlinks; turn off `open_file_cache` for this site if it is inherited from a parent configuration.
3. Run `sudo nginx -t && sudo systemctl reload nginx`, then `npm run deploy -- --check`. If the site does not match, restore the old Nginx root and reload. Keep the old files until the new root is verified. Afterward you may archive or remove an old dedicated copy once you confirm no site or container uses it; this is not done automatically.

### Daily publish and rollback

```bash
npm run deploy
npm run deploy -- --rollback
```

A normal deploy pulls the selected branch, runs `npm ci`, builds to a fresh directory, and checks every app's HTML and referenced scripts/stylesheets. It then switches one symlink atomically, verifies the live homepage and tool pages against the new build, and restores the previous live target if verification fails. Nginx does not need a reload for normal releases. If using a cache or CDN, ensure verification requests can reach fresh HTML.

Only the current and previous managed static releases are kept after success. Build-time disk use temporarily includes the candidate. After the first successful managed update, `--rollback` can switch to the previous managed version without Git or a rebuild; a failed rollback verification leaves the prior live version selected. The one-time migration fallback is instead to restore the old Nginx root.

The regular `npm run build:site` build still writes to `dist/site`, including for Docker bind mounts. The managed deploy command is for Nginx using the `current` path above.

## Maintenance Workflow

### Update an Existing App

1. Edit files in the app directory:

```text
apps/<app-folder>/
```

For example:

```text
apps/chinese-telecode/
```

2. Preview the full local site:

```bash
npm run dev
```

3. Open the app path:

```text
http://127.0.0.1:5173/<app-folder>/
```

For the tool hub itself, open:

```text
http://127.0.0.1:5173/
```

4. Build the deployable site:

```bash
npm run build:site
```

5. Commit and push:

```bash
git status
git add .
git commit -m "fix: update <app-name>"
git push
```

6. Deploy on the server:

```bash
cd /opt/BG7LDB-Tool-Hub
npm run deploy
```

If dependencies are already installed and the lockfile is unchanged, `npm run deploy -- --skip-install` skips `npm ci`.

### Add a New App

1. Create a new folder under `apps/`:

```text
apps/<new-app>/
```

2. Add at least an `index.html` file:

```text
apps/<new-app>/index.html
```

3. Add optional assets next to it:

```text
apps/<new-app>/styles.css
apps/<new-app>/script.js
```

4. Add `package.json` for a simple static app:

```json
{
  "name": "@bg7ldb/<new-app>",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --host 127.0.0.1 --port 5176",
    "build": "node ../../scripts/copy-static-app.mjs . index.html styles.css script.js",
    "preview": "vite preview --host 127.0.0.1 --port 4176"
  }
}
```

If the app has more static files or folders, append them to the `build` command.

5. Add a card to the tool hub:

```text
apps/tool-hub/index.html
```

Example:

```html
<a href="/morse-code/" class="tool-card">
  <h3>摩斯电码转换</h3>
  <p>支持文本与摩斯电码互转。</p>
  <span class="status online">ONLINE</span>
</a>
```

6. Preview locally:

```bash
npm run dev
```

The new app is mapped automatically:

```text
http://127.0.0.1:5173/<new-app>/
```

7. Build, commit, push, and deploy:

```bash
npm run build:site
git add .
git commit -m "feat: add <new-app>"
git push
```

On the server:

```bash
cd /opt/BG7LDB-Tool-Hub
npm run deploy
```

On a server configured for managed Nginx releases, deployment builds separately from `dist/site` and verifies the new release before retaining it.

## Private Site Footer

Footer HTML is injected from environment variables at dev/build time. The repository only tracks [.env.example](.env.example); real `.env` files stay local and are ignored by Git.

Recommended setup: keep `SITE_FOOTER_HTML` in `.env` and use the built-in footer CSS block so links follow the shared hover behavior.

The value may be one line:

```env
SITE_FOOTER_HTML='<footer class="site-footer"><style>
    .site-footer a {
      text-decoration: none !important;
    }
    .site-footer a:hover,
    .site-footer a:focus,
    .site-footer a:active {
      text-decoration: underline !important; 
    }
  </style>...</footer>'
```

Quoted multi-line HTML is also supported by the repository build scripts.

## Open Source Notes

- Generated outputs such as `dist/`, local logs, and dependency folders are ignored at the repository root.
- App-specific documentation stays close to the app under `apps/<app>/README.md` or `apps/<app>/docs/`.
- Add a root `LICENSE` before publishing this repository publicly so downstream users know how the code may be reused.
