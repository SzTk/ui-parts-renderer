// The published JSON Schemas say what a registry takes: whatever one of them
// refuses, checkPart refuses too, and keys neither knows are allowed.
import { Ajv } from "ajv";
import { describe, expect, test, vi } from "vitest";
import { CONTRACT } from "../core/contract";
import { checkPart } from "./registry";
import { MANIFEST_SCHEMA, TOOL_SCHEMA } from "./schemas";

const ajv = new Ajv({ strict: true });
const validManifest = ajv.compile(MANIFEST_SCHEMA);
const validTool = ajv.compile(TOOL_SCHEMA);

type Json = Record<string, any>;
const manifest = (): Json => ({
  id: "pick",
  version: "1.0.0",
  contract: CONTRACT.current,
  userActions: [
    {
      name: "select",
      title: "Send",
      payload: {
        type: "object",
        properties: {
          ids: {
            type: "array",
            items: { type: "string" },
            title: "Choice",
            minItems: 1,
            maxItems: 3,
            labelFrom: { list: "options", value: "id", label: ["label", "alt"] },
          },
          note: { type: "string", maxLength: 0 },
        },
        required: ["ids"],
      },
    },
  ],
  fallback: { text: "{question}" },
});
const tool = (): Json => ({
  name: "ask_pick",
  description: "Ask",
  parameters: { type: "object", properties: {}, required: [] },
});

const check = (m: Json, t: Json) =>
  checkPart(
    String(m.id ?? "pick"),
    String(m.version ?? "1.0.0"),
    { manifest: JSON.stringify(m), schema: JSON.stringify(t), html: "<p></p>" },
    { requireCurrent: true },
  );

const edit = (base: Json, change: (v: Json) => void) => (change(base), base);
const action = (m: Json) => m.userActions[0];
const field = (m: Json) => action(m).payload.properties.ids;

describe("what both take", () => {
  test.each<[string, Json]>([
    ["a full manifest", manifest()],
    ["no actions", edit(manifest(), (m) => (m.userActions = []))],
    ["an action with only a name", edit(manifest(), (m) => (m.userActions = [{ name: "ok" }]))],
    [
      "keys it does not know",
      edit(manifest(), (m) => {
        m.note = m.fallback.note = action(m).description = action(m).payload.extra = 1;
        action(m).payload.additionalProperties = false;
        field(m).items.note = field(m).labelFrom.note = field(m).note = 1;
      }),
    ],
  ])("%s", (_, m) => {
    expect(validManifest(m), JSON.stringify(validManifest.errors)).toBe(true);
    expect(() => check(m, tool())).not.toThrow();
  });

  test("a tool definition with keys it does not know", () => {
    const t = edit(tool(), (v) => (v.note = v.parameters.additionalProperties = false));
    expect(validTool(t), JSON.stringify(validTool.errors)).toBe(true);
    expect(() => check(manifest(), t)).not.toThrow();
  });
});

describe("what both refuse", () => {
  test.each<[string, (m: Json) => void]>([
    ["no contract", (m) => delete m.contract],
    ["an older contract", (m) => (m.contract = CONTRACT.current - 1)],
    ["a newer contract", (m) => (m.contract = CONTRACT.current + 1)],
    ["no id", (m) => delete m.id],
    ["an id with a capital", (m) => (m.id = "Pick")],
    ["no version", (m) => delete m.version],
    ["a short version", (m) => (m.version = "1.0")],
    ["no userActions", (m) => delete m.userActions],
    ["userActions that is no list", (m) => (m.userActions = {})],
    ["an action without a name", (m) => delete action(m).name],
    ["an action name with a space", (m) => (action(m).name = "a b")],
    ["a title that is no string", (m) => (action(m).title = 1)],
    ["properties as a list", (m) => (action(m).payload.properties = [])],
    ["a field called action", (m) => (action(m).payload.properties.action = { type: "string" })],
    ["required that is no list", (m) => (action(m).payload.required = "ids")],
    ["a field without a type", (m) => delete field(m).type],
    ["a number field", (m) => (field(m).type = "number")],
    ["an array without items", (m) => delete field(m).items],
    ["an array of numbers", (m) => (field(m).items = { type: "number" })],
    ["a field title that is no string", (m) => (field(m).title = 1)],
    ["a negative limit", (m) => (field(m).maxItems = -1)],
    ["a fractional limit", (m) => (field(m).minItems = 1.5)],
    ["a null labelFrom", (m) => (field(m).labelFrom = null)],
    ["a labelFrom without a value", (m) => delete field(m).labelFrom.value],
    ["an empty label list", (m) => (field(m).labelFrom.label = [])],
    ["no fallback", (m) => delete m.fallback],
    ["a fallback text that is no string", (m) => (m.fallback.text = 1)],
  ])("a manifest with %s", (_, change) => {
    const m = edit(manifest(), change);
    expect(validManifest(m)).toBe(false);
    expect(() => check(m, tool())).toThrow();
  });

  test.each<[string, (t: Json) => void]>([
    ["no name", (t) => delete t.name],
    ["a name that is a number", (t) => (t.name = 1)],
    ["a name with a space", (t) => (t.name = "a b")],
    ["a name too long", (t) => (t.name = "a".repeat(65))],
    ["no description", (t) => delete t.description],
    ["no parameters", (t) => delete t.parameters],
    ["parameters of another type", (t) => (t.parameters.type = "string")],
    ["required that is no list", (t) => (t.parameters.required = "a")],
  ])("a tool definition with %s", (_, change) => {
    const t = edit(tool(), change);
    expect(validTool(t)).toBe(false);
    expect(() => check(manifest(), t)).toThrow();
  });
});

test("a payload says it is an object, which checkPart does not read", () => {
  expect(validManifest(edit(manifest(), (m) => (action(m).payload.type = "array")))).toBe(false);
});

test("new manifests must declare contract 4", () => {
  expect(validManifest({ ...manifest(), contract: 4 })).toBe(true);
  expect(validManifest({ ...manifest(), contract: 3 })).toBe(false);
  expect(validManifest({ ...manifest(), contract: 5 })).toBe(false);
});

test("the contract in the schema comes from CONTRACT", async () => {
  vi.resetModules();
  vi.doMock("../core/contract.js", () => ({ CONTRACT: { min: 1, current: 7 } }));
  const { MANIFEST_SCHEMA: later } = await import("./schemas");
  vi.doUnmock("../core/contract.js");
  expect(later.properties?.contract).toMatchObject({ const: 7 });
});
