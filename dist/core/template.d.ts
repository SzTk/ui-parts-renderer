export type BinaryOp = "+" | "-" | "==" | "!=" | "===" | "!==" | "<" | ">" | "<=" | ">=" | "&&" | "||" | "??";
export type Expr = ["lit", string | number | boolean | null] | ["undef"] | ["name", string] | ["get", Expr, Expr] | ["!" | "neg", Expr] | [BinaryOp, Expr, Expr] | ["?", Expr, Expr, Expr];
export type Piece = string | Expr;
export type TemplateElement = {
    tag: string;
    line: number;
    if?: Expr;
    each?: {
        item: string;
        index?: string;
        list: Expr;
    };
    attrs: [name: string, pieces: Piece[]][];
    children: TemplateNode[];
};
export type TemplateNode = TemplateElement | {
    text: Piece[];
};
/** Throws `N行目: …` on anything it cannot read. */
export declare function parseTemplate(source: string): TemplateElement;
/**
 * What the host would drop whatever the arguments are, so it can be said before
 * the part ever runs. An aid for its author, not a safeguard: tree.ts still
 * checks everything the Worker sends.
 */
export declare function checkTemplate(root: TemplateElement, css: string, contract: number): string[];
