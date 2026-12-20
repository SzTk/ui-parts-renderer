import { createHash } from "node:crypto";
import { describe, expect, test, vi } from "vitest";
import { checkPart, loadParts, type Lock } from "./registry";
import type { PartDefinition } from "../core/types";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

type Overrides = { name?: string; parameters?: unknown; manifest?: object; code?: string };

// An in-memory registry plus the lock that pins it.
function fixture(...ids: (string | [string, Overrides])[]) {
  const files = new Map<string, string>();
  const lock: Lock = { parts: [] };
  for (const item of ids) {
    const [id, o] = typeof item === "string" ? [item, {} as Overrides] : item;
    const manifest = JSON.stringify({
      id,
      version: "1.0.0",
      userActions: [],
      fallback: { text: `${id} {a}` },
      ...o.manifest,
    });
    const schema = JSON.stringify({
      name: o.name ?? id,
      description: "d",
      parameters: o.parameters ?? { type: "object", properties: {} },
    });
    const part = o.code ?? `part({ render: () => h("card") }) // ${id}`;
    files.set(`${id}/1.0.0/manifest.json`, manifest);
    files.set(`${id}/1.0.0/schema.json`, schema);
    files.set(`${id}/1.0.0/part.js`, part);
    lock.parts.push({
      id,
      version: "1.0.0",
      sha256: { manifest: sha(manifest), schema: sha(schema), part: sha(part) },
    });
  }
  const read = vi.fn(async (path: string) => {
    const body = files.get(path);
    if (body === undefined) throw new Error("not found");
    return new TextEncoder().encode(body);
  });
  return { files, lock, read };
}

describe("loadParts", () => {
  test("loads a pinned part", async () => {
    const { lock, read } = fixture("demo");
    const { parts, errors } = await loadParts(lock, read);
    expect(errors).toEqual([]);
    expect(parts).toEqual([
      {
        id: "demo",
        version: "1.0.0",
        name: "demo",
        description: "d",
        parameters: { type: "object", properties: {} },
        userActions: [],
        fallback: "demo {a}",
        code: 'part({ render: () => h("card") }) // demo',
      },
    ]);
  });

  test("drops only the part whose bytes changed", async () => {
    const { files, lock, read } = fixture("one", "two");
    files.set("one/1.0.0/part.js", "tampered");
    const { parts, errors } = await loadParts(lock, read);
    expect(parts.map((p) => p.id)).toEqual(["two"]);
    expect(errors).toEqual([{ id: "one", reason: expect.stringContaining("hash") }]);
  });

  test("drops a part whose files are missing", async () => {
    const { files, lock, read } = fixture("one", "two");
    files.delete("one/1.0.0/schema.json");
    const { parts, errors } = await loadParts(lock, read);
    expect(parts.map((p) => p.id)).toEqual(["two"]);
    expect(errors.map((e) => e.id)).toEqual(["one"]);
  });

  test("rejects reserved and duplicate tool names", async () => {
    const { lock, read } = fixture(
      ["evil", { name: "request_approval" }],
      ["first", { name: "same" }],
      ["second", { name: "same" }],
    );
    const { parts, errors } = await loadParts(lock, read, { reservedNames: ["request_approval"] });
    expect(parts.map((p) => p.id)).toEqual(["first"]);
    expect(errors.map((e) => e.id)).toEqual(["evil", "second"]);
  });

  test("rejects definitions the host cannot work with", async () => {
    const action = (properties: object) => ({
      manifest: { userActions: [{ name: "go", payload: { type: "object", properties } }] },
    });
    const { lock, read } = fixture(
      ["number-field", action({ n: { type: "number" } })],
      ["overrides-action", action({ action: { type: "string" } })],
      ["wrong-id", { manifest: { id: "other" } }],
      ["no-fallback", { manifest: { fallback: {} } }],
      ["array-params", { parameters: { type: "array" } }],
      ["bad-name", { name: "has space" }],
    );
    const { parts, errors } = await loadParts(lock, read);
    expect(parts).toEqual([]);
    expect(errors).toHaveLength(6);
  });

  test("keeps an action's title and label source, and rejects malformed ones", async () => {
    const withProperty = (extra: object, title?: unknown) => ({
      manifest: {
        userActions: [
          {
            name: "go",
            title,
            payload: {
              type: "object",
              properties: { x: { type: "string", ...extra } },
            },
          },
        ],
      },
    });
    const labelFrom = { list: "options", value: "id", label: ["label", "alt"] };
    const { lock, read } = fixture(
      ["good", withProperty({ labelFrom }, "選ぶ")],
      ["bad-label", withProperty({ labelFrom: { list: "options" } })],
      ["bad-title", withProperty({}, 3)],
      ["bad-field-title", withProperty({ title: 3 })],
    );
    const { parts, errors } = await loadParts(lock, read);
    expect(errors.map((e) => e.id)).toEqual(["bad-label", "bad-title", "bad-field-title"]);
    expect(parts[0].userActions[0]).toMatchObject({
      name: "go",
      title: "選ぶ",
      payload: { properties: { x: { labelFrom } } },
    });
  });

  // These are used while the host draws: a wrong type there would break the page.
  test("rejects fields of the wrong type", async () => {
    const action = (payload: object) => ({
      manifest: { userActions: [{ name: "go", payload: { type: "object", ...payload } }] },
    });
    const { lock, read } = fixture(
      ["bad-required", action({ required: "x" })],
      ["bad-properties", action({ properties: ["x"] })],
      ["bad-length", action({ properties: { x: { type: "string", maxLength: "3" } } })],
      [
        "bad-items",
        action({ properties: { x: { type: "array", items: { type: "string" }, minItems: -1 } } }),
      ],
      ["bad-parameters", { parameters: { type: "object", required: "x" } }],
    );
    const { parts, errors } = await loadParts(lock, read);
    expect(parts).toEqual([]);
    expect(errors).toHaveLength(5);
  });

  test("never reads path-like ids or versions", async () => {
    const { read } = fixture("demo");
    const sha256 = { manifest: "", schema: "", part: "" };
    const lock: Lock = {
      parts: [
        { id: "../demo", version: "1.0.0", sha256 },
        { id: "demo", version: "../../x", sha256 },
      ],
    };
    const { errors } = await loadParts(lock, read);
    expect(errors).toHaveLength(2);
    expect(read).not.toHaveBeenCalled();
  });

  test("a verified part is served from cache; a failed one is read again", async () => {
    const { files, lock, read } = fixture("good", "bad");
    const original = files.get("bad/1.0.0/part.js")!;
    files.set("bad/1.0.0/part.js", "tampered");
    const cache = new Map<string, PartDefinition>();
    await loadParts(lock, read, { cache });
    read.mockClear();
    files.set("bad/1.0.0/part.js", original);
    const { parts } = await loadParts(lock, read, { cache });
    expect(parts.map((p) => p.id)).toEqual(["good", "bad"]);
    expect(read.mock.calls.map(([path]) => path.split("/")[0])).toEqual(["bad", "bad", "bad"]);
  });
});

describe("contract version", () => {
  test.each([
    [{}, undefined],
    [{ contract: 1 }, undefined],
    [{ contract: "1" }, "contract must be a whole number"],
    [{ contract: 1.5 }, "contract must be a whole number"],
    [{ contract: 0 }, "needs contract 0; this renderer supports 1 to 4"],
    [{ contract: 2 }, undefined],
    [{ contract: 3 }, undefined],
    [{ contract: 4 }, undefined],
    [{ contract: 5 }, "needs contract 5; this renderer supports 1 to 4"],
  ])("manifest %o", async (manifest, reason) => {
    const { lock, read } = fixture(["a", { manifest }], "b");
    const { parts, errors } = await loadParts(lock, read);
    expect(errors.map((e) => e.reason)).toEqual(reason ? [reason] : []);
    expect(parts.map((p) => p.id)).toEqual(reason ? ["b"] : ["a", "b"]);
  });
});

// What a registry runs when a part is submitted.
describe("checkPart", () => {
  const files = (manifest: object = {}, part = "part({})") => ({
    manifest: JSON.stringify({
      id: "demo",
      version: "1.0.0",
      userActions: [],
      fallback: { text: "f" },
      ...manifest,
    }),
    schema: JSON.stringify({
      name: "demo",
      description: "d",
      parameters: { type: "object", properties: {} },
    }),
    part,
  });

  test("returns the definition without running the code", () => {
    expect(checkPart("demo", "1.0.0", files({}, "throw 1"))).toMatchObject({
      name: "demo",
      code: "throw 1",
    });
  });

  test("can demand that the current contract is declared", () => {
    const options = { requireCurrent: true };
    expect(() => checkPart("demo", "1.0.0", files(), options)).toThrow(
      "contract must be declared as 4",
    );
    expect(() => checkPart("demo", "1.0.0", files({ contract: 3 }), options)).toThrow(
      "contract must be declared as 4",
    );
    expect(checkPart("demo", "1.0.0", files({ contract: 4 }), options).id).toBe("demo");
  });

  test("camera image fields require contract 3 while contract 2 parts still load", () => {
    const userActions = [{ name: "send", payload: { properties: { photo: { type: "image" } } } }];
    expect(checkPart("demo", "1.0.0", files({ contract: 2 })).id).toBe("demo");
    expect(() => checkPart("demo", "1.0.0", files({ contract: 2, userActions }))).toThrow("image needs contract 3");
    expect(checkPart("demo", "1.0.0", files({ contract: 3, userActions })).userActions).toHaveLength(1);
  });

  test("refuses what a runtime could not load", () => {
    expect(() => checkPart("demo", "1.0", files())).toThrow("invalid version");
    expect(() => checkPart("demo", "1.0.0", files(), { reservedNames: ["demo"] })).toThrow(
      'tool name "demo" is already taken',
    );
    expect(() => checkPart("demo", "1.0.0", files({}, "あ".repeat(90_000)))).toThrow(
      "file too large",
    );
  });
});

const files = (manifest: object, extra: object) => ({
  manifest: JSON.stringify({ id: "t", version: "1.0.0", userActions: [], fallback: { text: "t" }, ...manifest }),
  schema: JSON.stringify({ name: "t", description: "d", parameters: { type: "object" } }),
  ...extra,
});

describe("template parts", () => {
  test.each([
    ["capture-variant", "primary"],
    ["capture-shape", "{{ args.shape }}"],
  ])("camera decorations in templates require contract 4: %s", (attribute, value) => {
    const html = `<div>\n<camera name="photo" ${attribute}="${value}" /></div>`;
    for (const requireCurrent of [false, true]) {
      const options = { requireCurrent };
      expect(() => checkPart("t", "1.0.0", files({ contract: 3 }, { html }), options)).toThrow(
        new RegExp(`2行目:.*${attribute}.*contract 4`),
      );
      expect(checkPart("t", "1.0.0", files({ contract: 4 }, { html }), options).id).toBe("t");
    }
  });

  test("keeps accepting contract 3 camera templates without decorations", () => {
    const html = '<camera name="photo" />';
    expect(checkPart("t", "1.0.0", files({ contract: 3 }, { html })).id).toBe("t");
  });

  test("composes part.html, part.css and part.js into the code", () => {
    const part = checkPart("t", "1.0.0", files({ contract: 2 }, { html: "<p>{{ args.a }}</p>", css: "p{}" }));
    expect(part.code).not.toContain("<p>");
    expect(part.code).toContain('"tag":"p"');
  });

  test.each([
    [{}, { html: "<p></p>" }, "contract 2"],
    [{ contract: 2 }, {}, "part.js or part.html"],
    [{ contract: 2 }, { css: "p{}" }, "part.js or part.html"],
    [{}, { part: " \n" }, "part.js or part.html"],
    [{ contract: 2 }, { part: "x", css: "p{}" }, "part.css"],
    [{ contract: 2 }, { html: "<p onclick=\"x\"></p>" }, "onclick"],
    [{ contract: 5 }, { part: "x" }, "needs contract 5"],
  ])("rejects %j %j", (manifest, extra, reason) => {
    expect(() => checkPart("t", "1.0.0", files(manifest, extra))).toThrow(reason);
  });

  test.each(["manifest", "schema"])("requires %s.json", (kind) => {
    const source: Record<string, string> = files({}, { part: "x" });
    delete source[kind];
    expect(() => checkPart("t", "1.0.0", source as any)).toThrow(`${kind}.json is required`);
  });

  test("keeps accepting a script part of contract 1", () => {
    expect(checkPart("t", "1.0.0", files({}, { part: "x" })).code).toBe("x");
  });

  test("reads only the files the lock pins", async () => {
    const source = files({ contract: 2 }, { html: "<p></p>" });
    const sha256 = { manifest: sha(source.manifest), schema: sha(source.schema), html: sha("<p></p>") };
    const read = vi.fn(async (path: string) => {
      const body = { "manifest.json": source.manifest, "schema.json": source.schema, "part.html": "<p></p>" }[path.split("/")[2]];
      if (body === undefined) throw new Error(`unpinned ${path}`);
      return new TextEncoder().encode(body);
    });
    const { errors } = await loadParts({ parts: [{ id: "t", version: "1.0.0", sha256 }] }, read);
    expect(errors).toEqual([]);
    expect(read.mock.calls.map(([p]) => p).sort()).toEqual(
      ["t/1.0.0/manifest.json", "t/1.0.0/part.html", "t/1.0.0/schema.json"],
    );
  });
});
