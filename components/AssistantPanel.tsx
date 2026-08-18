"use client";

import { useEveAgent } from "eve/react";

import { s } from "@/lib/css";
import { useApp } from "@/lib/store";

/**
 * The local qwen3:8b agent (agent/agent.ts), as a dialogue panel rather than a
 * separate page. Same slide-in-from-the-right shape as DeepenPanel, so it
 * reads as one more panel this app already has, not a bolted-on chat widget.
 */
export function AssistantPanel() {
  const app = useApp();
  const agent = useEveAgent();
  const isBusy = agent.status === "submitted" || agent.status === "streaming";

  return (
    <div
      onClick={app.onToggleAssistant}
      style={s`position:fixed;inset:0;z-index:40;display:flex;justify-content:flex-end;background:rgba(15,20,26,.16);animation:ovIn .2s ease both`}
    >
      <div
        onClick={app.stop}
        style={s`width:420px;max-width:92vw;height:100%;background:var(--surface);border-left:1px solid var(--border);box-shadow:var(--shadow-panel);display:flex;flex-direction:column;animation:panelIn .22s ease both`}
      >
        <div
          style={s`padding:16px 18px;border-bottom:1px solid var(--border-2);display:flex;align-items:center;gap:10px`}
        >
          <div>
            <div
              style={s`font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--ink-2)`}
            >
              Ask Arka
            </div>
            <div
              style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-top:2px`}
            >
              qwen3:8b · local
            </div>
          </div>
          <button
            onClick={app.onToggleAssistant}
            style={s`margin-left:auto;background:var(--fill);border:none;border-radius:8px;width:30px;height:30px;color:var(--ink-2);font-size:14px;cursor:pointer`}
          >
            ×
          </button>
        </div>

        <div
          style={s`flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px`}
        >
          {agent.data.messages.length === 0 && (
            <div style={s`font-size:13px;color:var(--ink-2);line-height:1.5`}>
              Ask about a decision scope, a metric, or a driver — this reads the
              same context-intelligence layer the surfaces do.
            </div>
          )}

          {agent.data.messages.map((message) => {
            /**
             * Whether this answer read anything.
             *
             * The prompt tells the model to refuse anything it cannot get from a
             * tool, and it mostly obeys — but "mostly" is not a guarantee at 8B,
             * and a confident ungrounded paragraph is indistinguishable from a
             * grounded one on screen. This check does not depend on the model
             * complying: an assistant turn carrying no tool part read no data,
             * whatever it says. That is a fact about the transcript.
             *
             * It marks rather than hides. The answer may still be a legitimate
             * greeting or scope question, and silently dropping text would be its
             * own kind of lie.
             */
            const usedTools = message.parts.some(
              (part) => part.type !== "text" && part.type.includes("tool"),
            );
            const hasText = message.parts.some(
              (part) => part.type === "text" && part.text.trim().length > 0,
            );
            const ungrounded = message.role !== "user" && hasText && !usedTools;

            return (
              <div
                key={message.id}
                style={s`background:${message.role === "user" ? "var(--surface-2)" : "var(--sunk)"};border:1px solid var(--border-2);border-radius:12px;padding:11px 13px`}
              >
                <div
                  style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-3);margin-bottom:4px`}
                >
                  {message.role === "user" ? "you" : "arka"}
                </div>
                <div style={s`font-size:14px;color:var(--ink);line-height:1.55`}>
                  {message.parts.map((part, index) =>
                    part.type === "text" ? <span key={index}>{part.text}</span> : null,
                  )}
                </div>
                {ungrounded && (
                  <div
                    title="This turn contains no tool call, so nothing was read from the context-intelligence layer. Treat any figure in it as unverified."
                    style={s`margin-top:7px;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--caution);cursor:help`}
                  >
                    ⚠ no data read for this answer
                  </div>
                )}
              </div>
            );
          })}

          {agent.status === "error" && (
            <div style={s`font-size:13px;color:var(--neg)`}>
              {agent.error?.message ?? "The assistant hit an error."}
            </div>
          )}
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            const message = String(form.get("message") ?? "").trim();
            if (message.length > 0) {
              void agent.send(message);
              event.currentTarget.reset();
            }
          }}
          style={s`display:flex;gap:8px;padding:14px 18px;border-top:1px solid var(--border-2)`}
        >
          <input
            name="message"
            disabled={isBusy}
            placeholder={isBusy ? "Thinking…" : "Ask a question…"}
            style={s`flex:1;border:1px solid var(--border-2);border-radius:9px;padding:9px 11px;font-size:14px;background:var(--surface)`}
          />
          <button
            disabled={isBusy}
            type="submit"
            style={s`background:var(--accent);color:var(--surface);border:none;border-radius:9px;padding:9px 16px;font-weight:600;font-size:13px;cursor:pointer`}
          >
            Send
          </button>
        </form>
      </div>
    </div>
  );
}
