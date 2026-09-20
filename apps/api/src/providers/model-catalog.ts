import type { AgentId, AgentModelCatalog } from "@devoly/shared";
import type { AppDatabase } from "../db/database.js";
import type { AgentProvider } from "./agent.js";

export const MODEL_CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1_000;

export class AgentModelCatalogService {
  private readonly refreshes = new Map<AgentId, Promise<AgentModelCatalog>>();

  constructor(
    private readonly database: AppDatabase,
    private readonly providers: Record<AgentId, AgentProvider>,
    private readonly now: () => number = Date.now,
  ) {}

  async get(agent: AgentId, forceRefresh = false): Promise<AgentModelCatalog> {
    const cached = this.database.getAgentModelCatalog(agent);
    const fresh = cached && this.now() - Date.parse(cached.fetchedAt) < MODEL_CATALOG_MAX_AGE_MS;
    if (!forceRefresh && fresh) return { agent, ...cached, stale: false };
    try {
      return await this.refresh(agent);
    } catch (error) {
      return {
        agent,
        models: cached?.models ?? [],
        fetchedAt: cached?.fetchedAt ?? "",
        stale: true,
        error: error instanceof Error ? error.message : String(error),
      };
    }
  }

  async list(): Promise<Record<AgentId, AgentModelCatalog>> {
    const [codex, claude] = await Promise.all([this.get("codex"), this.get("claude")]);
    return { codex, claude };
  }

  refresh(agent: AgentId): Promise<AgentModelCatalog> {
    const existing = this.refreshes.get(agent);
    if (existing) return existing;
    const promise = this.providers[agent].listModels().then((models) => {
      const fetchedAt = new Date(this.now()).toISOString();
      this.database.saveAgentModelCatalog(agent, models, fetchedAt);
      return { agent, models, fetchedAt, stale: false };
    }).finally(() => this.refreshes.delete(agent));
    this.refreshes.set(agent, promise);
    return promise;
  }

  refreshStaleInBackground(): void {
    for (const agent of ["codex", "claude"] as const) void this.get(agent).catch(() => undefined);
  }
}
