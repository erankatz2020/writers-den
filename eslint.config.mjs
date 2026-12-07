// Lints main.js with Obsidian's own rules (eslint-plugin-obsidianmd), which Obsidian
// offers for checking a plugin before its automated review. Run: npm install, then npm run lint.
// main.js is hand-written (no build step), so it is the source and is linted as CommonJS.
import { defineConfig, globalIgnores } from "eslint/config";
import obsidianmd from "eslint-plugin-obsidianmd";
import globals from "globals";

export default defineConfig([
  globalIgnores(["node_modules", "eslint.config.mjs"]),
  ...obsidianmd.configs.recommended,
  {
    files: ["main.js"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { ...globals.browser, ...globals.node },
      parserOptions: { projectService: { allowDefaultProject: ["main.js"] } },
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
]);
