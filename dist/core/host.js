// Arguments are whatever the model sent: an object may refuse to become text.
const isPlain = (v) => ["string", "number", "boolean"].includes(typeof v);
/**
 * URLs a part may load or link to: only ones the agent passed in. A part cannot
 * mint a URL, so it cannot smuggle data out through <img> or <a>.
 */
export function allowedUrls(args) {
    const urls = new Set();
    const walk = (v) => {
        if (typeof v === "string") {
            if (/^https?:\/\//i.test(v))
                urls.add(v);
        }
        else if (v && typeof v === "object") {
            Object.values(v).forEach(walk);
        }
    };
    walk(args);
    return urls;
}
export function missingRequiredArgs(parameters, args) {
    return (parameters.required ?? []).some((key) => {
        const v = args[key];
        return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
    });
}
/** The values of the controls currently on screen; choices only among those offered. */
export function formValues(root, values) {
    const typed = new Set();
    const cameras = new Set();
    // Radio buttons and selects give one value, checkboxes any number.
    const single = new Map();
    const many = new Map();
    const offer = (map, name, value) => map.set(name, (map.get(name) ?? new Set()).add(value));
    const walk = (node) => {
        if (typeof node === "string")
            return;
        const { tag, attrs, children } = node;
        if (tag === "camera")
            cameras.add(attrs.name);
        else if (tag === "textarea")
            typed.add(attrs.name);
        else if (tag === "input") {
            if (attrs.type === "radio")
                offer(single, attrs.name, attrs.value);
            else if (attrs.type === "checkbox")
                offer(many, attrs.name, attrs.value);
            else
                typed.add(attrs.name);
        }
        else if (tag === "select") {
            optionValues(node).forEach((value) => offer(single, attrs.name, value));
            return;
        }
        children.forEach(walk);
    };
    walk(root);
    const out = {};
    const given = (name) => (Object.hasOwn(values, name) ? values[name] : undefined);
    for (const name of cameras) {
        const v = given(name);
        if (typeof v === "string")
            out[name] = { kind: "camera", dataUrl: v };
    }
    for (const name of typed) {
        if (cameras.has(name))
            continue;
        const v = given(name);
        if (typeof v === "string")
            out[name] = v;
    }
    for (const [name, offered] of single) {
        if (cameras.has(name))
            continue;
        const v = given(name);
        if (typeof v === "string" && offered.has(v))
            out[name] = v;
    }
    for (const [name, offered] of many) {
        if (cameras.has(name))
            continue;
        const v = given(name);
        const picked = Array.isArray(v) ? [...new Set(v)].filter((x) => offered.has(x)) : [];
        if (picked.length > 0)
            out[name] = picked;
    }
    return out;
}
function optionValues(node) {
    return node.children.flatMap((child) => {
        if (typeof child === "string")
            return [];
        if (child.tag !== "option")
            return optionValues(child);
        return [child.attrs.value];
    });
}
/** What a control shows for its input or an answer: the choices, and the text. */
export function controlValue(given) {
    const list = given === undefined ? [] : [given].flat().map(String);
    return { list, text: list.length === 1 ? list[0] : "" };
}
const DEFAULT_MAX_LENGTH = 1000;
export function maxLengthFor(actions, name) {
    for (const action of actions) {
        const rule = action.payload.properties[name];
        if (rule?.type === "string" && rule.maxLength !== undefined)
            return rule.maxLength;
    }
    return DEFAULT_MAX_LENGTH;
}
/** Builds an action's payload from form values; null when it cannot be sent yet. */
export function buildPayload(action, values) {
    const payload = {};
    for (const [key, rule] of Object.entries(action.payload.properties)) {
        const v = Object.hasOwn(values, key) ? values[key] : undefined;
        if (rule.type === "image") {
            if (typeof v === "object" && v !== null && !Array.isArray(v) && v.kind === "camera" &&
                /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v.dataUrl) && v.dataUrl.length <= 3_000_000) {
                payload[key] = v.dataUrl;
            }
            continue;
        }
        // Camera values must never be treated as ordinary strings or lists.
        if (v !== undefined && typeof v !== "string" && !Array.isArray(v))
            continue;
        const list = v === undefined ? [] : Array.isArray(v) ? v : [v];
        const filled = list.filter((x) => x !== "");
        if (rule.type === "string") {
            if (filled.length === 1)
                payload[key] = filled[0].slice(0, rule.maxLength ?? DEFAULT_MAX_LENGTH);
        }
        else if (filled.length >= Math.max(1, rule.minItems ?? 0)) {
            payload[key] = filled.slice(0, rule.maxItems);
        }
    }
    const complete = (action.payload.required ?? []).every((key) => Object.hasOwn(payload, key));
    return complete ? payload : null;
}
/**
 * What a payload says, for the user to read before sending it. Names come from
 * the arguments the agent passed, never from the part.
 */
export function describePayload(action, payload, args) {
    const named = Object.keys(action.payload.properties).length > 1;
    const fields = Object.entries(action.payload.properties).flatMap(([key, rule]) => {
        if (!Object.hasOwn(payload, key))
            return [];
        const value = payload[key];
        if (rule.type === "image")
            return [named ? `${rule.title ?? key}: 写真` : "写真"];
        const text = (Array.isArray(value) ? value : [value])
            .map((v) => describeValue(String(v), rule.labelFrom, args))
            .join("、");
        return [named ? `${rule.title ?? key}: ${text}` : text];
    });
    return fields.join(" ／ ") || "なし";
}
function describeValue(value, from, args) {
    if (!from)
        return value;
    const list = args[from.list];
    const items = (Array.isArray(list) ? list : []).filter((item) => typeof item === "object" &&
        item !== null &&
        isPlain(item[from.value]) &&
        String(item[from.value]) === value);
    if (items.length === 0)
        return `${value}（引数にない値）`;
    const labels = new Set(items.map((item) => [from.label]
        .flat()
        .map((key) => item[key])
        .find((label) => typeof label === "string" && label !== "")));
    // Two items with one id and different names: show only what is really sent.
    const [label] = labels;
    return labels.size === 1 && typeof label === "string" ? `${label}（${value}）` : value;
}
export function fallbackText(template, args) {
    return template.replace(/\{(\w+)\}/g, (_, key) => Object.hasOwn(args, key) && isPlain(args[key]) ? String(args[key]) : "…");
}
