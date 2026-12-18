import { CONTRACT } from "../core/contract.js";
const DRAFT = "http://json-schema.org/draft-07/schema#";
const names = { type: "array", items: { type: "string" } };
const count = { type: "integer", minimum: 0 };
const labelFrom = {
    type: "object",
    required: ["list", "value", "label"],
    properties: {
        list: { type: "string" },
        value: { type: "string" },
        label: { anyOf: [{ type: "string" }, { ...names, minItems: 1 }] },
    },
};
const field = {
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
const action = {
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
export const MANIFEST_SCHEMA = {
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
export const TOOL_SCHEMA = {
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
