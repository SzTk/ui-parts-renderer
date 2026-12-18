// The format of a part's manifest.json and schema.json as JSON Schema, for a
// registry taking a new part. Known keys get their type and whether they must be
// there; other keys are allowed. What a JSON Schema cannot say (the folder's id
// and version, reserved tool names, the template) is left to checkPart.
import type { JSONSchema7 } from "json-schema";
import { CONTRACT } from "../core/contract.js";

const DRAFT = "http://json-schema.org/draft-07/schema#";
const names: JSONSchema7 = { type: "array", items: { type: "string" } };
const count: JSONSchema7 = { type: "integer", minimum: 0 };

const labelFrom: JSONSchema7 = {
  type: "object",
  required: ["list", "value", "label"],
  properties: {
    list: { type: "string" },
    value: { type: "string" },
    label: { anyOf: [{ type: "string" }, { ...names, minItems: 1 }] },
  },
};

const field: JSONSchema7 = {
  type: "object",
  required: ["type"],
  properties: {
    type: { type: "string", enum: ["string", "array", "image"] },
    title: { type: "string" },
    maxLength: count,
    minItems: count,
    maxItems: count,
    labelFrom,
  },
  anyOf: [
    { properties: { type: { const: "string" } } },
    { properties: { type: { const: "image" } } },
    {
      required: ["items"],
      properties: {
        type: { const: "array" },
        items: { type: "object", required: ["type"], properties: { type: { const: "string" } } },
      },
    },
  ],
};

const action: JSONSchema7 = {
  type: "object",
  required: ["name"],
  properties: {
    name: { type: "string", pattern: "^[A-Za-z0-9_]+$" },
    title: { type: "string" },
    payload: {
      type: "object",
      properties: {
        type: { const: "object" },
        properties: {
          type: "object",
          // `action` would overwrite the action name in the tool result.
          propertyNames: { not: { const: "action" } },
          additionalProperties: field,
        },
        required: names,
      },
    },
  },
};

export const MANIFEST_SCHEMA: JSONSchema7 = {
  $schema: DRAFT,
  title: "manifest.json",
  type: "object",
  required: ["id", "version", "contract", "userActions", "fallback"],
  properties: {
    id: { type: "string", pattern: "^[a-z0-9-]+$" },
    version: { type: "string", pattern: "^[0-9]+\\.[0-9]+\\.[0-9]+$" },
    // A new part is written for the contract this renderer has now.
    contract: { type: "integer", const: CONTRACT.current },
    userActions: { type: "array", items: action },
    fallback: { type: "object", required: ["text"], properties: { text: { type: "string" } } },
  },
};

/** schema.json: the tool the model sees. */
export const TOOL_SCHEMA: JSONSchema7 = {
  $schema: DRAFT,
  title: "schema.json",
  type: "object",
  required: ["name", "description", "parameters"],
  properties: {
    name: { type: "string", pattern: "^[A-Za-z0-9_-]{1,64}$" },
    description: { type: "string" },
    parameters: {
      type: "object",
      required: ["type"],
      properties: { type: { const: "object" }, required: names },
    },
  },
};
