import type { JSONSchema7 } from "json-schema";
import type { UiNode } from "./tree.js";
import type { FormValues, UserAction } from "./types.js";
/**
 * URLs a part may load or link to: only ones the agent passed in. A part cannot
 * mint a URL, so it cannot smuggle data out through <img> or <a>.
 */
export declare function allowedUrls(args: unknown): Set<string>;
export declare function missingRequiredArgs(parameters: JSONSchema7, args: Record<string, unknown>): boolean;
/** The values of the controls currently on screen; choices only among those offered. */
export declare function formValues(root: UiNode, values: FormValues): FormValues;
/** What a control shows for its input or an answer: the choices, and the text. */
export declare function controlValue(given: unknown): {
    list: string[];
    text: string;
};
export declare function maxLengthFor(actions: UserAction[], name: string): number;
/** Builds an action's payload from form values; null when it cannot be sent yet. */
export declare function buildPayload(action: UserAction, values: FormValues): Record<string, unknown> | null;
/**
 * What a payload says, for the user to read before sending it. Names come from
 * the arguments the agent passed, never from the part.
 */
export declare function describePayload(action: UserAction, payload: Record<string, unknown>, args: Record<string, unknown>): string;
export declare function fallbackText(template: string, args: Record<string, unknown>): string;
