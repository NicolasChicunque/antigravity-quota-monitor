import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";

interface QuotaLimit {
  label: string;
  windowType: "5h" | "weekly" | "other";
  remainingPct: number;
  resetAt: string | null;
}

interface QuotaGroup {
  name: string;
  limits: QuotaLimit[];
}

interface QuotaPayload {
  ok: boolean;
  fetchedAt: string;
  groups: QuotaGroup[];
  error: string | null;
}

type Lang = "en" | "es";

interface Messages {
  title: string;
  checking: string;
  connecting: string;
  loading: string;
  updating: string;
  cancelled: string;
  refreshTitle: string;
  refreshAria: string;
  autoRefreshTitle: string;
  autoRefreshAria: string;
  manual: string;
  limit5h: string;
  limitWeekly: string;
  available: string;
  resetting: string;
  resetsIn: (countdown: string) => string;
  resetTooltip: (exact: string) => string;
  pctSuffix: string;
  pctAria: (pct: number) => string;
  updatedNow: string;
  secondsAgo: (sec: number) => string;
  minutesAgo: (min: number) => string;
  fetchFailed: string;
  connectFailed: (msg: string) => string;
  unknownError: string;
  retry: string;
}

const I18N: Record<Lang, Messages> = {
  en: {
    title: "Usage Quota",
    checking: "Checking quota…",
    connecting: "Connecting…",
    loading: "Loading…",
    updating: "Updating…",
    cancelled: "Cancelled",
    refreshTitle: "Refresh now",
    refreshAria: "Refresh quota now",
    autoRefreshTitle: "Auto-refresh",
    autoRefreshAria: "Auto-refresh interval",
    manual: "Manual",
    limit5h: "5h limit",
    limitWeekly: "Weekly limit",
    available: "Available",
    resetting: "Resetting…",
    resetsIn: (c) => `in ${c}`,
    resetTooltip: (exact) => `Resets: ${exact}`,
    pctSuffix: " left",
    pctAria: (pct) => `${pct}% remaining`,
    updatedNow: "Updated just now",
    secondsAgo: (s) => `${s}s ago`,
    minutesAgo: (m) => `${m}m ago`,
    fetchFailed: "Unable to fetch quota.",
    connectFailed: (msg) => `Failed to connect to Antigravity: ${msg}`,
    unknownError: "Unknown error",
    retry: "Retry",
  },
  es: {
    title: "Cuota de uso",
    checking: "Consultando cuota…",
    connecting: "Conectando…",
    loading: "Cargando…",
    updating: "Actualizando…",
    cancelled: "Cancelado",
    refreshTitle: "Actualizar ahora",
    refreshAria: "Actualizar cuota ahora",
    autoRefreshTitle: "Auto-actualización",
    autoRefreshAria: "Frecuencia de actualización automática",
    manual: "Manual",
    limit5h: "Límite 5h",
    limitWeekly: "Semanal",
    available: "Disponible",
    resetting: "Reiniciando…",
    resetsIn: (c) => `en ${c}`,
    resetTooltip: (exact) => `Reinicio: ${exact}`,
    pctSuffix: " rest.",
    pctAria: (pct) => `${pct}% restante`,
    updatedNow: "Actualizado ahora",
    secondsAgo: (s) => `Hace ${s}s`,
    minutesAgo: (m) => `Hace ${m}m`,
    fetchFailed: "No se pudo consultar la cuota.",
    connectFailed: (msg) => `Error al conectar con Antigravity: ${msg}`,
    unknownError: "Error desconocido",
    retry: "Reintentar",
  },
};

const panelTitleEl = document.getElementById("panelTitle") as HTMLElement;
const contentEl = document.getElementById("content") as HTMLElement;
const updatedEl = document.getElementById("updatedText") as HTMLElement;
const liveDotEl = document.getElementById("liveDot") as HTMLElement;
const refreshBtn = document.getElementById("refreshBtn") as HTMLButtonElement;
const intervalSelect = document.getElementById(
  "intervalSelect",
) as HTMLSelectElement;

let activeLocale = navigator.language || "en";
let activeTimeZone: string | undefined;
let lang: Lang = resolveLang(activeLocale);
let t: Messages = I18N[lang];

let latestData: QuotaPayload | null = null;
let isFetching = false;
let sawToolInput = false;
let pollTimer: number | null = null;
let autoMs = Number(intervalSelect.value) || 120_000;

const app = new App({ name: "Quota", version: "1.0.0" }, {});

function resolveLang(locale: string | undefined): Lang {
  return locale?.toLowerCase().startsWith("es") ? "es" : "en";
}

function applyLocaleChrome() {
  document.documentElement.lang = lang;
  panelTitleEl.textContent = t.title;
  refreshBtn.title = t.refreshTitle;
  refreshBtn.setAttribute("aria-label", t.refreshAria);
  intervalSelect.title = t.autoRefreshTitle;
  intervalSelect.setAttribute("aria-label", t.autoRefreshAria);
  const manualOption = intervalSelect.querySelector('option[value="0"]');
  if (manualOption) {
    manualOption.textContent = t.manual;
  }
  const initialStatus = document.getElementById("initialStatus");
  if (initialStatus) {
    initialStatus.textContent = t.checking;
  }
}

function applyHostContext(ctx: ReturnType<App["getHostContext"]>) {
  if (!ctx) return;
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme);
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables);
  }
  if (ctx.timeZone) {
    activeTimeZone = ctx.timeZone;
  }
  if (ctx.locale) {
    activeLocale = ctx.locale;
    const nextLang = resolveLang(ctx.locale);
    if (nextLang !== lang) {
      lang = nextLang;
      t = I18N[lang];
      applyLocaleChrome();
      if (latestData) {
        render(latestData);
      }
    }
  }
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatWindowName(limit: QuotaLimit): string {
  if (limit.windowType === "5h") return t.limit5h;
  if (limit.windowType === "weekly") return t.limitWeekly;
  return limit.label;
}

function formatCountdown(iso: string | null): string | null {
  if (!iso) return null;
  const diffMs = Date.parse(iso) - Date.now();
  if (Number.isNaN(diffMs)) return null;
  if (diffMs <= 0) return t.resetting;

  const totalMin = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${Math.max(1, mins)}m`;
}

function formatExactReset(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat(activeLocale, {
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      ...(activeTimeZone ? { timeZone: activeTimeZone } : {}),
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function formatAge(iso: string): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - Date.parse(iso)) / 1000));
  if (diffSec < 10) return t.updatedNow;
  if (diffSec < 60) return t.secondsAgo(diffSec);
  return t.minutesAgo(Math.floor(diffSec / 60));
}

function stateClass(pct: number): string {
  if (pct <= 20) return "state-low";
  if (pct <= 50) return "state-warn";
  return "state-ok";
}

function setLoadingState(loading: boolean) {
  isFetching = loading;
  refreshBtn.disabled = loading;
  refreshBtn.classList.toggle("spinning", loading);
  if (loading) {
    liveDotEl.className = "live-dot loading";
  } else if (latestData && !latestData.ok) {
    liveDotEl.className = "live-dot error";
  } else {
    liveDotEl.className = "live-dot";
  }
}

function render(data: QuotaPayload | null) {
  if (!data) {
    contentEl.innerHTML = `<div class="status-box">${escapeHtml(t.checking)}</div>`;
    return;
  }

  if (!data.ok) {
    liveDotEl.className = "live-dot error";
    updatedEl.textContent = formatAge(data.fetchedAt);
    contentEl.innerHTML = `
      <div class="status-box error">
        <div>${escapeHtml(t.fetchFailed)}</div>
        <div style="opacity:0.85;font-size:11px;word-break:break-word;">${escapeHtml(data.error || t.unknownError)}</div>
        <button class="retry-btn" id="retryBtn" type="button">${escapeHtml(t.retry)}</button>
      </div>
    `;
    document.getElementById("retryBtn")?.addEventListener("click", () => {
      void refreshFromServer();
    });
    return;
  }

  liveDotEl.className = isFetching ? "live-dot loading" : "live-dot";
  updatedEl.textContent = formatAge(data.fetchedAt);

  const radius = 8;
  const circumference = 2 * Math.PI * radius;

  const cardsHtml = data.groups
    .map((group) => {
      const rowsHtml = group.limits
        .map((limit) => {
          const pct = Math.round(limit.remainingPct);
          const dashOffset = circumference * (1 - pct / 100);
          const countdown = formatCountdown(limit.resetAt);
          const exact = formatExactReset(limit.resetAt);
          const tone = stateClass(pct);
          const lowRow = pct <= 20 ? " is-low" : "";
          const titleAttr = exact
            ? ` title="${escapeHtml(t.resetTooltip(exact))}"`
            : "";
          const resetLine = countdown
            ? countdown === t.resetting
              ? countdown
              : t.resetsIn(countdown)
            : t.available;

          return `
            <div class="limit-row ${tone}${lowRow}"${titleAttr}>
              <div class="limit-info">
                <span class="limit-name">${escapeHtml(formatWindowName(limit))}</span>
                <span class="limit-reset">${escapeHtml(resetLine)}</span>
                ${
                  exact
                    ? `<span class="limit-exact">${escapeHtml(exact)}</span>`
                    : ""
                }
                <div class="bar-wrap" aria-hidden="true">
                  <div class="bar-fill" style="width:${pct}%"></div>
                </div>
              </div>
              <div class="limit-metric">
                <span class="pct-text">${pct}%<span class="pct-suffix">${escapeHtml(t.pctSuffix)}</span></span>
                <svg class="ring" viewBox="0 0 22 22" role="img" aria-label="${escapeHtml(t.pctAria(pct))}">
                  <circle class="ring-track" cx="11" cy="11" r="${radius}" />
                  <circle
                    class="ring-fill"
                    cx="11"
                    cy="11"
                    r="${radius}"
                    stroke-dasharray="${circumference.toFixed(2)}"
                    stroke-dashoffset="${dashOffset.toFixed(2)}"
                  />
                </svg>
              </div>
            </div>
          `;
        })
        .join("");

      return `
        <article class="group-card">
          <h2 class="group-title">${escapeHtml(group.name)}</h2>
          ${rowsHtml}
        </article>
      `;
    })
    .join("");

  contentEl.innerHTML = cardsHtml;
}

function isQuotaPayload(value: unknown): value is QuotaPayload {
  return (
    typeof value === "object" &&
    value !== null &&
    "ok" in value &&
    "groups" in value &&
    Array.isArray((value as QuotaPayload).groups)
  );
}

async function refreshFromServer() {
  if (isFetching) return;
  setLoadingState(true);
  updatedEl.textContent = t.updating;
  try {
    const result = await app.callServerTool({
      name: "refresh_quota",
      arguments: {},
    });
    if (isQuotaPayload(result.structuredContent)) {
      latestData = result.structuredContent;
      render(latestData);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    latestData = {
      ok: false,
      fetchedAt: new Date().toISOString(),
      groups: [],
      error: message,
    };
    render(latestData);
  } finally {
    setLoadingState(false);
  }
}

function reschedulePolling() {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  if (autoMs > 0) {
    pollTimer = window.setInterval(() => {
      if (!document.hidden) {
        void refreshFromServer();
      }
    }, autoMs);
  }
}

applyLocaleChrome();
updatedEl.textContent = t.connecting;

refreshBtn.addEventListener("click", () => {
  void refreshFromServer();
});

intervalSelect.addEventListener("change", () => {
  autoMs = Number(intervalSelect.value) || 0;
  reschedulePolling();
});

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && latestData) {
    const ageMs = Date.now() - Date.parse(latestData.fetchedAt);
    if (autoMs > 0 && ageMs >= autoMs) {
      void refreshFromServer();
    } else {
      render(latestData);
    }
  }
});

// Keep relative timestamps and countdown timers ticking without server calls.
window.setInterval(() => {
  if (latestData && !document.hidden) {
    render(latestData);
  }
}, 15_000);

// Register handlers BEFORE connect() so initial tool result is never missed.
app.ontoolinput = () => {
  sawToolInput = true;
  setLoadingState(true);
  updatedEl.textContent = t.updating;
};

app.ontoolresult = (result) => {
  setLoadingState(false);
  if (isQuotaPayload(result.structuredContent)) {
    latestData = result.structuredContent;
    render(latestData);
  } else if (!latestData) {
    void refreshFromServer();
  }
};

app.ontoolcancelled = () => {
  setLoadingState(false);
  if (!latestData) {
    updatedEl.textContent = t.cancelled;
  }
};

app.onhostcontextchanged = (ctx) => {
  applyHostContext(ctx);
};

try {
  await app.connect();
  applyHostContext(app.getHostContext());
  if (!latestData) {
    updatedEl.textContent = t.loading;
  }
  reschedulePolling();

  // Fallback fetch if opened without an initial host tool call.
  window.setTimeout(() => {
    if (!latestData && !isFetching && !sawToolInput) {
      void refreshFromServer();
    }
  }, 1500);
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  setLoadingState(false);
  latestData = {
    ok: false,
    fetchedAt: new Date().toISOString(),
    groups: [],
    error: t.connectFailed(message),
  };
  render(latestData);
}
