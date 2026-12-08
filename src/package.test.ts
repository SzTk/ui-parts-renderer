import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

// A git dependency with any of these makes npm install and build it in the
// consumer's tree. The built files are committed instead.
test("nothing makes npm run anything in a consumer's install", () => {
  const forbidden = ["build", "prepare", "prepack", "preinstall", "install", "postinstall"];
  expect(Object.keys(pkg.scripts).filter((s) => forbidden.includes(s))).toEqual([]);
  expect(pkg.workspaces).toBeUndefined();
});

test("only types come along", () => {
  expect(Object.keys(pkg.dependencies)).toEqual(["@types/json-schema"]);
  expect(Object.keys(pkg.peerDependencies)).toEqual(["react", "react-dom"]);
});
