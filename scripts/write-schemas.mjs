// Writes the JSON Schema files beside the compiled code, from what tsc built.
import { writeFileSync } from "node:fs";
import { MANIFEST_SCHEMA, TOOL_SCHEMA } from "../dist/registry/schemas.js";

for (const [file, schema] of [["manifest", MANIFEST_SCHEMA], ["schema", TOOL_SCHEMA]]) {
  const url = new URL(`../dist/${file}.schema.json`, import.meta.url);
  writeFileSync(url, `${JSON.stringify(schema, null, 2)}\n`);
}
