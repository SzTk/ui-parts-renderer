import type { ActionButton } from "../core/tree.js";
import type { FormValues, UserAction } from "../core/types.js";
type Props = {
    buttons: ActionButton[];
    actions: UserAction[];
    args: Record<string, unknown>;
    /** The controls' values, limited to what is on screen. */
    values: FormValues;
    result?: unknown;
    canAct: boolean;
    onAction?: (action: string, payload: Record<string, unknown>) => void;
};
export declare function ActionArea({ buttons, actions, args, values, result, canAct, onAction }: Props): import("react").JSX.Element | null;
export {};
