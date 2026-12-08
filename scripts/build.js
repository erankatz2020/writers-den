// "npm run build" for Writers Den.
//
// The plugin is hand-written, so there is nothing to compile or bundle. The build
// makes main.js, the file Obsidian installs, as an exact copy of src/main.js, after
// checking that it is valid JavaScript. manifest.json and styles.css are released
// as they are in the repo; the build checks them and never changes them.
"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");
const crypto = require("crypto");

const root = path.join(__dirname, "..");
const problems = [];

function read(name) {
  const file = path.join(root, name);
  if (!fs.existsSync(file)) {
    problems.push(`${name} is missing`);
    return null;
  }
  const text = fs.readFileSync(file, "utf8");
  if (!text.trim()) problems.push(`${name} is empty`);
  return text;
}

// src/main.js: must be valid JavaScript (parsed only, not run).
const mainBytes = fs.existsSync(path.join(root, "src/main.js")) ? fs.readFileSync(path.join(root, "src/main.js")) : null;
if (!mainBytes) problems.push("src/main.js is missing");
else {
  try {
    new vm.Script(mainBytes.toString("utf8"), { filename: "src/main.js" });
  } catch (e) {
    problems.push(`src/main.js does not parse: ${e.message}`);
  }
}

// manifest.json: valid JSON with the fields Obsidian needs, and listed in versions.json.
const manifestText = read("manifest.json");
if (manifestText) {
  try {
    const m = JSON.parse(manifestText);
    for (const key of ["id", "name", "version", "minAppVersion", "description", "author"]) {
      if (typeof m[key] !== "string" || !m[key]) problems.push(`manifest.json has no "${key}"`);
    }
    if (m.version && !/^\d+\.\d+\.\d+$/.test(m.version)) {
      problems.push(`manifest.json version "${m.version}" is not x.y.z`);
    }
    const versionsText = read("versions.json");
    if (versionsText) {
      const versions = JSON.parse(versionsText);
      if (versions[m.version] !== m.minAppVersion) {
        problems.push(`versions.json needs "${m.version}": "${m.minAppVersion}"`);
      }
    }
  } catch (e) {
    problems.push(`manifest.json or versions.json is not valid JSON: ${e.message}`);
  }
}

// styles.css: braces must balance (comments and strings ignored).
const css = read("styles.css");
if (css) {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "");
  let depth = 0;
  for (const ch of stripped) {
    if (ch === "{") depth++;
    else if (ch === "}" && --depth < 0) break;
  }
  if (depth !== 0) problems.push("styles.css has unbalanced { }");
}

if (problems.length) {
  console.error("Build failed:\n- " + problems.join("\n- "));
  process.exit(1);
}

// Byte-for-byte copy: the released main.js is exactly src/main.js.
fs.writeFileSync(path.join(root, "main.js"), mainBytes);

console.log("Built main.js (an exact copy of src/main.js). Release files:");
for (const name of ["main.js", "manifest.json", "styles.css"]) {
  const bytes = fs.readFileSync(path.join(root, name));
  const sha = crypto.createHash("sha256").update(bytes).digest("hex");
  console.log(`  ${name}  ${bytes.length} bytes  sha256 ${sha}`);
}
