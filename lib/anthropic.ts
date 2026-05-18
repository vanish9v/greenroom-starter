/**
 * Anthropic API client.
 *
 * Reads `ANTHROPIC_API_KEY` from env. Single shared instance — re-imported
 * across server-side modules (API routes, server actions).
 *
 * Used by `lib/dealParser.ts` to parse agent deal emails into structured
 * form via Claude Opus 4.7 with schema-validated structured outputs.
 */

import Anthropic from "@anthropic-ai/sdk";

export const anthropic = new Anthropic();
