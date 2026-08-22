const DEFAULT_MODEL = "deepseek/deepseek-v4-flash-0731";

function env(name: string): string | undefined {
  if (typeof process === "undefined") return undefined;
  return process.env?.[name];
}

export function assistantTarget(): string {
  const judgmentModel = env("AGENT_JUDGMENT_MODEL") ?? DEFAULT_MODEL;
  const assistantModel = env("AGENT_ASSISTANT_MODEL") ?? judgmentModel;
  const provider =
    (env("AGENT_PROVIDER_ORDER") ?? "BaseTen")
      .split(",")
      .map((s) => s.trim())
      .find(Boolean) ?? "openrouter";

  return `${assistantModel.split("/").pop()} · ${provider}`;
}
