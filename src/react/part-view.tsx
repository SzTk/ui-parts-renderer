"use client";

import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { fallbackText, formValues, maxLengthFor, missingRequiredArgs } from "../core/host.js";
import type { FormValues, PartDefinition } from "../core/types.js";
import { ActionArea } from "./action-area.js";
import { Styles } from "./styles.js";
import { Surface, type Controls } from "./surface.js";
import { usePartSandbox } from "./use-part-sandbox.js";

/** Why something of a part is missing, for its author. */
export type PartProblem =
  | { kind: "stopped"; reason: string }
  | { kind: "dropped"; messages: string[] };

export type PartViewProps = {
  part: PartDefinition;
  args: Record<string, unknown> | undefined;
  result?: unknown;
  /** Arguments are still arriving. */
  streaming: boolean;
  /**
   * Arguments may have stopped in the middle. No URL from them is loaded unless
   * they have once arrived whole, so a runtime has to say.
   */
  cutOff: boolean;
  /** Absent when the user cannot answer. */
  onAction?: (action: string, payload: Record<string, unknown>) => void;
  /** Shows below the part what was dropped from its output, or why it stopped. */
  showProblems?: boolean;
  onProblem?: (problem: PartProblem) => void;
};

/** Draws a registry part: its code runs in the jail, the elements are ours. */
export function PartView(props: PartViewProps) {
  // Whatever goes wrong while drawing one part, the page stays.
  return (
    <>
      <Styles />
      <Guard {...props}>
        <Running {...props} />
      </Guard>
    </>
  );
}

class Guard extends Component<PartViewProps & { children: ReactNode }, { reason?: string }> {
  state: { reason?: string } = {};
  static getDerivedStateFromError(error: unknown) {
    return { reason: error instanceof Error ? error.message : "cannot be drawn" };
  }
  componentDidCatch() {
    this.props.onProblem?.({ kind: "stopped", reason: this.state.reason! });
  }
  render() {
    const { part, args = {}, result, showProblems, children } = this.props;
    const { reason } = this.state;
    if (reason === undefined) return children;
    return (
      <div className="uip-part" data-part={part.id} data-part-state="failed">
        <Failed part={part} args={args} result={result} problem={showProblems ? reason : undefined} />
      </div>
    );
  }
}

/** What stands in for a part that cannot be shown. */
function Failed({
  part,
  args,
  result,
  problem,
}: Pick<PartViewProps, "part" | "result"> & {
  args: Record<string, unknown>;
  problem?: string;
}) {
  return (
    <div className="uip-fallback">
      <div>{fallbackText(part.fallback, args)}</div>
      {part.userActions.length > 0 && result === undefined && (
        <div className="uip-note">この部品を表示できないため、ここでは回答できません</div>
      )}
      {problem !== undefined && (
        <div className="uip-problems" data-part-problem>
          {problem}
        </div>
      )}
    </div>
  );
}

function Running({
  part,
  args = {},
  result,
  streaming,
  cutOff,
  onAction,
  showProblems = false,
  onProblem,
}: PartViewProps) {
  // Once all the arguments have arrived they stay so, even if the call is
  // closed with an error later.
  const arrived = useRef(false);
  arrived.current ||= !streaming && !cutOff;
  const { frame, view, error, send } = usePartSandbox(
    part.code,
    { args, result },
    streaming,
    arrived.current,
  );
  const [values, setValues] = useState<FormValues>({});
  // Image bytes are not necessarily included in the tool result. Keep the
  // submitted image locally so the answered part can still show that photo.
  const [submittedImages, setSubmittedImages] = useState<{
    action: string;
    values: Record<string, string>;
  }>();

  const warnings = view?.warnings.join("\n");
  useEffect(() => {
    if (!warnings) return;
    console.warn(`UI part ${part.id}:\n${warnings}`);
    onProblem?.({ kind: "dropped", messages: view!.warnings });
  }, [part.id, warnings]);
  useEffect(() => {
    if (error !== undefined) onProblem?.({ kind: "stopped", reason: error });
  }, [error]);

  const interactive = part.userActions.length > 0;
  const canAct =
    !!onAction && !streaming && result === undefined && !missingRequiredArgs(part.parameters, args);
  const answer =
    typeof result === "object" && result !== null ? (result as Record<string, unknown>) : undefined;
  const shownValues = answer && submittedImages && submittedImages.action === answer.action
    ? { ...answer, ...submittedImages.values }
    : answer ?? values;
  const controls: Controls = {
    values: shownValues,
    setValue: (name, value) => setValues((v) => ({ ...v, [name]: value })),
    // A display-only part sends nothing, so its controls are always free.
    disabled: interactive && !canAct,
    maxLength: (name) => maxLengthFor(part.userActions, name),
    local: send,
  };

  return (
    <div
      className="uip-part"
      data-part={part.id}
      data-part-state={error !== undefined ? "failed" : view ? "shown" : "loading"}
    >
      {frame}
      {error !== undefined ? (
        <Failed
          part={part}
          args={args}
          result={result}
          problem={showProblems ? error : undefined}
        />
      ) : (
        view && (
          <>
            <Surface view={view} controls={controls} />
            <ActionArea
              buttons={view.actions}
              actions={part.userActions}
              args={args}
              values={formValues(view.root, values)}
              result={result}
              canAct={canAct}
              onAction={(action, payload) => {
                const definition = part.userActions.find((item) => item.name === action);
                const images: Record<string, string> = {};
                for (const [name, rule] of Object.entries(definition?.payload.properties ?? {})) {
                  if (rule.type === "image" && typeof payload[name] === "string") {
                    images[name] = payload[name];
                  }
                }
                setSubmittedImages({ action, values: images });
                onAction?.(action, payload);
              }}
            />
            {showProblems && view.warnings.length > 0 && (
              <ul className="uip-problems" data-part-warnings>
                {view.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            )}
          </>
        )
      )}
    </div>
  );
}
