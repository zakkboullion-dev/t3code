#!/usr/bin/env node
// Usage: rebrand.mjs source --from A --to B, then `vp run i18n:generate` and `vp fmt` in each
// CATALOG_DIRS app, then rebrand.mjs catalogs --from A --to B. Catalog keys hash the English
// text, so `source` snapshots the catalogs and `catalogs` moves each translation to its new key.
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const ROOT = NodePath.resolve(import.meta.dirname, "..");
// Surfaces this pass covers. Mobile, marketing and docs still carry the upstream name.
const SOURCE_DIRS = ["apps/web", "apps/desktop", "apps/server", "packages"];
// The lint rule that flags untranslated copy keeps its own list of product names
// (oxlint-plugin-t3code/rules/no-untranslated-copy.ts). Add a new name there by hand.
const CATALOG_DIRS = ["apps/web/src/i18n/translations", "apps/desktop/src/i18n/translations"];
const EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".json", ".html", ".webmanifest"]);
const SKIP_DIRS = new Set(["node_modules", "dist", "dist-electron", ".vite-plus", "translations"]);
const SNAPSHOT = NodePath.join(ROOT, ".rebrand-catalog-snapshot.json");

function arg(name) {
  const index = process.argv.indexOf(`--${name}`);
  const value = index === -1 ? undefined : process.argv[index + 1];
  if (!value) throw new Error(`Missing --${name}`);
  return value;
}

function* walk(dir) {
  for (const entry of NodeFS.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walk(NodePath.join(dir, entry.name));
    } else if (EXTENSIONS.has(NodePath.extname(entry.name))) {
      yield NodePath.join(dir, entry.name);
    }
  }
}

function readCatalogs() {
  const out = {};
  for (const dir of CATALOG_DIRS) {
    const abs = NodePath.join(ROOT, dir);
    if (!NodeFS.existsSync(abs)) continue;
    out[dir] = {};
    for (const file of NodeFS.readdirSync(abs).filter((name) => name.endsWith(".json"))) {
      out[dir][file] = JSON.parse(NodeFS.readFileSync(NodePath.join(abs, file), "utf8"));
    }
  }
  return out;
}

function renameSource(from, to) {
  NodeFS.writeFileSync(SNAPSHOT, JSON.stringify(readCatalogs()));
  let files = 0;
  let hits = 0;
  for (const dir of SOURCE_DIRS) {
    for (const file of walk(NodePath.join(ROOT, dir))) {
      const text = NodeFS.readFileSync(file, "utf8");
      if (!text.includes(from)) continue;
      hits += text.split(from).length - 1;
      files += 1;
      NodeFS.writeFileSync(file, text.replaceAll(from, to));
    }
  }
  console.log(`source: ${hits} replacements in ${files} files`);
}

function migrateCatalogs(from, to) {
  const before = JSON.parse(NodeFS.readFileSync(SNAPSHOT, "utf8"));
  const after = readCatalogs();
  const rename = (value) => JSON.parse(JSON.stringify(value).replaceAll(from, to));
  for (const dir of Object.keys(after)) {
    const oldEnglish = before[dir]?.["en.json"];
    const newEnglish = after[dir]["en.json"];
    if (!oldEnglish || !newEnglish) continue;
    const newKeyByText = new Map(
      Object.entries(newEnglish).map(([key, value]) => [JSON.stringify(value), key]),
    );
    const keyMap = new Map();
    let unmatched = 0;
    for (const [oldKey, value] of Object.entries(oldEnglish)) {
      if (!JSON.stringify(value).includes(from)) continue;
      const newKey = newKeyByText.get(JSON.stringify(rename(value)));
      if (newKey) keyMap.set(oldKey, newKey);
      else unmatched += 1;
    }
    let carried = 0;
    for (const [file, catalog] of Object.entries(after[dir])) {
      if (file === "en.json") continue;
      const old = before[dir][file] ?? {};
      for (const [oldKey, newKey] of keyMap) {
        if (!(oldKey in old) || !(newKey in catalog)) continue;
        catalog[newKey] = rename(old[oldKey]);
        carried += 1;
      }
      NodeFS.writeFileSync(NodePath.join(ROOT, dir, file), `${JSON.stringify(catalog, null, 2)}\n`);
    }
    console.log(
      `${dir}: ${keyMap.size} keys moved, ${carried} translations carried, ${unmatched} unmatched`,
    );
  }
  NodeFS.rmSync(SNAPSHOT);
}

const command = process.argv[2];
const from = arg("from");
const to = arg("to");
if (command === "source") renameSource(from, to);
else if (command === "catalogs") migrateCatalogs(from, to);
else throw new Error("Usage: rebrand.mjs <source|catalogs> --from <name> --to <name>");
