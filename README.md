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

### First-time setup

The server needs a checkout with an `origin` remote, Bash, Git, Node.js 18 or later, npm 9 or later, and `curl`. Configure DNS and HTTPS for the tool subdomain in Nginx. Use the checkout's `dist/site/` as the Nginx document root, or use an existing dedicated document root for the tool site.

From the server checkout, switch to `main`, pull the version that includes the deploy command, and create `.env` if it is missing.

```bash
git switch main
git pull --ff-only origin main
test -f .env || cp .env.example .env
```

Edit `.env` on the server and replace the example hostname with the site's HTTPS origin. Keep this file on the server. Git ignores it.

```dotenv
DEPLOY_URL=https://tools.example.com
```

When Nginx serves a separate document root, also set `DEPLOY_COPY_TO` to its absolute path and install `rsync` on the server. The deployment sync replaces the contents of that directory, including deleting files absent from the build, so use a directory dedicated to this site.

### Publish and update

Push your changes to `main`, then run this command from the server checkout for both the first release and subsequent updates.

```bash
npm run deploy
```

The command pulls the latest `main`, installs dependencies with `npm ci`, and builds `dist/site/`. If `DEPLOY_COPY_TO` is set, it syncs the build to that directory. It then compares the homepage and each tool page served over HTTPS with the corresponding built HTML. A successful run ends with `Deploy complete.`

For routine content updates, Nginx serves the new files with its existing configuration. After changing the Nginx configuration on a systemd server, you can test and reload it during deployment.

```bash
npm run deploy -- --reload-nginx
```

To override the copy destination for one deployment, pass `--copy-to`.

```bash
npm run deploy -- --copy-to /path/to/dedicated/tool-site-root
```

### Troubleshooting

- If `DEPLOY_URL` is missing, check that `.env` is in the server checkout root and contains the site's HTTPS origin.
- If the checkout has local tracked edits, inspect them with `git status` before retrying the deployment.
- If an online page fails verification, the files have already been published. Check that Nginx is serving the intended directory and that any reverse proxy cache is serving fresh HTML, then rerun `npm run deploy`.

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

The deploy script updates Git, installs dependencies, builds `dist/site`, and preserves the `dist/site` directory itself so Docker bind mounts stay valid.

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
