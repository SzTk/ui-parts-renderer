// The guide's smallest example must be a part a registry takes.
import { readFileSync } from "node:fs";
import { Ajv } from "ajv";
import { expect, test } from "vitest";
import { checkPart } from "../registry/registry";
import { MANIFEST_SCHEMA, TOOL_SCHEMA } from "../registry/schemas";

const guide = readFileSync(new URL("../../AUTHORING.md", import.meta.url), "utf8");
const example = guide.split("## 最小の例")[1].split("\n## ")[0];
const file = (name: string) => example.split(`\`${name}\`\n\n\`\`\``)[1].split("\n```")[0].replace(/^\w+\n/, "");

test("the smallest example passes the registry check", () => {
  const files = {
    manifest: file("manifest.json"),
    schema: file("schema.json"),
    html: file("part.html"),
    css: file("part.css"),
  };
  const part = checkPart("color-picker", "1.0.0", files, { requireCurrent: true });
  expect(part.name).toBe("ask_color");
});

test("and the published JSON Schemas", () => {
  const ajv = new Ajv({ strict: true });
  expect(ajv.validate(MANIFEST_SCHEMA, JSON.parse(file("manifest.json")))).toBe(true);
  expect(ajv.validate(TOOL_SCHEMA, JSON.parse(file("schema.json")))).toBe(true);
});
