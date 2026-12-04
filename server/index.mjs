import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const execFileAsync = promisify(execFile);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const APP_URI = "ui://quota-monitor/app.html";

function resolveAppHtmlPath() {
  if (process.env.QUOTA_MONITOR_HTML) {
    return process.env.QUOTA_MONITOR_HTML;
  }
  const sibling = path.join(__dirname, "app.html");
  if (existsSync(sibling)) {
    return sibling;
  }
  return path.resolve(__dirname, "..", "dist", "app.html");
}

function resolveAgyBinary() {
  if (process.env.AGY_BIN && existsSync(process.env.AGY_BIN)) {
    return process.env.AGY_BIN;
  }

  const home = os.homedir();

  if (process.platform === "win32") {
    const candidates = [
      process.env.LOCALAPPDATA
        ? path.join(process.env.LOCALAPPDATA, "agy", "bin", "agy.exe")
        : "",
      path.join(home, "AppData", "Local", "agy", "bin", "agy.exe"),
    ].filter(Boolean);

    for (const candidate of candidates) {
      if (existsSync(candidate)) {
        return candidate;
      }
    }
    return "agy.exe";
  }

  const unixCandidates = [
    path.join(home, ".local", "bin", "agy"),
    path.join(home, ".agy", "bin", "agy"),
    "/opt/homebrew/bin/agy",
    "/usr/local/bin/agy",
  ];

  for (const candidate of unixCandidates) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return "agy";
}

function classifyWindow(label) {
  const lower = label.toLowerCase();
  if (
    lower.includes("five") ||
    lower.includes("5h") ||
    lower.includes("5 hour")
  ) {
    return "5h";
  }
  if (lower.includes("week")) {
    return "weekly";
  }
  return "other";
}

function parseUsageOutput(rawOutput) {
  const groupsMap = new Map();
  const lines = rawOutput
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    const parts = line.split("\t").map((p) => p.trim());
    if (parts.length < 3) continue;

    const [groupName, limitLabel, pctRaw, resetRaw = ""] = parts;
    const pctMatch = pctRaw.match(/(\d+(?:\.\d+)?)/);
    if (!pctMatch) continue;

    const remainingPct = Math.max(0, Math.min(100, Number(pctMatch[1])));
    let resetAt = null;
    if (resetRaw) {
      const parsed = Date.parse(resetRaw);
      if (!Number.isNaN(parsed) && parsed > Date.UTC(1975, 0, 1)) {
        resetAt = new Date(parsed).toISOString();
      }
    }

    const windowType = classifyWindow(limitLabel);
    if (!groupsMap.has(groupName)) {
      groupsMap.set(groupName, { name: groupName, limits: [] });
    }
    groupsMap.get(groupName).limits.push({
      label: limitLabel,
      windowType,
      remainingPct,
      resetAt,
    });
  }

  const order = { "5h": 0, weekly: 1, other: 2 };
  return Array.from(groupsMap.values()).map((group) => ({
    ...group,
    limits: group.limits.sort(
      (a, b) => (order[a.windowType] ?? 9) - (order[b.windowType] ?? 9),
    ),
  }));
}

let inFlightFetch = null;

async function fetchQuota() {
  if (inFlightFetch) return inFlightFetch;

  inFlightFetch = (async () => {
    const binary = resolveAgyBinary();
    try {
      const { stdout } = await execFileAsync(binary, ["-p", "/usage"], {
        timeout: 25_000,
        windowsHide: true,
        encoding: "utf8",
      });

      const groups = parseUsageOutput(stdout);
      if (groups.length === 0) {
        return {
          ok: false,
          fetchedAt: new Date().toISOString(),
          groups: [],
          error: 'No quota data returned by `agy -p "/usage"`.',
        };
      }

      return {
        ok: true,
        fetchedAt: new Date().toISOString(),
        groups,
        error: null,
      };
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Unknown error running agy CLI";
      return {
        ok: false,
        fetchedAt: new Date().toISOString(),
        groups: [],
        error: message,
      };
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}

function formatTextSummary(data) {
  if (!data.ok) {
    return `Unable to read quota: ${data.error}`;
  }
  const lines = [];
  for (const group of data.groups) {
    const items = group.limits
      .map((l) => {
        const tag =
          l.windowType === "5h"
            ? "5h"
            : l.windowType === "weekly"
              ? "Weekly"
              : l.label;
        return `${tag}: ${l.remainingPct}%`;
      })
      .join(" | ");
    lines.push(`${group.name}: ${items}`);
  }
  return lines.join("\n");
}

const server = new McpServer({
  name: "quota-monitor",
  version: "1.1.0",
});

server.registerResource(
  "quota-monitor-ui",
  APP_URI,
  {
    title: "Quota Monitor",
    description: "Compact real-time quota monitor panel for Google Antigravity",
    mimeType: "text/html;profile=mcp-app",
    _meta: {
      ui: {
        prefersBorder: false,
      },
    },
  },
  async () => {
    const html = readFileSync(resolveAppHtmlPath(), "utf8");
    return {
      contents: [
        {
          uri: APP_URI,
          mimeType: "text/html;profile=mcp-app",
          text: html,
          _meta: {
            ui: {
              prefersBorder: false,
            },
          },
        },
      ],
    };
  },
);

server.registerTool(
  "open_quota",
  {
    title: "Quota",
    description:
      "Opens the compact usage quota panel (5-hour and weekly limits) in the Antigravity side pane without consuming tokens.",
    _meta: {
      ui: {
        resourceUri: APP_URI,
      },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Quota" },
          { type: "global", title: "Quota" },
        ],
      },
    },
  },
  async () => {
    const data = await fetchQuota();
    return {
      content: [{ type: "text", text: formatTextSummary(data) }],
      structuredContent: data,
    };
  },
);

server.registerTool(
  "refresh_quota",
  {
    title: "Refresh quota",
    description: "Fetches the latest quota usage via `agy -p \"/usage\"` without consuming tokens.",
    _meta: {
      ui: {
        visibility: ["app"],
      },
    },
  },
  async () => {
    const data = await fetchQuota();
    return {
      content: [{ type: "text", text: formatTextSummary(data) }],
      structuredContent: data,
    };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
