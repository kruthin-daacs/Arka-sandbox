import { s } from "@/lib/css";
import type { deriveBridge } from "@/lib/derive";
import { SdkGap } from "./SdkGap";

type Bridge = ReturnType<typeof deriveBridge>;

/**
 * A movement bridge: opening balance, the movers that changed it, closing
 * balance. Each mover floats at the running total and a dashed connector
 * carries that total across the gap, so the chart reconciles left to right
 * instead of just ranking four numbers.
 *
 * Geometry (percent lefts, px tops) comes from `deriveBridge`; this only draws.
 */
export function MovementBridge({ bridge }: { bridge: Bridge }) {
  return (
    <div>
      <SdkGap
        label="no floating waterfall"
        reason="da-insight-sdk's BAR/MIXED types draw every bar from zero — IConfig has no offset/base. This chart floats each mover at the running total with dashed connectors carrying it across, so it reconciles opening to closing. Through the SDK it would rank four numbers instead, which is the one thing the chart exists not to do."
      />
      <div style={s`position:relative;width:100%;min-width:460px;height:242px`}>
      {/* baseline */}
      <div style={s`position:absolute;left:4%;right:4%;top:214px;height:1px;background:var(--border)`} />

      {bridge.conns.map((c, i) => (
        <div
          key={`c${i}`}
          style={s`position:absolute;left:${c.leftPct};width:${c.widthPct};top:${c.top}px;border-top:1.2px dashed var(--mark-base)`}
        />
      ))}

      {bridge.bars.map((b) => (
        <div key={b.name}>
          <div
            className="num"
            style={s`position:absolute;left:${b.leftPct};top:${b.valTop}px;width:52px;text-align:center;font-size:11px;font-weight:600;color:${b.vfill}`}
          >
            {b.val}
          </div>
          <div
            style={s`position:absolute;left:${b.leftPct};top:${b.top}px;width:52px;height:${b.h}px;background:${b.fill};border-radius:3px`}
          />
          <div
            style={s`position:absolute;left:${b.leftPct};top:222px;width:52px;text-align:center;font-size:11px;font-weight:600;color:var(--ink-2)`}
          >
            {b.name}
          </div>
        </div>
      ))}
      </div>
    </div>
  );
}
