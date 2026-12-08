import type { View } from "../core/tree.js";
export type Controls = {
    /** What the controls show: the user's input, or the answer once given. */
    values: Record<string, unknown>;
    setValue: (name: string, value: string | string[]) => void;
    disabled: boolean;
    maxLength: (name: string) => number;
    /** A data-local button: handled inside the part. */
    local: (event: string, arg?: string) => void;
};
export declare function Surface({ view, controls }: {
    view: View;
    controls: Controls;
}): import("react").JSX.Element;
