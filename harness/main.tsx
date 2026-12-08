// The smallest runtime the renderer can live in, for the browser tests. It does
// what a real one must: say when arguments are still arriving or cut off, take
// an answer only then not, and hand the answer back as the result.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { PartDefinition } from "../dist/core/index.js";
import { PartView, type PartProblem } from "../dist/react/index.js";

type Options = { streamMs?: number; cutOff?: boolean; showProblems?: boolean };
type Call = { part: PartDefinition; args: Record<string, unknown>; options: Options };

declare global {
  interface Window {
    harness: {
      show: (part: PartDefinition, args: Record<string, unknown>, options?: Options) => void;
      problems: PartProblem[];
    };
  }
}

/** What has arrived so far of a JSON text, like a chat runtime would read it. */
function partial(text: string) {
  const closers: string[] = [];
  let inString = false;
  let escaped = false;
  for (const c of text) {
    if (inString) {
      if (escaped) escaped = false;
      else if (c === "\\") escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") closers.push("}");
    else if (c === "[") closers.push("]");
    else if (c === "}" || c === "]") closers.pop();
  }
  try {
    return JSON.parse(text + (inString ? '"' : "") + closers.reverse().join(""));
  } catch {
    return undefined;
  }
}

function Shown({ part, args, options }: Call) {
  const [arrived, setArrived] = useState(options.streamMs ? {} : args);
  const [streaming, setStreaming] = useState(!!options.streamMs);
  const [result, setResult] = useState<Record<string, unknown>>();

  useEffect(() => {
    if (!options.streamMs) return;
    const text = JSON.stringify(args);
    let length = 0;
    const timer = setInterval(() => {
      length += 8;
      if (length >= text.length) {
        clearInterval(timer);
        setArrived(args);
        setStreaming(false);
      } else setArrived((previous) => partial(text.slice(0, length)) ?? previous);
    }, options.streamMs);
    return () => clearInterval(timer);
  }, []);

  const cutOff = streaming || !!options.cutOff;
  return (
    <section>
      <PartView
        part={part}
        args={arrived}
        result={result}
        streaming={streaming}
        cutOff={cutOff}
        onAction={cutOff ? undefined : (action, payload) => setResult({ action, ...payload })}
        showProblems={options.showProblems}
        onProblem={(problem) => window.harness.problems.push(problem)}
      />
      {result && <output>受け取った結果: {JSON.stringify(result)}</output>}
    </section>
  );
}

function Page() {
  const [calls, setCalls] = useState<Call[]>([]);
  const [pings, setPings] = useState(0);
  useEffect(() => {
    window.harness = {
      show: (part, args, options = {}) => setCalls((c) => [...c, { part, args, options }]),
      problems: [],
    };
  }, []);
  return (
    <main style={{ maxWidth: "40rem", padding: 24 }}>
      <button type="button" onClick={() => setPings(pings + 1)}>
        ping {pings}
      </button>
      {calls.map((call, i) => (
        <Shown key={i} {...call} />
      ))}
    </main>
  );
}

if (location.search.includes("theme")) await import("../dist/theme.css");
createRoot(document.getElementById("root")!).render(<Page />);
