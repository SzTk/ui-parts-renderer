// part.html: HTML with `{{ expr }}`, `if="expr"` and `each="x in expr"`. It is
// parsed once, where the part is loaded, into a tree whose tags and attribute
// names are fixed text; only values are computed later. A value is never read as
// markup. The tree is plain JSON: template-runtime.ts draws it in the Worker.
import { checkCss } from "./css.js";
import { ATTRIBUTES, CAMERA_CAPTURE_VALUES, INPUT_TYPES, MAX_STYLE, SVG_TAGS, TAGS, VOID } from "./tree.js";
// As deep as the host draws.
const MAX_DEPTH = 30;
const MAX_EXPRESSION_DEPTH = 100;
const MAX_TOKENS = 500;
const ENTITIES = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: '"',
    apos: "'",
    nbsp: " ",
};
function decode(text) {
    return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, name) => {
        if (name[0] !== "#")
            return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : whole;
        const hex = name[1] === "x" || name[1] === "X";
        const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
}
const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|"((?:[^"\\]|\\[\s\S])*)"|'((?:[^'\\]|\\[\s\S])*)'|([A-Za-z_$][\w$]*)|(\}\}|===|!==|==|!=|<=|>=|&&|\|\||\?\?|[()[\].?:!<>+\-]))/y;
/**
 * Reads one expression from `source` at `start`. With `closed`, it ends at `}}`,
 * so a `}}` or `<` inside a string is part of the expression; otherwise at the
 * end of `source`.
 */
function readExpression(source, start, closed, fail) {
    let at = start;
    let count = 0;
    let depth = 0;
    const peek = () => {
        TOKEN.lastIndex = at;
        const m = TOKEN.exec(source);
        if (!m) {
            const rest = source.slice(at).trim();
            if (!rest)
                return undefined;
            return fail(`使えない文字 "${rest[0]}" があります`);
        }
        const token = m[1] !== undefined
            ? { kind: "num", value: m[1] }
            : m[2] !== undefined || m[3] !== undefined
                ? { kind: "str", value: unescape(m[2] ?? m[3]) }
                : m[4] !== undefined
                    ? { kind: "id", value: m[4] }
                    : { kind: "op", value: m[5] };
        return { token, end: TOKEN.lastIndex };
    };
    // Only quotes and the backslash: "\n" would otherwise be drawn as "n".
    const unescape = (text) => text.replace(/\\([\s\S])/g, (_, c) => c === '"' || c === "'" || c === "\\" ? c : fail(`文字列の \\${c} は使えません`));
    const take = () => {
        const next = peek();
        if (!next)
            return fail("式が途中で終わっています");
        at = next.end;
        if (++count > MAX_TOKENS)
            fail("式が長すぎるか深すぎます");
        return next.token;
    };
    const isOp = (value) => {
        const next = peek();
        return next?.token.kind === "op" && next.token.value === value;
    };
    const eat = (value) => {
        if (!isOp(value))
            return false;
        take();
        return true;
    };
    const need = (value) => {
        if (!eat(value))
            fail(`"${value}" がありません`);
    };
    const nested = (read) => {
        if (++depth > MAX_EXPRESSION_DEPTH)
            fail("式が深すぎます");
        const out = read();
        depth--;
        return out;
    };
    const primary = () => {
        const token = take();
        let node;
        if (token.kind === "num")
            node = ["lit", Number(token.value)];
        else if (token.kind === "str")
            node = ["lit", token.value];
        else if (token.kind === "id") {
            if (token.value === "true")
                node = ["lit", true];
            else if (token.value === "false")
                node = ["lit", false];
            else if (token.value === "null")
                node = ["lit", null];
            else if (token.value === "undefined")
                node = ["undef"];
            else
                node = ["name", token.value];
        }
        else if (token.value === "(") {
            node = nested(ternary);
            need(")");
        }
        else
            return fail(`ここに "${token.value}" は書けません`);
        for (;;) {
            if (eat(".")) {
                const name = take();
                if (name.kind !== "id")
                    fail('"." の後には名前を書きます');
                node = ["get", node, ["lit", name.value]];
            }
            else if (eat("[")) {
                const key = nested(ternary);
                need("]");
                node = ["get", node, key];
            }
            else
                return node;
        }
    };
    const unary = () => {
        if (eat("!"))
            return ["!", nested(unary)];
        if (eat("-"))
            return ["neg", nested(unary)];
        return primary();
    };
    // Left-associative operators of one precedence.
    const level = (next, ops) => () => {
        let left = next();
        for (;;) {
            const op = ops.find(isOp);
            if (!op)
                return left;
            take();
            left = [op, left, next()];
        }
    };
    const additive = level(unary, ["+", "-"]);
    const relational = level(additive, ["<", ">", "<=", ">="]);
    const equality = level(relational, ["===", "!==", "==", "!="]);
    const and = level(equality, ["&&"]);
    const or = level(and, ["||"]);
    const nullish = level(or, ["??"]);
    function ternary() {
        const condition = nullish();
        if (!eat("?"))
            return condition;
        const yes = nested(ternary);
        need(":");
        return ["?", condition, yes, nested(ternary)];
    }
    const expr = ternary();
    if (closed)
        need("}}");
    else {
        const left = peek();
        if (left)
            fail(`"${left.token.value}" が余っています`);
    }
    return { expr, end: at };
}
/** Throws `N行目: …` on anything it cannot read. */
export function parseTemplate(source) {
    const lines = [0];
    for (let i = source.indexOf("\n"); i >= 0; i = source.indexOf("\n", i + 1))
        lines.push(i + 1);
    const lineAt = (index) => {
        let low = 0;
        let high = lines.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (lines[mid] <= index)
                low = mid;
            else
                high = mid - 1;
        }
        return low + 1;
    };
    const failAt = (index, prefix = "") => (message) => {
        throw new Error(`${lineAt(index)}行目: ${prefix}${message}`);
    };
    const root = { tag: "#root", line: 1, attrs: [], children: [] };
    const stack = [root];
    // The text since the last tag; comments do not end it.
    let run = [];
    let plain = "";
    let i = 0;
    const endPlain = () => {
        if (plain)
            run.push(plain);
        plain = "";
    };
    const endRun = () => {
        endPlain();
        // Space with a line break next to a tag is layout, not text. Not by regular
        // expression: one anchored at the end takes quadratic time on a long run.
        const first = run[0];
        if (typeof first === "string") {
            const kept = first.trimStart();
            if (first.slice(0, first.length - kept.length).includes("\n"))
                run[0] = kept;
        }
        const last = run[run.length - 1];
        if (typeof last === "string") {
            const kept = last.trimEnd();
            if (last.slice(kept.length).includes("\n"))
                run[run.length - 1] = kept;
        }
        const text = run.map((p) => (typeof p === "string" ? decode(p) : p)).filter((p) => p !== "");
        run = [];
        if (text.length === 0)
            return;
        // Around the root element, space means nothing.
        if (stack.length === 1 && text.every((p) => typeof p === "string" && !p.trim()))
            return;
        stack.at(-1).children.push({ text });
    };
    const interpolation = () => {
        const { expr, end } = readExpression(source, i + 2, true, failAt(i, "{{ }} の"));
        i = end;
        return expr;
    };
    const space = () => {
        while (/\s/.test(source[i] ?? ""))
            i++;
    };
    // A quoted attribute value, which may hold {{ }}.
    const quotedPieces = (quote, tag) => {
        const pieces = [];
        let text = "";
        const endText = () => {
            if (text)
                pieces.push(decode(text));
            text = "";
        };
        for (;;) {
            if (i >= source.length)
                failAt(i)(`<${tag}> の引用符が閉じていません`);
            if (source[i] === quote)
                break;
            if (source.startsWith("{{", i)) {
                endText();
                pieces.push(interpolation());
            }
            else
                text += source[i++];
        }
        i++;
        endText();
        return pieces;
    };
    const open = (name) => {
        const start = i;
        const el = { tag: name, line: lineAt(start), attrs: [], children: [] };
        const seen = new Set();
        i += name.length + 1;
        let closed = false;
        for (;;) {
            space();
            if (source.startsWith("/>", i)) {
                i += 2;
                closed = true;
                break;
            }
            if (source[i] === ">") {
                i++;
                break;
            }
            if (source.startsWith("{{", i))
                failAt(i)("属性名に {{ }} は書けません");
            const match = /[^\s=>/"'<{]+/y;
            match.lastIndex = i;
            const attribute = match.exec(source)?.[0];
            if (!attribute)
                return failAt(i)(`<${name}> の属性が読めません`);
            if (seen.has(attribute))
                failAt(i)(`<${name}> に ${attribute} が2回あります`);
            seen.add(attribute);
            const where = i;
            i += attribute.length;
            space();
            let quote = "";
            if (source[i] === "=") {
                i++;
                space();
                quote = source[i];
                if (quote !== '"' && quote !== "'") {
                    failAt(i)(`<${name}> の ${attribute} の値は引用符で囲んでください`);
                }
                i++;
            }
            if (attribute === "if" || attribute === "each") {
                const end = quote ? source.indexOf(quote, i) : -1;
                if (end < 0)
                    failAt(where)(`<${name}> の ${attribute} の引用符が閉じていません`);
                const value = decode(source.slice(i, end));
                i = end + 1;
                const fail = failAt(where, `${attribute}="${value.slice(0, 40)}": `);
                if (attribute === "if")
                    el.if = readExpression(value, 0, false, fail).expr;
                else {
                    // No two neighbouring parts may both take the same space.
                    const m = /^\s*([A-Za-z_$][\w$]*)(?:\s*,\s*([A-Za-z_$][\w$]*))?\s+in\s+([\s\S]+)$/.exec(value);
                    if (!m)
                        failAt(where)(`each="${value.slice(0, 40)}" は「x in 式」の形で書いてください`);
                    const [, item, index, list] = m;
                    el.each = { item, list: readExpression(list, 0, false, fail).expr };
                    if (index)
                        el.each.index = index;
                }
            }
            else
                el.attrs.push([attribute, quote ? quotedPieces(quote, name) : []]);
        }
        stack.at(-1).children.push(el);
        if (!closed && !VOID.has(name)) {
            stack.push(el);
            if (stack.length - 1 > MAX_DEPTH)
                failAt(start)("要素の入れ子が深すぎます");
        }
    };
    const close = () => {
        const end = source.indexOf(">", i);
        if (end < 0)
            failAt(i)("閉じタグが終わっていません");
        const name = source.slice(i + 2, end).trim();
        const top = stack.at(-1);
        if (stack.length === 1 || top.tag !== name) {
            failAt(i)(`</${name}> が <${stack.length === 1 ? "?" : top.tag}> と対応していません`);
        }
        stack.pop();
        i = end + 1;
    };
    while (i < source.length) {
        if (source.startsWith("{{", i)) {
            endPlain();
            run.push(interpolation());
        }
        else if (source.startsWith("<!--", i)) {
            const end = source.indexOf("-->", i + 4);
            if (end < 0)
                failAt(i)("コメントが閉じていません");
            i = end + 3;
        }
        else if (source.startsWith("</", i)) {
            endRun();
            close();
        }
        else {
            const match = /<([A-Za-z][\w-]*)/y;
            match.lastIndex = i;
            const name = match.exec(source)?.[1];
            if (name) {
                endRun();
                open(name);
            }
            else
                plain += source[i++];
        }
    }
    endRun();
    if (stack.length > 1)
        failAt(source.length)(`<${stack.at(-1).tag}> が閉じていません`);
    const [only, ...rest] = root.children;
    const one = only && !("text" in only) && rest.length === 0;
    if (!one || only.tag === "template" || only.if || only.each) {
        const line = only && !("text" in only) ? only.line : 1;
        throw new Error(`${line}行目: ルートは、if や each のない要素1つにしてください`);
    }
    return only;
}
/**
 * What the host would drop whatever the arguments are, so it can be said before
 * the part ever runs. An aid for its author, not a safeguard: tree.ts still
 * checks everything the Worker sends.
 */
export function checkTemplate(root, css, contract) {
    const problems = [];
    const walk = (el) => {
        const report = (message) => problems.push(`${el.line}行目: ${message}`);
        if (el.tag === "template") {
            if (el.attrs.length > 0)
                report("<template> に付けられるのは if と each だけです");
        }
        else if (el.tag === "style") {
            report("<style> は使わず、CSS は part.css に書いてください");
            return;
        }
        else if (!TAGS.includes(el.tag)) {
            report(`<${el.tag}> は使えないタグです`);
        }
        else {
            const svg = SVG_TAGS.includes(el.tag);
            const own = (svg ? ATTRIBUTES.svg : ATTRIBUTES[el.tag]) ?? [];
            const allowed = [...ATTRIBUTES["*"], ...own];
            for (const [name, pieces] of el.attrs) {
                const fixed = pieces.every((p) => typeof p === "string") ? pieces.join("") : undefined;
                const captureValues = el.tag === "camera" ? CAMERA_CAPTURE_VALUES[name] : undefined;
                if (!allowed.includes(name))
                    report(`<${el.tag}> の ${name} は使えない属性です`);
                else if (captureValues) {
                    if (contract < 4)
                        report(`<camera> の ${name} には contract 4 が必要です`);
                    else if (fixed !== undefined && !captureValues.includes(fixed)) {
                        report(`<camera> の ${name} に使える値は ${captureValues.join(" / ")} です`);
                    }
                }
                else if (name === "src" || name === "href") {
                    // Only a URL the agent passed is used, so nothing may be added to it.
                    if (pieces.length !== 1 || typeof pieces[0] === "string") {
                        report(`${name} には {{ }} を1つだけ書きます(使えるのは引数の URL だけです)`);
                    }
                }
                else if (fixed !== undefined && name === "style") {
                    // Too long is said without reading it, as the host does.
                    if (fixed.length > MAX_STYLE)
                        report(`style は ${MAX_STYLE} 文字までです`);
                    else {
                        const reason = checkCss(fixed);
                        if (reason)
                            report(`style が使えません(${reason})`);
                    }
                }
                else if (fixed !== undefined && el.tag === "input" && name === "type") {
                    if (!INPUT_TYPES.includes(fixed))
                        report(`input の type="${fixed}" は使えません`);
                }
            }
            const control = el.tag === "input" || el.tag === "select" || el.tag === "textarea" || el.tag === "camera";
            if (control && !el.attrs.some(([name]) => name === "name")) {
                report(`<${el.tag}> には name が必要です`);
            }
        }
        for (const child of el.children)
            if (!("text" in child))
                walk(child);
    };
    walk(root);
    if (css) {
        if (css.length > MAX_STYLE)
            problems.push(`part.css: ${MAX_STYLE} 文字までです`);
        else {
            const reason = checkCss(css);
            if (reason)
                problems.push(`part.css: 使えない書き方があります(${reason})`);
        }
        // The CSS goes inside the root, which these cannot hold.
        if (VOID.has(root.tag)) {
            problems.push(`part.css: ルートが <${root.tag}> の場合は使えません。div で包んでください`);
        }
    }
    return problems;
}
