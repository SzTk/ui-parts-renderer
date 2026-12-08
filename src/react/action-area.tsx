"use client";

// The buttons that send something to the agent. The host draws them below the
// part, where no part CSS can hide, cover or relabel what goes with them.
import { buildPayload, describePayload } from "../core/host.js";
import type { ActionButton } from "../core/tree.js";
import type { FormValues, UserAction } from "../core/types.js";

type Props = {
  buttons: ActionButton[];
  actions: UserAction[];
  args: Record<string, unknown>;
  /** The controls' values, limited to what is on screen. */
  values: FormValues;
  result?: unknown;
  canAct: boolean;
  onAction?: (action: string, payload: Record<string, unknown>) => void;
};

const actionName = ({ name, title }: UserAction) => (title ? `${title}（${name}）` : name);

export function ActionArea({ buttons, actions, args, values, result, canAct, onAction }: Props) {
  if (result !== undefined) return <Answered result={result} actions={actions} args={args} />;

  const rows = buttons.flatMap((button) => {
    // Actions the manifest does not declare do not exist.
    const action = actions.find((a) => a.name === button.action);
    return action ? [{ button, action, payload: buildPayload(action, values) }] : [];
  });
  if (rows.length === 0) return null;

  return (
    <div className="uip-actions" data-action-area>
      {rows.map(({ button, action, payload }) => (
        <div key={action.name} className="uip-row">
          <button
            type="button"
            className={button.variant === "primary" ? "uip-button uip-primary" : "uip-button"}
            disabled={!canAct || button.disabled || !payload}
            onClick={() => payload && onAction?.(action.name, payload)}
          >
            {button.label || action.title || action.name}
          </button>
          <span className="uip-sends">
            操作: {actionName(action)} ／ 送る内容:{" "}
            <bdi>{payload ? describePayload(action, payload, args) : "未入力"}</bdi>
          </span>
        </div>
      ))}
    </div>
  );
}

function Answered({ result, actions, args }: Pick<Props, "result" | "actions" | "args">) {
  if (typeof result !== "object" || result === null) return null;
  const payload = result as Record<string, unknown>;
  const action = actions.find((a) => a.name === payload.action);
  if (!action) return null;
  return (
    <div className="uip-sends uip-answered" data-action-area>
      操作: {actionName(action)} ／ 送った内容: <bdi>{describePayload(action, payload, args)}</bdi>
    </div>
  );
}
