/**
 * AI deal parser.
 *
 * Reads an agent's deal email (plain text from Mariana's inbox) and returns
 * a structured deal plus any ambiguities flagged for human resolution.
 *
 * The structured output schema is enforced by Anthropic's structured-outputs
 * feature via `client.messages.parse()` — the model cannot return free-form
 * ambiguities; it must use one of the four enumerated classes.
 *
 * Uses Claude Opus 4.7 with adaptive thinking. The system prompt is cached
 * (`cache_control: ephemeral`) so repeated parses don't re-pay the prefix
 * cost. Note: Opus 4.7's prompt-caching minimum is ~4096 tokens; if our
 * prompt is below that threshold, caching is silently skipped (no error,
 * just `cache_creation_input_tokens: 0`).
 */

import fs from "fs";
import path from "path";
import { z } from "zod";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { anthropic } from "./anthropic";

const PARSER_MODEL = "claude-opus-4-7";
const PROMPT_VERSION = "v1";

export const PARSER_VERSION = `${PARSER_MODEL}-prompt-${PROMPT_VERSION}`;

const PROMPT = fs.readFileSync(
  path.join(process.cwd(), "lib/dealParser.prompt.md"),
  "utf-8",
);

// ---------- Schemas ----------
//
// All objects use `.strict()` so the underlying JSON schema sets
// `additionalProperties: false`, which Anthropic's structured outputs
// require. Optional fields use `.nullable()` rather than `.optional()`
// for the same reason — the model must explicitly return null.

const BonusSchema = z
  .object({
    type: z.enum([
      "gross_threshold",
      "sellout",
      "attendance_threshold",
      "tier_ratchet",
    ]),
    label: z.string(),
    amount: z.number().nullable(),
    threshold: z.number().nullable(),
  })
  .strict();

const AmbiguityOptionSchema = z
  .object({
    id: z.string(),
    label: z.string(),
    description: z.string().nullable(),
  })
  .strict();

export const AmbiguityClassSchema = z.enum([
  "marketing_recoup_position",
  "percentage_basis",
  "bonus_trigger",
  "cap_scope",
]);

const AmbiguitySchema = z
  .object({
    id: z.string(),
    field: AmbiguityClassSchema,
    message: z.string(),
    options: z.array(AmbiguityOptionSchema),
  })
  .strict();

const DealFieldsSchema = z
  .object({
    dealType: z.enum([
      "flat",
      "percentage_of_gross",
      "percentage_of_net",
      "vs",
      "door",
    ]),
    guaranteeAmount: z.number().nullable(),
    percentage: z.number().nullable(),
    percentageBasis: z.enum(["gross", "net"]).nullable(),
    expenseCap: z.number().nullable(),
    hospitalityCap: z.number().nullable(),
    marketingRecoupAmount: z.number().nullable(),
    marketingRecoupInsideCap: z.boolean().nullable(),
    bonuses: z.array(BonusSchema),
  })
  .strict();

const ParsedDealSchema = z
  .object({
    deal: DealFieldsSchema,
    ambiguities: z.array(AmbiguitySchema),
  })
  .strict();

export type ParsedDeal = z.infer<typeof ParsedDealSchema>;
export type ParsedDealFields = z.infer<typeof DealFieldsSchema>;
export type ParsedAmbiguity = z.infer<typeof AmbiguitySchema>;
export type ParsedBonus = z.infer<typeof BonusSchema>;

// ---------- Parser ----------

export async function parseDealEmail(rawEmail: string): Promise<ParsedDeal> {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local — see .env.example.",
    );
  }

  const response = await anthropic.messages.parse({
    model: PARSER_MODEL,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system: [
      {
        type: "text",
        text: PROMPT,
        cache_control: { type: "ephemeral" },
      },
    ],
    messages: [
      {
        role: "user",
        content: rawEmail,
      },
    ],
    output_config: {
      format: zodOutputFormat(ParsedDealSchema),
    },
  });

  const parsed = response.parsed_output;
  if (!parsed) {
    throw new Error(
      "Deal parser returned no structured output. Possible refusal or schema mismatch.",
    );
  }
  return parsed;
}
