import { describe, expect, test } from "vitest";
import { WORKER_RUNTIME } from "./runtime";

type Out = { type: string; seq?: number; tree?: { children: unknown[] }; message?: string };

// What the Worker does: the runtime followed by the part's source.
function boot(code: string) {
  const out: Out[] = [];
  const send = new Function(
    "postMessage",
    `let onmessage;\n${WORKER_RUNTIME}\n${code}\nreturn (data) => onmessage({ data });`,
  )((m: Out) => out.push(m)) as (data: unknown) => void;
  const render = (seq: number, args: object, events: object[] = []) => {
    send({ type: "render", seq, input: { args }, events });
    return out.at(-1)!;
  };
  return { render };
}

describe("worker runtime", () => {
  test("renders, applies local events and reports errors with the seq", () => {
    const { render } = boot(`
      const state = "a part may use any name of its own";
      part({
        state: { n: 0 },
        on: { inc: (s, by) => ({ n: s.n + Number(by) }) },
        render: ({ args, state }) =>
          h("text", null, args.city.toUpperCase(), [state.n, null, false, ""]),
      });
    `);
    expect(render(1, { city: "a" })).toEqual({
      type: "tree",
      seq: 1,
      tree: { type: "text", props: {}, children: ["A", 0] },
    });
    expect(render(2, { city: "a" }, [{ name: "inc", arg: "2" }]).tree!.children).toEqual(["A", 2]);
    expect(render(3, {})).toMatchObject({ type: "error", seq: 3 });
    expect(render(4, { city: "b" }).tree!.children).toEqual(["B", 2]);
  });

  test("reports a part that never calls part()", () => {
    expect(boot("").render(1, {})).toMatchObject({ type: "error", seq: 1 });
  });
});
