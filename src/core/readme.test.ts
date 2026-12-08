// Part authors only have the README: everything they may write must be in it.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";
import { CSS_AT_RULES, CSS_FUNCTIONS } from "./css";
import { ATTRIBUTES, TAGS } from "./tree";

const readme = readFileSync(
  fileURLToPath(new URL("../../AUTHORING.md", import.meta.url)),
  "utf8",
);
const missing = (names: readonly string[], as = (name: string) => `\`${name}\``) =>
  names.filter((name) => !readme.includes(as(name)));

describe("the guide for part authors", () => {
  test("lists every tag and attribute", () => {
    expect(missing(TAGS)).toEqual([]);
    expect(missing([...new Set(Object.values(ATTRIBUTES).flat())])).toEqual([]);
  });

  test("lists every CSS function and at-rule", () => {
    expect(missing(CSS_FUNCTIONS)).toEqual([]);
    expect(missing(CSS_AT_RULES, (name) => `\`@${name}\``)).toEqual([]);
  });
});
