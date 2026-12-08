import { readFile, readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";

const [siteArg, siteUrl] = process.argv.slice(2);
const site = resolve(siteArg);
const base = new URL(siteUrl.endsWith("/") ? siteUrl : siteUrl + "/");
const apps = (await readdir("apps", { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);
if (!apps.includes("tool-hub")) throw new Error("Missing tool-hub workspace");

function attr(tag, name) {
  const match = tag.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return match?.[1] ?? match?.[2] ?? match?.[3];
}

for (const app of apps) {
  const route = app === "tool-hub" ? "" : app + "/";
  const html = await readFile(join(site, route, "index.html"), "utf8");
  if (!/<html[\s>]/i.test(html)) throw new Error(`Invalid HTML at /${route}`);
  const page = new URL(route, base);
  for (const tag of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
    const ref = tag[1].toLowerCase() === "script"
      ? attr(tag[0], "src")
      : /^(stylesheet|modulepreload)$/i.test(attr(tag[0], "rel") ?? "") && attr(tag[0], "href");
    if (!ref) continue;
    const url = new URL(ref, page);
    if (url.origin !== base.origin) continue;
    if (!url.pathname.startsWith(base.pathname)) throw new Error(`Asset is outside the site: ${ref}`);
    const asset = decodeURIComponent(url.pathname.slice(base.pathname.length));
    const parts = asset.split("/");
    if (parts.some((part) => part === ".." || part.includes("\\"))) throw new Error(`Invalid asset path: ${ref}`);
    if (!(await stat(join(site, ...parts))).isFile()) throw new Error(`Invalid asset at /${route}: ${ref}`);
  }
}
console.log(`Validated ${apps.length} staged pages and their scripts/stylesheets.`);
