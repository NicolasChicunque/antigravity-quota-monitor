import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const manifest = JSON.parse(readFileSync(path.join(root, "plugin.json"), "utf8"));
const version = manifest.version || "1.0.0";

const releaseDir = path.join(root, "release");
const stageDir = path.join(releaseDir, "stage");
const zipPath = path.join(releaseDir, `quota-monitor-v${version}.zip`);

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

rmSync(stageDir, { recursive: true, force: true });
rmSync(zipPath, { force: true });
mkdirSync(stageDir, { recursive: true });

for (const entry of runtimeEntries) {
  cpSync(path.join(root, entry), path.join(stageDir, entry), { recursive: true });
}

if (process.platform === "win32") {
  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-Command",
      `Compress-Archive -Path '${stageDir}\\*' -DestinationPath '${zipPath}' -Force`,
    ],
    { stdio: "inherit" },
  );
} else {
  execFileSync("zip", ["-r", zipPath, "."], {
    cwd: stageDir,
    stdio: "inherit",
  });
}

rmSync(stageDir, { recursive: true, force: true });
console.log(`Created release archive: ${zipPath}`);
