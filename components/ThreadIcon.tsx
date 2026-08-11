import type { IconType } from "@/lib/derive";

/** Ported from the prototype's `typeIcon()`, which built these with React.createElement. */
export function ThreadIcon({ type }: { type: IconType }) {
  const common = {
    width: 15,
    height: 15,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "var(--ink-2)",
    strokeWidth: 1.5,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };

  if (type === "focus") {
    return (
      <svg {...common}>
        <circle cx={8} cy={8} r={5.5} />
        <path d="M8 8 L8 2.5 A5.5 5.5 0 0 1 13.2 9 Z" fill="var(--ink-2)" stroke="none" />
      </svg>
    );
  }

  if (type === "daily") {
    return (
      <svg {...common}>
        <rect x={2.5} y={3.5} width={11} height={10} rx={1.5} />
        <line x1={2.5} y1={6.5} x2={13.5} y2={6.5} />
        <line x1={5.5} y1={2} x2={5.5} y2={4.5} />
        <line x1={10.5} y1={2} x2={10.5} y2={4.5} />
      </svg>
    );
  }

  return (
    <svg {...common}>
      <path d="M8 3 L13.5 12.5 L2.5 12.5 Z" />
    </svg>
  );
}
