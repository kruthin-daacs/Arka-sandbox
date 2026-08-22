"use client";

import { useEveAgent } from "eve/react";

import { assistantTarget } from "@/lib/agents/model-label";
import { s } from "@/lib/css";
import { deriveDeepen } from "@/lib/derive";
import { useApp } from "@/lib/store";
import { Crafted } from "./Crafted";


const SCOPE_OPEN = "<<scope>>";
const SCOPE_CLOSE = "<</scope>>";

function stripScope(text: string): string {
  const end = text.indexOf(SCOPE_CLOSE);
  return end === -1 ? text : text.slice(end + SCOPE_CLOSE.length).trimStart();
}

export function DeepenPanel() {
  const app = useApp();
  const agent = useEveAgent();
  const { title, chips, blurb } = deriveDeepen(
    app.selectedBlock,
    app.blockTitle,
  );

  const isBusy = agent.status === "submitted" || agent.status === "streaming";
  const subject = app.blockTitle ?? app.selectedBlock;

  const model = assistantTarget();


  function ask(question: string) {
    const scope = `The operator is looking at the "${subject}" block on the ${app.workflow} surface. Read that context before answering.`;
    void agent.send(`${SCOPE_OPEN}\n${scope}\n${SCOPE_CLOSE}\n\n${question}`);
  }

  return (
    <div
      onClick={app.onCloseDeepen}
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
              Ask about this
            </div>
            <div
              style={s`font-weight:700;font-size:14px;letter-spacing:-.01em;margin-top:2px`}
            >
              {title}
            </div>
          </div>
          <button
            onClick={app.onCloseDeepen}
            style={s`margin-left:auto;background:var(--fill);border:none;border-radius:8px;width:30px;height:30px;color:var(--ink-2);font-size:14px;cursor:pointer`}
          >
            ×
          </button>
        </div>

        <div
          style={s`flex:1;overflow:auto;padding:16px 18px;display:flex;flex-direction:column;gap:12px`}
        >
          <div style={s`font-size:13px;color:var(--ink-2)`}>{blurb}</div>

          <div style={s`display:flex;flex-direction:column;gap:8px`}>
            {chips.map((c) => (
              <button
                key={c.q}
                onClick={() => app.onAskChip(c.q, c.atomType)}
                style={s`display:flex;align-items:center;gap:9px;text-align:left;background:${c.bg};border:1px solid ${c.bd};border-radius:10px;padding:11px 13px;cursor:pointer`}
              >
                <span
                  style={s`width:7px;height:7px;border-radius:50%;background:${c.dot};flex-shrink:0`}
                />
                <span
                  style={s`font-size:14px;color:var(--ink);font-weight:500`}
                >
                  {c.q}
                </span>
                {c.gated && (
                  <span
                    style={s`margin-left:auto;font-size:11px;letter-spacing:.04em;text-transform:uppercase;color:var(--ink-2)`}
                  >
                    status-gated
                  </span>
                )}
              </button>
            ))}
          </div>

          {app.deepAnswer && (
            <div
              style={s`background:var(--surface-2);border:1px solid var(--border-2);border-radius:12px;padding:14px 15px;animation:vFade .25s ease both`}
            >
              <div
                style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-3);margin-bottom:6px`}
              >
                computed
              </div>
              <div style={s`font-size:14px;color:var(--ink);line-height:1.55`}>
                <Crafted key={app.deepAnswer}>{app.deepAnswer}</Crafted>
              </div>
            </div>
          )}

          {agent.data.messages.map((message) => {

            const usedTools = message.parts.some(
              (part) => part.type !== "text" && part.type.includes("tool"),
            );
            const hasText = message.parts.some(
              (part) => part.type === "text" && part.text.trim().length > 0,
            );
            const ungrounded = message.role !== "user" && hasText && !usedTools;
            const mine = message.role === "user";

            return (
              <div
                key={message.id}
                style={s`background:${mine ? "var(--surface-2)" : "var(--sunk)"};border:1px solid var(--border-2);border-radius:12px;padding:11px 13px`}
              >
                <div
                  style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-3);margin-bottom:4px`}
                >
                  {mine ? "you" : "arka"}
                </div>
                <div style={s`font-size:14px;color:var(--ink);line-height:1.55`}>
                  {message.parts.map((part, index) =>
                    part.type === "text" ? (
                      <span key={index}>
                        {mine ? stripScope(part.text) : part.text}
                      </span>
                    ) : null,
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
            const form = event.currentTarget;
            const question = String(
              new FormData(form).get("message") ?? "",
            ).trim();
            if (question.length === 0 || isBusy) return;
            ask(question);
            form.reset();
          }}
          style={s`border-top:1px solid var(--border-2);padding:12px 18px 14px`}
        >
          <div style={s`display:flex;gap:8px`}>
            <input
              name="message"
              autoComplete="off"
              disabled={isBusy}
              placeholder={isBusy ? "Thinking…" : `Ask about ${subject}…`}
              style={s`flex:1;border:1px solid var(--border-2);border-radius:9px;padding:9px 11px;font-size:14px;background:var(--surface)`}
            />
            <button
              disabled={isBusy}
              type="submit"
              style={s`background:var(--accent);color:var(--surface);border:none;border-radius:9px;padding:9px 16px;font-weight:600;font-size:13px;cursor:pointer`}
            >
              Send
            </button>
          </div>
          <div
            style={s`margin-top:7px;font-size:11px;letter-spacing:.04em;color:var(--ink-3)`}
          >
            {model} · writes prose, reads the same layer
          </div>
        </form>
      </div>
    </div>
  );
}
