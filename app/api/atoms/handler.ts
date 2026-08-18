/**
 * Shared body for the two atom routes.
 *
 * `query` and `materialize` take an identical request and differ only in whether
 * the result is persisted as a retrievable instance, so they share this and stay
 * two explicit URLs rather than one route with a boolean — the distinction is
 * "does this write", which is worth seeing in the path.
 */
import { NextResponse } from "next/server";

import {
  dimensionRequiredBy,
  resolveAtomId,
  resolveBreakdownDimension,
} from "@/lib/context/atoms";
import { isFailure, materializeAtom, queryAtom, type AtomQuery } from "@/lib/context/client";
import { isInProgress } from "@/lib/context/types";

interface AtomRequest extends Partial<AtomQuery> {
  atomId?: string;
  /** An insight_type to resolve to an atom id — see resolveAtomId. */
  insightType?: string;
}

export async function handleAtom(request: Request, persist: boolean) {
  let body: AtomRequest;
  try {
    body = (await request.json()) as AtomRequest;
  } catch {
    return NextResponse.json({ error: "body must be JSON" }, { status: 400 });
  }

  const { atomId, insightType, fromtime, totime, ...rest } = body;
  if (!fromtime || !totime) {
    return NextResponse.json(
      { error: "fromtime and totime are required" },
      { status: 400 },
    );
  }

  const id = atomId ?? (insightType ? await resolveAtomId(insightType) : null);
  if (!id) {
    return NextResponse.json({
      data: null,
      error: insightType
        ? `no atom in the catalogue answers "${insightType}"`
        : "atomId or insightType is required",
    });
  }

  /* Same resolution the assistant's query_atom applies, for the same reason: a
     breakdown with no slice is a request the graph can complete, and the 400 it
     would otherwise earn does not survive the mirror's 500 legibly. */
  const needsDimension = rest.dimension ? null : await dimensionRequiredBy(id, insightType);
  let resolvedDimension: string | undefined;
  if (needsDimension) {
    const resolved = await resolveBreakdownDimension(needsDimension, rest.metric_name);
    if ("error" in resolved) return NextResponse.json({ data: null, ...resolved });
    resolvedDimension = resolved.dimension;
  }

  const q: AtomQuery = {
    fromtime,
    totime,
    ...rest,
    ...(resolvedDimension ? { dimension: resolvedDimension } : {}),
  };
  const result = await (persist ? materializeAtom(id, q) : queryAtom(id, q));

  /* 200 with a reason — the screen that asked has to say why it got nothing. */
  if (isFailure(result)) {
    return NextResponse.json(
      { data: null, error: result.error, ...(result.hint ? { hint: result.hint } : {}) },
      { status: 200 },
    );
  }

  /* A cataloged-but-unwired atom answers `in_progress`. That is a documented gap,
     not an outage, and must not be dressed up as either an error or an answer —
     8 of the 28 atoms in the catalog have no insight_type at all. */
  if (isInProgress(result)) {
    return NextResponse.json({
      data: null,
      pending: true,
      error: result.message || `atom ${id} is cataloged but not implemented yet`,
    });
  }

  /* The slice travels with the answer — a block labelled only "outliers" when the
     figures are per-segment is a chart without an axis. */
  return NextResponse.json({ ...result, persisted: persist });
}
