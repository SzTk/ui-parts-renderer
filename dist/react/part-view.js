"use client";
import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Component, useEffect, useRef, useState } from "react";
import { fallbackText, formValues, maxLengthFor, missingRequiredArgs } from "../core/host.js";
import { ActionArea } from "./action-area.js";
import { Styles } from "./styles.js";
import { Surface } from "./surface.js";
import { usePartSandbox } from "./use-part-sandbox.js";
/** Draws a registry part: its code runs in the jail, the elements are ours. */
export function PartView(props) {
    // Whatever goes wrong while drawing one part, the page stays.
    return (_jsxs(_Fragment, { children: [_jsx(Styles, {}), _jsx(Guard, { ...props, children: _jsx(Running, { ...props }) })] }));
}
class Guard extends Component {
    state = {};
    static getDerivedStateFromError(error) {
        return { reason: error instanceof Error ? error.message : "cannot be drawn" };
    }
    componentDidCatch() {
        this.props.onProblem?.({ kind: "stopped", reason: this.state.reason });
    }
    render() {
        const { part, args = {}, result, showProblems, children } = this.props;
        const { reason } = this.state;
        if (reason === undefined)
            return children;
        return (_jsx("div", { className: "uip-part", "data-part": part.id, "data-part-state": "failed", children: _jsx(Failed, { part: part, args: args, result: result, problem: showProblems ? reason : undefined }) }));
    }
}
/** What stands in for a part that cannot be shown. */
function Failed({ part, args, result, problem, }) {
    return (_jsxs("div", { className: "uip-fallback", children: [_jsx("div", { children: fallbackText(part.fallback, args) }), part.userActions.length > 0 && result === undefined && (_jsx("div", { className: "uip-note", children: "\u3053\u306E\u90E8\u54C1\u3092\u8868\u793A\u3067\u304D\u306A\u3044\u305F\u3081\u3001\u3053\u3053\u3067\u306F\u56DE\u7B54\u3067\u304D\u307E\u305B\u3093" })), problem !== undefined && (_jsx("div", { className: "uip-problems", "data-part-problem": true, children: problem }))] }));
}
function Running({ part, args = {}, result, streaming, cutOff, onAction, showProblems = false, onProblem, }) {
    // Once all the arguments have arrived they stay so, even if the call is
    // closed with an error later.
    const arrived = useRef(false);
    arrived.current ||= !streaming && !cutOff;
    const { frame, view, error, send } = usePartSandbox(part.code, { args, result }, streaming, arrived.current);
    const [values, setValues] = useState({});
    // Image bytes are not necessarily included in the tool result. Keep the
    // submitted image locally so the answered part can still show that photo.
    const [submittedImages, setSubmittedImages] = useState();
    const warnings = view?.warnings.join("\n");
    useEffect(() => {
        if (!warnings)
            return;
        console.warn(`UI part ${part.id}:\n${warnings}`);
        onProblem?.({ kind: "dropped", messages: view.warnings });
    }, [part.id, warnings]);
    useEffect(() => {
        if (error !== undefined)
            onProblem?.({ kind: "stopped", reason: error });
    }, [error]);
    const interactive = part.userActions.length > 0;
    const canAct = !!onAction && !streaming && result === undefined && !missingRequiredArgs(part.parameters, args);
    const answer = typeof result === "object" && result !== null ? result : undefined;
    const shownValues = answer && submittedImages && submittedImages.action === answer.action
        ? { ...answer, ...submittedImages.values }
        : answer ?? values;
    const controls = {
        values: shownValues,
        setValue: (name, value) => setValues((v) => ({ ...v, [name]: value })),
        // A display-only part sends nothing, so its controls are always free.
        disabled: interactive && !canAct,
        maxLength: (name) => maxLengthFor(part.userActions, name),
        local: send,
    };
    return (_jsxs("div", { className: "uip-part", "data-part": part.id, "data-part-state": error !== undefined ? "failed" : view ? "shown" : "loading", children: [frame, error !== undefined ? (_jsx(Failed, { part: part, args: args, result: result, problem: showProblems ? error : undefined })) : (view && (_jsxs(_Fragment, { children: [_jsx(Surface, { view: view, controls: controls }), _jsx(ActionArea, { buttons: view.actions, actions: part.userActions, args: args, values: formValues(view.root, values), result: result, canAct: canAct, onAction: (action, payload) => {
                            const definition = part.userActions.find((item) => item.name === action);
                            const images = {};
                            for (const [name, rule] of Object.entries(definition?.payload.properties ?? {})) {
                                if (rule.type === "image" && typeof payload[name] === "string") {
                                    images[name] = payload[name];
                                }
                            }
                            setSubmittedImages({ action, values: images });
                            onAction?.(action, payload);
                        } }), showProblems && view.warnings.length > 0 && (_jsx("ul", { className: "uip-problems", "data-part-warnings": true, children: view.warnings.map((w) => (_jsx("li", { children: w }, w))) }))] })))] }));
}
