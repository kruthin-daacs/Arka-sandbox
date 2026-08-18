/**
 * Reads the lab's files for the browser bench.
 *
 * GET /api/lab            → every fixture, judgment and the recipe, listed
 * GET /api/lab?path=…     → one file's contents
 *
 * Read-only, and confined to `lab/`. The bench exists so a non-engineer can
 * change a FACTS value and watch the judgment's verdict change, which means the
 * browser needs these files — but a path parameter that reaches the filesystem is
 * exactly the thing to keep on a short leash, so every request is resolved and
 * then checked to still sit inside lab/ before anything is opened.
 */
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

const LAB = path.join(process.cwd(), "lab");

/** Every .json under lab/, as repo-relative paths. */
async function walk(dir: string, out: string[] = []): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, out);
    else if (entry.name.endsWith(".json")) out.push(path.relative(process.cwd(), full));
  }
  return out;
}

export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get("path");

  if (asked) {
    /* Resolved first, THEN bounds-checked: comparing the raw string would let
       `lab/../.env.local` through, since it only starts to look like an escape
       after normalisation. */
    const resolved = path.resolve(process.cwd(), asked);
    if (!resolved.startsWith(LAB + path.sep) || !resolved.endsWith(".json")) {
      return NextResponse.json({ error: "only .json files inside lab/ can be read" }, { status: 400 });
    }
    try {
      const text = await readFile(resolved, "utf8");
      return NextResponse.json({ path: asked, content: JSON.parse(text) });
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 404 });
    }
  }

  try {
    const all = await walk(LAB);
    return NextResponse.json({
      facts: all.filter((p) => p.endsWith(".facts.json")).sort(),
      judgments: all.filter((p) => p.endsWith(".judgment.json")).sort(),
      recipes: all.filter((p) => p.includes("/recipes/")).sort(),
      schemas: all.filter((p) => p.includes("/schemas/")).sort(),
    });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
