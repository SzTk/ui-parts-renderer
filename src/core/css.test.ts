import { describe, expect, test } from "vitest";
import { checkCss } from "./css";

describe("checkCss", () => {
  test("lets ordinary CSS through", () => {
    expect(
      checkCss(`
        .card { container-type: inline-size; border: 1px solid var(--border); margin: var(--gap) 0 }
        .card:hover { transform: translateY(-2px); box-shadow: 0 4px 12px color-mix(in oklab, var(--foreground) 15%, transparent) }
        .grid { grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)) }
        @container (min-width: 400px) { .grid { grid-template-columns: repeat(3, 1fr) } }
        @media (prefers-reduced-motion: reduce) { * { animation: none !important } }
        @keyframes rise { from { opacity: 0 } to { opacity: 1 } }
        label:has(:checked) li:nth-child(2n):not(:last-child)::after { content: "→"; animation: rise 0.3s cubic-bezier(0.2, 0, 0, 1) }
        .bar { height: calc(var(--v) * 1px); background: linear-gradient(var(--chart-1), var(--chart-2)) }
      `),
    ).toBeNull();
  });

  // Each of these fetched something in at least one browser
  // (docs/research/2026-12-07-ui-parts-css).
  test.each([
    "p { background-image: url(/a) }",
    'p { background-image: image-set("/a" 1x) }',
    'p { background-image: -webkit-image-set("/a" 1x) }',
    'p { --u: "/a"; background-image: image-set(var(--u) 1x) }',
    "p { --u: url(/a); background: var(--u) }",
    "p { background: var(--none, URL(/a)) }",
    "p { background-image: u\\72l(/a) }",
    "p { --u: \\75rl(/a) }",
    'p { background-image: src("/a") }',
    "p { background-image: -webkit-cross-fade(url(/a), url(/b), 50%) }",
    "p::before { content: url(/a) }",
    "p { filter: url(/a.svg#f) }",
    '@import "/a";',
    "@\\69mport '/a';",
    "@font-face { font-family: x; src: url(/a) }",
  ])("refuses %s", (css) => {
    expect(checkCss(css)).not.toBeNull();
  });

  test.each([
    [":host { color: red }", ":host"],
    [":HOST(.x) {}", "HOST()"],
    ["::slotted(p) {}", "slotted()"],
    ["::part(x) {}", "part()"],
    ["p { view-transition-name: header }", "view-transition"],
    ["@property --primary {}", "@property"],
    ["@layer x {}", "@layer"],
    ["p { width: attr(data-x) }", "attr()"],
  ])("refuses %s", (css, reason) => {
    expect(checkCss(css)).toContain(reason);
  });
});

test("stays quick on a long run of letters, and still finds functions after one", () => {
  const long = "a".repeat(128 * 1024);
  const started = Date.now();
  expect(checkCss(long)).toBeNull();
  expect(checkCss(`${long}(`)).not.toBeNull();
  expect(checkCss(`.a { width: calc(1px) } ${long} url(x)`)).toBe("url()");
  expect(Date.now() - started).toBeLessThan(1000);
});
