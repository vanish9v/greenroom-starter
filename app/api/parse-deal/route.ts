/**
 * POST /api/parse-deal
 *
 * Takes a raw deal email and a showId, runs it through the AI parser, and
 * persists the result to the `deal_emails` table. Returns the parsed deal
 * + ambiguities so the UI can render the review form.
 *
 * The persisted row is the audit trail — if the user re-parses, we insert
 * a new row rather than overwriting (so we can trace history if needed).
 */

import { NextResponse } from "next/server";
import { db } from "@/db";
import { dealEmails } from "@/db/schema";
import { parseDealEmail, PARSER_VERSION } from "@/lib/dealParser";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Body must be valid JSON" },
      { status: 400 },
    );
  }

  const { showId, rawEmail } =
    (body as { showId?: string; rawEmail?: string }) ?? {};

  if (typeof showId !== "string" || !showId) {
    return NextResponse.json(
      { error: "Missing or invalid `showId`" },
      { status: 400 },
    );
  }
  if (typeof rawEmail !== "string" || !rawEmail.trim()) {
    return NextResponse.json(
      { error: "Missing or empty `rawEmail`" },
      { status: 400 },
    );
  }

  try {
    const parsed = await parseDealEmail(rawEmail);

    const dealEmailId = `dlmail_${showId}_${Date.now()}`;
    await db.insert(dealEmails).values({
      id: dealEmailId,
      showId,
      rawText: rawEmail,
      parsedAt: new Date(),
      parserVersion: PARSER_VERSION,
      parsedDealJson: JSON.stringify(parsed.deal),
      ambiguitiesJson: JSON.stringify(parsed.ambiguities),
    });

    return NextResponse.json({
      dealEmailId,
      deal: parsed.deal,
      ambiguities: parsed.ambiguities,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("[/api/parse-deal]", err);
    return NextResponse.json(
      { error: `Failed to parse deal email: ${message}` },
      { status: 500 },
    );
  }
}
