import type { JSONSchema7 } from "json-schema";
/**
 * Where the host finds a readable name for a value: the item of `args[list]`
 * whose `value` field equals it, and the first `label` field that item has.
 */
export type LabelFrom = {
    list: string;
    value: string;
    label: string | string[];
};
/** Payload fields the host knows how to build from its own form controls. */
export type PayloadProperty = {
    /** Readable name, shown when an action sends more than one field. */
    title?: string;
    labelFrom?: LabelFrom;
} & ({
    type: "string";
    maxLength?: number;
} | {
    type: "image";
} | {
    type: "array";
    items: {
        type: "string";
    };
    minItems?: number;
    maxItems?: number;
});
export type UserAction = {
    name: string;
    /** Readable name, shown next to the button. */
    title?: string;
    payload: {
        properties: Record<string, PayloadProperty>;
        required?: string[];
    };
};
/** A part as served by /api/parts: verified against parts.lock.json. */
export type PartDefinition = {
    id: string;
    version: string;
    /** Tool name the model sees. */
    name: string;
    description: string;
    parameters: JSONSchema7;
    userActions: UserAction[];
    /** Text shown when the part cannot be drawn; `{arg}` is replaced. */
    fallback: string;
    /**
     * part.js, or what draws part.html (with its part.css and part.js). Only ever
     * executed inside the jail.
     */
    code: string;
};
export type PartCatalog = {
    parts: PartDefinition[];
    failed: string[];
};
/** Values of the host's form controls, keyed by the control's `name`. */
export type CameraValue = {
    kind: "camera";
    dataUrl: string;
};
export type FormValues = Record<string, string | string[] | CameraValue>;
