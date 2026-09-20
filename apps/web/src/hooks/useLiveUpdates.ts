import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { LiveEvent } from "@devoly/shared";

export function useLiveUpdates(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const source = new EventSource("/api/events");
    const handle = (event: Event) => {
      const payload = JSON.parse((event as MessageEvent<string>).data) as LiveEvent;
      void queryClient.invalidateQueries({ queryKey: ["tasks"] });
      const taskId = payload.type === "task.updated" ? payload.task.id : payload.log.taskId;
      void queryClient.invalidateQueries({ queryKey: ["task", taskId] });
    };
    source.addEventListener("task.updated", handle);
    source.addEventListener("task.log", handle);
    return () => source.close();
  }, [queryClient]);
}
