
import { register, type Specialist, type SpecialistInput } from "../specialists.ts";
import type { Facts } from "../types.ts";

function shareOfMover(bySegment: unknown, member: string): number | null {
  if (!bySegment || typeof bySegment !== "object") return null;
  const split = bySegment as Record<string, unknown>;
  const values = Object.values(split).filter((v): v is number => typeof v === "number");
  if (values.length === 0) return null;
  const total = values.reduce((sum, v) => sum + Math.abs(v), 0);
  const mine = split[member];
  if (typeof mine !== "number" || total === 0) return null;
  return Number((Math.abs(mine) / total).toFixed(4));
}

export const focusSpecialist: Specialist = {
  name: "focus",
  thickness: "thin",
  purpose: "How one member of a slice sits against the rest of the book",

  async assemble({ scope, surfaceFacts, dimension }: SpecialistInput): Promise<{
    facts: Facts;
    probes: [];
  }> {
    const gaps = Array.isArray(surfaceFacts.gaps) ? [...(surfaceFacts.gaps as string[])] : [];
    const base = (surfaceFacts.base_by_segment ?? {}) as Record<string, number>;
    const baseAbs = (surfaceFacts.base_by_segment_absolute ?? {}) as Record<string, number>;
    const movements = Array.isArray(surfaceFacts.movements)
      ? (surfaceFacts.movements as Record<string, unknown>[])
      : [];
    const concentration = Array.isArray(surfaceFacts.concentration)
      ? (surfaceFacts.concentration as Record<string, unknown>[])
      : [];

    const member = scope.focus?.member ?? null;


    if (!member) {
      gaps.push("no member was named, so there is nothing to focus on");
    } else if (!(member in base)) {
      gaps.push(
        `"${member}" is not a member of ${dimension} in FACTS (have: ${Object.keys(base).join(", ") || "none"})`,
      );
    }


    const standing = member
      ? movements.map((m) => {
          const share = shareOfMover(m.by_segment, member);
          const conc = concentration.find((c) => c.movement === m.name && c.segment === member);
          const split = (m.by_segment ?? {}) as Record<string, unknown>;
          return {
            mover: m.name,
            kind: m.kind,
            value_in_member: typeof split[member] === "number" ? split[member] : null,
            mover_total: m.value ?? null,
            share_of_mover: share,

            over_index: conc?.over_index ?? null,
          };
        })
      : [];

    const peers = Object.entries(base)
      .map(([segment, share]) => ({
        segment,
        share_of_base: share,
        absolute: baseAbs[segment] ?? null,
        is_subject: segment === member,
      }))
      .sort((a, b) => (b.share_of_base ?? 0) - (a.share_of_base ?? 0));

    return {
      facts: {
        workflow: scope.workflow,
        shape: "member",
        scope: {
          question: scope.question,
          slot: scope.slot,
          dimension,
          member,
        },
        period: surfaceFacts.period ?? null,
        member: member
          ? {
              name: member,
              share_of_base: base[member] ?? null,
              absolute: baseAbs[member] ?? null,
            }
          : null,
        standing,
        peers,
        trend: surfaceFacts.trend ?? {},
        gaps,
      },
      probes: [],
    };
  },

  brief({ scope, dimension }) {
    const member = scope.focus?.member;
    return [
      "## SCOPE — the member you are reading",
      `Question: ${scope.question}`,
      member
        ? `Subject: ${dimension} = ${member}. Every figure about it is in FACTS.member and FACTS.standing.`
        : `No member was named. Say so plainly and do not pick one.`,
      "Describe where it sits. Do not state a cause — that is Deeper Why's.",
    ].join("\n");
  },
};

register(focusSpecialist);
