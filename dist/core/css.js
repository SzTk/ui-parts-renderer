// Part-written CSS is accepted or refused as text, never rewritten: with the
// backslash refused a name cannot be disguised, so this does not depend on how a
// browser parses. Rationale: docs/research/2026-12-07-ui-parts-css/.
export const CSS_AT_RULES = ["keyframes", "container", "media", "supports"];
/** None of these can fetch anything. `url`, `image-set`, `src` and `attr` are absent. */
export const CSS_FUNCTIONS = [
    // values
    "var",
    "calc",
    "min",
    "max",
    "clamp",
    "round",
    "abs",
    "counter",
    "counters",
    // colours and gradients
    "rgb",
    "rgba",
    "hsl",
    "hsla",
    "hwb",
    "lab",
    "lch",
    "oklab",
    "oklch",
    "color-mix",
    "light-dark",
    "linear-gradient",
    "radial-gradient",
    "conic-gradient",
    "repeating-linear-gradient",
    "repeating-radial-gradient",
    // transforms, shapes, easing
    "translate",
    "translatex",
    "translatey",
    "translatez",
    "translate3d",
    "rotate",
    "rotatex",
    "rotatey",
    "rotatez",
    "scale",
    "scalex",
    "scaley",
    "scale3d",
    "skew",
    "skewx",
    "skewy",
    "matrix",
    "perspective",
    "circle",
    "ellipse",
    "inset",
    "polygon",
    "cubic-bezier",
    "steps",
    "linear",
    // layout
    "repeat",
    "minmax",
    "fit-content",
    // filters
    "blur",
    "brightness",
    "contrast",
    "drop-shadow",
    "grayscale",
    "hue-rotate",
    "invert",
    "opacity",
    "saturate",
    "sepia",
    // selectors and queries
    "not",
    "is",
    "where",
    "has",
    "nth-child",
    "nth-of-type",
    "nth-last-child",
    "nth-last-of-type",
    "style",
];
const atRules = new Set(CSS_AT_RULES);
const functions = new Set(CSS_FUNCTIONS);
// Each reaches outside the part's own shadow root.
const FORBIDDEN = [":host", "::slotted", "::part", "view-transition"];
/** Why this CSS may not be used, or null when it may. */
export function checkCss(text) {
    if (text.includes("\\"))
        return "backslash";
    for (const [, name] of text.matchAll(/@([-\w\u0080-￿]*)/g)) {
        if (!atRules.has(name.toLowerCase()))
            return `@${name}`;
    }
    // Only where a word starts, or a long word is scanned from each of its letters.
    for (const [, name] of text.matchAll(/(?<![-\w\u0080-￿])([-\w\u0080-￿]+)\(/g)) {
        if (!functions.has(name.toLowerCase()))
            return `${name}()`;
    }
    return FORBIDDEN.find((word) => text.toLowerCase().includes(word)) ?? null;
}
