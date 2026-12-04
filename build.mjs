import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, "dist");
mkdirSync(distDir, { recursive: true });

// 1. Bundle browser UI into a single self-contained HTML file.
const uiResult = await esbuild.build({
  entryPoints: [path.join(__dirname, "ui", "app.ts")],
  bundle: true,
  minify: true,
  format: "esm",
  target: ["chrome123", "es2022"],
  write: false,
  platform: "browser",
});

const jsCode = uiResult.outputFiles[0].text.replaceAll("</script>", "<\\/script>");
const templatePath = path.join(__dirname, "ui", "template.html");
const template = readFileSync(templatePath, "utf8");
const marker = "<script>/*__APP_BUNDLE__*/</script>";
if (!template.includes(marker)) {
  throw new Error("Template bundle marker not found");
}

const finalHtml = template.replace(
  marker,
  () => `<script type="module">${jsCode}</script>`,
);
const htmlOut = path.join(distDir, "app.html");
writeFileSync(htmlOut, finalHtml, "utf8");

// 2. Bundle Node MCP server into a zero-dependency dist/server.mjs.
const serverOut = path.join(distDir, "server.mjs");
await esbuild.build({
  entryPoints: [path.join(__dirname, "server", "index.mjs")],
  bundle: true,
  minify: false,
  format: "esm",
  platform: "node",
  target: ["node20"],
  outfile: serverOut,
  banner: {
    js: 'import { createRequire as __qmCreateRequire } from "node:module"; const require = __qmCreateRequire(import.meta.url);',
  },
});

const serverSizeKb = (readFileSync(serverOut).length / 1024).toFixed(1);
console.log(`Built ${htmlOut} (${(finalHtml.length / 1024).toFixed(1)} KB)`);
console.log(`Built ${serverOut} (${serverSizeKb} KB)`);
