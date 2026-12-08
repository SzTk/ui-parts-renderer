import type { PartDefinition } from "../core/types.js";
/** Why something of a part is missing, for its author. */
export type PartProblem = {
    kind: "stopped";
    reason: string;
} | {
    kind: "dropped";
    messages: string[];
};
export type PartViewProps = {
    part: PartDefinition;
    args: Record<string, unknown> | undefined;
    result?: unknown;
    /** Arguments are still arriving. */
    streaming: boolean;
    /**
     * Arguments may have stopped in the middle. No URL from them is loaded unless
     * they have once arrived whole, so a runtime has to say.
     */
    cutOff: boolean;
    /** Absent when the user cannot answer. */
    onAction?: (action: string, payload: Record<string, unknown>) => void;
    /** Shows below the part what was dropped from its output, or why it stopped. */
    showProblems?: boolean;
    onProblem?: (problem: PartProblem) => void;
};
/** Draws a registry part: its code runs in the jail, the elements are ours. */
export declare function PartView(props: PartViewProps): import("react").JSX.Element;
