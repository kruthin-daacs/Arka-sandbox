#!/usr/bin/env node

import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const SKILLS = "lab/skills";
const RECIPES = "lab/recipes";
const RENDER = "lib/agents/render.ts";
const ATOMS = "components/plated/atoms.tsx";
const RUNTIME_CONTRACTS = "lib/agents/contracts.ts";
const ORCHESTRATOR_MODULES = {
  "agent/orchestrator.ts": "runAgent",
  "agent/router.ts": "routeAgentIntent",
  "agent/planner.ts": "buildAgentPlan",
  "agent/state.ts": "createAgentState",
  "agent/validators.ts": "validatePlan",
  "agent/response_composer.ts": "composeAgentResponse",
};
const OBSERVABILITY_MODULES = {
  "lib/agents/observability.ts": "recordAgentRunTrace",
  "lib/agents/metrics.ts": "dashboardMetricsFromTraces",
  "app/api/agents/metrics/route.ts": "loadAgentDashboardMetrics",
};
const TOOL_DIR = "agent/tools";
const TOOL_RESULT_HELPER = "lib/agents/tool_result.ts";
const ORCHESTRATED_API_ROUTES = [
  "app/api/agents/surface/route.ts",
  "app/api/agents/deepen/route.ts",
  "app/api/atoms/handler.ts",
  "app/api/insight/route.ts",
  "app/api/skills/run/route.ts",
];
const REQUIRED_CONTRACT_EXPORTS = [
  "UserRequestSchema",
  "AgentContextSchema",
  "SkillRouteSchema",
  "AgentPlanSchema",
  "ToolCallSchema",
  "ToolResultSchema",
  "ValidationResultSchema",
  "AgentResponseSchema",
];
const REQUIRED_ERROR_CODES = [
  "MISSING_CONTEXT",
  "INVALID_METRIC",
  "QUERY_FAILED",
  "PERMISSION_DENIED",
  "LOW_CONFIDENCE",
  "UNSUPPORTED_INTENT",
  "INVALID_JUDGMENT",
];
// A rejected judgment must be expressible in a ValidationResult, or the trace and
// the dashboard cannot see the validator doing its job.
const REQUIRED_JUDGMENT_BRIDGE = {
  "lib/agents/validators.ts": ["judgmentValidation", "mergeValidation", "verdictFrom"],
  "lib/agents/orchestrator.ts": ["verdictFrom", "effectiveValidation"],
};

const red = (s) => `\x1b[31m${s}\x1b[0m`;
const green = (s) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s) => `\x1b[33m${s}\x1b[0m`;
const dim = (s) => `\x1b[2m${s}\x1b[0m`;

function fail(message, details = []) {
  failures.push({ message, details });
}

function read(path) {
  return readFileSync(path, "utf8");
}

function readJson(path) {
  try {
    return JSON.parse(read(path));
  } catch (error) {
    fail(`could not parse ${path}`, [error.message]);
    return null;
  }
}

function splitFrontmatter(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source);
  return match ? match[1] : "";
}

function recipeFromSkill(source) {
  const fm = splitFrontmatter(source);
  const lines = fm.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    if (!/^input_schemas:\s*$/.test(lines[i])) continue;
    while (i + 1 < lines.length && /^\s+/.test(lines[i + 1])) {
      i += 1;
      const match = /^\s+recipe:\s*(.+?)\s*$/.exec(lines[i]);
      if (match) return match[1].trim();
    }
  }
  return null;
}

function extractRenderAtoms() {
  const source = read(RENDER);
  const match = /const ATOMS:\s*Record<string,\s*AtomResolver>\s*=\s*\{([\s\S]*?)\n\};/.exec(source);
  if (!match) return new Set();
  const out = new Set();
  const re = /(?:^|\n)\s*(?:"([^"]+)"|([A-Za-z_][\w-]*))\s*:/g;
  let hit;
  while ((hit = re.exec(match[1])) !== null) out.add(hit[1] ?? hit[2]);
  return out;
}

function extractComponentAtoms() {
  const source = read(ATOMS);
  const match = /export const ATOM_COMPONENTS:[\s\S]*?=\s*\{([\s\S]*?)\n\};/.exec(source);
  if (!match) return new Set();
  const out = new Set();
  const re = /(?:^|\n)\s*(?:"([^"]+)"|([A-Za-z_][\w-]*))\s*:/g;
  let hit;
  while ((hit = re.exec(match[1])) !== null) out.add(hit[1] ?? hit[2]);
  return out;
}

const failures = [];
const warnings = [];
const resolverAtoms = extractRenderAtoms();
const componentAtoms = extractComponentAtoms();
const runtimeContracts = existsSync(RUNTIME_CONTRACTS) ? read(RUNTIME_CONTRACTS) : "";

if (resolverAtoms.size === 0) fail(`could not extract atom resolvers from ${RENDER}`);
if (componentAtoms.size === 0) fail(`could not extract atom components from ${ATOMS}`);
if (!runtimeContracts) {
  fail(`missing runtime contracts module`, [RUNTIME_CONTRACTS]);
} else {
  if (!/AGENT_CONTRACT_VERSION\s*=\s*"agent-contracts\/v1"/.test(runtimeContracts)) {
    fail(`${RUNTIME_CONTRACTS} must pin AGENT_CONTRACT_VERSION to agent-contracts/v1`);
  }
  for (const name of REQUIRED_CONTRACT_EXPORTS) {
    if (!new RegExp(`export const ${name}\\b`).test(runtimeContracts)) {
      fail(`${RUNTIME_CONTRACTS} is missing ${name}`);
    }
  }
  for (const code of REQUIRED_ERROR_CODES) {
    if (!runtimeContracts.includes(`"${code}"`)) {
      fail(`${RUNTIME_CONTRACTS} is missing error code ${code}`);
    }
  }
  if (!/success:\s*z\.literal\(true\)[\s\S]*data:[\s\S]*error:\s*z\.null/.test(runtimeContracts)) {
    fail(`${RUNTIME_CONTRACTS} must define the success tool result envelope`);
  }
  if (!/success:\s*z\.literal\(false\)[\s\S]*data:\s*z\.null[\s\S]*error:\s*AgentErrorSchema/.test(runtimeContracts)) {
    fail(`${RUNTIME_CONTRACTS} must define the failure tool result envelope`);
  }
}

for (const [path, exportName] of Object.entries(ORCHESTRATOR_MODULES)) {
  if (!existsSync(path)) {
    fail(`missing orchestrator skeleton module`, [path]);
    continue;
  }
  if (!read(path).includes(exportName)) {
    fail(`${path} must expose ${exportName}`);
  }
}

for (const [path, exportName] of Object.entries(OBSERVABILITY_MODULES)) {
  if (!existsSync(path)) {
    fail(`missing observability module`, [path]);
    continue;
  }
  if (!read(path).includes(exportName)) {
    fail(`${path} must expose or use ${exportName}`);
  }
}

for (const [path, symbols] of Object.entries(REQUIRED_JUDGMENT_BRIDGE)) {
  if (!existsSync(path)) {
    fail(`missing judgment-bridge module`, [path]);
    continue;
  }
  const source = read(path);
  for (const symbol of symbols) {
    if (!source.includes(symbol)) {
      fail(`${path} must reference ${symbol} so judgment rejections reach the trace`);
    }
  }
}

if (!/detail_code:\s*z\.string\(\)/.test(runtimeContracts)) {
  fail(`${RUNTIME_CONTRACTS} ValidationIssueSchema must carry detail_code for validator codes`);
}

if (!existsSync(TOOL_RESULT_HELPER)) {
  fail(`missing tool result helper`, [TOOL_RESULT_HELPER]);
}
if (existsSync(join(TOOL_DIR, "result.ts"))) {
  fail(`${join(TOOL_DIR, "result.ts")} must not exist because Eve auto-loads every file in agent/tools as a tool`);
}

for (const file of readdirSync(TOOL_DIR).filter((f) => f.endsWith(".ts"))) {
  const path = join(TOOL_DIR, file);
  const source = read(path);
  if (/return\s+\{\s*error\s*:/.test(source)) {
    fail(`${path} returns a raw top-level error object instead of a ToolResult envelope`);
  }
  if (!source.includes("from \"@/lib/agents/tool_result.ts\"") && !source.includes("from '@/lib/agents/tool_result.ts'")) {
    fail(`${path} must use the shared tool result envelope helper`);
  }
}

for (const path of ORCHESTRATED_API_ROUTES) {
  if (!existsSync(path)) {
    fail(`missing orchestrated API route`, [path]);
    continue;
  }
  if (!read(path).includes("runAgent")) {
    fail(`${path} must call runAgent`);
  }
}

const skillFiles = readdirSync(SKILLS).filter((f) => f.endsWith(".SKILL.md")).sort();
function findJsonFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) findJsonFiles(full, out);
    else if (entry.name.endsWith(".json")) out.push(full);
  }
  return out;
}

const recipePaths = findJsonFiles(RECIPES).sort();
const recipesNamedBySkills = new Set();

for (const file of skillFiles) {
  const path = join(SKILLS, file);
  const recipe = recipeFromSkill(read(path));
  if (!recipe) {
    fail(`${path} does not name input_schemas.recipe`);
    continue;
  }
  recipesNamedBySkills.add(recipe);
  if (!existsSync(join(RECIPES, recipe))) {
    fail(`${path} names missing recipe`, [join(RECIPES, recipe)]);
  }
}

for (const path of recipePaths) {
  const file = path.replace(`${RECIPES}/`, "");
  const recipe = readJson(path);
  if (!recipe) continue;

  if (!file.startsWith("variants/") && !recipesNamedBySkills.has(file)) {
    warnings.push(`${path} is not named by any local skill frontmatter`);
  }

  if (!Array.isArray(recipe.slots) || recipe.slots.length === 0) {
    fail(`${path} declares no slots`);
    continue;
  }

  const ids = recipe.slots.map((slot) => slot?.id).filter(Boolean);
  const duplicateIds = ids.filter((id, index) => ids.indexOf(id) !== index);
  if (duplicateIds.length) fail(`${path} has duplicate slot ids`, [...new Set(duplicateIds)]);

  for (const slot of recipe.slots) {
    if (!slot || typeof slot !== "object") {
      fail(`${path} has a non-object slot`);
      continue;
    }
    if (typeof slot.id !== "string" || slot.id.trim() === "") {
      fail(`${path} has a slot without string id`);
    }
    if (!Array.isArray(slot.skill_fills)) {
      fail(`${path} slot ${slot.id ?? "?"} has no skill_fills array`);
    }
    for (const atom of slot.atoms ?? []) {
      if (!resolverAtoms.has(atom)) fail(`${path} slot ${slot.id} atom "${atom}" has no resolver in ${RENDER}`);
      if (!componentAtoms.has(atom)) fail(`${path} slot ${slot.id} atom "${atom}" has no component in ${ATOMS}`);
    }
    for (const conditional of slot.conditional_atoms ?? []) {
      if (!conditional || typeof conditional !== "object") {
        fail(`${path} slot ${slot.id} has malformed conditional atom`);
        continue;
      }
      if (!resolverAtoms.has(conditional.atom)) {
        fail(`${path} slot ${slot.id} conditional atom "${conditional.atom}" has no resolver in ${RENDER}`);
      }
      if (!componentAtoms.has(conditional.atom)) {
        fail(`${path} slot ${slot.id} conditional atom "${conditional.atom}" has no component in ${ATOMS}`);
      }
      if (typeof conditional.trigger !== "string" || !/^facts\.[\w.]+\s*(==|!=)\s*.+/.test(conditional.trigger)) {
        fail(`${path} slot ${slot.id} conditional atom "${conditional.atom}" has unsupported trigger`, [
          String(conditional.trigger),
        ]);
      }
    }
  }

  if (Array.isArray(recipe.render_order)) {
    for (const id of recipe.render_order) {
      if (!ids.includes(id)) fail(`${path} render_order names unknown slot`, [id]);
    }
    for (const id of ids) {
      if (!recipe.render_order.includes(id)) fail(`${path} render_order omits slot`, [id]);
    }
  }
}

console.log(`\n${dim("agent contract check")}`);
console.log(`skills   ${skillFiles.length}`);
console.log(`recipes  ${recipePaths.length}`);
console.log(`atoms    ${resolverAtoms.size} resolver(s), ${componentAtoms.size} component(s)`);
console.log(`runtime  ${REQUIRED_CONTRACT_EXPORTS.length} schema contract(s), ${REQUIRED_ERROR_CODES.length} error code(s)`);
console.log(`agent    ${Object.keys(ORCHESTRATOR_MODULES).length} orchestrator module(s)`);
console.log(`observe  ${Object.keys(OBSERVABILITY_MODULES).length} observability module(s)`);
console.log(`tools    ${readdirSync(TOOL_DIR).filter((f) => f.endsWith(".ts")).length} normalized tool(s)`);
console.log(`apis     ${ORCHESTRATED_API_ROUTES.length} orchestrated route(s)`);

for (const warning of warnings) console.log(yellow(`  ! ${warning}`));

if (failures.length === 0) {
  console.log(green("  PASS — skills, recipes, atom resolvers, and atom components line up\n"));
  process.exit(0);
}

console.log(red(`  FAIL — ${failures.length} contract issue(s)\n`));
for (const item of failures) {
  console.log(red(`  × ${item.message}`));
  for (const detail of item.details) console.log(`    ${detail}`);
}
console.log();
process.exit(1);
