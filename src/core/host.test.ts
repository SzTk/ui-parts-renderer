import { describe, expect, test } from "vitest";
import {
  allowedUrls,
  buildPayload,
  controlValue,
  describePayload,
  fallbackText,
  formValues,
  maxLengthFor,
  missingRequiredArgs,
} from "./host";
import { sanitizeTree } from "./tree";
import type { UserAction } from "./types";

const select: UserAction = {
  name: "select",
  payload: {
    properties: {
      selectedIds: {
        type: "array",
        items: { type: "string" },
        minItems: 1,
        labelFrom: { list: "options", value: "id", label: ["label", "alt"] },
      },
    },
    required: ["selectedIds"],
  },
};
const reject: UserAction = {
  name: "reject",
  payload: { properties: { reason: { type: "string", maxLength: 3 } } },
};

const el = (type: string, props: object = {}, ...children: unknown[]) => ({
  type,
  props,
  children,
});
const form = (...children: unknown[]) => sanitizeTree(el("div", {}, ...children), new Set())!.root;
const input = (type: string, name: string, value?: string) =>
  el("input", { type, name, ...(value === undefined ? {} : { value }) });

describe("host", () => {
  test("only http(s) URLs found in args are allowed", () => {
    const urls = allowedUrls({
      a: "https://x.test/1",
      b: ["javascript:alert(1)", "data:image/png,x", "//x.test/3"],
      c: { d: "http://x.test/2" },
    });
    expect([...urls]).toEqual(["https://x.test/1", "http://x.test/2"]);
  });

  test("only the controls on screen count, with the values they offer", () => {
    const tree = form(
      input("radio", "day", "2026-12-08"),
      input("checkbox", "ids", "a"),
      input("checkbox", "ids", "b"),
      input("checkbox", "agree"),
      input("text", "note"),
      el("select", { name: "size" }, el("option", { value: "s" }, "S"), el("option", {}, "M")),
    );
    expect(
      formValues(tree, {
        day: "2026-11-30",
        ids: ["gone", "b", "b"],
        agree: ["on"],
        note: "x",
        size: "M",
        other: "x",
      }),
    ).toEqual({ ids: ["b"], agree: ["on"], note: "x", size: "M" });
    expect(formValues(tree, { day: "2026-12-08", size: "XL" })).toEqual({ day: "2026-12-08" });
  });

  test("payload follows the manifest, whichever control gave the value", () => {
    expect(buildPayload(select, {})).toBeNull();
    expect(buildPayload(select, { selectedIds: [] })).toBeNull();
    expect(buildPayload(select, { selectedIds: "a", extra: "x" })).toEqual({
      selectedIds: ["a"],
    });
    expect(buildPayload(reject, {})).toEqual({});
    expect(buildPayload(reject, { reason: "abcdef" })).toEqual({ reason: "abc" });
    expect(buildPayload(reject, { reason: ["ab"] })).toEqual({ reason: "ab" });
    expect(buildPayload(reject, { reason: ["a", "b"] })).toEqual({});
  });

  test("camera values cannot be submitted as text or text lists", () => {
    const values = formValues(form(el("camera", { name: "photo" })), {
      photo: "data:image/jpeg;base64,/9j/AAAA",
    });
    const text: UserAction = { name: "send", payload: { properties: { photo: { type: "string" } }, required: ["photo"] } };
    const image: UserAction = { name: "send", payload: { properties: { photo: { type: "image" } }, required: ["photo"] } };
    expect(buildPayload(text, values)).toBeNull();
    expect(buildPayload(image, values)).toEqual({ photo: "data:image/jpeg;base64,/9j/AAAA" });
  });

  test("image actions refuse ordinary text and oversized images", () => {
    const image: UserAction = { name: "send", payload: { properties: { photo: { type: "image" } }, required: ["photo"] } };
    expect(buildPayload(image, formValues(form(input("text", "photo")), { photo: "data:image/jpeg;base64,/9j/AAAA" }))).toBeNull();
    expect(buildPayload(image, formValues(form(el("camera", { name: "photo" })), { photo: "data:image/jpeg;base64," + "a".repeat(3_000_000) }))).toBeNull();
  });

  test("describes values by what the agent passed, never hiding one", () => {
    const args = {
      options: [{ id: "a", label: "ベーシック" }, { id: "b", alt: "画像B" }, { id: "c" }],
    };
    expect(describePayload(select, { selectedIds: ["a", "b", "c", "z"] }, args)).toBe(
      "ベーシック（a）、画像B（b）、c、z（引数にない値）",
    );
    expect(describePayload(select, { selectedIds: ["a"] }, {})).toBe("a（引数にない値）");
    expect(
      describePayload(
        select,
        { selectedIds: ["a"] },
        {
          options: [
            { id: "a", label: "一" },
            { id: "a", label: "二" },
          ],
        },
      ),
    ).toBe("a");
    expect(describePayload(reject, {}, {})).toBe("なし");
    expect(describePayload(reject, { reason: "高い" }, {})).toBe("高い");
    const two: UserAction = {
      name: "send",
      payload: { properties: { a: { type: "string" }, b: { type: "string" } } },
    };
    expect(describePayload(two, { a: "1", b: "2" }, {})).toBe("a: 1 ／ b: 2");
    two.payload.properties.a.title = "評価";
    expect(describePayload(two, { a: "1", b: "2" }, {})).toBe("評価: 1 ／ b: 2");
  });

  test("an answer shows in its control, whether it was sent alone or as a list", () => {
    expect(controlValue("a")).toEqual({ list: ["a"], text: "a" });
    expect(controlValue(["a"])).toEqual({ list: ["a"], text: "a" });
    expect(controlValue(["a", "b"])).toEqual({ list: ["a", "b"], text: "" });
    expect(controlValue(undefined)).toEqual({ list: [], text: "" });
  });

  test("arguments of any shape never throw while being described", () => {
    const unprintable = { toString: 0, valueOf: 0 };
    const options = [{}, { id: unprintable, label: "x" }];
    expect(describePayload(select, { selectedIds: ["undefined"] }, { options })).toBe(
      "undefined（引数にない値）",
    );
    expect(fallbackText("{a} {b} {c}", { a: unprintable, b: [1], c: 3 })).toBe("… … 3");
  });

  test("maxLength comes from the manifest", () => {
    expect(maxLengthFor([select, reject], "reason")).toBe(3);
    expect(maxLengthFor([select], "note")).toBe(1000);
  });

  test("required args", () => {
    const schema = { type: "object" as const, required: ["title", "options"] };
    expect(missingRequiredArgs(schema, { title: "t", options: [] })).toBe(true);
    expect(missingRequiredArgs(schema, { title: "", options: [1] })).toBe(true);
    expect(missingRequiredArgs(schema, { title: "t", options: [1] })).toBe(false);
  });

  test("fallback text fills what has arrived", () => {
    expect(fallbackText("{city}: {temp}°C", { city: "東京" })).toBe("東京: …°C");
  });
});
