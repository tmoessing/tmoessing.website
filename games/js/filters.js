/**
 * Pure helpers for the game library: matching predicate, sort
 * comparators, shuffle, label/markup builders, and a generated cover
 * placeholder. No DOM access, no imports — safe to reuse anywhere.
 */

/** Escape a string for safe use inside an HTML attribute or text node. */
export function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const COMPLEXITY_RANK = { easy: 0, medium: 1, heavy: 2 };
const COMPLEXITY_LABEL = { easy: "Easy", medium: "Medium", heavy: "Involved" };

export function complexityLabel(c) {
  return COMPLEXITY_LABEL[c] || c || "";
}

/**
 * Resolve a duration filter into a { lo, hi } minute bucket, or null for "any".
 * Buckets: u30 / 30-60 / 60-90 / 30-90 / 90+ / custom / any.
 */
export function durationBucket(filters) {
  switch (filters.duration) {
    case "u30": return { lo: 0, hi: 30 };
    case "30-60": return { lo: 30, hi: 60 };
    case "60-90": return { lo: 60, hi: 90 };
    case "30-90": return { lo: 30, hi: 90 };
    case "90+": return { lo: 90, hi: Infinity };
    case "custom": {
      const lo = Number.isFinite(filters.customLo) ? filters.customLo : 0;
      const hi = Number.isFinite(filters.customHi) ? filters.customHi : Infinity;
      return { lo, hi };
    }
    default: return null; // "any"
  }
}

/**
 * Does a game satisfy the current filter state?
 *
 * players:
 *   any     -> always
 *   exact   -> game range covers the count (min <= n <= max)
 *   minimum -> game supports at least n players (max >= n)
 *   maximum -> game is playable with at most n players (min <= n)
 * duration: overlap between game [playtimeMin, playtimeMax] and the bucket.
 * categories: OR — game has at least one selected category (empty set => any).
 * complexity: exact match, or "any".
 */
export function matchGame(game, filters) {
  // Players
  const n = Number(filters.playerCount);
  switch (filters.playerMode) {
    case "exact":
      if (!(game.minPlayers <= n && n <= game.maxPlayers)) return false;
      break;
    case "range": {
      const min = Number(filters.playerMin);
      const max = Number(filters.playerMax);
      if (!(game.minPlayers <= max && game.maxPlayers >= min)) return false;
      break;
    }
    case "minimum":
      if (!(game.maxPlayers >= n)) return false;
      break;
    case "maximum":
      if (!(game.minPlayers <= n)) return false;
      break;
    default:
      break; // "any"
  }

  // Duration (overlap of intervals)
  const bucket = durationBucket(filters);
  if (bucket) {
    if (!(game.playtimeMin <= bucket.hi && game.playtimeMax >= bucket.lo)) return false;
  }

  // Categories (OR across the selected set)
  if (filters.categories && filters.categories.size > 0) {
    const has = (game.categories || []).some((c) => filters.categories.has(c));
    if (!has) return false;
  }

  // Complexity
  if (filters.complexity && filters.complexity !== "any") {
    if (game.complexity !== filters.complexity) return false;
  }

  return true;
}

const avgPlaytime = (g) => (g.playtimeMin + g.playtimeMax) / 2;

/**
 * Return a new, sorted array. key: alpha | playtime | players | complexity.
 * Personal favorites always come first, sorted the same way among themselves.
 */
export function sortGames(games, key) {
  const arr = [...games];
  switch (key) {
    case "playtime":
      arr.sort((a, b) => avgPlaytime(a) - avgPlaytime(b));
      break;
    case "players":
      arr.sort((a, b) => a.maxPlayers - b.maxPlayers || a.minPlayers - b.minPlayers);
      break;
    case "complexity":
      arr.sort(
        (a, b) =>
          COMPLEXITY_RANK[a.complexity] - COMPLEXITY_RANK[b.complexity] ||
          (a.bggWeight ?? 0) - (b.bggWeight ?? 0) ||
          a.title.localeCompare(b.title, undefined, { numeric: true })
      );
      break;
    case "alpha":
    default:
      arr.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true }));
      break;
  }
  // Stable sort: favorites float to the top, each group keeps the order above.
  arr.sort((a, b) => (b.favorite ? 1 : 0) - (a.favorite ? 1 : 0));
  return arr;
}

/** Fisher-Yates shuffle. Returns a new array. */
export function shuffle(games) {
  const arr = [...games];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Consistent tag colors matching the rest of the site (mirrors
 * Renderer.getTagStyle): a hash maps each tag onto the --tag-1..8 palette,
 * exposed as .tag-color-N classes in games.css.
 */
export function tagColorClass(tagName) {
  if (!tagName) return "";
  let hash = 0;
  for (let i = 0; i < tagName.length; i++) {
    hash = tagName.charCodeAt(i) + ((hash << 5) - hash);
  }
  return `tag-color-${(Math.abs(hash) % 8) + 1}`;
}

/** A colored tag pill. */
export function tagPill(tag) {
  return `<span class="skill-tag ${tagColorClass(tag)}">${esc(tag)}</span>`;
}

/** "4–7" or "4" when min and max match. */
export function playersLabel(g) {
  return g.minPlayers === g.maxPlayers ? `${g.minPlayers}` : `${g.minPlayers}–${g.maxPlayers}`;
}

/** "20–40 min" or "30 min" when min and max match. */
export function playtimeLabel(g) {
  return g.playtimeMin === g.playtimeMax
    ? `${g.playtimeMin} min`
    : `${g.playtimeMin}–${g.playtimeMax} min`;
}

/** Complexity badge (Easy / Medium / Involved), or "" when unset. */
export function complexityBadge(g) {
  return g.complexity
    ? `<span class="complexity-badge ${esc(g.complexity)}">${esc(complexityLabel(g.complexity))}</span>`
    : "";
}

/**
 * Generate an inline SVG data-URI cover from a game's title, so the grid and
 * reveal look complete with zero image files. Real covers drop in later by
 * setting `cover` on the data — no code change needed.
 */
export function placeholderDataURI(title) {
  const t = title || "Game";
  let hash = 0;
  for (let i = 0; i < t.length; i++) hash = t.charCodeAt(i) + ((hash << 5) - hash);
  const hue = Math.abs(hash) % 360;
  const initials = t
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hue},58%,52%)"/>` +
    `<stop offset="1" stop-color="hsl(${(hue + 45) % 360},58%,38%)"/>` +
    `</linearGradient></defs>` +
    `<rect width="400" height="300" fill="url(#g)"/>` +
    `<text x="50%" y="50%" font-family="Segoe UI, system-ui, sans-serif" font-size="110" ` +
    `font-weight="700" fill="rgba(255,255,255,0.92)" text-anchor="middle" ` +
    `dominant-baseline="central">${esc(initials)}</text></svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}

/** Gold star shown next to a personal favorite's title ("" for everyone else). */
export function favoriteStar(game, sizeClass = "") {
  if (!game.favorite) return "";
  return `<span class="favorite-star" title="Personal favorite" role="img" aria-label="Personal favorite"><svg class="icon gi ${sizeClass}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l2.94 5.96 6.56.95-4.75 4.63 1.12 6.54L12 17.5l-5.87 3.08 1.12-6.54L2.5 9.41l6.56-.95L12 2.5z"/></svg></span>`;
}
