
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

  if (isFailure(result)) {
    return NextResponse.json(
      { data: null, error: result.error, ...(result.hint ? { hint: result.hint } : {}) },
      { status: 200 },
    );
  }


  if (isInProgress(result)) {
    return NextResponse.json({
      data: null,
      pending: true,
      error: result.message || `atom ${id} is cataloged but not implemented yet`,
    });
  }


  return NextResponse.json({ ...result, persisted: persist });
}
