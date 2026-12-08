import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import { JAIL_SCRIPT, JAIL_SRCDOC } from "./jail";

describe("jail", () => {
  test("the CSP pins the jail script and allows nothing else", () => {
    const hash = createHash("sha256").update(JAIL_SCRIPT).digest("base64");
    expect(JAIL_SRCDOC).toContain(
      `content="default-src 'none'; script-src 'sha256-${hash}'; worker-src blob:"`,
    );
    expect(JAIL_SRCDOC).toContain(`<script>${JAIL_SCRIPT}</script>`);
    expect(JAIL_SRCDOC).not.toContain("unsafe-");
  });

  // Runs the jail script against a fake Worker to check what it lets through.
  function boot() {
    const sent: { type: string; data?: { type: string } }[] = [];
    const worker = {
      onmessage: undefined as ((e: { data: unknown }) => void) | undefined,
      onerror: undefined as unknown,
      posted: [] as unknown[],
      terminated: false,
      postMessage(data: unknown) {
        this.posted.push(data);
      },
      terminate() {
        this.terminated = true;
      },
    };
    const parent = { postMessage: (m: (typeof sent)[number]) => sent.push(m) };
    let listener!: (e: { source: unknown; data: unknown }) => void;
    new Function("addEventListener", "parent", "Worker", "Blob", "URL", JAIL_SCRIPT)(
      (_: string, l: typeof listener) => (listener = l),
      parent,
      function () {
        return worker;
      },
      class {},
      { createObjectURL: () => "blob:x" },
    );
    const send = (data: unknown, source: unknown = parent) => listener({ source, data });
    return { sent, worker, send };
  }

  test("forwards one reply per request", () => {
    const { sent, worker, send } = boot();
    send({ type: "start", code: "" });
    worker.onmessage!({ data: { type: "tree" } });
    send({ type: "post", data: { seq: 1 } });
    worker.onmessage!({ data: { type: "tree" } });
    worker.onmessage!({ data: { type: "tree" } });
    expect(sent.map((m) => m.type)).toEqual(["ready", "msg"]);
    expect(worker.terminated).toBe(false);
  });

  test("stops a part that floods messages", () => {
    const { sent, worker, send } = boot();
    send({ type: "start", code: "" });
    for (let i = 0; i < 500; i++) worker.onmessage!({ data: {} });
    expect(worker.terminated).toBe(true);
    expect(sent.at(-1)).toMatchObject({ type: "msg", data: { type: "error" } });
    expect(sent.length).toBeLessThan(5);
  });

  test("ignores messages that are not from the host", () => {
    const { worker, send } = boot();
    send({ type: "start", code: "" });
    send({ type: "post", data: 1 }, {});
    expect(worker.posted).toEqual([]);
  });
});
