// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { DocumentKind } from "@/domain/types";
import { ReadingsSchema, SYSTEM_PROMPT, userPrompt } from "./extract";
import { PATIENCE_MS } from "./scan";

/** Reads a text document live, with the same prompt as the recorded run over the sample files. */
export interface TextReader {
  model: string;
  /** False if there are no credentials. A person then reads the document. */
  ready(): boolean;
  /** The model's raw answer. It must go through `checkReadings` before it is used. */
  read(kind: DocumentKind, body: string): Promise<unknown>;
}

const MODEL = "claude-haiku-5-5";

export const textReader: TextReader = {
  model: MODEL,
  ready: () => Boolean(process.env.ANTHROPIC_API_KEY),
  async read(kind, body) {
    // Don't retry. That would double the wait, and a person can read the document instead.
    const client = new Anthropic({ maxRetries: 0, timeout: PATIENCE_MS });
    const response = await client.messages.parse({
      model: MODEL,
      max_tokens: 4000,
      system: SYSTEM_PROMPT,
      output_config: { effort: "low", format: zodOutputFormat(ReadingsSchema) },
      messages: [{ role: "user", content: userPrompt(kind, body) }],
    });
    if (response.stop_reason !== "end_turn" || !response.parsed_output) throw new Error(`No usable answer: ${response.stop_reason}`);
    return response.parsed_output;
  },
};
