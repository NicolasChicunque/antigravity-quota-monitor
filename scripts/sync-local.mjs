import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const target = path.join(os.homedir(), ".gemini", "config", "plugins", "quota-monitor");

const runtimeEntries = [
  "plugin.json",
  "mcp_config.json",
  "README.md",
  "LICENSE",
  "assets",
  "dist",
];

for (const entry of runtimeEntries) {
  if (!existsSync(path.join(root, entry))) {
    throw new Error(`Missing "${entry}". Run "npm run build" first.`);
  }
}

mkdirSync(target, { recursive: true });

for (const entry of runtimeEntries) {
  cpSync(path.join(root, entry), path.join(target, entry), {
    recursive: true,
    force: true,
  });
}

const keep = new Set(runtimeEntries);
for (const existing of readdirSync(target)) {
  if (!keep.has(existing)) {
    try {
      rmSync(path.join(target, existing), { recursive: true, force: true });
    } catch {
      // Ignore files temporarily held open by a running MCP server on Windows.
    }
  }
}

console.log(`Synced clean runtime plugin to ${target}`);
