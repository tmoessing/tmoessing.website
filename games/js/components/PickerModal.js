/**
 * Library modals that share one overlay:
 *
 *   openFilters(initial, base, onApply)
 *     One window with every section (players, game length, categories,
 *     complexity), each defaulting to "Any", and a live count over `base` (the library after search / presets). "Show N
 *     games" hands the filter state back so the library list narrows to it.
 *
 *   openPick(games)
 *     Picks a random game from `games` (whatever the library list currently
 *     shows), revealed by a spinning prize wheel + confetti, then the game's full
 *     details (links, how to play) with a Spin Again button.
 *
 * Respects prefers-reduced-motion (skips the wheel + confetti).
 */
import { CATEGORIES, CORE_CATEGORIES } from "../../data/games.js";
import { matchGame, esc } from "../filters.js";
import { icon } from "../icons.js";
import { lockScroll, unlockScroll, detailsHTML, wireDetails } from "./GameDetailsModal.js";

const PLAYER_NUMBERS = [
  ["any", "Any"],
  ["1", "1"],
  ["2", "2"],
  ["3", "3"],
  ["4", "4"],
  ["5", "5"],
  ["6", "6"],
  ["7", "7"],
  ["8", "8"],
  ["9", "9"],
  ["10", "10"],
  ["other", "Other"]
];
const DURATIONS = [
  ["any", "Any"],
  ["u30", "Under 30"],
  ["30-60", "30–60"],
  ["60-90", "60–90"],
  ["30-90", "30–90"],
  ["90+", "90+"],
  ["custom", "Custom"]
];

const COMPLEXITIES = [
  ["any", "Any"],
  ["easy", "Easy"],
  ["medium", "Medium"],
  ["heavy", "Involved"]
];

const CONFETTI_COLORS = [
  "var(--tag-1-text)", "var(--tag-2-text)", "var(--tag-3-text)", "var(--tag-4-text)",
  "var(--tag-5-text)", "var(--tag-6-text)", "var(--tag-7-text)", "var(--tag-8-text)"
];

let overlay = null;
let state = null;
let returnFocusTo = null;
let baseGames = [];      // filters mode: games the live count runs over
let applyFilters = null; // filters mode: callback with the chosen state
let pool = [];           // pick mode: games to pick from

export function defaultState() {
  return {
    playerMode: "any",
    playerCount: 4,
    playerMin: 4,
    playerMax: 4,
    playerRangePending: false,
    duration: "any",
    customLo: 30,
    customHi: 90,
    categories: new Set(),
    categoriesExpanded: false,
    complexity: "any"
  };
}

/** Deep-ish copy so the modal can edit freely until the user applies. */
function cloneState(s) {
  return { ...s, categories: new Set(s.categories), playerRangePending: false };
}

/** How many of the four filter groups are narrowing the list (for badges). */
export function activeFilterCount(s) {
  if (!s) return 0;
  return (
    (s.playerMode !== "any" ? 1 : 0) +
    (s.duration !== "any" ? 1 : 0) +
    (s.categories.size > 0 ? 1 : 0) +
    (s.complexity !== "any" ? 1 : 0)
  );
}

const reduceMotion = () =>
  window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function content() {
  return overlay.querySelector(".picker-content");
}

function currentMatches() {
  return baseGames.filter((g) => matchGame(g, state));
}

/* ---------- open / close ---------- */

export function openFilters(initial, base, onApply) {
  if (overlay) return;
  state = cloneState(initial || defaultState());
  baseGames = base;
  applyFilters = onApply;
  mountOverlay();
  renderFilters();
  overlay.querySelector(".game-modal-close").focus();
}

export function openPick(games) {
  if (overlay) return;
  pool = games;
  mountOverlay();
  overlay.querySelector(".game-modal-close").focus();
  pickRandom();
}

function mountOverlay() {
  returnFocusTo = document.activeElement;

  overlay = document.createElement("div");
  overlay.className = "game-modal-overlay picker-overlay";
  overlay.innerHTML = `
    <div class="game-modal picker-modal" role="dialog" aria-modal="true">
      <button class="game-modal-close" type="button" aria-label="Close">✕</button>
      <div class="picker-content"></div>
    </div>`;
  document.body.appendChild(overlay);
  lockScroll();

  requestAnimationFrame(() => overlay.classList.add("open"));
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) closePicker();
  });
  overlay.querySelector(".game-modal-close").addEventListener("click", closePicker);
  document.addEventListener("keydown", onEsc);
}

function onEsc(e) {
  // Let a stacked details modal handle Escape first.
  if (e.key === "Escape" && !window.__gameDetailsOpen) closePicker();
}

export function closePicker() {
  if (!overlay) return;
  overlay.remove();
  overlay = null;
  unlockScroll();
  document.removeEventListener("keydown", onEsc);
  document.querySelectorAll(".confetti-piece").forEach((c) => c.remove());
  if (returnFocusTo && document.contains(returnFocusTo)) returnFocusTo.focus();
  returnFocusTo = null;
}

/* ---------- helpers ---------- */

function pillRow(items, activeValue, extraClass = "") {
  return items
    .map(
      ([val, label]) =>
        `<button type="button" class="picker-pill ${extraClass}${val === activeValue ? " active" : ""}" data-val="${esc(val)}">${esc(label)}</button>`
    )
    .join("");
}

function updateCount() {
  const n = currentMatches().length;
  const countEl = overlay.querySelector("#picker-count");
  if (countEl) countEl.textContent = `${n} game${n === 1 ? "" : "s"} match`;
  const applyBtn = overlay.querySelector("#picker-apply-btn");
  if (applyBtn) {
    applyBtn.textContent = `Show ${n} Game${n === 1 ? "" : "s"}`;
    applyBtn.disabled = n === 0;
  }
}

const DEFAULT_SUB = "Narrow the library down to games that fit your group.";

function pickerHeading(sub) {
  return `
      <h2 class="picker-title">${icon("filter", "icon-xl")} Filters</h2>
      <p class="picker-sub">${esc(sub)}</p>`;
}

/* ---------- view: filters ---------- */

function isPlayerPillActive(val) {
  if (val === "any") return state.playerMode === "any";
  if (val === "other") return state.playerMode === "exact" && (state.playerCount < 1 || state.playerCount > 10);
  const num = parseInt(val, 10);
  if (state.playerMode === "exact") return state.playerCount === num;
  if (state.playerMode === "range") return num >= state.playerMin && num <= state.playerMax;
  return false;
}

function playersHTML() {
  const showCustomInput = state.playerMode === "exact" && (state.playerCount < 1 || state.playerCount > 10);
  const hint = state.playerRangePending
    ? "Click a second number to make it a range."
    : "Click one number, or two to pick a range.";
  return `
    <div class="picker-section-head">
      <div class="picker-section-title">Players</div>
      <span class="picker-section-hint">${esc(hint)}</span>
    </div>
    <div class="pill-row" id="picker-players">
      ${PLAYER_NUMBERS.map(([val, label]) =>
        `<button type="button" class="picker-pill${isPlayerPillActive(val) ? " active" : ""}" data-val="${esc(val)}">${esc(label)}</button>`
      ).join("")}
    </div>
    <div class="picker-inline"${showCustomInput ? "" : " hidden"}>
      <label>Enter player count:
        <div class="picker-number-stepper">
          <button type="button" class="picker-pill stepper-btn" id="picker-stepper-minus">−</button>
          <input type="number" min="1" max="100" class="picker-number picker-number-compact" id="picker-player-count" value="${esc(state.playerCount)}">
          <button type="button" class="picker-pill stepper-btn" id="picker-stepper-plus">+</button>
        </div>
      </label>
    </div>`;
}

function categoriesHTML() {
  const visible = state.categoriesExpanded ? CATEGORIES : CORE_CATEGORIES;
  // Keep any selected category visible even when the list is collapsed.
  const shown = [...visible, ...[...state.categories].filter((c) => !visible.includes(c))];
  return `
    <div class="picker-section-head">
      <div class="picker-section-title">Categories</div>
      <span class="picker-section-hint">Pick any. A game needs just one of them.</span>
    </div>
    <div class="pill-row" id="picker-categories">
      <button type="button" class="picker-pill${state.categories.size === 0 ? " active" : ""}" data-cat="">Any</button>
      ${shown.map(
        (c) => `<button type="button" class="picker-pill${state.categories.has(c) ? " active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`
      ).join("")}
      <button type="button" class="picker-pill picker-expand-btn" id="picker-toggle-categories">
        ${state.categoriesExpanded ? "– Show Less" : "+ Show More"}
      </button>
    </div>`;
}

function renderFilters() {
  content().innerHTML = `
    ${pickerHeading(DEFAULT_SUB)}

    <div class="picker-step-card picker-filter-sections">
      <section class="picker-section" id="picker-players-section">${playersHTML()}</section>

      <section class="picker-section">
        <div class="picker-section-head"><div class="picker-section-title">Game Length</div></div>
        <div class="pill-row" id="picker-duration">${pillRow(DURATIONS, state.duration)}</div>
        <div class="picker-inline picker-custom" id="picker-custom-wrap"${state.duration === "custom" ? "" : " hidden"}>
          <label>From <input type="number" min="0" class="picker-number" id="picker-custom-lo" value="${esc(state.customLo)}"></label>
          <label>to <input type="number" min="0" class="picker-number" id="picker-custom-hi" value="${esc(state.customHi)}"></label>
          <span class="picker-unit">min</span>
        </div>
      </section>

      <section class="picker-section" id="picker-categories-section">${categoriesHTML()}</section>

      <section class="picker-section">
        <div class="picker-section-head"><div class="picker-section-title">Complexity</div></div>
        <div class="pill-row" id="picker-complexity">${pillRow(COMPLEXITIES, state.complexity)}</div>
      </section>
    </div>

    <div class="picker-footer">
      <button type="button" class="btn btn-outline" id="picker-clear-btn">Clear All</button>
      <span class="picker-count" id="picker-count"></span>
      <button type="button" class="btn btn-primary" id="picker-apply-btn">Show Games</button>
    </div>
  `;

  wireFilters();
  updateCount();
}

function activate(container, val) {
  container.querySelectorAll(".picker-pill").forEach((b) =>
    b.classList.toggle("active", b.dataset.val === val)
  );
}

/** Re-render just one section (keeps the modal's scroll position). */
function refreshSection(id, html, wire) {
  const el = content().querySelector(id);
  el.innerHTML = html();
  wire();
  updateCount();
}

function wirePlayers() {
  content().querySelector("#picker-players").addEventListener("click", (e) => {
    const btn = e.target.closest(".picker-pill");
    if (!btn) return;
    const val = btn.dataset.val;
    if (val === "any") {
      state.playerMode = "any";
      state.playerRangePending = false;
    } else if (val === "other") {
      state.playerMode = "exact";
      state.playerRangePending = false;
      if (state.playerCount >= 1 && state.playerCount <= 10) state.playerCount = 12;
    } else {
      const num = parseInt(val, 10);
      if (!state.playerRangePending) {
        state.playerMode = "range";
        state.playerMin = state.playerMax = state.playerCount = num;
        state.playerRangePending = true;
      } else {
        if (num < state.playerMin) {
          state.playerMax = state.playerMin;
          state.playerMin = num;
        } else {
          state.playerMax = num;
        }
        state.playerRangePending = false;
      }
    }
    refreshSection("#picker-players-section", playersHTML, wirePlayers);
  });

  const inputEl = content().querySelector("#picker-player-count");
  const setCount = (v) => {
    state.playerCount = v;
    inputEl.value = v;
    updateCount();
  };
  content().querySelector("#picker-stepper-minus").addEventListener("click", () => {
    const v = parseInt(inputEl.value, 10) || 1;
    if (v > 1) setCount(v - 1);
  });
  content().querySelector("#picker-stepper-plus").addEventListener("click", () => {
    setCount((parseInt(inputEl.value, 10) || 1) + 1);
  });
  inputEl.addEventListener("input", (e) => {
    state.playerCount = parseInt(e.target.value, 10) || 0;
    updateCount();
  });
}

function wireCategories() {
  content().querySelector("#picker-categories").addEventListener("click", (e) => {
    const btn = e.target.closest(".picker-pill");
    if (!btn) return;
    if (btn.id === "picker-toggle-categories") {
      state.categoriesExpanded = !state.categoriesExpanded;
    } else if (!btn.dataset.cat) {
      state.categories.clear();
    } else {
      const c = btn.dataset.cat;
      state.categories.has(c) ? state.categories.delete(c) : state.categories.add(c);
    }
    refreshSection("#picker-categories-section", categoriesHTML, wireCategories);
  });
}

function wireFilters() {
  content().querySelector("#picker-apply-btn").addEventListener("click", () => {
    const chosen = state;
    const cb = applyFilters;
    closePicker();
    cb && cb(chosen);
  });
  content().querySelector("#picker-clear-btn").addEventListener("click", () => {
    state = defaultState();
    renderFilters();
  });

  wirePlayers();
  wireCategories();

  const duration = content().querySelector("#picker-duration");
  duration.addEventListener("click", (e) => {
    const btn = e.target.closest(".picker-pill");
    if (!btn) return;
    state.duration = btn.dataset.val;
    activate(duration, state.duration);
    content().querySelector("#picker-custom-wrap").hidden = state.duration !== "custom";
    updateCount();
  });
  content().querySelector("#picker-custom-lo").addEventListener("input", (e) => {
    state.customLo = parseInt(e.target.value, 10) || 0;
    updateCount();
  });
  content().querySelector("#picker-custom-hi").addEventListener("input", (e) => {
    state.customHi = parseInt(e.target.value, 10) || 0;
    updateCount();
  });

  const cx = content().querySelector("#picker-complexity");
  cx.addEventListener("click", (e) => {
    const btn = e.target.closest(".picker-pill");
    if (!btn) return;
    state.complexity = btn.dataset.val;
    activate(cx, state.complexity);
    updateCount();
  });
}

/* ---------- view: random pick (wheel + reveal) ---------- */

function pickRandom() {
  const matches = pool;
  if (matches.length === 0) {
    renderEmpty();
    return;
  }
  const chosen = matches[Math.floor(Math.random() * matches.length)];
  if (matches.length === 1 || reduceMotion()) {
    renderResult(chosen, matches);
    return;
  }
  runReel(matches, chosen);
}

/* ---------- spinning wheel ---------- */

const WHEEL_MAX_SLICES = 12;
const WHEEL_COLORS = ["#2563eb", "#7c3aed", "#db2777", "#dc2626", "#ea580c", "#16a34a", "#0891b2", "#4f46e5"];
const SPIN_MS = 4600;

const polar = (r, deg) => {
  const rad = (deg * Math.PI) / 180;
  return `${(r * Math.sin(rad)).toFixed(2)},${(-r * Math.cos(rad)).toFixed(2)}`;
};

const shortLabel = (t, max) => (t.length > max ? t.slice(0, max - 1).trimEnd() + "…" : t);

/** Up to 12 slices: the chosen game plus random others, in shuffled order. */
function wheelSlices(matches, chosen) {
  const others = matches.filter((g) => g.id !== chosen.id);
  for (let i = others.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [others[i], others[j]] = [others[j], others[i]];
  }
  const slices = [chosen, ...others.slice(0, WHEEL_MAX_SLICES - 1)];
  for (let i = slices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [slices[i], slices[j]] = [slices[j], slices[i]];
  }
  return slices;
}

function wheelSVG(slices) {
  const n = slices.length;
  const seg = 360 / n;
  const R = 92;
  const P = WHEEL_COLORS.length;
  const fontSize = n <= 4 ? 9 : n <= 8 ? 7.5 : 6.5;
  const maxChars = n <= 4 ? 13 : 16;

  const parts = slices.map((g, i) => {
    const a0 = i * seg;
    const a1 = a0 + seg;
    const mid = a0 + seg / 2;
    // Never let the last slice match the first one's color.
    const color = i === n - 1 && n > 1 && n % P === 1 ? WHEEL_COLORS[3] : WHEEL_COLORS[i % P];
    const path = n === 1
      ? `<circle r="${R}" fill="${color}"/>`
      : `<path d="M0,0 L${polar(R, a0)} A${R},${R} 0 ${seg > 180 ? 1 : 0} 1 ${polar(R, a1)} Z" fill="${color}"/>`;
    return `
      <g class="wheel-slice" data-i="${i}">
        ${path}
        <text transform="rotate(${mid - 90})" x="${R - 8}" y="0" text-anchor="end" dominant-baseline="central"
              font-size="${fontSize}">${esc(shortLabel(g.title, maxChars))}</text>
      </g>`;
  });

  const pegs = slices
    .map((_, i) => `<circle class="wheel-peg" cx="${polar(R + 3.5, i * seg).split(",")[0]}" cy="${polar(R + 3.5, i * seg).split(",")[1]}" r="1.8"/>`)
    .join("");

  return `
    <svg class="wheel-svg" viewBox="-100 -100 200 200" aria-hidden="true">
      <circle class="wheel-rim" r="${R + 3.5}"/>
      ${parts.join("")}
      <circle class="wheel-shine" r="${R}"/>
      ${pegs}
    </svg>`;
}

function runReel(matches, chosen) {
  const slices = wheelSlices(matches, chosen);
  const n = slices.length;
  const seg = 360 / n;
  const win = slices.findIndex((g) => g.id === chosen.id);

  content().innerHTML = `
    <div class="picker-wheel-wrap">
      <div class="wheel-stage">
        <div class="wheel-pointer" aria-hidden="true"></div>
        <div class="wheel-rotor">${wheelSVG(slices)}</div>
        <div class="wheel-hub" aria-hidden="true">${icon("dice", "icon-md")}</div>
      </div>
      <p class="wheel-caption" aria-live="polite">Spinning…</p>
      ${matches.length > n ? `<p class="wheel-note">${n} of ${matches.length} games on the wheel, every one has a fair shot</p>` : ""}
    </div>`;

  const rotor = content().querySelector(".wheel-rotor");
  const pointer = content().querySelector(".wheel-pointer");
  const caption = content().querySelector(".wheel-caption");

  // Land the winning slice's middle under the pointer (with a little jitter
  // so it doesn't always stop dead center), after 6–8 full turns.
  const jitter = (Math.random() - 0.5) * seg * 0.7;
  const turns = 6 + Math.floor(Math.random() * 3);
  const target = turns * 360 - (win * seg + seg / 2) - jitter;

  requestAnimationFrame(() => {
    rotor.style.transition = `transform ${SPIN_MS}ms cubic-bezier(0.1, 0.75, 0.12, 1)`;
    rotor.style.transform = `rotate(${target}deg)`;
  });

  // Follow the rotor: name the slice under the pointer and flick the pointer
  // each time a peg passes it.
  let lastIdx = -1;
  let done = false;
  const follow = () => {
    if (!overlay || done) return;
    const m = getComputedStyle(rotor).transform;
    if (m && m !== "none") {
      const [a, b] = m.slice(m.indexOf("(") + 1).split(",").map(parseFloat);
      const deg = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      const idx = Math.floor(((360 - deg) % 360) / seg) % n;
      if (idx !== lastIdx) {
        lastIdx = idx;
        caption.textContent = slices[idx].title;
        pointer.classList.remove("tick");
        void pointer.offsetWidth;
        pointer.classList.add("tick");
      }
    }
    requestAnimationFrame(follow);
  };
  requestAnimationFrame(follow);

  const finish = () => {
    if (done || !overlay) return;
    done = true;
    caption.textContent = chosen.title;
    caption.classList.add("landed");
    content().querySelector(`.wheel-slice[data-i="${win}"]`)?.classList.add("winner");
    content().querySelector(".wheel-stage")?.classList.add("landed");
    setTimeout(() => overlay && renderResult(chosen, matches), 900);
  };
  rotor.addEventListener("transitionend", finish, { once: true });
  setTimeout(finish, SPIN_MS + 300); // in case transitionend never fires
}

function renderResult(game, matches) {
  const singleMatch = matches.length === 1;

  content().innerHTML = `
    <div class="picker-result">
      <div class="picker-result-head">
        <p class="picker-result-kicker">${singleMatch ? "Only one game in your list. It was meant to be." : "The wheel has spoken"}</p>
        <div class="picker-result-actions">
          ${singleMatch ? "" : `
          <button type="button" class="btn btn-primary btn-icon" id="picker-again">
            ${icon("refresh", "icon-md")}
            Spin Again
          </button>`}
          <button type="button" class="btn btn-outline" id="picker-close">Close</button>
        </div>
      </div>
      <div class="picker-result-details">${detailsHTML(game)}</div>
    </div>`;

  wireDetails(content(), game);
  content().querySelector("#picker-again")?.addEventListener("click", pickRandom);
  content().querySelector("#picker-close").addEventListener("click", closePicker);

  if (!reduceMotion()) spawnConfetti();
}

function spawnConfetti() {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 40; i++) {
    const piece = document.createElement("div");
    piece.className = "confetti-piece";
    piece.style.left = Math.random() * 100 + "%";
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    const dur = 1.8 + Math.random() * 1.4;
    piece.style.animationDuration = dur + "s";
    piece.style.animationDelay = Math.random() * 0.4 + "s";
    piece.style.transform = `rotate(${Math.random() * 360}deg)`;
    piece.addEventListener("animationend", () => piece.remove());
    frag.appendChild(piece);
  }
  // Fixed-position, on <body>: full-screen effect with no modal scroll expansion.
  document.body.appendChild(frag);
}

/* ---------- view: empty state ---------- */

function renderEmpty() {
  content().innerHTML = `
    <div class="picker-empty">
      <div class="picker-empty-icon">
        ${icon("alert", "icon-hero")}
      </div>
      <h3>Nothing to pick from</h3>
      <p>Your current search and filters hide every game. Loosen them up, then roll again.</p>
      <div class="picker-result-actions">
        <button type="button" class="btn btn-primary" id="picker-empty-close">Got It</button>
      </div>
    </div>`;

  content().querySelector("#picker-empty-close").addEventListener("click", closePicker);
}
