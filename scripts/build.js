// "npm run build" for Writers Den.
//
// It checks the sources, then bundles them with esbuild into the two files Obsidian installs:
//   src/plugin.js  -> main.js    (one CommonJS file; not minified, so it stays readable for review)
//   src/obsidian-vars.css, then packages/core/styles/*.css (in file-name order) -> styles.css (joined, one after the other)
// obsidian, electron and @codemirror/* are left out of the bundle: Obsidian supplies them at run time,
// and Node's own modules are never bundled. Today src/plugin.js is one file with nothing of its own to
// pull in, so main.js is the same code in esbuild's wrapper; once code moves into packages/core the
// same step bundles it. The checks before it: the JavaScript parses, the CSS braces balance, and
// manifest.json (released as it is in the repo) agrees with versions.json.
// The sources are not named main.js or styles.css, so a build that starts with
// every main.js and styles.css removed still works.
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const problems = [];

function readBytes(name) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) {
    problems.push(`${name} is missing`);
    return null;
  }
  const bytes = fs.readFileSync(file);
  if (!bytes.toString("utf8").trim()) problems.push(`${name} is empty`);
  return bytes;
}

// src/plugin.js: must be valid JavaScript (parsed only, not run).
const js = readBytes("src/plugin.js");
if (js) {
  try {
    new vm.Script(js.toString("utf8"), { filename: "src/plugin.js" });
  } catch (e) {
    problems.push(`src/plugin.js does not parse: ${e.message}`);
  }
}

// The stylesheet: the core's style files, in file-name order, joined into one. Braces must balance in each (comments
// and strings ignored).
const styleDir = path.join(root, "packages", "core", "styles");
const styleFiles = fs.existsSync(styleDir) ? fs.readdirSync(styleDir).filter((n) => n.endsWith(".css")).sort() : [];
if (!styleFiles.length) problems.push("packages/core/styles has no .css files");
// What the host's own names (--wd-*) mean in Obsidian comes first, then the core's files.
const parts = [];
const hostVars = "src/obsidian-vars.css";
for (const name of [null, ...styleFiles]) {
  const bytes = readBytes(name ? path.join("packages", "core", "styles", name) : hostVars);
  if (!bytes) continue;
  const stripped = bytes.toString("utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "");
  let depth = 0;
  for (const ch of stripped) {
    if (ch === "{") depth++;
    else if (ch === "}" && --depth < 0) break;
  }
  if (depth !== 0) problems.push(`${name ? "packages/core/styles/" + name : hostVars} has unbalanced { }`);
  parts.push(bytes);
}
const css = Buffer.concat(parts);

// manifest.json: valid JSON with the fields Obsidian needs, and listed in versions.json.
const manifest = readBytes("manifest.json");
const versions = readBytes("versions.json");
if (manifest && versions) {
  try {
    const m = JSON.parse(manifest.toString("utf8"));
    for (const key of ["id", "name", "version", "minAppVersion", "description", "author"]) {
      if (typeof m[key] !== "string" || !m[key]) problems.push(`manifest.json has no "${key}"`);
    }
    if (m.version && !/^\d+\.\d+\.\d+$/.test(m.version)) {
      problems.push(`manifest.json version "${m.version}" is not x.y.z`);
    }
    const v = JSON.parse(versions.toString("utf8"));
    if (v[m.version] !== m.minAppVersion) {
      problems.push(`versions.json needs "${m.version}": "${m.minAppVersion}"`);
    }
  } catch (e) {
    problems.push(`manifest.json or versions.json is not valid JSON: ${e.message}`);
  }
}

if (problems.length) {
  console.error("Build failed:\n- " + problems.join("\n- "));
  process.exit(1);
}

try {
  esbuild.buildSync({
    entryPoints: [path.join(root, "src", "plugin.js")],
    outfile: path.join(root, "main.js"),
    bundle: true,
    format: "cjs",
    platform: "node",   // Node's built-in modules stay as require() calls
    target: "esnext",   // no syntax is rewritten
    external: ["obsidian", "electron", "@codemirror/*", "@lezer/*"],
    logLevel: "warning",
  });
} catch {
  console.error("Build failed: esbuild could not bundle src/plugin.js");
  process.exit(1);
}
// What Obsidian supplies must not have been bundled in, and the plugin must still be the module's export.
{
  const out = fs.readFileSync(path.join(root, "main.js"), "utf8");
  const bad = [];
  if (!out.includes('require("obsidian")')) bad.push('main.js does not require("obsidian")');
  if (!out.includes('require("@codemirror/view")')) bad.push('main.js does not require("@codemirror/view")');
  if (/^\/\/ node_modules\//m.test(out)) bad.push("a package from node_modules was bundled into main.js");
  if (!/module\.exports\s*=/.test(out)) bad.push("main.js has no module.exports");
  if (bad.length) { console.error("Build failed:\n- " + bad.join("\n- ")); process.exit(1); }
}
fs.writeFileSync(path.join(root, "styles.css"), css);

console.log("Built main.js (bundled by esbuild from src/plugin.js) and styles.css (the core's style files joined). Release files:");
for (const name of ["main.js", "manifest.json", "styles.css"]) {
  const bytes = fs.readFileSync(path.join(root, name));
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  console.log(`  ${name}  ${bytes.length} bytes  sha256 ${sha}`);
}
