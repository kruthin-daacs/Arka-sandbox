"use client";


import type { PlatingPlan } from "@/lib/agents/render";
import { s } from "@/lib/css";

import { ATOM_COMPONENTS, Empty } from "./atoms";

export function PlatedSurface({
  plan,
  rejected,
  notes = true,
}: {
  plan: PlatingPlan;
  rejected?: boolean;
  notes?: boolean;
}) {
  return (
    <div style={s`display:flex;flex-direction:column;gap:20px`}>
      {rejected && (
        <div
          style={s`border:1px solid var(--caution-bd);background:var(--caution-bg);border-radius:10px;padding:12px 14px;font-size:13px;line-height:1.5`}
        >
          <strong>Figures only.</strong> The judgment did not pass the validator, so its
          wording is withheld. Everything below is read straight from FACTS.
        </div>
      )}

      {plan.slots.map((slot) => (
        <section key={slot.id}>
          {slot.question && (
            <h3
              style={s`font-size:14px;font-weight:650;letter-spacing:-.01em;margin:0 0 10px;color:var(--ink)`}
            >
              {slot.question}
            </h3>
          )}

          <div style={s`display:flex;flex-direction:column;gap:12px`}>
            {slot.atoms.map((atom, i) => {
              const Component = ATOM_COMPONENTS[atom.atom];
              if (!Component) {
                return (
                  <Empty key={`${atom.atom}-${i}`}>
                    The recipe names atom &ldquo;{atom.atom}&rdquo;, which has no component yet.
                  </Empty>
                );
              }
              return (
                <div key={`${atom.atom}-${i}`}>
                  {Component({ data: atom.data, fills: slot.fills })}
                </div>
              );
            })}

            {slot.fills && typeof slot.fills.phrasing === "string" && slot.fills.phrasing.trim() !== "" && (
              <p style={s`margin:0;font-size:13.5px;line-height:1.6;color:var(--ink-2)`}>
                {slot.fills.phrasing}
              </p>
            )}

            {!slot.judged && !rejected && (
              <div style={s`font-size:11.5px;color:var(--ink-3)`}>
                no judgment for this slot
              </div>
            )}
          </div>
        </section>
      ))}

      {notes && plan.notes.length > 0 && (
        <div
          style={s`border-top:1px solid var(--border-2);padding-top:12px;font-size:11.5px;color:var(--ink-3);line-height:1.6`}
        >
          <div style={s`font-family:var(--font-data);font-size:10px;letter-spacing:.1em;text-transform:uppercase;margin-bottom:5px`}>
            plan notes
          </div>
          {plan.notes.map((note, i) => (
            <div key={i}>— {note}</div>
          ))}
        </div>
      )}
    </div>
  );
}
