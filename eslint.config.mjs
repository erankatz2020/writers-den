// Lints main.js with Obsidian's own rules (eslint-plugin-obsidianmd), which Obsidian
// offers for checking a plugin before its automated review. Run: npm install, then npm run lint.
// src/plugin.js is hand-written and linted as CommonJS; npm run build bundles it into main.js
// with esbuild (that output is not linted again).
import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";

export default defineConfig([
  globalIgnores(["node_modules", "eslint.config.mjs", "main.js"]),
  ...obsidianmd.configs.recommended,
  {
    files: ["src/plugin.js", "packages/core/src/**/*.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { projectService: { allowDefaultProject: ["src/plugin.js", "packages/core/src/logic/*.js"] } },
    },
    rules: {
      // Obsidian loads main.js inside a function, so top-level declarations are not globals.
      "no-implicit-globals": "off",
      // 'Plugin' is both Obsidian's class and a browser built-in name.
      "no-redeclare": ["error", { builtinGlobals: false }],
      // obsidian and @codemirror/* are supplied by Obsidian at runtime, not installed.
      "import/no-extraneous-dependencies": "off",
    },
  },
  {
    // The core never talks to a host directly: no obsidian, electron, or Node file access.
    files: ["packages/core/src/**/*.js"],
    rules: {
      "no-restricted-modules": ["error", "obsidian", "electron", "fs", "node:fs", "path", "node:path", "fs/promises", "node:fs/promises"],
      "no-restricted-imports": ["error", "obsidian", "electron", "fs", "node:fs", "path", "node:path"],
    },
  },
])
