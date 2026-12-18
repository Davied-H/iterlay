export const CREATION_AGENT_IDS = ["pi", "codex", "claude-code"] as const;
export type CreationAgentId = typeof CREATION_AGENT_IDS[number];
export type ExternalCreationAgentId = Exclude<CreationAgentId, "pi">;

export const CREATION_AGENT_LABELS: Record<CreationAgentId, string> = {
  pi: "Pi Agent", codex: "Codex", "claude-code": "Claude Code"
};

export interface CreationAgentStatus {
  id: CreationAgentId;
  available: boolean;
}

export function isCreationAgentId(value: unknown): value is CreationAgentId {
  return typeof value === "string" && CREATION_AGENT_IDS.includes(value as CreationAgentId);
}

export interface CreationAgentModel {
  id: string;
  label: string;
  description?: string;
  isDefault?: boolean;
}
