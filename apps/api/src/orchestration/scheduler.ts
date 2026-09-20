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
      if (!this.scheduled.has(task.id) && this.database.lockQueuedTask(task.id)) {
        this.scheduled.add(task.id);
        this.pending.push(task.id);
      }
    }
    const result = { queued: this.pending.length, running: this.running };
    this.pump();
    return result;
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
