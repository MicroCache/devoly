import { useEffect, useMemo, useRef } from "react";
import type { AgentExecution, AgentPhase, TaskLog } from "@devoly/shared";
import { parseSessionEvents } from "./session-events";

interface Props {
  phase: AgentPhase;
  execution?: AgentExecution;
  logs: TaskLog[];
}

export function LiveSession({ phase, execution, logs }: Props) {
  const viewport = useRef<HTMLDivElement>(null);
  const phaseLogs = useMemo(() => logs.filter((log) => log.phase === phase), [logs, phase]);
  const events = useMemo(() => parseSessionEvents(phaseLogs), [phaseLogs]);
  const raw = useMemo(() => phaseLogs.map((log) => log.message).join(""), [phaseLogs]);

  useEffect(() => {
    if (execution?.status === "running") viewport.current?.scrollTo({ top: viewport.current.scrollHeight, behavior: "smooth" });
  }, [phaseLogs.length, execution?.status]);

  return (
    <div className="live-session">
      <div className="live-session-toolbar">
        <span className={`live-dot ${execution?.status === "running" ? "is-running" : ""}`} />
        <span>{execution?.status === "running" ? "Live" : execution?.status ?? "Waiting"}</span>
        <span>{events.length} event{events.length === 1 ? "" : "s"}</span>
      </div>
      <div className="live-session-events" ref={viewport}>
        {events.map((event) => (
          <div className={`session-event session-event-${event.kind}`} key={event.id}>
            <span className={`event-marker event-${event.state ?? event.kind}`} />
            <div>
              <div className={event.kind === "command" ? "event-title event-command" : "event-title"}>{event.title}</div>
              {event.detail && (
                <details className="event-detail">
                  <summary>{event.state === "error" ? "Error output" : "Output"}</summary>
                  <pre>{event.detail}</pre>
                </details>
              )}
            </div>
            <time>{new Date(event.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
          </div>
        ))}
        {events.length === 0 && <div className="session-empty">Session has not produced output yet.</div>}
      </div>
      <details className="raw-session">
        <summary>Raw logs</summary>
        <pre className="terminal-output">{raw || "Session has not started."}</pre>
      </details>
    </div>
  );
}
