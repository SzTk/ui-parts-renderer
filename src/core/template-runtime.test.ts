import { describe, expect, test } from "vitest";
import { WORKER_RUNTIME } from "./runtime";
import { checkTemplate, parseTemplate } from "./template";
import { templateCode } from "./template-runtime";
import { sanitizeTree } from "./tree";

function draw(html: string, args: unknown, { script = "", css = "", events = [] as object[] } = {}) {
  let out: any;
  const send = new Function(
    "postMessage",
    `let onmessage;\n${WORKER_RUNTIME}\n${templateCode(parseTemplate(html), css, script)}\nreturn (data) => onmessage({ data });`,
  )((m: unknown) => (out = m)) as (data: unknown) => void;
  send({ type: "render", seq: 1, input: { args }, events });
  return out;
}
const kids = (out: any) => out.tree.children;

describe("templateCode", () => {
  test("checks interpolated camera decorations at runtime", () => {
    const html = '<camera name="photo" capture-variant="{{ args.variant }}" />';
    expect(checkTemplate(parseTemplate(html), "", 4)).toEqual([]);
    const render = (variant: string) => sanitizeTree(draw(html, { variant }).tree, new Set());
    expect(render("primary")).toMatchObject({
      root: { attrs: { name: "photo", "capture-variant": "primary" } }, warnings: [],
    });
    const invalid = render("solid")!;
    expect(invalid.root.attrs).toEqual({ name: "photo" });
    expect(invalid.warnings).toEqual([expect.stringContaining("capture-variant")]);
  });

  test("puts values in as values", () => {
    expect(kids(draw("<p>{{ args.a }}{{ args.n }}{{ args.o }}</p>", { a: "<b>", n: 0, o: {} }))).toEqual(["<b>0"]);
  });

  test("leaves out a whole attribute that has no value", () => {
    const out = draw('<button disabled="{{ args.off }}" data-arg="{{ args.x }}" class="a {{ args.x }}">b</button>', { off: false });
    expect(out.tree.props).toEqual({ class: "a " });
  });

  test("repeats and filters", () => {
    const out = draw('<ul><li each="o, i in args.list" if="o.id">{{ i }}:{{ o.id }}</li></ul>', {
      list: [{ id: "a" }, {}, { id: "c" }],
    });
    expect(kids(out).map((li: any) => li.children)).toEqual([["0:a"], ["2:c"]]);
  });

  test.each([[{}], [{ list: "abc" }], [{ list: [null] }]])("draws half-arrived %j", (args) => {
    expect(draw('<ul><li each="o in args.list">{{ o.a.b }}</li></ul>', args).type).toBe("tree");
  });

  test("reads only what the data itself holds", () => {
    const out = draw("<p>{{ args.constructor }}{{ args.__proto__ }}{{ args.s.constructor }}{{ state.toString }}</p>", { s: "x" });
    expect(kids(out)).toEqual([]);
  });

  test("stops long loops early", () => {
    const list = Array.from({ length: 3000 }, (_, i) => i);
    const started = Date.now();
    draw('<ul><template each="a in args.list"><li each="b in args.list">x</li></template></ul>', { list });
    draw('<ul><template each="a in args.list"><li each="b in args.list" if="false">x</li></template></ul>', { list });
    expect(Date.now() - started).toBeLessThan(1000);
  });

  test("takes state, handlers and view from part.js", () => {
    const script = `
      const step = 1;
      part({ state: { n: 0 }, on: { inc: (s) => ({ n: s.n + step }) },
             view: ({ args, state }) => ({ total: args.base + state.n }) });`;
    expect(kids(draw("<p>{{ total }}</p>", { base: 2 }, { script, events: [{ name: "inc" }] }))).toEqual(["3"]);
  });

  test("puts part.css first, and refuses a render of its own", () => {
    expect(kids(draw("<div>a</div>", {}, { css: "p{}" }))[0]).toEqual({ type: "style", props: {}, children: ["p{}"] });
    expect(draw("<div>a</div>", {}, { script: "part({ render: () => 1 })" }).type).toBe("error");
  });
});

// Drawing less than all of it, with nothing said, would mislead the reader.
test("fails rather than leaving rows out unsaid", () => {
  const row = Array.from({ length: 40 }, (_, i) => `<b if="o.flag">${i}</b>`).join("");
  const list = Array.from({ length: 3000 }, (_, i) => ({ flag: i % 500 === 0 }));
  expect(draw(`<ul><li each="o in args.list" if="o.flag">${row}</li></ul>`, { list }).type).toBe("tree");
  expect(draw(`<ul><li each="o in args.list">${row}</li></ul>`, { list }).type).toBe("error");
});
