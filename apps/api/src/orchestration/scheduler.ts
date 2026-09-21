import { AppDatabase } from "../db/database.js";
import { TaskRunner } from "./task-runner.js";

export class TaskScheduler {
  private readonly pending: string[] = [];
  private readonly scheduled = new Set<string>();
  private running = 0;

  constructor(
    private readonly database: AppDatabase,
    private readonly runner: TaskRunner,
    private readonly maxParallel = 4,
  ) {}

  startAll(): { queued: number; running: number } {
    for (const task of this.database.getQueuedTasks()) {
      this.schedule(task.id);
    }
    this.pump();
    return { queued: this.pending.length, running: this.running };
  }

  start(taskId: string): boolean {
    const scheduled = this.schedule(taskId);
    this.pump();
    return scheduled;
  }

  private schedule(taskId: string): boolean {
    if (this.scheduled.has(taskId) || !this.database.lockQueuedTask(taskId)) return false;
    this.scheduled.add(taskId);
    this.pending.push(taskId);
    return true;
  }

  private pump(): void {
    while (this.running < this.maxParallel && this.pending.length > 0) {
      const taskId = this.pending.shift();
      if (!taskId) return;
      this.running += 1;
      void this.runner.run(taskId).finally(() => {
        this.running -= 1;
        this.scheduled.delete(taskId);
        this.pump();
      });
    }
  }
}
