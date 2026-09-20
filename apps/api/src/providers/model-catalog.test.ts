import { describe, expect, it } from "vitest";
import type { AgentId, AgentModel } from "@devoly/shared";
import { AppDatabase } from "../db/database.js";
import type { AgentExecutionOptions, AgentProvider, ProviderStatus } from "./agent.js";
import { AgentModelCatalogService } from "./model-catalog.js";

class CatalogProvider implements AgentProvider {
  calls = 0;
  constructor(readonly id: AgentId, readonly name: string) {}
  checkAvailability(): Promise<ProviderStatus> { return Promise.resolve({ available: true, detail: "test" }); }
  listModels(): Promise<AgentModel[]> {
    this.calls += 1;
    return Promise.resolve([{ id: `${this.id}-${this.calls}`, name: "Model", defaultEffort: "high", supportedEfforts: ["high"], isDefault: true }]);
  }
  execute(_options: AgentExecutionOptions) { return Promise.resolve({ exitCode: 0, stdout: "", stderr: "" }); }
}

describe("AgentModelCatalogService", () => {
  it("reuses the persisted daily catalog and supports an explicit refresh", async () => {
    const database = new AppDatabase(":memory:");
    const codex = new CatalogProvider("codex", "Codex");
    const claude = new CatalogProvider("claude", "Claude");
    const service = new AgentModelCatalogService(database, { codex, claude });

    const first = await service.get("codex");
    const cached = await service.get("codex");
    const refreshed = await service.refresh("codex");

    expect(first.models[0]?.id).toBe("codex-1");
    expect(cached.models[0]?.id).toBe("codex-1");
    expect(refreshed.models[0]?.id).toBe("codex-2");
    expect(codex.calls).toBe(2);
  });
});
