import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { LiveEvent, Task, TaskDetails } from "@devoly/shared";

export function useLiveUpdates(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const source = new EventSource("/api/events");
    const handle = (event: Event) => {
      const payload = JSON.parse((event as MessageEvent<string>).data) as LiveEvent;
      if (payload.type === "task.updated") {
        queryClient.setQueryData<Task[]>(["tasks"], (tasks) => tasks?.map((task) => task.id === payload.task.id ? payload.task : task));
        queryClient.setQueryData<TaskDetails>(["task", payload.task.id], (task) => task ? { ...task, ...payload.task } : task);
        void queryClient.invalidateQueries({ queryKey: ["runs"] });
        return;
      }
      queryClient.setQueryData<TaskDetails>(["task", payload.log.taskId], (task) => {
        if (!task || task.logs.some((log) => log.id === payload.log.id)) return task;
        return { ...task, logs: [...task.logs, payload.log] };
      });
    };
    source.addEventListener("task.updated", handle);
    source.addEventListener("task.log", handle);
    return () => source.close();
  }, [queryClient]);
}
