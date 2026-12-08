"use client";

// Draws what a part described, inside a shadow root so the part's CSS reaches
// nothing else, inside a frame it cannot paint outside of. The elements are
// built here; the part only names them (see lib/parts/tree.ts).
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { controlValue } from "../core/host.js";
import type { UiElement, UiNode, View } from "../core/tree.js";

export type Controls = {
  /** What the controls show: the user's input, or the answer once given. */
  values: Record<string, unknown>;
  setValue: (name: string, value: string | string[]) => void;
  disabled: boolean;
  maxLength: (name: string) => number;
  /** A data-local button: handled inside the part. */
  local: (event: string, arg?: string) => void;
};

// On the element around the shadow host, which part CSS cannot select.
const FRAME: CSSProperties = {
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

const sheet = (css: string) => {
  const s = new CSSStyleSheet();
  s.replaceSync(css);
  return s;
};

export function Surface({ view, controls }: { view: View; controls: Controls }) {
  const host = useRef<HTMLDivElement>(null);
  const [shadow, setShadow] = useState<ShadowRoot>();
  useLayoutEffect(() => {
    const element = host.current!;
    setShadow(element.shadowRoot ?? element.attachShadow({ mode: "open" }));
  }, []);

  const styles = JSON.stringify(view.styles);
  // Before the browser paints, so a part never flashes unstyled.
  useLayoutEffect(() => {
    if (shadow) shadow.adoptedStyleSheets = [BASE_CSS, ...view.styles].map(sheet);
  }, [shadow, styles]);

  return (
    <div style={FRAME} data-surface>
      <div ref={host} />
      {shadow && createPortal(draw(view.root, 0, controls), shadow)}
    </div>
  );
}

const RENAMED: Record<string, string> = {
  class: "className",
  for: "htmlFor",
  colspan: "colSpan",
  rowspan: "rowSpan",
};

function draw(node: UiNode, key: number, controls: Controls): ReactNode {
  if (typeof node === "string") return node;
  const { tag, attrs } = node;
  // One of the tags listed in tree.ts; typed as a div for JSX's sake.
  const Tag = tag as "div";
  const props: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(attrs)) {
    if (name === "style") {
      // React takes no style strings; the text was checked in tree.ts.
      props.ref = (element: Element) => {
        element.setAttribute("style", value);
        return () => element.removeAttribute("style");
      };
    } else if (name.startsWith("data-") || name.startsWith("aria-")) {
      props[name] = value;
    } else {
      props[RENAMED[name] ?? name.replace(/-(\w)/g, (_, c: string) => c.toUpperCase())] = value;
    }
  }
  const children = () => node.children.map((child, i) => draw(child, i, controls));

  switch (tag) {
    case "br":
    case "hr":
      return <Tag key={key} {...props} />;
    case "img":
      // Not lazy: part CSS can see what the user types or picks, and showing or
      // hiding an image must not be what sends a request.
      return <img key={key} alt="" {...props} referrerPolicy="no-referrer" />;
    case "a":
      return (
        <a
          key={key}
          {...props}
          target="_blank"
          rel="noopener noreferrer"
          referrerPolicy="no-referrer"
        >
          {children()}
        </a>
      );
    case "button": {
      const local = attrs["data-local"];
      return (
        <button
          key={key}
          {...props}
          type="button"
          disabled={"disabled" in attrs || !local}
          onClick={() => local && controls.local(local, attrs["data-arg"])}
        >
          {children()}
        </button>
      );
    }
    case "input":
    case "select":
    case "textarea":
      return control(node, key, props, controls, children);
    default:
      return (
        <Tag key={key} {...props}>
          {children()}
        </Tag>
      );
  }
}

function control(
  { tag, attrs }: UiElement,
  key: number,
  props: Record<string, unknown>,
  { values, setValue, disabled, maxLength }: Controls,
  children: () => ReactNode,
) {
  const { name, type, value, placeholder } = attrs;
  const { list, text } = controlValue(Object.hasOwn(values, name) ? values[name] : undefined);
  const { placeholder: _, ...rest } = props;
  const shared = { ...rest, name, disabled };

  if (type === "radio" || type === "checkbox") {
    const checked = list.includes(value);
    return (
      <input
        key={key}
        {...shared}
        type={type}
        value={value}
        checked={checked}
        onChange={() => {
          if (type === "radio") return setValue(name, value);
          const others = list.filter((v) => v !== value);
          setValue(name, checked ? others : [...others, value]);
        }}
      />
    );
  }
  const onChange = (e: { target: { value: string } }) => setValue(name, e.target.value);
  if (tag === "select") {
    return (
      <select key={key} {...shared} value={text} onChange={onChange}>
        <option value="" disabled>
          {placeholder ?? "選択してください"}
        </option>
        {children()}
      </select>
    );
  }
  // Not React's `value`: it copies what is typed into the attribute, where part
  // CSS can read it.
  const style = rest.ref as ((element: Element) => () => void) | undefined;
  const ref = (element: HTMLInputElement | HTMLTextAreaElement | null) => {
    if (!element) return;
    if (element.value !== text) element.value = text;
    return style?.(element) ?? (() => {});
  };
  const typed = { ...shared, ref, placeholder, maxLength: maxLength(name), onChange };
  return tag === "textarea" ? (
    <textarea key={key} {...typed} />
  ) : (
    <input key={key} {...typed} type={type} />
  );
}
