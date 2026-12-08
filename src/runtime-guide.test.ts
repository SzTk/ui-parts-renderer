// A runtime's author only has the README: following it must be enough.
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const readme = read("../README.md");

test("names every theme variable, and says what form its value takes", () => {
  const theme = read("./theme.css");
  const names = [...new Set([...theme.matchAll(/(--[a-z0-9-]+):/g)].map((m) => m[1]))];
  expect(names.filter((name) => !readme.includes(`\`${name}\``))).toEqual([]);
  // `--primary: 222 47% 11%` would silently take the colour away.
  expect(readme).toContain("完全な CSS の色");
});

test("names every directive of the policy the browser tests run under", () => {
  const policy = read("../e2e/server.mjs").match(/"\/csp": `([^`]*)`/)![1];
  const directives = policy
    .split(";")
    .map((d) => d.trim().split(" ")[0])
    .filter((d) => d !== "default-src");
  expect(directives.filter((d) => !readme.includes(`\`${d}\``))).toEqual([]);
});
