// Opens the installed desktop app the way a writer would: a library with one book, its chapter, some typing, and
// then looks whether the typing is in the file. Used by .github/workflows/release-desktop.yml on Windows.
//   node scripts/try-installed-app.js <the app's program> <folder for the pictures> [more arguments for the app]
// It needs playwright-core, which is not one of the repo's dependencies (the workflow puts it on NODE_PATH).
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { _electron } = require("playwright-core");

const [exe, pictures, ...more] = process.argv.slice(2);
const TYPED = "Typed by the test. ";

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wd-try-"));
  const library = path.join(dir, "Books"), user = path.join(dir, "user"), chapter = path.join(library, "Heist", "Chapters", "01 The key.md");
  fs.mkdirSync(path.dirname(chapter), { recursive: true });
  fs.mkdirSync(user);
  fs.mkdirSync(pictures, { recursive: true });
  fs.writeFileSync(path.join(library, "Heist", "_project.md"), "---\ntype: project\n---\n");
  fs.writeFileSync(chapter, "The key was under the third stone.\n");
  fs.writeFileSync(path.join(user, "library.json"), JSON.stringify({ folder: library }));

  const app = await _electron.launch({ executablePath: exe, args: ["--user-data-dir=" + user, ...more], timeout: 60000 });
  try {
    const page = await app.firstWindow();
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.getByRole("button", { name: "Pick up here" }).click({ timeout: 30000 });
    await page.locator(".cm-content").waitFor({ timeout: 15000 });
    await page.screenshot({ path: path.join(pictures, "chapter.png") });
    await page.locator(".cm-content").click();
    await page.keyboard.type(TYPED);
    for (let i = 0; i < 40 && !fs.readFileSync(chapter, "utf8").includes(TYPED.trim()); i++) await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(pictures, "typed.png") });
    const saved = fs.readFileSync(chapter, "utf8");
    if (!saved.includes(TYPED.trim()) || !saved.includes("third stone")) throw new Error("The typing was not saved as it should be: " + JSON.stringify(saved));
    if (errors.length) throw new Error("Errors in the window: " + errors.join("; "));
    console.log("Version " + (await app.evaluate(({ app: a }) => a.getVersion())) + " opened a book, and saved what was typed.");
  } finally { await app.close(); }
})().catch((e) => { console.error(e); process.exit(1); });
