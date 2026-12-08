/**
 * Factory for a single meal card. Cover on the left, info on the right, with
 * emoji info-chips (prep time / cost / servings) and colored category chips.
 * The course (Breakfast, Main Course, …) shows as an icon-only chip.
 * The whole card is a keyboard-operable button that opens the details modal.
 */
import {
  esc,
  getTagStyle,
  placeholderDataURI,
  minutesLabel,
  money,
  servingsLabel
} from "./util.js";
import { icon } from "./icons.js";

/** Course categories that show as an icon instead of their name. */
const COURSE_ICONS = {
  Breakfast: "eggFried",
  "Main Course": "cookingPot",
  Dessert: "cakeSlice",
  "Side Dish": "salad",
  Snack: "popcorn"
};

export function createMealCard(meal) {
  const card = document.createElement("article");
  card.className = "meal-card";
  card.dataset.slug = meal.slug;
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `View recipe for ${meal.title}`);

  const cover = meal.image || placeholderDataURI(meal);
  const fallback = placeholderDataURI(meal);

  const cats = (meal.categories || [])
    .slice(0, 3)
    .map((c) => {
      const s = getTagStyle(c);
      if (COURSE_ICONS[c]) {
        return `<span class="skill-tag course-icon-chip" title="${esc(c)}" role="img" aria-label="${esc(c)}" style="background:${s.bg};color:${s.text};border-color:transparent;">${icon(COURSE_ICONS[c])}</span>`;
      }
      return `<span class="skill-tag" style="background:${s.bg};color:${s.text};border-color:transparent;">${icon("tag")}${esc(c)}</span>`;
    })
    .join("");

  card.innerHTML = `
    <div class="meal-cover-wrap">
      <img class="meal-cover" src="${esc(cover)}" alt="${esc(meal.title)}"
           loading="lazy" onerror="this.onerror=null;this.src='${esc(fallback)}';">
    </div>
    <div class="meal-card-body">
      <h3 class="meal-title">${esc(meal.title)}${meal.hidden === true ? ` <span class="meal-hidden-badge" title="Hidden: only shown with ?hidden in the address">${icon("eyeOff")}Hidden</span>` : ""}</h3>
      <p class="meal-desc">${esc(meal.description || "")}</p>
      <div class="meal-chips">
        <span class="meal-chip" title="Prep time">${icon("clock")} ${esc(minutesLabel(meal.prepTime))}</span>
        <span class="meal-chip" title="Estimated cost">${icon("dollar")} ${esc(money(meal.estimatedCost))}</span>
        <span class="meal-chip" title="Servings">${icon("utensils")} ${esc(servingsLabel(meal.servings))}</span>
      </div>
      ${cats ? `<div class="meal-cat-chips card-tags">${cats}</div>` : ""}
      ${meal.walmart && meal.walmart.length ? `<div class="meal-card-actions">
        <button class="btn btn-secondary btn-sm meal-cart-btn" type="button" aria-label="Add to Walmart cart: ${esc(meal.title)}">${icon("cart")}<span class="meal-cart-label">Add to <span class="meal-cart-store">Walmart </span>cart</span></button>
      </div>` : ""}
    </div>
  `;

  const open = (opts) => {
    if (typeof window.__openMealDetails === "function") window.__openMealDetails(meal, opts);
  };
  card.addEventListener("click", () => open());
  card.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      open();
    }
  });

  // The cart button opens the recipe with its Walmart checklist showing.
  const cartBtn = card.querySelector(".meal-cart-btn");
  if (cartBtn) {
    cartBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      open({ showCart: true });
    });
    cartBtn.addEventListener("keydown", (e) => e.stopPropagation());
  }

  return card;
}
