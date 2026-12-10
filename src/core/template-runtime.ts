// Draws a parsed part.html inside the Worker, after WORKER_RUNTIME. Nothing is
// parsed and nothing is evaluated as code here: the tree is walked, and only
// what the data itself holds can be read. Like part.js, none of this is trusted
// by the host; see tree.ts.
import type { TemplateElement } from "./template.js";

export const TEMPLATE_RUNTIME = `
const __template = (() => {
  // Elements past this are dropped by the host, which then says so.
  const NODES = 5001;
  // Also stops loops that draw nothing.
  const STEPS = 100000;

  const own = (o, key) =>
    o !== null && (typeof o === "object" || typeof o === "string") && Object.hasOwn(Object(o), key)
      ? o[key]
      : undefined;
  const str = (v) =>
    typeof v === "string" ? v : typeof v === "number" || typeof v === "bigint" ? String(v) : "";

  const value = (expr, scope) => {
    const [op, x, y, z] = expr;
    if (op === "lit") return x;
    if (op === "undef") return undefined;
    if (op === "name") return own(scope, x);
    const a = value(x, scope);
    switch (op) {
      case "!": return !a;
      case "neg": return -a;
      case "&&": return a && value(y, scope);
      case "||": return a || value(y, scope);
      case "??": return a ?? value(y, scope);
      case "?": return value(a ? y : z, scope);
    }
    const b = value(y, scope);
    switch (op) {
      case "get": return own(a, str(b));
      case "+": return typeof a === "string" || typeof b === "string" ? str(a) + str(b) : a + b;
      case "-": return a - b;
      case "==": return a == b;
      case "!=": return a != b;
      case "===": return a === b;
      case "!==": return a !== b;
      case "<": return a < b;
      case ">": return a > b;
      case "<=": return a <= b;
      case ">=": return a >= b;
    }
  };

  const joined = (pieces, scope) =>
    pieces.map((p) => (typeof p === "string" ? p : str(value(p, scope)))).join("");

  // False once the host's limit is reached, which it reports itself. Running out
  // of steps first would leave things out with nothing said, so that is an error.
  const spend = (budget) => {
    if (budget.nodes <= 0) return false;
    if (budget.steps-- <= 0) throw new Error("too much to draw");
    return true;
  };

  const draw = (nodes, scope, out, budget) => {
    for (const node of nodes) {
      if (!spend(budget)) return;
      if (node.text) {
        const text = joined(node.text, scope);
        if (text) {
          out.push(text);
          budget.nodes--;
        }
      } else if (node.each) {
        const list = value(node.each.list, scope);
        if (!Array.isArray(list)) continue;
        for (let i = 0; i < list.length && spend(budget); i++) {
          const inner = Object.assign(Object.create(null), scope);
          inner[node.each.item] = list[i];
          if (node.each.index) inner[node.each.index] = i;
          element(node, inner, out, budget);
        }
      } else element(node, scope, out, budget);
    }
  };

  const element = (node, scope, out, budget) => {
    if (node.if && !value(node.if, scope)) return;
    if (node.tag === "template") return draw(node.children, scope, out, budget);
    budget.nodes--;
    const props = {};
    for (const [name, pieces] of node.attrs) {
      if (pieces.length === 1 && typeof pieces[0] !== "string") {
        // One {{ }} and nothing else: no value, no attribute.
        const v = value(pieces[0], scope);
        if (v !== undefined && v !== null && v !== false) props[name] = v;
      } else props[name] = joined(pieces, scope);
    }
    const children = [];
    draw(node.children, scope, children, budget);
    out.push({ type: node.tag, props, children });
  };

  return (root, css, script) => {
    let given = {};
    script((definition) => {
      given = definition ?? {};
    });
    part({
      state: given.state,
      on: given.on,
      render: (context) => {
        if (given.render) throw new Error("a template part has no render; use view");
        const scope = Object.assign(Object.create(null), context, given.view?.(context));
        const out = [];
        element(root, scope, out, { nodes: NODES, steps: STEPS });
        const [tree] = out;
        if (css) tree.children.unshift({ type: "style", props: {}, children: [css] });
        return tree;
      },
    });
  };
})();
`;

/**
 * The code of a template part, to run after WORKER_RUNTIME. `script` is its
 * part.js, which may call `part({ state, on, view })`.
 */
export function templateCode(root: TemplateElement, css: string, script = ""): string {
  return `${TEMPLATE_RUNTIME}
__template(${JSON.stringify(root)}, ${JSON.stringify(css)}, (part) => {
${script}
});
`;
}
