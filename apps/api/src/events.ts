import type { FastifyReply } from "fastify";
import type { LiveEvent } from "@devoly/shared";

export class EventBus {
  private readonly clients = new Set<FastifyReply>();

  subscribe(reply: FastifyReply): () => void {
    this.clients.add(reply);
    reply.raw.write(`event: connected\ndata: {}\n\n`);
    return () => this.clients.delete(reply);
  }

  publish(event: LiveEvent): void {
    const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const client of this.clients) client.raw.write(payload);
  }
}
