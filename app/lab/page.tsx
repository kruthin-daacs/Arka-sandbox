"use client";

/**
 * The bench — where judgment gets tuned without a warehouse or a model.
 *
 * The whole point is that the Validator is a PURE function, so it runs here in the
 * browser on every keystroke. Edit a FACTS value or a judgment field and the
 * verdict updates instantly: no capture, no inference, no round trip. That is what
 * makes this usable by someone who is not going to run a terminal.
 *
 * It deliberately does NOT run the model. Judgment is slow, non-deterministic and
 * currently unreliable at 8B; mixing it in would make every experiment wait on it.
 * A judgment is loaded from a file (or pasted), and the question this page answers
 * is "would this render, and why not" — which is the question the criteria are
 * tuned against.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { s } from "@/lib/css";
import { validateJudgment, type Facts, type Judgment, type Recipe } from "@/lib/lab/validate";

interface Listing {
  facts: string[];
  judgments: string[];
  recipes: string[];
}

const RECIPE_DEFAULT = "lab/recipes/revenue.surface.recipe.json";

async function load(path: string): Promise<unknown> {
  const response = await fetch(`/api/lab?path=${encodeURIComponent(path)}`, { cache: "no-store" });
  const body = (await response.json()) as { content?: unknown; error?: string };
  if (body.error) throw new Error(body.error);
  return body.content;
}

/** Parses an edited textarea, keeping the syntax error rather than throwing it away. */
function parse<T>(text: string): { value: T | null; error: string | null } {
  try {
    return { value: JSON.parse(text) as T, error: null };
  } catch (error) {
    return { value: null, error: (error as Error).message };
  }
}

export default function LabPage() {
  const [listing, setListing] = useState<Listing | null>(null);
  const [factsPath, setFactsPath] = useState<string>("");
  const [judgmentPath, setJudgmentPath] = useState<string>("");
  const [factsText, setFactsText] = useState<string>("");
  const [judgmentText, setJudgmentText] = useState<string>("");
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const response = await fetch("/api/lab", { cache: "no-store" });
        const body = (await response.json()) as Listing & { error?: string };
        if (body.error) throw new Error(body.error);
        setListing(body);
        setRecipe((await load(RECIPE_DEFAULT)) as Recipe);
        if (body.facts[0]) setFactsPath(body.facts[0]);
        if (body.judgments[0]) setJudgmentPath(body.judgments[0]);
      } catch (error) {
        setLoadError((error as Error).message);
      }
    })();
  }, []);

  const open = useCallback(async (path: string, into: (text: string) => void) => {
    if (!path) return;
    try {
      into(JSON.stringify(await load(path), null, 2));
    } catch (error) {
      setLoadError((error as Error).message);
    }
  }, []);

  useEffect(() => {
    void open(factsPath, setFactsText);
  }, [factsPath, open]);
  useEffect(() => {
    void open(judgmentPath, setJudgmentText);
  }, [judgmentPath, open]);

  const factsParsed = useMemo(() => parse<Facts>(factsText), [factsText]);
  const judgmentParsed = useMemo(() => parse<Judgment>(judgmentText), [judgmentText]);

  /* The whole bench in one line: pure, synchronous, re-runs on every edit. */
  const verdict = useMemo(() => {
    if (!recipe || !factsParsed.value || !judgmentParsed.value) return null;
    try {
      return validateJudgment({
        recipe,
        facts: factsParsed.value,
        judgment: judgmentParsed.value,
      });
    } catch (error) {
      return {
        ok: false,
        errors: [
          { level: "error" as const, slot: "*", code: "validator_threw", message: (error as Error).message },
        ],
        warnings: [],
      };
    }
  }, [recipe, factsParsed.value, judgmentParsed.value]);

  /* A few derived readouts, so a FACTS edit shows its consequence before the
     verdict does — over_index is the number the surprise test turns on. */
  const readout = useMemo(() => {
    const f = factsParsed.value;
    if (!f) return null;
    const conc = Array.isArray(f.concentration) ? (f.concentration as Record<string, unknown>[]) : [];
    const guards = Array.isArray(f.guardrails) ? (f.guardrails as Record<string, unknown>[]) : [];
    return {
      concentration: conc.map((c) => ({
        movement: String(c.movement),
        segment: String(c.segment),
        overIndex: Number(c.over_index),
        unusual: Number(c.over_index) >= 1.25,
      })),
      statuses: guards.map((g) => ({ name: String(g.name), status: g.status as string | null })),
      gaps: Array.isArray(f.gaps) ? (f.gaps as string[]) : [],
    };
  }, [factsParsed.value]);

  const label = s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--ink-2);margin-bottom:6px`;
  const box = s`background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:14px 16px`;
  const editor = s`width:100%;height:340px;font-family:var(--font-data),monospace;font-size:12px;line-height:1.55;border:1px solid var(--border);border-radius:9px;padding:11px;background:var(--sunk);color:var(--ink);resize:vertical`;
  const select = s`font-size:13px;padding:6px 9px;border:1px solid var(--border);border-radius:8px;background:var(--surface);color:var(--ink);max-width:100%`;

  return (
    <div style={s`max-width:1180px;margin:0 auto;padding:28px 24px 80px`}>
      <div style={s`margin-bottom:22px`}>
        <div style={label}>Bench</div>
        <h1 style={s`font-size:24px;letter-spacing:-.02em;margin:0 0 6px;font-weight:700`}>
          Judgment bench
        </h1>
        <p style={s`font-size:14px;color:var(--ink-2);margin:0;max-width:70ch;line-height:1.55`}>
          Edit the facts or the judgment and the verdict re-runs as you type. The validator is a
          pure function, so nothing here needs the warehouse or the model — this answers “would
          this render, and if not, why not”.
        </p>
      </div>

      {loadError && (
        <div
          style={{ ...box, ...s`border-color:var(--neg-bd);background:var(--neg-bg);color:var(--neg);font-size:13px;margin-bottom:18px` }}
        >
          {loadError}
        </div>
      )}

      <div style={s`display:flex;gap:14px;flex-wrap:wrap;margin-bottom:18px`}>
        <div>
          <div style={label}>Facts</div>
          <select
            value={factsPath}
            onChange={(e) => setFactsPath(e.target.value)}
            style={select}
          >
            {(listing?.facts ?? []).map((p) => (
              <option key={p} value={p}>
                {p.replace("lab/fixtures/", "")}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div style={label}>Judgment</div>
          <select
            value={judgmentPath}
            onChange={(e) => setJudgmentPath(e.target.value)}
            style={select}
          >
            {(listing?.judgments ?? []).map((p) => (
              <option key={p} value={p}>
                {p.replace("lab/", "")}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Verdict first: it is the answer, and it must not require scrolling past
          two editors to reach. */}
      {verdict && (
        <div
          style={{ ...box, ...s`margin-bottom:18px;border-color:${verdict.ok ? "var(--pos-bd)" : "var(--neg-bd)"};background:${verdict.ok ? "var(--pos-bg)" : "var(--neg-bg)"}` }}
        >
          <div
            style={s`font-size:15px;font-weight:700;color:${verdict.ok ? "var(--pos)" : "var(--neg)"};margin-bottom:${verdict.errors.length || verdict.warnings.length ? "10px" : "0"}`}
          >
            {verdict.ok
              ? `Renders — ${verdict.warnings.length} warning${verdict.warnings.length === 1 ? "" : "s"}`
              : `Rejected — ${verdict.errors.length} error${verdict.errors.length === 1 ? "" : "s"}, does not render`}
          </div>
          <div style={s`display:flex;flex-direction:column;gap:6px`}>
            {[...verdict.errors, ...verdict.warnings].map((f, i) => (
              <div key={i} style={s`display:flex;gap:9px;align-items:baseline;font-size:13px;line-height:1.5`}>
                <span
                  className="num"
                  style={s`flex-shrink:0;font-size:10px;letter-spacing:.04em;text-transform:uppercase;color:${f.level === "error" ? "var(--neg)" : "var(--caution)"};border:1px solid ${f.level === "error" ? "var(--neg-bd)" : "var(--caution-bd)"};background:var(--surface);border-radius:5px;padding:2px 6px`}
                >
                  {f.slot}/{f.code}
                </span>
                <span style={s`color:var(--ink-2)`}>{f.message}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {readout && (
        <div style={{ ...box, ...s`margin-bottom:18px` }}>
          <div style={label}>What the facts imply</div>
          <div style={s`display:flex;gap:10px;flex-wrap:wrap;margin-bottom:10px`}>
            {readout.concentration.map((c) => (
              <div
                key={c.movement}
                style={s`font-size:12px;border:1px solid ${c.unusual ? "var(--caution-bd)" : "var(--border)"};background:${c.unusual ? "var(--caution-bg)" : "var(--sunk)"};border-radius:8px;padding:6px 10px`}
              >
                <span style={s`color:var(--ink-2)`}>{c.movement} · {c.segment}</span>{" "}
                <span className="num" style={s`font-weight:700;color:var(--ink)`}>
                  {Number.isFinite(c.overIndex) ? c.overIndex.toFixed(2) : "—"}
                </span>{" "}
                <span style={s`color:${c.unusual ? "var(--caution)" : "var(--ink-3)"}`}>
                  {c.unusual ? "unusual (≥1.25)" : "proportionate"}
                </span>
              </div>
            ))}
          </div>
          <div style={s`display:flex;gap:10px;flex-wrap:wrap`}>
            {readout.statuses.map((g) => (
              <div key={g.name} style={s`font-size:12px;color:var(--ink-2)`}>
                {g.name}{" "}
                <span
                  className="num"
                  style={s`font-weight:600;color:${g.status === null ? "var(--ink-3)" : "var(--ink)"}`}
                >
                  {g.status ?? "status null — no threshold authored"}
                </span>
              </div>
            ))}
          </div>
          {readout.gaps.length > 0 && (
            <div style={s`margin-top:10px;font-size:12px;color:var(--ink-3);line-height:1.5`}>
              {readout.gaps.length} gap{readout.gaps.length === 1 ? "" : "s"} reported by the
              assembler — any slot resting on those fields is weaker than it looks.
            </div>
          )}
        </div>
      )}

      <div style={s`display:grid;grid-template-columns:repeat(auto-fit,minmax(430px,1fr));gap:16px`}>
        <div style={box}>
          <div style={label}>
            FACTS {factsParsed.error && <span style={s`color:var(--neg)`}>· {factsParsed.error}</span>}
          </div>
          <textarea
            value={factsText}
            onChange={(e) => setFactsText(e.target.value)}
            spellCheck={false}
            style={editor}
          />
        </div>
        <div style={box}>
          <div style={label}>
            JUDGMENT{" "}
            {judgmentParsed.error && <span style={s`color:var(--neg)`}>· {judgmentParsed.error}</span>}
          </div>
          <textarea
            value={judgmentText}
            onChange={(e) => setJudgmentText(e.target.value)}
            spellCheck={false}
            style={editor}
          />
        </div>
      </div>

      <p style={s`font-size:12px;color:var(--ink-3);margin-top:18px;line-height:1.55;max-width:70ch`}>
        Edits are in-memory only — nothing is written back to <code>lab/</code>. To keep a
        scenario, copy the JSON into a new file under <code>lab/fixtures/</code> and it appears in
        the picker.
      </p>
    </div>
  );
}
