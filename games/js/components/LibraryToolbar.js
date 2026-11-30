/**
 * The row under the hero: search on the left, filters / view /
 * sort / Pick a Game on the right, and the preset filter chips underneath.
 */
import { icon } from "../icons.js";
import { SearchBox } from "./SearchBox.js";
import { ViewToggle } from "./ViewToggle.js";
import { SortSelect } from "./SortSelect.js";
import { PresetFilters } from "./PresetFilters.js";

export function PickButton() {
  return `
    <button type="button" id="pick-a-game-btn" class="btn btn-primary btn-icon">
      ${icon("dice", "icon-md")}
      Pick a Game
    </button>
  `;
}

export function FiltersButton() {
  return `
    <button type="button" id="filters-btn" class="btn btn-secondary btn-icon filters-btn"
            aria-pressed="false" title="Filter by players, play time, category and complexity">
      ${icon("filter", "icon-md")}
      Filters
      <span class="filters-badge" id="filters-badge" hidden></span>
    </button>
  `;
}

export function LibraryToolbar() {
  return `
    <div class="library-toolbar">
      ${SearchBox()}
      <div class="toolbar-controls">
        ${FiltersButton()}
        ${ViewToggle()}
        ${SortSelect()}
        ${PickButton()}
      </div>
      ${PresetFilters()}
    </div>
  `;
}
