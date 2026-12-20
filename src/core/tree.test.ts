import { describe, expect, test } from "vitest";
import { sanitizeTree, type UiElement } from "./tree";

const el = (tag: string, props: object = {}, ...children: unknown[]) => ({
  type: tag,
  props,
  children,
});
const urls = new Set(["https://ok.test/a.png"]);
const view = (raw: unknown) => sanitizeTree(raw, urls)!;
const child = (raw: unknown, i = 0) => view(raw).root.children[i] as UiElement;

describe("sanitizeTree", () => {
  test("drops only the invalid camera decoration", () => {
    const result = view(el("camera", {
      name: "photo", "capture-variant": "solid", "capture-shape": "pill",
    }));
    expect(result.root.attrs).toEqual({ name: "photo", "capture-shape": "pill" });
    expect(result.warnings).toEqual([expect.stringContaining("capture-variant")]);
  });

  test("keeps listed tags and attributes and says what it dropped", () => {
    const result = view(
      el(
        "div",
        { class: "a", id: "b", onclick: "alert(1)", title: "t", "data-x": "1" },
        el("script", {}, "alert(1)"),
        el("iframe", { src: "https://ok.test/a.png" }),
        "<img src=x onerror=alert(1)>",
        3,
      ),
    );
    expect(result.root).toEqual({
      tag: "div",
      attrs: { class: "a", id: "b" },
      children: ["<img src=x onerror=alert(1)>", "3"],
    });
    for (const name of ["onclick", "title", "data-x", "script", "iframe"]) {
      expect(result.warnings.join("\n")).toContain(name);
    }
  });

  test("only URLs the agent passed survive", () => {
    const ok = "https://ok.test/a.png";
    expect(child(el("div", {}, el("img", { src: ok, alt: "a" }))).attrs).toEqual({
      src: ok,
      alt: "a",
    });
    for (const bad of ["https://evil.test/?d=1", `${ok}?d=1`, "javascript:alert(1)"]) {
      expect(child(el("div", {}, el("img", { src: bad, alt: "a" }))).attrs).toEqual({ alt: "a" });
      expect(child(el("div", {}, el("a", { href: bad }, "x"))).attrs).toEqual({});
    }
  });

  test("style elements and attributes are checked", () => {
    const result = view(
      el(
        "div",
        { style: "color: var(--primary)" },
        el("style", {}, "p:hover { color: red }"),
        el("style", {}, "p { background: url(/x) }"),
        el("p", { style: "background: url(/y)" }, "x"),
        el("svg", {}, el("rect", { fill: "url(#g)", stroke: "var(--chart-1)" })),
      ),
    );
    expect(result.styles).toEqual(["p:hover { color: red }"]);
    expect(result.root.attrs.style).toBe("color: var(--primary)");
    const [p, svg] = result.root.children as UiElement[];
    expect(p.attrs).toEqual({});
    expect((svg.children[0] as UiElement).attrs).toEqual({ stroke: "var(--chart-1)" });
    expect(result.warnings.join("\n")).toContain("url()");
  });

  test("action buttons are taken out of the part", () => {
    const result = view(
      el(
        "div",
        {},
        el("button", { "data-action": "select", "data-variant": "primary" }, "決", el("b"), "定"),
        el("button", { "data-action": "select" }, "もう一つ"),
        el("button", { "data-action": "skip", disabled: true }),
        el("button", { "data-local": "open", "data-arg": "2" }, "開く"),
      ),
    );
    expect(result.actions).toEqual([
      { action: "select", label: "決定", variant: "primary", disabled: false },
      { action: "skip", label: "", variant: "outline", disabled: true },
    ]);
    expect(result.root.children).toEqual([
      { tag: "button", attrs: { "data-local": "open", "data-arg": "2" }, children: ["開く"] },
    ]);
  });

  test("inputs: listed types and names only, nothing preselected", () => {
    const result = view(
      el(
        "div",
        {},
        el("input", { type: "radio", name: "pick", value: "a", checked: true }),
        el("input", { type: "text", name: "note", value: "preset" }),
        el("input", { type: "file", name: "f" }),
        el("input", { type: "text", name: "__proto__" }),
      ),
    );
    expect((result.root.children as UiElement[]).map((c) => c.attrs)).toEqual([
      { type: "radio", name: "pick", value: "a" },
      { type: "text", name: "note" },
    ]);
  });

  test("an option without a value gets its text, so screen and payload agree", () => {
    const select = child(el("div", {}, el("select", { name: "size" }, el("option", {}, " M  L "))));
    expect(select.children).toEqual([
      { tag: "option", attrs: { value: "M  L" }, children: [" M  L "] },
    ]);
  });

  test("a table of 50 rows and 10 columns is kept whole", () => {
    const row = () =>
      el("tr", {}, ...Array.from({ length: 10 }, (_, i) => el("td", {}, el("span", {}, `${i}`))));
    const table = el("table", {}, el("tbody", {}, ...Array.from({ length: 50 }, row)));
    expect(JSON.stringify(view(table).root).match(/"td"/g)).toHaveLength(500);
  });

  // A Worker can send one object shared by thousands of elements: small to send,
  // enormous to walk. The host must not do work per reference.
  test("shared objects cannot make checking take long", () => {
    const keys = Object.fromEntries(Array.from({ length: 20_000 }, (_, i) => [`k${i}`, "v"]));
    const strings = Array<string>(100_000).fill("x");
    const css = "a{}".repeat(6000);
    const shared = [
      Array(2000).fill({ type: "div", props: keys }),
      Array(2000).fill({ type: "style", children: strings }),
      Array(2000).fill({ type: strings, props: {} }),
      Array(4000).fill({ type: "p", props: { style: css } }),
    ];
    for (const children of shared) {
      const started = performance.now();
      view(el("div", {}, ...children));
      expect(performance.now() - started).toBeLessThan(500);
    }
  }, 120_000);

  // Checking quickly is not enough: the browser still has to draw what is kept.
  test("the text a view keeps is bounded, however often it is shared", () => {
    const long = "x".repeat(5000);
    const children = Array(4000).fill({
      type: "div",
      props: { title: long, "aria-label": long },
      children: [long],
    });
    const kept = view(el("div", {}, ...children));
    expect(JSON.stringify(kept.root).length).toBeLessThan(1_500_000);
    expect(kept.warnings.join()).toContain("文字が多すぎる");
  });

  test("a value that cannot be turned into text is dropped, not thrown", () => {
    const unprintable = { toString: 0, valueOf: 0 };
    expect(sanitizeTree({ type: unprintable }, urls)).toBeNull();
    expect(view(el("div", {}, { type: unprintable }, "x")).root.children).toEqual(["x"]);
  });

  test("limits and bad input", () => {
    const loop = el("div");
    loop.children.push(loop);
    expect(view(loop).root.tag).toBe("div");
    const wide = view(el("div", {}, ...Array(20_000).fill("x")));
    expect(wide.root.children.length).toBeLessThanOrEqual(5000);
    expect(view(el("p", {}, "x".repeat(9000))).root.children[0]).toHaveLength(5000);
    expect(view(el("div", {}, el("style", {}, "p{}".repeat(9000)))).styles).toEqual([]);
    for (const bad of [null, "text", 3, [], el("script"), el("style", {}, "p{}")]) {
      expect(sanitizeTree(bad, urls)).toBeNull();
    }
  });
});
