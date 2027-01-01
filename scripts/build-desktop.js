// "npm run build:desktop": the desktop app's window into packages/desktop/dist (not stored in the repo).
//   packages/desktop/src/renderer.js -> dist/renderer.js (bundled, with the parts of the core it uses)
//   pdfjs-dist (reads the text of a PDF) -> dist/pdfjs, loaded only when it is needed
//   desktop-vars.css, packages/core/styles/*.css (in file-name order), app.css -> dist/styles.css
"use strict";

const fs = require("fs");
const path = require("path");
const esbuild = require("esbuild");

const root = path.join(__dirname, "..");
const src = path.join(root, "packages", "desktop", "src");
const dist = path.join(root, "packages", "desktop", "dist");
const styleDir = path.join(root, "packages", "core", "styles");

fs.mkdirSync(dist, { recursive: true });
esbuild.buildSync({
  entryPoints: [path.join(src, "renderer.js")],
  outfile: path.join(dist, "renderer.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  external: ["./pdfjs/pdf.min.mjs"],
  logLevel: "warning",
});
const pdfjs = path.dirname(require.resolve("pdfjs-dist/package.json"));
for (const [from, to] of [["build/pdf.min.mjs", "pdf.min.mjs"], ["build/pdf.worker.min.mjs", "pdf.worker.min.mjs"], ["cmaps", "cmaps"], ["LICENSE", "LICENSE"]]) fs.cpSync(path.join(pdfjs, from), path.join(dist, "pdfjs", to), { recursive: true });
const styles = [
  path.join(src, "desktop-vars.css"),
  ...fs.readdirSync(styleDir).filter((n) => n.endsWith(".css")).sort().map((n) => path.join(styleDir, n)),
  path.join(src, "app.css"),
];
fs.writeFileSync(path.join(dist, "styles.css"), styles.map((f) => fs.readFileSync(f, "utf8")).join(""));
console.log("Built packages/desktop/dist");
