// Prepended to every part.js inside the Worker. Gives a part `h` and `part`.
// Nothing here is trusted by the host; see tree.ts.
export const WORKER_RUNTIME = `
const { h, part } = (() => {
  let definition, state;
  const h = (type, props, ...children) => ({
    type,
    props: props ?? {},
    children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && typeof c !== "boolean" && c !== ""),
  });
  const part = (d) => {
    definition = d;
    state = d.state ?? {};
  };
  onmessage = ({ data }) => {
    if (data.type !== "render") return;
    try {
      if (!definition) throw new Error("part() was not called");
      for (const event of data.events) {
        const next = definition.on?.[event.name]?.(state, event.arg);
        if (next !== undefined) state = next;
      }
      const tree = definition.render({ ...data.input, state });
      postMessage({ type: "tree", seq: data.seq, tree });
    } catch (error) {
      postMessage({ type: "error", seq: data.seq, message: String(error) });
    }
  };
  return { h, part };
})();
`;
