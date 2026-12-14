const navTabs = document.querySelectorAll(".nav-tab");
const brandHome = document.getElementById("brand-home");
const backHomeBtn = document.getElementById("back-home-btn");

const viewResearch = document.getElementById("view-research");
const viewResults = document.getElementById("view-results");
const viewReports = document.getElementById("view-reports");
const viewSaved = document.getElementById("view-saved");

const allReportsGrid = document.getElementById("all-reports-grid");
const savedReportsGrid = document.getElementById("saved-reports-grid");
const reportsSearchInput = document.getElementById("reports-search");
const reportsFilterSelect = document.getElementById("reports-filter");
const reportsSortSelect = document.getElementById("reports-sort");

const form = document.getElementById("research-form");
const queryInput = document.getElementById("query-input");
const detectedRepoPill = document.getElementById("detected-repo-pill");
const useCacheToggle = document.getElementById("use-cache-toggle");
const cachePopoverBtn = document.getElementById("cache-popover-btn");
const cachePopover = document.getElementById("cache-popover");
const popoverModel = document.getElementById("popover-model");
const clearCacheBtn = document.getElementById("clear-cache-btn");
const runBtn = document.getElementById("run-btn");
const stopBtn = document.getElementById("stop-btn");

const githubStatusText = document.getElementById("github-status-text");
const modelBadge = document.getElementById("model-badge");
const settingsBtn = document.getElementById("settings-btn");
const settingsModal = document.getElementById("settings-modal");
const closeSettingsBtn = document.getElementById("close-settings-btn");
const settingsReportsCount = document.getElementById("settings-reports-count");
const settingsProposalsCount = document.getElementById("settings-proposals-count");
const settingsCacheStats = document.getElementById("settings-cache-stats");
const settingsLlmUrl = document.getElementById("settings-llm-url");
const settingsTtlHours = document.getElementById("settings-ttl-hours");
const navPopoverModel = document.getElementById("nav-popover-model");
const navPopoverGithub = document.getElementById("nav-popover-github");
const navPopoverLlm = document.getElementById("nav-popover-llm");
const navCacheToggle = document.getElementById("nav-cache-toggle");
const navClearCacheBtn = document.getElementById("nav-clear-cache-btn");
const themeToggleBtn = document.getElementById("theme-toggle-btn");
const navRunningPill = document.getElementById("nav-running-pill");

const progressBox = document.getElementById("progress-box");
const progressStatusLine = document.getElementById("progress-status-line");
const progressStepLine = document.getElementById("progress-step-line");
const toggleLogsBtn = document.getElementById("toggle-logs-btn");
const toggleGameBtn = document.getElementById("toggle-game-btn");
const dinoWrap = document.getElementById("dino-wrap");
const dinoCanvas = document.getElementById("dino-canvas");
const dinoScoreText = document.getElementById("dino-score-text");
const elapsedTimer = document.getElementById("elapsed-timer");
const liveReposStrip = document.getElementById("live-repos-strip");
const logFeed = document.getElementById("log-feed");

const errorBox = document.getElementById("error-box");
const errorText = document.getElementById("error-text");

const reportSection = document.getElementById("report-section");
const searchFocusEl = document.getElementById("search-focus");
const evaluatedReposEl = document.getElementById("evaluated-repos");
const proposalsGrid = document.getElementById("proposals-grid");
const saveReportBtn = document.getElementById("save-report-btn");
const viewMdBtn = document.getElementById("view-md-btn");
const downloadJsonLink = document.getElementById("download-json");
const downloadMdLink = document.getElementById("download-md");

const mdModal = document.getElementById("md-modal");
const mdPreviewContent = document.getElementById("md-preview-content");
const copyMdBtn = document.getElementById("copy-md-btn");
const closeMdBtn = document.getElementById("close-md-btn");
const toastEl = document.getElementById("toast");

let allReports = [];
let reportsLoaded = false;
let activeFilename = null;
let activeEventSource = null;
let isResearchRunning = false;
let currentView = "research";
let returnView = "research";
let timerInterval = null;
let startTimeMs = 0;

/* Theme */
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  localStorage.setItem("gra_theme", theme);
  themeToggleBtn.textContent = theme === "dark" ? "☀" : "◐";
  themeToggleBtn.title = theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode";
}

applyTheme(localStorage.getItem("gra_theme") || "dark");

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") || "light";
  applyTheme(current === "dark" ? "light" : "dark");
});

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  setTimeout(() => toastEl.classList.add("hidden"), 2500);
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatEvidenceLabel(url) {
  const m = String(url).match(/github\.com\/([^/]+\/[^/]+)\/(issues|pull)\/(\d+)/i);
  if (m) {
    return `${m[2].toLowerCase() === "pull" ? "PR" : "Issue"} #${m[3]}`;
  }
  return url;
}

function formatReportDate(ts) {
  const m = String(ts || "").match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})/);
  if (!m) return ts || "Unknown date";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const monthName = months[Number(m[2]) - 1] || m[2];
  return `${monthName} ${Number(m[3])}, ${m[1]} · ${m[4]}:${m[5]}`;
}

/* Navigation */
function getFilteredReports() {
  const q = (reportsSearchInput?.value || "").trim().toLowerCase();
  const filterMode = reportsFilterSelect?.value || "all";
  const sortMode = reportsSortSelect?.value || "newest";
  const saved = getSavedFilenames();

  let list = [...allReports];
  if (filterMode === "saved") {
    list = list.filter((r) => saved.includes(r.filename));
  }
  if (q) {
    list = list.filter(
      (r) =>
        (r.search_focus || "").toLowerCase().includes(q) ||
        (r.evaluated_repos || []).some((repo) => repo.toLowerCase().includes(q))
    );
  }
  if (sortMode === "insights") {
    list.sort((a, b) => (b.proposal_count || 0) - (a.proposal_count || 0));
  }
  return list;
}

function updateNavRunningPill() {
  const shouldShow = isResearchRunning && currentView !== "results";
  navRunningPill.classList.toggle("hidden", !shouldShow);
}

function updateBackButton() {
  const labels = {
    reports: "← Back to Reports",
    saved: "← Back to Saved",
    research: "← Back to Research",
  };
  backHomeBtn.textContent = labels[returnView] || "← Back to Research";
}

function switchView(name, { forceHome = false } = {}) {
  let target = name;
  if (target === "research" && isResearchRunning && !forceHome) {
    target = "results";
  }

  currentView = target;
  [viewResearch, viewResults, viewReports, viewSaved].forEach((v) => v.classList.add("hidden"));
  const activeNav = target === "results" ? returnView : target;
  navTabs.forEach((btn) => btn.classList.toggle("active", btn.dataset.view === activeNav));

  if (target === "research") viewResearch.classList.remove("hidden");
  if (target === "results") {
    updateBackButton();
    viewResults.classList.remove("hidden");
  }
  if (target === "reports") {
    renderReportsGrid(allReportsGrid, getFilteredReports(), "No matching reports found.");
    viewReports.classList.remove("hidden");
  }
  if (target === "saved") {
    const saved = getSavedFilenames();
    const filtered = allReports.filter((r) => saved.includes(r.filename));
    renderReportsGrid(savedReportsGrid, filtered, "No saved reports yet.");
    viewSaved.classList.remove("hidden");
  }

  updateNavRunningPill();
}

[reportsSearchInput, reportsFilterSelect, reportsSortSelect].forEach((el) => {
  el?.addEventListener("input", () => {
    renderReportsGrid(allReportsGrid, getFilteredReports(), "No matching reports found.");
  });
  el?.addEventListener("change", () => {
    renderReportsGrid(allReportsGrid, getFilteredReports(), "No matching reports found.");
  });
});

navTabs.forEach((btn) => {
  btn.addEventListener("click", () => switchView(btn.dataset.view));
});
brandHome.addEventListener("click", () => switchView("research"));
backHomeBtn.addEventListener("click", () =>
  switchView(returnView, { forceHome: returnView === "research" })
);
navRunningPill.addEventListener("click", () => {
  returnView = "research";
  switchView("results");
});

/* Saved Bookmarks */
function getSavedFilenames() {
  try {
    return JSON.parse(localStorage.getItem("gra_saved_reports") || "[]");
  } catch {
    return [];
  }
}

function updateSaveButton() {
  if (!activeFilename) return;
  const saved = getSavedFilenames();
  saveReportBtn.textContent = saved.includes(activeFilename) ? "Saved ★" : "Save";
}

function toggleSavedReport(filename) {
  if (!filename) return false;
  const saved = getSavedFilenames();
  const idx = saved.indexOf(filename);
  let nowSaved = false;
  if (idx >= 0) {
    saved.splice(idx, 1);
    showToast("Removed from Saved.");
  } else {
    saved.push(filename);
    nowSaved = true;
    showToast("Saved report.");
  }
  localStorage.setItem("gra_saved_reports", JSON.stringify(saved));
  if (activeFilename === filename) {
    updateSaveButton();
  }
  return nowSaved;
}

saveReportBtn.addEventListener("click", () => {
  toggleSavedReport(activeFilename);
});

/* Settings Hero Modal & Cache Sync */
function openSettingsModal() {
  cachePopover.classList.add("hidden");
  settingsModal.classList.remove("hidden");
  loadHealth();
  const totalProposals = allReports.reduce((acc, r) => acc + (r.proposal_count || 0), 0);
  settingsReportsCount.textContent = String(allReports.length);
  settingsProposalsCount.textContent = String(totalProposals);
}

function closeSettingsModal() {
  settingsModal.classList.add("hidden");
}

cachePopoverBtn.addEventListener("click", () => {
  cachePopover.classList.toggle("hidden");
});

modelBadge.addEventListener("click", openSettingsModal);
settingsBtn.addEventListener("click", openSettingsModal);
closeSettingsBtn.addEventListener("click", closeSettingsModal);
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) closeSettingsModal();
});

useCacheToggle.addEventListener("change", () => {
  navCacheToggle.checked = useCacheToggle.checked;
});

navCacheToggle.addEventListener("change", () => {
  useCacheToggle.checked = navCacheToggle.checked;
});

document.addEventListener("click", (e) => {
  if (!cachePopover.contains(e.target) && !cachePopoverBtn.contains(e.target)) {
    cachePopover.classList.add("hidden");
  }
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    cachePopover.classList.add("hidden");
    closeSettingsModal();
    mdModal.classList.add("hidden");
  }
});

/* Action Boxes */
document.querySelectorAll(".action-box").forEach((box) => {
  box.addEventListener("click", () => {
    queryInput.value = box.dataset.query;
    updateDetectedRepoPill();
    queryInput.focus();
  });
});

/* Timer & Logs */
function startTimer() {
  stopTimer();
  startTimeMs = Date.now();
  elapsedTimer.textContent = "00:00";
  timerInterval = setInterval(() => {
    const secs = Math.floor((Date.now() - startTimeMs) / 1000);
    elapsedTimer.textContent = `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;
  }, 1000);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function appendLog(html) {
  const line = document.createElement("div");
  line.innerHTML = html;
  logFeed.appendChild(line);
  logFeed.scrollTop = logFeed.scrollHeight;
}

function extractGitHubRepo(text) {
  const urlMatch = String(text || "").match(/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)/i);
  if (urlMatch) {
    return `${urlMatch[1]}/${urlMatch[2].replace(/\.git$/i, "")}`;
  }
  const slugMatch = String(text || "").trim().match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (slugMatch) {
    return `${slugMatch[1]}/${slugMatch[2]}`;
  }
  return null;
}

function updateDetectedRepoPill() {
  const repo = extractGitHubRepo(queryInput.value);
  if (repo) {
    detectedRepoPill.textContent = `TARGET: ${repo}`;
    detectedRepoPill.classList.remove("hidden");
  } else {
    detectedRepoPill.classList.add("hidden");
  }
}

queryInput.addEventListener("input", updateDetectedRepoPill);

function renderLiveRepos(repos, isDoneAll = false) {
  if (!repos.length) {
    liveReposStrip.classList.add("hidden");
    liveReposStrip.innerHTML = "";
    return;
  }
  liveReposStrip.classList.remove("hidden");
  liveReposStrip.innerHTML = repos
    .map((repo, i) => {
      const done = isDoneAll || i < repos.length - 1;
      return `
        <span class="live-repo-chip ${done ? "done" : ""}">
          <span class="live-dot" aria-hidden="true"></span>
          <span>${escapeHtml(repo)}</span>
        </span>
      `;
    })
    .join("");
}

function describeToolCall(toolName, rawArgs) {
  if (toolName === "discover_repos") return "Discovering repositories...";
  if (toolName === "inspect_repo_pain_points") {
    try {
      const a = JSON.parse(rawArgs);
      if (a.owner && a.name) return `Analyzing ${a.owner}/${a.name}...`;
    } catch {}
    return "Analyzing repository pain points...";
  }
  if (toolName === "check_existing_solutions") return "Checking existing solutions...";
  return `Running ${toolName}...`;
}

toggleLogsBtn.addEventListener("click", () => {
  const hidden = logFeed.classList.toggle("hidden");
  toggleLogsBtn.textContent = hidden ? "Details" : "Hide";
});

/* Render Report */
function renderReport(report, filename) {
  activeFilename = filename;
  errorBox.classList.add("hidden");
  reportSection.classList.remove("hidden");
  searchFocusEl.textContent = report.search_focus || "Research Report";

  evaluatedReposEl.innerHTML = (report.evaluated_repos || [])
    .map(
      (repo) =>
        `<a class="repo-pill" href="https://github.com/${escapeHtml(repo)}" target="_blank" rel="noopener">${escapeHtml(repo)}</a>`
    )
    .join("");

  if (filename) {
    downloadJsonLink.href = `/api/reports/${encodeURIComponent(filename)}/download?fmt=json`;
    downloadMdLink.href = `/api/reports/${encodeURIComponent(filename)}/download?fmt=md`;
    updateSaveButton();
  }

  proposalsGrid.innerHTML = (report.proposals || [])
    .map((p) => {
      const hasScore = typeof p.validation_score === "number";
      const scoreLabel = hasScore ? `${p.validation_score}/10` : "N/A";
      const scoreClass = hasScore && p.validation_score >= 8 ? "high" : "";
      const alternatives = p.existing_alternatives_analysis || "No deduplication notes recorded.";
      const evidenceList = p.evidence_urls || [];
      const evidenceHtml = evidenceList
        .map(
          (url) =>
            `<a class="evidence-pill" href="${escapeHtml(url)}" target="_blank" rel="noopener" title="${escapeHtml(url)}">${escapeHtml(formatEvidenceLabel(url))} ↗</a>`
        )
        .join("");

      return `
        <article class="sharp-box proposal-card">
          <div class="proposal-head">
            <div>
              <h3 class="proposal-title">${escapeHtml(p.tool_name)}</h3>
              <a class="proposal-repo mono" href="https://github.com/${escapeHtml(p.target_repo)}" target="_blank" rel="noopener">${escapeHtml(p.target_repo)}</a>
            </div>
            <span class="score-box ${scoreClass}">${escapeHtml(scoreLabel)}</span>
          </div>
          <div class="proposal-grid">
            <div class="cell">
              <h4>Pain Point</h4>
              <p>${escapeHtml(p.pain_point_summary)}</p>
            </div>
            <div class="cell">
              <h4>Proposed Tool</h4>
              <p>${escapeHtml(p.proposed_solution)}</p>
            </div>
          </div>
          <details class="proposal-details">
            <summary>
              <span>ARCHITECTURE, UPSTREAM GAP &amp; EVIDENCE (${evidenceList.length})</span>
              <span>+</span>
            </summary>
            <div class="details-grid">
              <div class="cell">
                <h4>Why Upstream Won't Build It</h4>
                <p>${escapeHtml(p.why_upstream_wont_build_it)}</p>
              </div>
              <div class="cell">
                <h4>MVP Architecture</h4>
                <p>${escapeHtml(p.mvp_architecture)}</p>
              </div>
              <div class="cell full">
                <h4>Existing Alternatives</h4>
                <p>${escapeHtml(alternatives)}</p>
              </div>
              <div class="cell full">
                <h4>Evidence Links</h4>
                <div class="evidence-pills">${evidenceHtml}</div>
              </div>
            </div>
          </details>
        </article>
      `;
    })
    .join("");
}

function renderReportsGrid(container, reports, emptyMsg = "No reports yet.") {
  if (!reportsLoaded) {
    container.innerHTML = `
      <div class="empty-state-box">
        <span class="spinner" aria-hidden="true"></span>
        <p>Loading reports...</p>
      </div>
    `;
    return;
  }

  if (!reports.length) {
    container.innerHTML = `
      <div class="empty-state-box">
        <h3>${escapeHtml(emptyMsg)}</h3>
        <p>Run a new GitHub research query to generate structured companion tool proposals.</p>
        <button type="button" class="btn-solid-xs empty-cta-btn">Start Research</button>
      </div>
    `;
    container.querySelector(".empty-cta-btn")?.addEventListener("click", () => switchView("research"));
    return;
  }

  const savedSet = new Set(getSavedFilenames());
  container.innerHTML = reports
    .map((r) => {
      const count = r.proposal_count ?? 0;
      const insightLabel = `${count} ${count === 1 ? "insight" : "insights"}`;
      const repos = r.evaluated_repos || [];
      const repoChips = repos
        .slice(0, 3)
        .map((repo) => `<span class="report-repo-chip">${escapeHtml(repo)}</span>`)
        .join("");
      const moreChip =
        repos.length > 3 ? `<span class="report-repo-chip">+${repos.length - 3}</span>` : "";
      const isSaved = savedSet.has(r.filename);
      const bookmarkIcon = isSaved
        ? `<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.8"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>`;

      return `
        <article class="report-tile" tabindex="0" role="button" data-filename="${escapeHtml(r.filename)}">
          <div class="report-tile-top">
            <span class="report-date">${escapeHtml(formatReportDate(r.timestamp))}</span>
            <div class="report-tile-badges">
              <span class="insight-badge">${escapeHtml(insightLabel)}</span>
              <button
                type="button"
                class="bookmark-btn ${isSaved ? "saved" : ""}"
                data-filename="${escapeHtml(r.filename)}"
                aria-pressed="${isSaved ? "true" : "false"}"
                title="${isSaved ? "Remove from Saved" : "Save report"}"
              >
                ${bookmarkIcon}
                <span>${isSaved ? "Saved" : "Save"}</span>
              </button>
            </div>
          </div>
          <h3 class="report-tile-title">${escapeHtml(r.search_focus)}</h3>
          ${repos.length ? `<div class="report-repos">${repoChips}${moreChip}</div>` : ""}
          <div class="report-tile-foot">
            <span>${escapeHtml(r.filename)}</span>
            <span>Open Brief →</span>
          </div>
        </article>
      `;
    })
    .join("");

  container.querySelectorAll(".bookmark-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      toggleSavedReport(btn.dataset.filename);
      if (currentView === "reports") {
        renderReportsGrid(allReportsGrid, getFilteredReports(), "No matching reports found.");
      } else if (currentView === "saved") {
        const saved = getSavedFilenames();
        renderReportsGrid(
          savedReportsGrid,
          allReports.filter((r) => saved.includes(r.filename)),
          "No saved reports yet."
        );
      }
    });
  });

  container.querySelectorAll(".report-tile").forEach((tile) => {
    tile.addEventListener("click", () => openReport(tile.dataset.filename));
    tile.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openReport(tile.dataset.filename);
      }
    });
  });
}

async function openReport(filename) {
  try {
    const res = await fetch(`/api/reports/${encodeURIComponent(filename)}`);
    if (!res.ok) throw new Error("Failed to load report");
    const report = await res.json();
    if (currentView === "reports" || currentView === "saved") {
      returnView = currentView;
    } else {
      returnView = "research";
    }
    progressBox.classList.add("hidden");
    renderReport(report, filename);
    switchView("results");
  } catch (err) {
    showToast(err.message);
  }
}

function formatModelShortTag(modelName) {
  if (!modelName) return "LLM";
  const parts = String(modelName).split(/[/-]/).filter(Boolean);
  const last = parts[parts.length - 1] || modelName;
  return last.slice(0, 6).toUpperCase();
}

async function loadHealth() {
  try {
    const res = await fetch("/api/health");
    const data = await res.json();
    const modelName = data.model || "unknown";
    githubStatusText.textContent = data.github_configured ? "GitHub Connected" : "Connect GitHub";
    popoverModel.textContent = modelName;
    navPopoverModel.textContent = modelName;
    settingsLlmUrl.textContent = data.llm_base_url || "—";
    settingsTtlHours.textContent = String(data.cache_ttl_hours ?? 24);
    settingsCacheStats.textContent = `${data.cache_entries ?? 0} (${data.cache_size_kb ?? 0} KB)`;

    navPopoverGithub.textContent = data.github_configured ? "Connected" : "Missing Token";
    navPopoverGithub.className = `mono status-chip ${data.github_configured ? "ok" : "warn"}`;

    navPopoverLlm.textContent = data.llm_configured ? "Configured" : "Missing Key";
    navPopoverLlm.className = `mono status-chip ${data.llm_configured ? "ok" : "warn"}`;

    modelBadge.textContent = formatModelShortTag(modelName);
    modelBadge.title = `Model: ${modelName}`;
  } catch {
    githubStatusText.textContent = "Offline";
    modelBadge.textContent = "OFF";
  }
}

async function loadReports() {
  try {
    const res = await fetch("/api/reports");
    const data = await res.json();
    allReports = data.reports || [];
  } catch {
    allReports = [];
  } finally {
    reportsLoaded = true;
    if (!viewReports.classList.contains("hidden")) {
      renderReportsGrid(allReportsGrid, getFilteredReports(), "No matching reports found.");
    }
    if (!viewSaved.classList.contains("hidden")) {
      const saved = getSavedFilenames();
      renderReportsGrid(
        savedReportsGrid,
        allReports.filter((r) => saved.includes(r.filename)),
        "No saved reports yet."
      );
    }
  }
}

/* Markdown Modal */
viewMdBtn.addEventListener("click", async () => {
  if (!activeFilename) return;
  try {
    const res = await fetch(`/api/reports/${encodeURIComponent(activeFilename)}/markdown`);
    if (!res.ok) throw new Error("Failed to load Markdown brief.");
    mdPreviewContent.textContent = await res.text();
    mdModal.classList.remove("hidden");
  } catch (err) {
    showToast(err.message);
  }
});

copyMdBtn.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(mdPreviewContent.textContent);
    showToast("Markdown copied.");
  } catch {
    showToast("Clipboard permission denied.");
  }
});

closeMdBtn.addEventListener("click", () => mdModal.classList.add("hidden"));
mdModal.addEventListener("click", (e) => {
  if (e.target === mdModal) mdModal.classList.add("hidden");
});

/* Chrome Dino-Style Box Jump Mini-Game */
const dinoCtx = dinoCanvas ? dinoCanvas.getContext("2d") : null;
let dinoRaf = null;
let dinoState = null;

function getDinoColors() {
  const cs = getComputedStyle(document.documentElement);
  return {
    bg: cs.getPropertyValue("--bg").trim() || "#0b0b0d",
    ink: cs.getPropertyValue("--ink").trim() || "#f4f0e8",
    muted: cs.getPropertyValue("--muted").trim() || "#aaa6a0",
    border: cs.getPropertyValue("--border").trim() || "#38363a",
  };
}

function resetDinoState() {
  const hi = Number(localStorage.getItem("gra_dino_hi") || "0");
  dinoState = {
    groundY: 122,
    playerX: 54,
    playerY: 122 - 22,
    playerSize: 22,
    vy: 0,
    gravity: 0.68,
    jumpForce: -11.4,
    grounded: true,
    speed: 4.8,
    score: 0,
    hiScore: hi,
    frame: 0,
    nextSpawn: 48,
    obstacles: [],
    ticks: [80, 210, 340, 490, 620, 740],
    gameOver: false,
  };
  updateDinoScoreLabel();
}

function updateDinoScoreLabel() {
  if (!dinoState || !dinoScoreText) return;
  const s = String(Math.floor(dinoState.score)).padStart(4, "0");
  const h = String(Math.floor(dinoState.hiScore)).padStart(4, "0");
  dinoScoreText.textContent = `HI ${h} · ${s}`;
}

function triggerDinoJump() {
  if (!dinoState) return;
  if (dinoState.gameOver) {
    resetDinoState();
    return;
  }
  if (dinoState.grounded) {
    dinoState.vy = dinoState.jumpForce;
    dinoState.grounded = false;
  }
}

function stepDinoGame() {
  if (!dinoCtx || !dinoState || dinoWrap.classList.contains("hidden")) {
    dinoRaf = null;
    return;
  }

  const w = dinoCanvas.width;
  const h = dinoCanvas.height;
  const colors = getDinoColors();
  const st = dinoState;

  if (!st.gameOver) {
    st.frame += 1;
    st.score += 0.14;
    st.speed = Math.min(9.5, 4.8 + st.score * 0.004);

    if (st.score > st.hiScore) {
      st.hiScore = Math.floor(st.score);
      localStorage.setItem("gra_dino_hi", String(st.hiScore));
    }
    if (st.frame % 4 === 0) updateDinoScoreLabel();

    // Physics
    st.vy += st.gravity;
    st.playerY += st.vy;
    const floorTop = st.groundY - st.playerSize;
    if (st.playerY >= floorTop) {
      st.playerY = floorTop;
      st.vy = 0;
      st.grounded = true;
    }

    // Ground ticks
    st.ticks = st.ticks.map((x) => (x - st.speed < 0 ? w + Math.random() * 40 : x - st.speed));

    // Spawn obstacles
    st.nextSpawn -= 1;
    if (st.nextSpawn <= 0) {
      const variants = [
        { w: 14, h: 28 },
        { w: 22, h: 20 },
        { w: 16, h: 36 },
        { w: 28, h: 24 },
      ];
      const v = variants[Math.floor(Math.random() * variants.length)];
      st.obstacles.push({ x: w + 10, w: v.w, h: v.h });
      st.nextSpawn = Math.floor(44 + Math.random() * 46 - Math.min(18, st.score * 0.02));
    }

    // Move obstacles & check AABB collision (2px forgiving inset)
    for (let i = st.obstacles.length - 1; i >= 0; i -= 1) {
      const ob = st.obstacles[i];
      ob.x -= st.speed;
      if (ob.x + ob.w < -10) {
        st.obstacles.splice(i, 1);
        continue;
      }
      const px1 = st.playerX + 3;
      const py1 = st.playerY + 3;
      const px2 = st.playerX + st.playerSize - 3;
      const py2 = st.playerY + st.playerSize - 2;
      const ox1 = ob.x + 2;
      const oy1 = st.groundY - ob.h + 2;
      const ox2 = ob.x + ob.w - 2;
      const oy2 = st.groundY;

      if (px1 < ox2 && px2 > ox1 && py1 < oy2 && py2 > oy1) {
        st.gameOver = true;
        updateDinoScoreLabel();
      }
    }
  }

  // Draw
  dinoCtx.fillStyle = colors.bg;
  dinoCtx.fillRect(0, 0, w, h);

  // Ground line & ticks
  dinoCtx.strokeStyle = colors.border;
  dinoCtx.lineWidth = 1;
  dinoCtx.beginPath();
  dinoCtx.moveTo(0, st.groundY + 0.5);
  dinoCtx.lineTo(w, st.groundY + 0.5);
  dinoCtx.stroke();

  dinoCtx.fillStyle = colors.muted;
  st.ticks.forEach((tx) => {
    dinoCtx.fillRect(Math.floor(tx), st.groundY + 6, 8, 1);
  });

  // Obstacles
  dinoCtx.fillStyle = colors.muted;
  st.obstacles.forEach((ob) => {
    dinoCtx.fillRect(Math.floor(ob.x), st.groundY - ob.h, ob.w, ob.h);
  });

  // Player Box + minimal eye pixel
  dinoCtx.fillStyle = colors.ink;
  dinoCtx.fillRect(st.playerX, Math.floor(st.playerY), st.playerSize, st.playerSize);
  dinoCtx.fillStyle = colors.bg;
  dinoCtx.fillRect(st.playerX + st.playerSize - 7, Math.floor(st.playerY) + 5, 3, 3);

  if (st.gameOver) {
    dinoCtx.fillStyle = colors.ink;
    dinoCtx.font = "600 12px 'JetBrains Mono', monospace";
    dinoCtx.textAlign = "center";
    dinoCtx.fillText("COLLISION · PRESS SPACE OR CLICK TO RETRY", w / 2, 54);
    dinoCtx.textAlign = "left";
  }

  dinoRaf = requestAnimationFrame(stepDinoGame);
}

function startDinoGame() {
  if (!dinoCtx) return;
  stopDinoGame();
  resetDinoState();
  dinoWrap.classList.remove("hidden");
  toggleGameBtn.textContent = "Hide Game";
  dinoRaf = requestAnimationFrame(stepDinoGame);
}

function stopDinoGame() {
  if (dinoRaf !== null) {
    cancelAnimationFrame(dinoRaf);
    dinoRaf = null;
  }
}

dinoCanvas?.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  triggerDinoJump();
});

toggleGameBtn?.addEventListener("click", () => {
  const hidden = dinoWrap.classList.toggle("hidden");
  toggleGameBtn.textContent = hidden ? "Play Game" : "Hide Game";
  if (!hidden && isResearchRunning && dinoRaf === null) {
    dinoRaf = requestAnimationFrame(stepDinoGame);
  }
});

document.addEventListener("keydown", (e) => {
  if (e.code !== "Space" && e.code !== "ArrowUp") return;
  const tag = (document.activeElement?.tagName || "").toLowerCase();
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if (!isResearchRunning || currentView !== "results" || dinoWrap.classList.contains("hidden")) return;
  e.preventDefault();
  triggerDinoJump();
});

/* Run Agent Stream */
function finishRun() {
  isResearchRunning = false;
  activeEventSource = null;
  runBtn.disabled = false;
  stopBtn.classList.add("hidden");
  stopTimer();
  stopDinoGame();
  updateNavRunningPill();
}

stopBtn.addEventListener("click", () => {
  if (activeEventSource) {
    activeEventSource.close();
  }
  finishRun();
  progressStatusLine.textContent = "Stopped";
  appendLog("<strong>[!] Stopped by user.</strong>");
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const rawQuery = queryInput.value.trim();
  if (!rawQuery) return;

  const detectedRepo = extractGitHubRepo(rawQuery);
  const isBareRepoOrUrl =
    detectedRepo &&
    (rawQuery === detectedRepo || /^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+\/?$/i.test(rawQuery));
  const query = isBareRepoOrUrl
    ? `Deeply inspect ${detectedRepo} for validated user pain points, maintainer scope boundaries, and propose companion developer tools.`
    : rawQuery;

  if (activeEventSource) activeEventSource.close();

  const liveRepos = [];
  isResearchRunning = true;
  returnView = "research";
  switchView("results");
  runBtn.disabled = true;
  stopBtn.classList.remove("hidden");
  errorBox.classList.add("hidden");
  reportSection.classList.add("hidden");
  progressBox.classList.remove("hidden");
  logFeed.classList.add("hidden");
  toggleLogsBtn.textContent = "Details";
  progressStatusLine.textContent = "Starting research...";
  progressStepLine.textContent = "Initializing";
  renderLiveRepos([]);
  logFeed.innerHTML = "";
  startTimer();
  startDinoGame();

  const params = new URLSearchParams({
    query,
    use_cache: useCacheToggle.checked ? "true" : "false",
  });

  const es = new EventSource(`/api/run/stream?${params.toString()}`);
  activeEventSource = es;

  es.addEventListener("step", (ev) => {
    const d = JSON.parse(ev.data);
    progressStepLine.textContent = `Step ${d.step} of ${d.max_steps} · ${d.model}`;
    if (d.step > 1) {
      progressStatusLine.textContent = "Synthesizing insights...";
      renderLiveRepos(liveRepos, true);
    }
    appendLog(`<strong>[Step ${d.step}/${d.max_steps}]</strong> Calling ${escapeHtml(d.model)}...`);
  });

  es.addEventListener("tool_call", (ev) => {
    const d = JSON.parse(ev.data);
    progressStatusLine.textContent = describeToolCall(d.tool, d.args);
    if (d.tool === "inspect_repo_pain_points") {
      try {
        const a = JSON.parse(d.args);
        if (a.owner && a.name) {
          const slug = `${a.owner}/${a.name}`;
          if (!liveRepos.includes(slug)) liveRepos.push(slug);
          renderLiveRepos(liveRepos, false);
        }
      } catch {}
    } else if (d.tool === "check_existing_solutions" && liveRepos.length) {
      renderLiveRepos(liveRepos, true);
    }
    appendLog(`&nbsp;&nbsp;-> <strong>${escapeHtml(d.tool)}</strong>(${escapeHtml(d.args)})`);
  });

  es.addEventListener("warning", (ev) => {
    const d = JSON.parse(ev.data);
    progressStatusLine.textContent = "Refining structured output...";
    appendLog(`[!] ${escapeHtml(d.message)}`);
  });

  es.addEventListener("complete", (ev) => {
    const d = JSON.parse(ev.data);
    es.close();
    finishRun();
    progressBox.classList.add("hidden");
    appendLog(`<strong>Done!</strong> Saved ${escapeHtml(d.filename)}`);

    renderReport(d.report, d.filename);
    loadReports();
    showToast("Research report ready!");
  });

  es.addEventListener("agent_error", (ev) => {
    const d = JSON.parse(ev.data);
    es.close();
    finishRun();
    progressBox.classList.add("hidden");
    errorBox.classList.remove("hidden");
    errorText.textContent = d.message || "Agent execution failed.";
  });

  es.onerror = () => {
    if (isResearchRunning) {
      es.close();
      finishRun();
      progressBox.classList.add("hidden");
      errorBox.classList.remove("hidden");
      errorText.textContent = "Connection to agent stream closed unexpectedly.";
    }
  };
});

async function handleClearCache() {
  try {
    const res = await fetch("/api/cache/clear", { method: "POST" });
    const data = await res.json();
    showToast(`Cleared ${data.cleared} cached entries.`);
    loadHealth();
  } catch {
    showToast("Failed to clear cache.");
  }
}

clearCacheBtn.addEventListener("click", handleClearCache);
navClearCacheBtn.addEventListener("click", handleClearCache);

loadHealth();
loadReports();

const urlParams = new URLSearchParams(window.location.search);
const initialQuery = urlParams.get("q");
const initialReport = urlParams.get("report");
const initialHash = window.location.hash.replace("#", "");

if (initialReport) {
  openReport(initialReport);
} else if (initialQuery) {
  queryInput.value = initialQuery;
  updateDetectedRepoPill();
  queryInput.focus();
} else if (initialHash === "reports" || initialHash === "saved") {
  switchView(initialHash);
}
