import type { TaskLog } from "@devoly/shared";

export type SessionEventKind = "agent" | "command" | "file" | "tool" | "status" | "error" | "output";
export type SessionEventState = "running" | "success" | "error" | undefined;

export interface SessionEvent {
  id: string;
  kind: SessionEventKind;
  title: string;
  detail?: string;
  state?: SessionEventState;
  createdAt: string;
}

type JsonObject = Record<string, unknown>;

export function parseSessionEvents(logs: TaskLog[]): SessionEvent[] {
  const events: SessionEvent[] = [];
  const eventIndexes = new Map<string, number>();
  const seenText = new Set<string>();
  const seenErrors = new Set<string>();
  let stdoutBuffer = "";

  const add = (event: SessionEvent, key?: string) => {
    if (key) {
      const index = eventIndexes.get(key);
      if (index !== undefined) {
        const previous = events[index]!;
        const toolResult = event.title === "Tool completed" || event.title === "Tool failed";
        events[index] = {
          ...previous,
          ...event,
          id: previous.id,
          title: toolResult ? previous.title : event.title,
          kind: toolResult && event.state !== "error" ? previous.kind : event.kind,
          createdAt: previous.createdAt,
        };
        return;
      }
      eventIndexes.set(key, events.length);
    }
    events.push(event);
  };

  const addText = (text: string, createdAt: string, id: string) => {
    const value = redact(text).trim();
    if (!value || seenText.has(value)) return;
    seenText.add(value);
    add({ id, kind: "agent", title: value, createdAt });
  };

  for (const log of logs) {
    if (log.stream === "stderr") {
      for (const [index, line] of log.message.split(/\r?\n/).entries()) {
        const message = redact(line).trim();
        const errorKey = message.replace(/^\d{4}-\d\d-\d\dT\S+\s+/, "");
        if (message && !seenErrors.has(errorKey)) {
          seenErrors.add(errorKey);
          add({ id: `${log.id}-stderr-${index}`, kind: "error", title: message, state: "error", createdAt: log.createdAt });
        }
      }
      continue;
    }
    if (log.stream !== "stdout") continue;
    stdoutBuffer += log.message;
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() ?? "";
    lines.forEach((line, index) => parseLine(line, log, index, add, addText));
  }

  if (stdoutBuffer.trim()) {
    const last = logs.at(-1);
    if (last) parseLine(stdoutBuffer, last, 0, add, addText);
  }

  return events.slice(-300);
}

function parseLine(
  line: string,
  log: TaskLog,
  lineIndex: number,
  add: (event: SessionEvent, key?: string) => void,
  addText: (text: string, createdAt: string, id: string) => void,
): void {
  const value = line.trim();
  if (!value) return;
  let payload: JsonObject;
  try {
    payload = JSON.parse(value) as JsonObject;
  } catch {
    add({ id: `${log.id}-output-${lineIndex}`, kind: "output", title: redact(value), createdAt: log.createdAt });
    return;
  }

  const type = stringValue(payload.type);
  if (type === "thread.started" || type === "turn.started") {
    add({ id: `${log.id}-${type}`, kind: "status", title: type === "thread.started" ? "Agent session started" : "Agent started working", state: "running", createdAt: log.createdAt });
    return;
  }
  if (type === "turn.completed") {
    const usage = objectValue(payload.usage);
    const outputTokens = numberValue(usage?.output_tokens);
    add({
      id: `${log.id}-turn-completed`, kind: "status", title: "Agent turn completed",
      detail: outputTokens === undefined ? undefined : `${outputTokens.toLocaleString()} output tokens`,
      state: "success", createdAt: log.createdAt,
    });
    return;
  }
  if (type === "turn.failed" || type === "error") {
    add({ id: `${log.id}-failed`, kind: "error", title: stringValue(payload.message) || "Agent session failed", state: "error", createdAt: log.createdAt });
    return;
  }
  if (type === "item.started" || type === "item.completed") {
    parseCodexItem(objectValue(payload.item), type === "item.completed", log, add, addText);
    return;
  }
  if (type === "assistant") {
    parseClaudeAssistant(objectValue(payload.message), log, add, addText);
    return;
  }
  if (type === "user") {
    parseClaudeToolResults(objectValue(payload.message), log, add);
    return;
  }
  if (type === "result") {
    const result = stringValue(payload.result);
    if (result) addText(result, log.createdAt, `${log.id}-result`);
    add({
      id: `${log.id}-result-status`, kind: stringValue(payload.subtype) === "success" ? "status" : "error",
      title: stringValue(payload.subtype) === "success" ? "Agent session completed" : "Agent session stopped",
      state: stringValue(payload.subtype) === "success" ? "success" : "error", createdAt: log.createdAt,
    });
  }
}

function parseCodexItem(
  item: JsonObject | undefined,
  completed: boolean,
  log: TaskLog,
  add: (event: SessionEvent, key?: string) => void,
  addText: (text: string, createdAt: string, id: string) => void,
): void {
  if (!item) return;
  const itemType = stringValue(item.type);
  const itemId = stringValue(item.id) || `${log.id}-${itemType}`;
  if (itemType === "reasoning") return;
  if (itemType === "agent_message") {
    if (completed) addText(stringValue(item.text) ?? "", log.createdAt, itemId);
    return;
  }
  if (itemType === "command_execution") {
    const exitCode = numberValue(item.exit_code);
    add({
      id: itemId,
      kind: "command",
      title: redact(stringValue(item.command) || "Command"),
      detail: completed ? clip(redact(stringValue(item.aggregated_output) ?? "").trim()) || undefined : undefined,
      state: completed ? exitCode === 0 ? "success" : "error" : "running",
      createdAt: log.createdAt,
    }, itemId);
    return;
  }
  if (itemType === "file_change") {
    const paths = arrayValue(item.changes).map((change) => stringValue(objectValue(change)?.path)).filter(isString);
    add({
      id: itemId, kind: "file", title: paths.length ? `Changed ${paths.join(", ")}` : "Updated files",
      state: completed ? "success" : "running", createdAt: log.createdAt,
    }, itemId);
    return;
  }
  if (itemType === "mcp_tool_call") {
    add({
      id: itemId, kind: "tool", title: `Tool: ${stringValue(item.tool) || stringValue(item.name) || "MCP call"}`,
      state: completed ? stringValue(item.status) === "failed" ? "error" : "success" : "running", createdAt: log.createdAt,
    }, itemId);
  }
}

function parseClaudeAssistant(
  message: JsonObject | undefined,
  log: TaskLog,
  add: (event: SessionEvent, key?: string) => void,
  addText: (text: string, createdAt: string, id: string) => void,
): void {
  for (const [index, block] of arrayValue(message?.content).entries()) {
    const content = objectValue(block);
    const type = stringValue(content?.type);
    if (type === "thinking") continue;
    if (type === "text") {
      addText(stringValue(content?.text) ?? "", log.createdAt, `${log.id}-text-${index}`);
      continue;
    }
    if (type !== "tool_use" || !content) continue;
    const name = stringValue(content.name) || "Tool";
    const input = objectValue(content.input);
    const command = stringValue(input?.command);
    const path = stringValue(input?.file_path) || stringValue(input?.path);
    const pattern = stringValue(input?.pattern) || stringValue(input?.query);
    add({
      id: stringValue(content.id) || `${log.id}-tool-${index}`,
      kind: command ? "command" : path ? "file" : "tool",
      title: redact(command || (path ? `${name}: ${path}` : pattern ? `${name}: ${pattern}` : name)),
      state: "running",
      createdAt: log.createdAt,
    }, stringValue(content.id) || undefined);
  }
}

function parseClaudeToolResults(
  message: JsonObject | undefined,
  log: TaskLog,
  add: (event: SessionEvent, key?: string) => void,
): void {
  for (const [index, block] of arrayValue(message?.content).entries()) {
    const content = objectValue(block);
    if (stringValue(content?.type) !== "tool_result" || !content) continue;
    const toolId = stringValue(content.tool_use_id);
    const failed = content.is_error === true;
    const detail = contentText(content.content);
    add({
      id: toolId || `${log.id}-result-${index}`,
      kind: failed ? "error" : "tool",
      title: failed ? "Tool failed" : "Tool completed",
      detail: failed ? clip(redact(detail).trim()) || undefined : undefined,
      state: failed ? "error" : "success",
      createdAt: log.createdAt,
    }, toolId || undefined);
  }
}

function contentText(value: unknown): string {
  if (typeof value === "string") return value;
  return arrayValue(value).map((item) => stringValue(objectValue(item)?.text) ?? "").filter(Boolean).join("\n");
}

function objectValue(value: unknown): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as JsonObject : undefined;
}

function arrayValue(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === "number" ? value : undefined;
}

function isString(value: string | undefined): value is string {
  return Boolean(value);
}

function redact(value: string): string {
  return value
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\b(sk-[A-Za-z0-9_-]{12,})\b/g, "[redacted]")
    .replace(/\b(ANTHROPIC_API_KEY|GH_TOKEN|GITLAB_TOKEN|AZURE_DEVOPS_EXT_PAT)=\S+/gi, "$1=[redacted]");
}

function clip(value: string, limit = 12_000): string {
  return value.length > limit ? `${value.slice(0, limit)}\n… output truncated` : value;
}
