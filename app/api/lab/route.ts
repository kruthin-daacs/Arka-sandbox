
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

const LAB = path.join(process.cwd(), "lab");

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
