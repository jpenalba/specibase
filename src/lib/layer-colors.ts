import { LayerShape, LAYER_SHAPES } from "./layer-shapes";

// Fixed categorical order (never cycled/reassigned per-selection). 18
// chromatic colors — six hues (blue, green, gold, orange, red, purple),
// each as a light/medium/dark triplet so a hue stays identifiable even
// before shape comes into play — plus black/white/grey at the end;
// "main database" always takes slot 1, projects/collections/categories
// take slot 2+ in listed order. Black/white/grey are achromatic, so
// they're not competing with any hue for distinctness, but every marker
// also carries a pickable *shape* (see layer-shapes.ts) regardless: two
// layers whose colors read close under color-blindness, or share no hue
// to compare at all, still don't collide once shape is different. Point
// layers on a map are an all-pairs case (any two visible layers can sit
// side by side), which no fixed palette clears past a handful of slots —
// color narrows it down, shape disambiguates the rest.
const BLACK_HEX = "#000000";
const WHITE_HEX = "#ffffff";
const GREY_HEX = "#6b7280";

const CATEGORICAL_HEX = [
  "#69a9d6", // blue (light)
  "#2878b8", // blue (medium)
  "#174a78", // blue (dark)
  "#75b98a", // green (light)
  "#2e8b57", // green (medium)
  "#185c38", // green (dark)
  "#e2bd4b", // gold (light)
  "#c99a00", // gold (medium)
  "#8f6b00", // gold (dark)
  "#e39a55", // orange (light)
  "#c56a24", // orange (medium)
  "#874316", // orange (dark)
  "#e47772", // red (light)
  "#c84343", // red (medium)
  "#8f252b", // red (dark)
  "#b08ad5", // purple (light)
  "#8152b5", // purple (medium)
  "#542d83", // purple (dark)
  BLACK_HEX,
  WHITE_HEX,
  GREY_HEX,
];

export const MAIN_DATABASE_COLOR = CATEGORICAL_HEX[0];

export function colorForProjectIndex(index: number): string {
  // Slot 0 is reserved for "main database" — projects start at slot 1 and
  // wrap around (with reduced distinctness) past the palette's length.
  return CATEGORICAL_HEX[(index % (CATEGORICAL_HEX.length - 1)) + 1];
}

// The same palette, offered as manual picks for a layer's map color —
// deliberately the same basic set used for the automatic assignment above,
// not a separate wider picker.
export const PICKABLE_LAYER_COLORS = CATEGORICAL_HEX;

// Auto-assigns a color to the Nth distinct value of a project's chosen
// marker-style field (species, country, ...) that hasn't been manually
// picked — unlike colorForProjectIndex, there's no reserved "main database"
// slot 0 here, since every value is on equal footing.
export function colorForCategoryIndex(index: number): string {
  return CATEGORICAL_HEX[index % CATEGORICAL_HEX.length];
}

// Once every color in the palette is used, a category doesn't just repeat
// a color silently — it moves on to the next shape too (see
// resolveCategoryStyles), so a marker-style field with more distinct
// values than colors still reads as visually distinct (color, shape)
// pairs. Combinations only start repeating past palette-length ×
// shape-count categories (21 × 7 = 147 here).
export function shapeForCategoryIndex(index: number): LayerShape {
  const shapeIndex = Math.floor(index / CATEGORICAL_HEX.length) % LAYER_SHAPES.length;
  return LAYER_SHAPES[shapeIndex];
}

// Shared by anything drawing a legend swatch on an HTML5 canvas or into a
// jsPDF page, both of which want [r,g,b] rather than a hex string.
export function hexToRgb(hex: string): [number, number, number] {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return match
    ? [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)]
    : [0, 0, 0];
}

// Every marker's outline is white, except the white marker itself: a
// white ring around a white fill would be invisible, so that one gets
// the palette's grey instead.
export function strokeColorFor(hex: string): string {
  return hex.toLowerCase() === WHITE_HEX ? GREY_HEX : WHITE_HEX;
}
