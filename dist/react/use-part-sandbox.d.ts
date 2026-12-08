import { type View } from "../core/tree.js";
type Input = {
    args: unknown;
    result: unknown;
};
/**
 * Runs a part in the jail and returns the view it draws, already checked. One render is in flight
 * at a time; changes made meanwhile go into the next one.
 */
export declare function usePartSandbox(code: string, input: Input, streaming: boolean, whole: boolean): {
    frame: import("react").JSX.Element;
    view: View | undefined;
    error: string | undefined;
    send: (name: string, arg?: string) => void | undefined;
};
export {};
