"use client";
import { jsx as _jsx } from "react/jsx-runtime";
import { useEffect, useRef, useState } from "react";
import { allowedUrls } from "../core/host.js";
import { JAIL_SRCDOC } from "../core/jail.js";
import { WORKER_RUNTIME } from "../core/runtime.js";
import { sanitizeTree } from "../core/tree.js";
// Until the first answer: iframe start-up included, many parts may start at once.
const STARTUP_MS = 8000;
const RENDER_MS = 1000;
// A message from the Worker may hold anything, so never String() it.
const reason = (given) => (typeof given === "string" ? given : "error in the part");
/**
 * Runs a part in the jail and returns the view it draws, already checked. One render is in flight
 * at a time; changes made meanwhile go into the next one.
 */
export function usePartSandbox(code, input, streaming, whole) {
    const frame = useRef(null);
    const [view, setView] = useState();
    const [error, setError] = useState();
    const latest = useRef({ input, streaming, whole });
    latest.current = { input, streaming, whole };
    const controller = useRef(null);
    useEffect(() => {
        const iframe = frame.current;
        const state = {
            ready: false,
            busy: false,
            dirty: false,
            stopped: false,
            answered: false,
            seq: 0,
            // Whether the render in flight was sent with arguments still arriving,
            // and the URLs it may use: none unless all of them are there, as a URL
            // may be cut short.
            partial: false,
            urls: new Set(),
            events: [],
        };
        let watchdog;
        const post = (message) => iframe.contentWindow?.postMessage(message, "*");
        const fail = (reason) => {
            state.stopped = true;
            clearTimeout(startup);
            clearTimeout(watchdog);
            post({ type: "stop" });
            console.warn(`UI part stopped: ${reason}`);
            setError(reason);
        };
        const startup = setTimeout(() => fail("did not start in time"), STARTUP_MS);
        const flush = () => {
            if (!state.ready || state.stopped)
                return;
            if (state.busy) {
                state.dirty = true;
                return;
            }
            state.busy = true;
            state.dirty = false;
            state.partial = latest.current.streaming;
            state.urls = latest.current.whole ? allowedUrls(latest.current.input.args) : new Set();
            if (state.answered)
                watchdog = setTimeout(() => fail("render timed out"), RENDER_MS);
            post({
                type: "post",
                data: {
                    type: "render",
                    seq: ++state.seq,
                    input: latest.current.input,
                    events: state.events.splice(0),
                },
            });
        };
        const onMessage = (e) => {
            if (e.source !== iframe.contentWindow || state.stopped)
                return;
            if (e.data?.type === "ready") {
                // Also after a reload of the frame: start over with a new Worker.
                clearTimeout(watchdog);
                state.ready = true;
                state.busy = false;
                post({ type: "start", code: `${WORKER_RUNTIME}\n${code}` });
                flush();
                return;
            }
            // From the Worker, so untrusted. Only "tree" and "error" exist: a part
            // has no message that means "the user did something".
            const message = e.data?.data;
            if (message?.type === "error" && message.seq === undefined) {
                return fail(reason(message.message));
            }
            if (!state.busy || message?.seq !== state.seq)
                return;
            if (message.type !== "tree" && message.type !== "error")
                return;
            clearTimeout(startup);
            clearTimeout(watchdog);
            state.busy = false;
            state.answered = true;
            let next = null;
            try {
                if (message.type === "tree")
                    next = sanitizeTree(message.tree, state.urls);
            }
            catch (error) {
                // An error boundary does not see this: it would stay "loading".
                console.warn(error);
                return fail("the output could not be read");
            }
            // Half-arrived arguments make for warnings that mean nothing.
            if (next)
                setView(state.partial ? { ...next, warnings: [] } : next);
            // A part may not cope with half-arrived arguments; keep what is shown and
            // judge it again once they are complete.
            else if (!state.partial)
                return fail(reason(message.message ?? "nothing to show"));
            if (state.dirty)
                flush();
        };
        controller.current = {
            flush,
            send: (name, arg) => {
                state.events.push({ name, arg });
                flush();
            },
        };
        window.addEventListener("message", onMessage);
        iframe.srcdoc = JAIL_SRCDOC;
        return () => {
            state.stopped = true;
            clearTimeout(startup);
            clearTimeout(watchdog);
            post({ type: "stop" });
            window.removeEventListener("message", onMessage);
        };
    }, [code]);
    const changed = JSON.stringify([input.args, input.result, streaming, whole]);
    useEffect(() => controller.current?.flush(), [changed]);
    return {
        frame: _jsx("iframe", { ref: frame, sandbox: "allow-scripts", hidden: true, title: "UI\u90E8\u54C1\u306E\u30B5\u30F3\u30C9\u30DC\u30C3\u30AF\u30B9" }),
        view,
        error,
        send: (name, arg) => controller.current?.send(name, arg),
    };
}
