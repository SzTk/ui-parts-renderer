import { describe, expect, test } from "vitest";
import { checkTemplate, parseTemplate } from "./template";

describe("parseTemplate", () => {
  test("keeps tags and attribute names as fixed text", () => {
    expect(parseTemplate(`<div class="c {{ args.x }}">{{ args.y ?? "…" }}</div>`)).toEqual({
      tag: "div",
      line: 1,
      attrs: [["class", ["c ", ["get", ["name", "args"], ["lit", "x"]]]]],
      children: [{ text: [["??", ["get", ["name", "args"], ["lit", "y"]], ["lit", "…"]]] }],
    });
  });

  test("reads {{ }} as one unit, even with < > and braces inside", () => {
    const root = parseTemplate(`<p>{{ a < b ? "}}" : "<i>" }}</p>`);
    expect(root.children).toEqual([
      { text: [["?", ["<", ["name", "a"], ["name", "b"]], ["lit", "}}"], ["lit", "<i>"]]] },
    ]);
  });

  test("reads if, each and void elements", () => {
    const root = parseTemplate(`<ul><li each="o, i in args.list" if="o"><br>{{ i }}</li></ul>`);
    const li = root.children[0] as any;
    expect(li.each).toMatchObject({ item: "o", index: "i" });
    expect(li.if).toEqual(["name", "o"]);
    expect(li.children[0]).toMatchObject({ tag: "br", children: [] });
  });

  test("drops layout space only where it touches a tag", () => {
    const root = parseTemplate("<p>\n  a\n  {{ b }}\n</p>");
    expect(root.children).toEqual([{ text: ["a\n  ", ["name", "b"]] }]);
  });

  test("decodes entities and removes comments", () => {
    expect(parseTemplate("<p><!-- x -->&lt;a&gt; &amp;</p>").children).toEqual([{ text: ["<a> &"] }]);
  });

  test.each([
    ["<div><p>a</div>", "</div>"],
    ["<div class=x></div>", "引用符"],
    ['<div class="a" class="b"></div>', "2回"],
    ['<div {{ a }}="1"></div>', "属性"],
    ["<p>a</p><p>b</p>", "1つ"],
    ["text", "1つ"],
    ['<p each="a in b">x</p>', "1つ"],
    ["<p>{{ a.b( }}</p>", "{{"],
    ["<p>{{ a.toString() }}</p>", "{{"],
    ["<p>{{ a = 1 }}</p>", "{{"],
    ['<ul><li each="x of y"></li></ul>', "each"],
  ])("rejects %s", (source, message) => {
    expect(() => parseTemplate(source)).toThrow(message);
  });

  test("names the line, and limits nesting", () => {
    expect(() => parseTemplate("<div>\n<p>{{ ) }}</p></div>")).toThrow("2行目");
    expect(() => parseTemplate(`<p>{{ ${"(".repeat(200)}1${")".repeat(200)} }}</p>`)).toThrow("深");
    expect(() => parseTemplate("<div>".repeat(40) + "</div>".repeat(40))).toThrow("深");
  });
});

describe("checkTemplate", () => {
  test("checks fixed camera decorations at authoring time", () => {
    const check = (source: string) => checkTemplate(parseTemplate(source), "", 4);
    expect(check('<camera name="photo" capture-variant="primary" capture-shape="pill" />')).toEqual([]);
    expect(check('<div>\n<camera name="photo" capture-variant="solid" /></div>')).toEqual([
      expect.stringMatching(/^2行目:.*capture-variant/),
    ]);
    expect(check('<camera name="photo" capture-shape="square" />')).toEqual([
      expect.stringContaining("capture-shape"),
    ]);
    expect(check('<button capture-variant="primary">撮影</button>')).toEqual([
      expect.stringContaining("使えない属性"),
    ]);
  });

  test.each([
    ["<div><script></script></div>", "<script>"],
    ["<div><style>a{}</style></div>", "part.css"],
    ['<div><button onclick="x()">a</button></div>', "onclick"],
    ['<div><img src="https://evil.test/p.png"></div>', "src"],
    ['<div><a href="https://evil.test/?q={{ args.q }}">a</a></div>', "href"],
    ['<div style="background: url(x)">a</div>', "url()"],
    ['<div><input type="password" name="p"></div>', "password"],
    ["<div><input></div>", "name"],
    ['<div><template class="a"><p></p></template></div>', "<template>"],
  ])("reports %s", (source, word) => {
    expect(checkTemplate(parseTemplate(source), "", 2).join("\n")).toContain(word);
  });

  test("accepts URLs that come from data, and reports bad CSS", () => {
    const root = parseTemplate('<div><img src="{{ args.src }}" alt="a"></div>');
    expect(checkTemplate(root, ".a { color: var(--foreground); }", 2)).toEqual([]);
    expect(checkTemplate(root, "@import 'x';", 2)[0]).toContain("part.css");
    expect(checkTemplate(root, "a".repeat(20_001), 2)[0]).toContain("part.css");
  });

  test("refuses part.css under a root that cannot hold it", () => {
    const root = parseTemplate('<img src="{{ args.src }}" alt="a">');
    expect(checkTemplate(root, "img {}", 2)[0]).toContain("part.css");
    expect(checkTemplate(root, "", 2)).toEqual([]);
  });
});

// A registry parses and checks what anyone uploads: up to 256 KB must not stall it.
describe("on large input", () => {
  const n = 128 * 1024;
  const quick = (work: () => unknown) => {
    const started = Date.now();
    try {
      work();
    } catch {
      // Refusing is fine, as long as it is quick.
    }
    expect(Date.now() - started).toBeLessThan(1000);
  };

  test("reads long runs of space in text and in each", () => {
    quick(() => parseTemplate(`<div>x${" ".repeat(n)}x</div>`));
    quick(() => parseTemplate(`<div><p each="a${" ".repeat(n)}b"></p></div>`));
  });

  test("refuses long CSS without scanning it", () => {
    const root = parseTemplate("<div></div>");
    quick(() => expect(checkTemplate(root, "a".repeat(n), 2)[0]).toContain("part.css"));
    const styled = parseTemplate(`<div style="${"a".repeat(n)}"></div>`);
    quick(() => expect(checkTemplate(styled, "", 2)[0]).toContain("style"));
  });

  test("keeps an error short", () => {
    expect(() => parseTemplate(`<p><br each="${"z".repeat(n)}"></p>`)).toThrow(/^.{1,200}$/s);
  });
});

test("keeps only the escapes it understands", () => {
  const root = parseTemplate(String.raw`<p>{{ "q\"q" }}{{ 'a\\b' }}</p>`);
  expect(root.children).toEqual([{ text: [["lit", 'q"q'], ["lit", "a\\b"]] }]);
  expect(() => parseTemplate(String.raw`<p>{{ "a\nb" }}</p>`)).toThrow("\\n");
});
