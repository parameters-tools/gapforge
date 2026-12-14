const statReports = document.getElementById("stat-reports");
const statProposals = document.getElementById("stat-proposals");
const statRepos = document.getElementById("stat-repos");
const statEngine = document.getElementById("stat-engine");

const quickForm = document.getElementById("quick-launch-form");
const quickInput = document.getElementById("quick-launch-input");

const stageCards = document.querySelectorAll(".stage-card");
const inspectorTitle = document.getElementById("inspector-title");
const inspectorCode = document.getElementById("inspector-code");

const recentGrid = document.getElementById("landing-recent-grid");
const bgMountain = document.getElementById("bg-mountain");

const STAGE_SNIPPETS = {
  discover: {
    title: "STAGE 01 · discover_repos(domain, language, top_n, min_stars, timeframe)",
    code: `{
  "query_used": "stars:>1000 sort:stars-desc topic:ai language:rust pushed:>2026-09-15",
  "candidates": [
    { "nameWithOwner": "huggingface/candle", "stars": 16400, "open_issues": 312, "isArchived": false },
    { "nameWithOwner": "rtk-ai/rtk", "stars": 4200, "open_issues": 48, "isArchived": false }
  ]
}`,
  },
  mine: {
    title: "STAGE 02 · inspect_repo_pain_points(owner, name)",
    code: `{
  "readme_excerpt": "Truncated to 3,500 chars (HEAD:README.md / readme.md / README.rst)",
  "top_open_issues": [
    {
      "number": 1482,
      "thumbs_up": 94,
      "comments": [{ "authorAssociation": "OWNER", "snippet": "Out of scope for core runtime." }]
    }
  ],
  "unmerged_closed_prs": [{ "number": 1390, "merged": false }]
}`,
  },
  deduplicate: {
    title: "STAGE 03 · check_existing_solutions(keywords, min_stars)",
    code: `{
  "query_used": "candle gguf profiler cli stars:>=50 sort:stars-desc",
  "top_matches": [],
  "validation_score": 9,
  "existing_alternatives_analysis": "No active standalone CLI profiler found; differentiated against core library."
}`,
  },
};

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatDate(ts) {
  const m = String(ts || "").match(/^(\d{4})(\d{2})(\d{2})_(\d{2})(\d{2})/);
  if (!m) return ts || "";
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${months[Number(m[2]) - 1] || m[2]} ${Number(m[3])}, ${m[1]}`;
}

/* Interactive Stage Inspector */
function selectStage(key) {
  const data = STAGE_SNIPPETS[key] || STAGE_SNIPPETS.discover;
  inspectorTitle.textContent = data.title;
  inspectorCode.textContent = data.code;
  stageCards.forEach((c) => c.classList.toggle("active", c.dataset.stage === key));
}

stageCards.forEach((card) => {
  card.addEventListener("click", () => selectStage(card.dataset.stage));
});
selectStage("discover");

/* Quick-Launch Form */
quickForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const q = quickInput.value.trim();
  if (!q) {
    window.location.href = "/";
    return;
  }
  window.location.href = `/?q=${encodeURIComponent(q)}`;
});

/* Load Live Telemetry & Recent Briefs */
async function loadLandingData() {
  try {
    const [healthRes, reportsRes] = await Promise.all([
      fetch("/api/health"),
      fetch("/api/reports"),
    ]);
    const health = await healthRes.json();
    const reportsData = await reportsRes.json();
    const reports = reportsData.reports || [];

    const totalProposals = reports.reduce((acc, r) => acc + (r.proposal_count || 0), 0);
    const uniqueRepos = new Set();
    reports.forEach((r) => (r.evaluated_repos || []).forEach((repo) => uniqueRepos.add(repo)));

    statReports.textContent = String(reports.length);
    statProposals.textContent = String(totalProposals);
    statRepos.textContent = String(uniqueRepos.size);
    statEngine.textContent = health.model || "ready";

    if (!reports.length) {
      recentGrid.innerHTML = `<div class="box-card"><h3>No briefs yet</h3><p>Launch the workspace to run your first GitHub research query.</p></div>`;
      return;
    }

    recentGrid.innerHTML = reports
      .slice(0, 3)
      .map((r) => {
        const repos = (r.evaluated_repos || [])
          .slice(0, 3)
          .map((repo) => `<span class="brief-repo mono">${escapeHtml(repo)}</span>`)
          .join("");
        return `
          <a href="/?report=${encodeURIComponent(r.filename)}" class="box-card brief-card">
            <div class="brief-meta mono">
              <span>${escapeHtml(formatDate(r.timestamp))}</span>
              <span class="brief-badge">${r.proposal_count || 0} insights</span>
            </div>
            <h3>${escapeHtml(r.search_focus)}</h3>
            <div class="brief-repos">${repos}</div>
          </a>
        `;
      })
      .join("");
  } catch {
    statEngine.textContent = "offline";
    recentGrid.innerHTML = `<div class="box-card"><p>Unable to load recent briefs.</p></div>`;
  }
}

/* Scroll Reveal */
const revealEls = document.querySelectorAll(".reveal");
if ("IntersectionObserver" in window) {
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1 }
  );
  revealEls.forEach((el) => observer.observe(el));
} else {
  revealEls.forEach((el) => el.classList.add("is-visible"));
}

/* Subtle Mountain Parallax */
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
if (!reducedMotion && bgMountain) {
  window.addEventListener(
    "scroll",
    () => {
      const offset = Math.min(48, window.scrollY * 0.08);
      bgMountain.style.transform = `translateY(${offset}px)`;
    },
    { passive: true }
  );
}

loadLandingData();
