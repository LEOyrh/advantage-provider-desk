// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  // No test may ever ask a real AI, whatever is set on the computer it runs on.
  // The sign-in library sets cookies through Next.js. Loading it here lets a test stand in for Next.js inside it too.
  test: { include: ["tests/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 60_000, env: { ANTHROPIC_API_KEY: "", VERCEL_OIDC_TOKEN: "" }, server: { deps: { inline: ["better-auth"] } } },
});
