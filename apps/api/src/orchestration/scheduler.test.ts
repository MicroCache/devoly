import { describe, expect, it, vi } from "vitest";
import type { AppDatabase } from "../db/database.js";
import type { TaskRunner } from "./task-runner.js";
import { TaskScheduler } from "./scheduler.js";

describe("TaskScheduler", () => {
  it("starts queued tasks immediately up to the concurrency limit", async () => {
    const tasks = [{ id: "one" }, { id: "two" }, { id: "three" }];
    const database = {
      getQueuedTasks: () => tasks,
      lockQueuedTask: () => true,
    } as unknown as AppDatabase;
    const releases = new Map<string, () => void>();
    const run = vi.fn((id: string) => new Promise<void>((resolve) => releases.set(id, resolve)));
    const runner = { run } as unknown as TaskRunner;
    const scheduler = new TaskScheduler(database, runner, 2);

    expect(scheduler.startAll()).toEqual({ queued: 1, running: 2 });
    expect(run.mock.calls.map(([id]) => id)).toEqual(["one", "two"]);

    releases.get("one")?.();
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(3));
    releases.get("two")?.();
    releases.get("three")?.();
  });

  it("starts one restarted task immediately", () => {
    const database = {
      lockQueuedTask: vi.fn(() => true),
    } as unknown as AppDatabase;
    const run = vi.fn(() => new Promise<void>(() => undefined));
    const scheduler = new TaskScheduler(database, { run } as unknown as TaskRunner, 1);

    expect(scheduler.start("restarted")).toBe(true);
    expect(database.lockQueuedTask).toHaveBeenCalledWith("restarted");
    expect(run).toHaveBeenCalledWith("restarted");
  });
});
