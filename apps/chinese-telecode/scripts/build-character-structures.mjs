import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { splitStructure } from "../src/character-construction.js";

const sourceDir = process.argv[2];
if (!sourceDir) throw new Error("Usage: node scripts/build-character-structures.mjs <CHISE-IDS source directory>");

const files = (await readdir(sourceDir)).filter((name) =>
  /^IDS-UCS-(?:Basic|Ext-[A-I](?:-[1-6])?)\.txt$/.test(name)).sort();
if (!files.length) throw new Error("No CHISE-IDS source files found");

const collection = new Map();
for (const file of files) {
  const text = await readFile(join(sourceDir, file), "utf8");
  for (const line of text.split(/\r?\n/)) {
    const [codePoint, char, ...forms] = line.split("\t");
    if (!/^U[+-][A-F0-9]+$/i.test(codePoint) || !/^\p{Unified_Ideograph}$/u.test(char ?? "")) continue;
    for (const form of forms) {
      if (/[&;\s\[\]{}\uFFFD]/u.test(form) || !splitStructure(form)) continue;
      if (!collection.has(char)) collection.set(char, new Set());
      collection.get(char).add(form);
    }
  }
}

const target = new URL("../public/data/character-structures.json", import.meta.url);
const data = Object.fromEntries([...collection].sort(([a], [b]) => a.codePointAt(0) - b.codePointAt(0))
  .map(([char, forms]) => [char, [...forms]]));
await writeFile(target, JSON.stringify(data) + "\n");
console.log(`Wrote structural descriptions for ${collection.size} characters`);
