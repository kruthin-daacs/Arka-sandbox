
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

import type { RecipePair } from "./types.ts";

const LAB = path.join(process.cwd(), "lab");
const RECIPES = path.join(LAB, "recipes");
const SKILLS = path.join(LAB, "skills");


function splitFrontmatter(source: string): { meta: Record<string, unknown>; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  if (!match) return { meta: {}, body: source };

  const meta: Record<string, unknown> = {};
  const lines = match[1].split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const kv = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(line);
    if (!kv) continue;
    const [, key, rest] = kv;


    if (rest === ">-" || rest === ">" || rest === "|") {
      const collected: string[] = [];
      while (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1])) {
        collected.push(lines[i + 1].trim());
        i += 1;
      }
      meta[key] = collected.join(rest === "|" ? "\n" : " ");
      continue;
    }

    if (/^\[.*\]$/.test(rest)) {
      meta[key] = rest
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      continue;
    }

    if (rest === "") {
      const nested: Record<string, string> = {};
      while (i + 1 < lines.length && /^\s{2,}\S/.test(lines[i + 1])) {
        const inner = /^\s+([A-Za-z_][\w-]*):\s*(.*)$/.exec(lines[i + 1]);
        if (inner) nested[inner[1]] = inner[2].trim();
        i += 1;
      }
      meta[key] = nested;
      continue;
    }

    meta[key] = rest.trim();
  }

  return { meta, body: match[2].trim() };
}


export async function loadRecipePair(skillName: string): Promise<RecipePair | { error: string }> {
  const skillPath = path.join(SKILLS, `${skillName}.SKILL.md`);

  let source: string;
  try {
    source = await readFile(skillPath, "utf8");
  } catch {
    return {
      error: `no skill named "${skillName}" in the recipe library (looked for lab/skills/${skillName}.SKILL.md)`,
    };
  }

  const { meta, body } = splitFrontmatter(source);


  const schemas = (meta.input_schemas ?? {}) as Record<string, string>;
  const recipeFile = schemas.recipe ?? `${skillName}.recipe.json`;
  const recipePath = path.join(RECIPES, recipeFile);

  let spec: RecipePair["spec"];
  try {
    spec = JSON.parse(await readFile(recipePath, "utf8"));
  } catch (error) {
    return {
      error: `skill "${skillName}" names recipe "${recipeFile}", which could not be read — ${(error as Error).message}`,
    };
  }

  if (!Array.isArray(spec.slots) || spec.slots.length === 0) {
    return { error: `recipe "${recipeFile}" declares no slots, so there is nothing for a worker to fill` };
  }

  return { id: skillName, spec, skill: body, meta };
}

export async function listRecipes(): Promise<string[]> {
  try {
    const entries = await readdir(SKILLS);
    return entries
      .filter((e) => e.endsWith(".SKILL.md"))
      .map((e) => e.replace(/\.SKILL\.md$/, ""))
      .sort();
  } catch {
    return [];
  }
}

export function isLibraryError(value: unknown): value is { error: string } {
  return typeof value === "object" && value !== null && "error" in value;
}
