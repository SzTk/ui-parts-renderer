// The guide's smallest example must be a part a registry takes.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { checkPart } from "../registry/registry";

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
