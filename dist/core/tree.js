// Everything a part returns is untrusted. This turns it into a closed subset of
// HTML: tags and attributes not listed here are dropped, CSS is checked, and the
// buttons that send something are taken out for the host to draw itself.
import { checkCss } from "./css.js";
const HTML_TAGS = [
    "div",
    "span",
    "p",
    "h3",
    "h4",
    "strong",
    "em",
    "small",
    "br",
    "hr",
    "ul",
    "ol",
    "li",
    "figure",
    "figcaption",
    "table",
    "caption",
    "thead",
    "tbody",
    "tr",
    "th",
    "td",
    "img",
    "a",
    "button",
    "input",
    "select",
    "option",
    "textarea",
    "label",
    "camera",
];
export const SVG_TAGS = [
    "svg",
    "g",
    "path",
    "rect",
    "circle",
    "ellipse",
    "line",
    "polyline",
    "polygon",
    "text",
    "tspan",
];
export const TAGS = [...HTML_TAGS, ...SVG_TAGS, "style"];
const SVG_ATTRIBUTES = [
    "x",
    "y",
    "x1",
    "y1",
    "x2",
    "y2",
    "cx",
    "cy",
    "r",
    "rx",
    "ry",
    "dx",
    "dy",
    "width",
    "height",
    "viewBox",
    "preserveAspectRatio",
    "d",
    "points",
    "transform",
    "fill",
    "fill-opacity",
    "fill-rule",
    "opacity",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "stroke-dashoffset",
    "text-anchor",
    "dominant-baseline",
    "font-size",
    "font-weight",
];
export const CAMERA_CAPTURE_VALUES = {
    "capture-variant": ["outline", "primary"],
    "capture-shape": ["rounded", "pill"],
};
/** Attribute names by tag; `*` applies to all, `svg` to every SVG tag. */
export const ATTRIBUTES = {
    "*": ["class", "id", "style", "aria-label"],
    img: ["src", "alt"],
    a: ["href"],
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
    label: ["for"],
    button: ["data-action", "data-local", "data-arg", "data-variant", "disabled"],
    input: ["type", "name", "placeholder", "value"],
    camera: ["name", ...Object.keys(CAMERA_CAPTURE_VALUES)],
    select: ["name", "placeholder"],
    textarea: ["name", "placeholder"],
    option: ["value"],
    svg: SVG_ATTRIBUTES,
};
export const INPUT_TYPES = ["text", "number", "date", "radio", "checkbox"];
const CONTROLS = new Set(["input", "select", "textarea", "camera"]);
export const VOID = new Set(["br", "hr", "img", "input"]);
const MAX_NODES = 5000;
const MAX_DEPTH = 30;
const MAX_TEXT = 5000;
const MAX_PATH = 20_000;
export const MAX_STYLE = 20_000;
const MAX_STYLES = 10;
const MAX_LABEL = 40;
const MAX_WARNINGS = 20;
// Text and attribute values together.
const MAX_CHARS = 1_000_000;
const isRecord = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
export function textContent(node) {
    return typeof node === "string" ? node : node.children.map(textContent).join("");
}
// A Worker can send one object shared by thousands of elements: small to send,
// huge to walk. So nothing here does unbounded work per element.
function styleText(children) {
    let text = "";
    if (!Array.isArray(children))
        return text;
    const count = Math.min(children.length, MAX_NODES);
    for (let i = 0; i < count && text.length <= MAX_STYLE; i++) {
        if (typeof children[i] === "string")
            text += children[i];
    }
    return text;
}
export function sanitizeTree(raw, urls) {
    const styles = [];
    const actions = [];
    const warnings = new Set();
    const warn = (message) => {
        if (warnings.size < MAX_WARNINGS)
            warnings.add(message.slice(0, 200));
    };
    // One budget for the whole tree, so wide, deep or cyclic input terminates.
    let budget = MAX_NODES;
    // And one for the characters kept: the browser has to draw all of them.
    let chars = MAX_CHARS;
    const keep = (text) => {
        if (text.length > chars) {
            warn("文字が多すぎるため、一部を省きました");
            return false;
        }
        chars -= text.length;
        return true;
    };
    let styleTags = 0;
    const checked = new Map();
    const reported = new WeakSet();
    const node = (value, depth) => {
        if (budget <= 0 || depth > MAX_DEPTH) {
            warn("要素が多すぎるか深すぎるため、一部を省きました");
            return null;
        }
        budget--;
        if (typeof value === "string") {
            const text = value.slice(0, MAX_TEXT);
            return keep(text) ? text : null;
        }
        if (typeof value === "number")
            return String(value);
        return isRecord(value) ? element(value, depth) : null;
    };
    const children = (value, depth) => {
        const out = [];
        if (!Array.isArray(value.children))
            return out;
        for (const child of value.children) {
            if (budget <= 0) {
                warn("要素が多すぎるか深すぎるため、一部を省きました");
                break;
            }
            const n = node(child, depth + 1);
            if (n !== null)
                out.push(n);
        }
        return out;
    };
    const css = (text, where) => {
        if (text.length > MAX_STYLE) {
            warn(`${where} が長すぎるため使いません`);
            return false;
        }
        let reason = checked.get(text);
        if (reason === undefined)
            checked.set(text, (reason = checkCss(text)));
        if (reason)
            warn(`${where} を使いません（${reason}）`);
        return !reason;
    };
    const element = (value, depth) => {
        const tag = TAGS.find((t) => t === value.type);
        if (!tag) {
            // Not String(): an object may refuse to become text.
            const name = typeof value.type === "string" ? value.type.slice(0, 40) : "?";
            warn(`<${name}> は使えないタグです`);
            return null;
        }
        if (tag === "style") {
            if (++styleTags > MAX_STYLES) {
                warn(`style タグは ${MAX_STYLES} 個までです`);
                return null;
            }
            const text = styleText(value.children);
            if (css(text, "style タグ") && keep(text))
                styles.push(text);
            return null;
        }
        const attrs = attributes(tag, isRecord(value.props) ? value.props : {});
        if (CONTROLS.has(tag)) {
            if (!/^[A-Za-z]\w{0,63}$/.test(attrs.name ?? "")) {
                warn(`<${tag}> には英字で始まる name が必要です`);
                return null;
            }
            if (tag === "input") {
                attrs.type ??= "text";
                if (!INPUT_TYPES.includes(attrs.type)) {
                    warn(`input の type="${attrs.type.slice(0, 20)}" は使えません`);
                    return null;
                }
                const choice = attrs.type === "radio" || attrs.type === "checkbox";
                if (!choice && "value" in attrs) {
                    warn("入力の初期値は指定できません（input の value）");
                    delete attrs.value;
                }
                if (choice)
                    attrs.value ??= "on";
            }
        }
        let inner = [];
        if (!VOID.has(tag))
            inner = children(value, depth);
        if (tag === "textarea" && inner.length > 0) {
            warn("入力の初期値は指定できません（textarea の中身）");
            inner = [];
        }
        if (tag === "option") {
            inner = [inner.map(textContent).join("")];
            attrs.value ??= textContent(inner[0]).trim();
        }
        return { tag, attrs, children: inner };
    };
    const attributes = (tag, props) => {
        const svg = SVG_TAGS.includes(tag);
        const own = (svg ? ATTRIBUTES.svg : ATTRIBUTES[tag]) ?? [];
        const allowed = [...ATTRIBUTES["*"], ...own];
        const out = {};
        // Looks up the listed names only; the others are reported below.
        for (const name of allowed) {
            const given = Object.hasOwn(props, name) ? props[name] : undefined;
            if (given == null || given === false)
                continue;
            const captureValues = tag === "camera" ? CAMERA_CAPTURE_VALUES[name] : undefined;
            if (captureValues && (typeof given !== "string" || !captureValues.includes(given))) {
                warn(`<camera> の ${name} に使える値は ${captureValues.join(" / ")} です`);
                continue;
            }
            if (typeof given !== "string" && typeof given !== "number" && given !== true)
                continue;
            const value = given === true ? "" : String(given);
            if (name === "src" || name === "href") {
                if (!urls.has(value)) {
                    warn(`${tag} の ${name} に使えるのは、引数にある http(s) の URL だけです`);
                    continue;
                }
            }
            else if (name === "style") {
                if (!css(value, `${tag} の style`))
                    continue;
            }
            else {
                if (value.length > (name === "d" || name === "points" ? MAX_PATH : MAX_TEXT)) {
                    warn(`${tag} の ${name} が長すぎるため使いません`);
                    continue;
                }
                // SVG attributes are read as CSS values, so they could name a URL too.
                if (svg && !ATTRIBUTES["*"].includes(name) && !css(value, `${tag} の ${name}`))
                    continue;
            }
            if (keep(value))
                out[name] = value;
        }
        // Once per object, however many elements share it.
        if (!reported.has(props)) {
            reported.add(props);
            for (const name of Object.keys(props)) {
                if (warnings.size >= MAX_WARNINGS)
                    break;
                const given = props[name];
                if (given === undefined || given === null || given === false)
                    continue;
                if (!allowed.includes(name))
                    warn(`${tag} の ${name.slice(0, 40)} は使えない属性です`);
            }
        }
        return out;
    };
    // Moves the buttons that send something out of the part.
    const lift = (el) => ({
        ...el,
        children: el.children.flatMap((child) => {
            if (typeof child === "string")
                return [child];
            if (!takeAction(child))
                return [lift(child)];
            return [];
        }),
    });
    const takeAction = (el) => {
        const action = el.tag === "button" ? el.attrs["data-action"] : undefined;
        if (!action)
            return false;
        if (!actions.some((a) => a.action === action)) {
            actions.push({
                action,
                label: textContent(el).trim().slice(0, MAX_LABEL),
                variant: el.attrs["data-variant"] === "primary" ? "primary" : "outline",
                disabled: "disabled" in el.attrs,
            });
        }
        return true;
    };
    const root = isRecord(raw) ? element(raw, 1) : null;
    if (!root)
        return null;
    return {
        root: takeAction(root) ? { tag: "div", attrs: {}, children: [] } : lift(root),
        styles,
        actions,
        warnings: [...warnings],
    };
}
