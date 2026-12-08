"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// Draws what a part described, inside a shadow root so the part's CSS reaches
// nothing else, inside a frame it cannot paint outside of. The elements are
// built here; the part only names them (see lib/parts/tree.ts).
import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { controlValue } from "../core/host.js";
// On the element around the shadow host, which part CSS cannot select.
const FRAME = {
    contain: "layout paint style",
    isolation: "isolate",
    maxHeight: "80vh",
    overflow: "auto",
    padding: 2,
};
// Enough reset for a part to look at home. In a layer, so part CSS wins.
const BASE_CSS = `@layer base {
  * { box-sizing: border-box; }
  h3, h4, p, figure, ul, ol { margin: 0; }
  ul, ol { padding-left: 1.25em; }
  img, svg { max-width: 100%; }
  table { border-collapse: collapse; }
  a { color: inherit; }
  button, input, select, textarea { font: inherit; color: inherit; }
  button, select, textarea, input:not([type="radio"], [type="checkbox"]) {
    border: 1px solid var(--border); border-radius: 6px; background: var(--background);
    padding: 2px 8px;
  }
  button { cursor: pointer; }
  button:disabled { cursor: default; opacity: 0.4; }
}`;
const sheet = (css) => {
    const s = new CSSStyleSheet();
    s.replaceSync(css);
    return s;
};
export function Surface({ view, controls }) {
    const host = useRef(null);
    const [shadow, setShadow] = useState();
    useLayoutEffect(() => {
        const element = host.current;
        setShadow(element.shadowRoot ?? element.attachShadow({ mode: "open" }));
    }, []);
    const styles = JSON.stringify(view.styles);
    // Before the browser paints, so a part never flashes unstyled.
    useLayoutEffect(() => {
        if (shadow)
            shadow.adoptedStyleSheets = [BASE_CSS, ...view.styles].map(sheet);
    }, [shadow, styles]);
    return (_jsxs("div", { style: FRAME, "data-surface": true, children: [_jsx("div", { ref: host }), shadow && createPortal(draw(view.root, 0, controls), shadow)] }));
}
const RENAMED = {
    class: "className",
    for: "htmlFor",
    colspan: "colSpan",
    rowspan: "rowSpan",
};
function draw(node, key, controls) {
    if (typeof node === "string")
        return node;
    const { tag, attrs } = node;
    // One of the tags listed in tree.ts; typed as a div for JSX's sake.
    const Tag = tag;
    const props = {};
    for (const [name, value] of Object.entries(attrs)) {
        if (name === "style") {
            // React takes no style strings; the text was checked in tree.ts.
            props.ref = (element) => {
                element.setAttribute("style", value);
                return () => element.removeAttribute("style");
            };
        }
        else if (name.startsWith("data-") || name.startsWith("aria-")) {
            props[name] = value;
        }
        else {
            props[RENAMED[name] ?? name.replace(/-(\w)/g, (_, c) => c.toUpperCase())] = value;
        }
    }
    const children = () => node.children.map((child, i) => draw(child, i, controls));
    switch (tag) {
        case "br":
        case "hr":
            return _jsx(Tag, { ...props }, key);
        case "img":
            // Not lazy: part CSS can see what the user types or picks, and showing or
            // hiding an image must not be what sends a request.
            return _jsx("img", { alt: "", ...props, referrerPolicy: "no-referrer" }, key);
        case "a":
            return (_jsx("a", { ...props, target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer", children: children() }, key));
        case "button": {
            const local = attrs["data-local"];
            return (_jsx("button", { ...props, type: "button", disabled: "disabled" in attrs || !local, onClick: () => local && controls.local(local, attrs["data-arg"]), children: children() }, key));
        }
        case "input":
        case "select":
        case "textarea":
            return control(node, key, props, controls, children);
        default:
            return (_jsx(Tag, { ...props, children: children() }, key));
    }
}
function control({ tag, attrs }, key, props, { values, setValue, disabled, maxLength }, children) {
    const { name, type, value, placeholder } = attrs;
    const { list, text } = controlValue(Object.hasOwn(values, name) ? values[name] : undefined);
    const { placeholder: _, ...rest } = props;
    const shared = { ...rest, name, disabled };
    if (type === "radio" || type === "checkbox") {
        const checked = list.includes(value);
        return (_jsx("input", { ...shared, type: type, value: value, checked: checked, onChange: () => {
                if (type === "radio")
                    return setValue(name, value);
                const others = list.filter((v) => v !== value);
                setValue(name, checked ? others : [...others, value]);
            } }, key));
    }
    const onChange = (e) => setValue(name, e.target.value);
    if (tag === "select") {
        return (_jsxs("select", { ...shared, value: text, onChange: onChange, children: [_jsx("option", { value: "", disabled: true, children: placeholder ?? "選択してください" }), children()] }, key));
    }
    // Not React's `value`: it copies what is typed into the attribute, where part
    // CSS can read it.
    const style = rest.ref;
    const ref = (element) => {
        if (!element)
            return;
        if (element.value !== text)
            element.value = text;
        return style?.(element) ?? (() => { });
    };
    const typed = { ...shared, ref, placeholder, maxLength: maxLength(name), onChange };
    return tag === "textarea" ? (_jsx("textarea", { ...typed }, key)) : (_jsx("input", { ...typed, type: type }, key));
}
