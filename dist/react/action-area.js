"use client";
import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
// The buttons that send something to the agent. The host draws them below the
// part, where no part CSS can hide, cover or relabel what goes with them.
import { buildPayload, describePayload } from "../core/host.js";
const actionName = ({ name, title }) => (title ? `${title}（${name}）` : name);
export function ActionArea({ buttons, actions, args, values, result, canAct, onAction }) {
    if (result !== undefined)
        return _jsx(Answered, { result: result, actions: actions, args: args });
    const rows = buttons.flatMap((button) => {
        // Actions the manifest does not declare do not exist.
        const action = actions.find((a) => a.name === button.action);
        return action ? [{ button, action, payload: buildPayload(action, values) }] : [];
    });
    if (rows.length === 0)
        return null;
    return (_jsx("div", { className: "uip-actions", "data-action-area": true, children: rows.map(({ button, action, payload }) => (_jsxs("div", { className: "uip-row", children: [_jsx("button", { type: "button", className: button.variant === "primary" ? "uip-button uip-primary" : "uip-button", disabled: !canAct || button.disabled || !payload, onClick: () => payload && onAction?.(action.name, payload), children: button.label || action.title || action.name }), _jsxs("span", { className: "uip-sends", children: ["\u64CD\u4F5C: ", actionName(action), " \uFF0F \u9001\u308B\u5185\u5BB9:", " ", _jsx("bdi", { children: payload ? describePayload(action, payload, args) : "未入力" })] })] }, action.name))) }));
}
function Answered({ result, actions, args }) {
    if (typeof result !== "object" || result === null)
        return null;
    const payload = result;
    const action = actions.find((a) => a.name === payload.action);
    if (!action)
        return null;
    return (_jsxs("div", { className: "uip-sends uip-answered", "data-action-area": true, children: ["\u64CD\u4F5C: ", actionName(action), " \uFF0F \u9001\u3063\u305F\u5185\u5BB9: ", _jsx("bdi", { children: describePayload(action, payload, args) })] }));
}
