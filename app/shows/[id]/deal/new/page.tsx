/**
 * /shows/[id]/deal/new
 *
 * The deal-entry route. Has two states, controlled by `?dealEmailId=...`:
 *
 *   1. No dealEmailId        → paste form. User pastes the agent's deal
 *                              email; submission hits /api/parse-deal and
 *                              we redirect here with the new dealEmailId.
 *   2. dealEmailId present   → review form. Renders the parsed structured
 *                              deal + any ambiguities the parser flagged,
 *                              with affordances to resolve and save.
 *
 * The page also accepts a `?demo=1` query flag — when present and a seeded
 * deal_emails row exists for the show, we pre-populate the textarea with
 * that row's rawText. Used for the Coastal Spell Loom demo.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { db } from "@/db";
import { dealEmails as dealEmailsTable } from "@/db/schema";
import { eq, desc } from "drizzle-orm";
import { getShowById } from "@/lib/queries";
import { formatShowDateFull } from "@/lib/format";
import type { ParsedDealFields, ParsedAmbiguity } from "@/lib/dealParser";
import { DealPasteForm } from "./deal-paste-form";
import { DealReviewForm } from "./deal-review-form";

export default async function NewDealPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ dealEmailId?: string; demo?: string }>;
}) {
  const { id: showId } = await params;
  const { dealEmailId, demo } = await searchParams;

  const showData = await getShowById(showId);
  if (!showData) notFound();

  const { show, artist, agent } = showData;

  // If we have a dealEmailId, fetch the parsed result for the review form
  let dealEmail = null as
    | (typeof dealEmailsTable.$inferSelect)
    | null;
  if (dealEmailId) {
    const rows = await db
      .select()
      .from(dealEmailsTable)
      .where(eq(dealEmailsTable.id, dealEmailId));
    dealEmail = rows[0] ?? null;
  }

  // For demo: pre-fill the paste form with the most recent seeded email
  // for this show (if any). Lets the Loom recorder skip the copy-paste step.
  let prefillEmail: string | null = null;
  if (!dealEmail && demo === "1") {
    const rows = await db
      .select()
      .from(dealEmailsTable)
      .where(eq(dealEmailsTable.showId, showId))
      .orderBy(desc(dealEmailsTable.id))
      .limit(1);
    prefillEmail = rows[0]?.rawText ?? null;
  }

  const isReviewing = !!(dealEmail && dealEmail.parsedDealJson);

  return (
    <div className="px-12 py-10 max-w-7xl">
      <Link
        href={`/shows/${showId}`}
        className="inline-flex items-center gap-1 text-[12px] text-ink-400 hover:text-ink-900 mb-8 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to show
      </Link>

      <div className="mb-12">
        <div className="eyebrow mb-3">Deal setup</div>
        <h1
          className="font-display text-[44px] font-medium text-ink-900 leading-[1.05]"
          style={{ letterSpacing: "-0.02em", fontOpticalSizing: "auto" }}
        >
          {isReviewing ? "Review & confirm deal" : "Set up the deal"}
        </h1>
        <div className="text-[13px] text-ink-500 mt-3 flex items-center gap-2">
          <span className="text-ink-700 font-medium">{artist?.name ?? "—"}</span>
          <span className="text-ink-300">·</span>
          <span>{formatShowDateFull(show.date)}</span>
          {agent && (
            <>
              <span className="text-ink-300">·</span>
              <span>Agent: {agent.name}</span>
            </>
          )}
        </div>
      </div>

      {isReviewing && dealEmail ? (
        <DealReviewForm
          showId={showId}
          dealEmailId={dealEmail.id}
          rawEmail={dealEmail.rawText}
          initialDeal={JSON.parse(dealEmail.parsedDealJson!) as ParsedDealFields}
          initialAmbiguities={
            JSON.parse(dealEmail.ambiguitiesJson ?? "[]") as ParsedAmbiguity[]
          }
          agentName={agent?.name ?? null}
          agentEmail={agent?.email ?? null}
        />
      ) : (
        <DealPasteForm showId={showId} prefillEmail={prefillEmail} />
      )}
    </div>
  );
}
