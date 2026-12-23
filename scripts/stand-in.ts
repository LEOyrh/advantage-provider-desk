// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import { createServer } from "node:http";
import type { DocumentKind } from "../src/domain/types";
import { userPrompt } from "../src/extraction/extract";
import { READS, reader } from "../tests/support/reader";

/**
 * Stands in for the AI while `npm run walk` uses the site, so that a walk costs nothing and goes the same way every
 * time. The site calls it over the network, with the same request as the real one. It reads papers only. For anything
 * else it is down.
 */
export async function startStandIn(port: number): Promise<{ env: Record<string, string>; stop: () => void }> {
  const server = createServer(async (request, response) => {
    let sent = "";
    for await (const part of request) sent += part;
    const asked: unknown = JSON.parse(sent || "{}").messages?.[0]?.content;
    const body = typeof asked === "string" ? asked.slice(asked.indexOf("<document>\n") + 11, asked.lastIndexOf("\n</document>")) : "";
    const kind = READS.find((one: DocumentKind) => userPrompt(one, body) === asked);
    response.setHeader("content-type", "application/json");
    if (!kind) {
      response.statusCode = 529;
      return response.end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "This one only reads papers." } }));
    }
    const text = JSON.stringify(await reader().read(kind, body));
    response.end(JSON.stringify({ id: "msg_1", type: "message", role: "assistant", model: "a-stand-in", content: [{ type: "text", text }], stop_reason: "end_turn", stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }));
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return { env: { ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`, ANTHROPIC_API_KEY: "a-stand-in" }, stop: () => server.close() };
}
