// "npm run build" for Writers Den.
//
// The plugin is hand-written, so there is nothing to compile or bundle. The build
// makes the two files Obsidian installs as exact, byte-for-byte copies of the source:
//   src/plugin.js  -> main.js
//   src/plugin.css -> styles.css
// after checking that the JavaScript parses, the CSS braces balance, and
// manifest.json (released as it is in the repo) agrees with versions.json.
// The sources are not named main.js or styles.css, so a build that starts with
// every main.js and styles.css removed still works.
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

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

// src/plugin.css: braces must balance (comments and strings ignored).
const css = readBytes("src/plugin.css");
if (css) {
  const stripped = css.toString("utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "");
  let depth = 0;
  for (const ch of stripped) {
    if (ch === "{") depth++;
    else if (ch === "}" && --depth < 0) break;
  }
  if (depth !== 0) problems.push("src/plugin.css has unbalanced { }");
}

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

fs.writeFileSync(path.join(root, "main.js"), js);
fs.writeFileSync(path.join(root, "styles.css"), css);

console.log("Built main.js and styles.css (exact copies of src/plugin.js and src/plugin.css). Release files:");
for (const name of ["main.js", "manifest.json", "styles.css"]) {
  const bytes = fs.readFileSync(path.join(root, name));
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  console.log(`  ${name}  ${bytes.length} bytes  sha256 ${sha}`);
}
