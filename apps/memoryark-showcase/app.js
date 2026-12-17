const state = {
  videos: [],
  phase: "all",
  query: "",
};

const heroMosaic = document.querySelector("#heroMosaic");
const storyCount = document.querySelector("#storyCount");
const resultCount = document.querySelector("#resultCount");
const searchInput = document.querySelector("#searchInput");
const filters = document.querySelector("#filters");
const videoGrid = document.querySelector("#videoGrid");

const phaseOptions = [
  ["all", "全部"],
  ["phase01", "Phase 01"],
  ["phase02", "Phase 02"],
  ["manual-public", "AI重繪版"],
];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => (
    {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[char]
  ));
}

const escapeAttr = escapeHtml;

function filteredVideos() {
  const query = state.query.trim().toLowerCase();
  return state.videos.filter((video) => {
    const phaseMatch = state.phase === "all" || video.phase === state.phase;
    const text = [video.title, video.phaseLabel, ...(video.tags || [])].join(" ").toLowerCase();
    return phaseMatch && (!query || text.includes(query));
  });
}

function renderFilters() {
  const available = new Set(state.videos.map((video) => video.phase));
  filters.innerHTML = phaseOptions
    .filter(([phase]) => phase === "all" || available.has(phase))
    .map(([phase, label]) => (
      `<button class="filter" type="button" data-phase="${phase}" aria-pressed="${phase === state.phase}">
        ${label}
      </button>`
    ))
    .join("");

  filters.querySelectorAll("button").forEach((button) => {
    button.addEventListener("click", () => {
      state.phase = button.dataset.phase;
      render();
    });
  });
}

function renderMosaic() {
  const phase01 = state.videos.filter((video) => video.phase === "phase01").slice(0, 6);
  const phase02 = state.videos.filter((video) => video.phase === "phase02").slice(0, 6);
  const videos = Array.from({ length: Math.max(phase01.length, phase02.length) }, (_, index) => (
    [phase01[index], phase02[index]]
  )).flat().filter(Boolean).slice(0, 12);

  heroMosaic.innerHTML = videos.map((video) => (
    `<img src="${escapeAttr(video.thumbnailLarge)}" alt="" loading="lazy" />`
  )).join("");
  storyCount.textContent = state.videos.length;
}

function renderGrid() {
  const rows = filteredVideos();
  resultCount.textContent = `${rows.length} 支影片`;
  videoGrid.innerHTML = rows.length
    ? rows.map((video) => (
      `<article class="card">
        <div class="thumb">
          <iframe
            src="${escapeAttr(`${video.embedUrl}?rel=0`)}"
            title="${escapeHtml(video.title)}"
            loading="lazy"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowfullscreen
          ></iframe>
          <span class="phase-badge">${escapeHtml(video.phaseLabel)}</span>
        </div>
        <div class="card-body">
          <div>
            <h3>${escapeHtml(video.title)}</h3>
            <p class="synopsis">${escapeHtml(video.synopsis)}</p>
          </div>
          <div class="card-meta">
            <span>${escapeHtml(video.duration)}</span>
          </div>
        </div>
      </article>`
    )).join("")
    : '<div class="empty">沒有符合的影片</div>';
}

function render() {
  renderMosaic();
  renderFilters();
  renderGrid();
}

async function init() {
  const response = await fetch("./data/videos.json");
  if (!response.ok) throw new Error(`Failed to load videos: ${response.status}`);
  const data = await response.json();
  state.videos = data.videos || [];
  render();
}

searchInput.addEventListener("input", (event) => {
  state.query = event.target.value;
  renderGrid();
});

init().catch((error) => {
  console.error(error);
  videoGrid.innerHTML = '<div class="empty">影片資料載入失敗</div>';
});
