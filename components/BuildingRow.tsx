import { s } from "@/lib/css";

const bar = (width: string) =>
  s`height:9px;width:${width};border-radius:5px;background:linear-gradient(90deg,var(--border-2),var(--sunk),var(--border-2));background-size:200% 100%;animation:shimmer 1.2s ease infinite`;

/**
 * Appended to a thread while its rows are still revealing, so the thread reads
 * as assembling rather than as finished-but-short.
 */
export function BuildingRow() {
  return (
    <div style={s`background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:16px 18px;display:flex;align-items:center;gap:13px;animation:vFade .3s ease both`}>
      <span style={s`width:17px;height:17px;border-radius:50%;border:2px solid var(--accent-bd);border-top-color:var(--accent);animation:vSpin .7s linear infinite;flex-shrink:0`} />
      <div style={s`flex:1;display:flex;flex-direction:column;gap:8px`}>
        <span style={bar("38%")} />
        <span style={bar("66%")} />
      </div>
      <span style={s`font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--accent);font-weight:600;flex-shrink:0`}>
        Building…
      </span>
    </div>
  );
}
