// The sandbox for part code: an invisible opaque-origin iframe whose CSP forbids
// everything, with a blob Worker inside that inherits the CSP. Rationale:
// docs/research/2026-12-07-ui-parts-isolation/.

// Lets at most one message per request through, and stops a Worker that keeps
// talking. Changing this script changes JAIL_SCRIPT_SHA256 (a test checks it).
export const JAIL_SCRIPT = `
let worker, open = false, stray = 0;
const report = (data) => parent.postMessage({ type: "msg", data }, "*");
const stop = () => worker && worker.terminate();
addEventListener("message", (e) => {
  if (e.source !== parent) return;
  const m = e.data;
  if (m.type === "start") {
    stop();
    open = false;
    stray = 0;
    worker = new Worker(URL.createObjectURL(new Blob([m.code], { type: "text/javascript" })));
    worker.onmessage = (r) => {
      if (open) {
        open = false;
        report(r.data);
      } else if (++stray === 100) {
        stop();
        report({ type: "error", message: "too many messages" });
      }
    };
    worker.onerror = (r) => {
      r.preventDefault && r.preventDefault();
      stop();
      report({ type: "error", message: String(r.message) });
    };
  } else if (m.type === "post" && worker) {
    open = true;
    worker.postMessage(m.data);
  } else if (m.type === "stop") stop();
});
parent.postMessage({ type: "ready" }, "*");
`;

export const JAIL_SCRIPT_SHA256 = "vgdubnrVceqsXmIVq2JbyOpnOhzwRqUxRpmBiq5BZpw=";

export const JAIL_SRCDOC = `<!doctype html><meta http-equiv="content-security-policy" content="default-src 'none'; script-src 'sha256-${JAIL_SCRIPT_SHA256}'; worker-src blob:"><script>${JAIL_SCRIPT}</script>`;
