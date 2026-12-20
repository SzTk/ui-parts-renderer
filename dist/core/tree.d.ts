export type UiElement = {
    tag: string;
    attrs: Record<string, string>;
    children: UiNode[];
};
export type UiNode = string | UiElement;
export type ActionButton = {
    action: string;
    label: string;
    variant: "primary" | "outline";
    disabled: boolean;
};
export type View = {
    root: UiElement;
    /** Accepted <style> blocks. */
    styles: string[];
    actions: ActionButton[];
    /** What was dropped and why, for the part's author. */
    warnings: string[];
};
export declare const SVG_TAGS: readonly ["svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan"];
export declare const TAGS: readonly ["div", "span", "p", "h3", "h4", "strong", "em", "small", "br", "hr", "ul", "ol", "li", "figure", "figcaption", "table", "caption", "thead", "tbody", "tr", "th", "td", "img", "a", "button", "input", "select", "option", "textarea", "label", "camera", "svg", "g", "path", "rect", "circle", "ellipse", "line", "polyline", "polygon", "text", "tspan", "style"];
export declare const CAMERA_CAPTURE_VALUES: Readonly<Partial<Record<string, readonly string[]>>>;
/** Attribute names by tag; `*` applies to all, `svg` to every SVG tag. */
export declare const ATTRIBUTES: Record<string, readonly string[]>;
export declare const INPUT_TYPES: string[];
export declare const VOID: ReadonlySet<string>;
export declare const MAX_STYLE = 20000;
export declare function textContent(node: UiNode): string;
export declare function sanitizeTree(raw: unknown, urls: Set<string>): View | null;
