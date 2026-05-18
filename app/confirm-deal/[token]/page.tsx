/**
 * /confirm-deal/[token] — Public agent-facing confirmation page.
 *
 * This is what the agent sees when they click the confirmation link in
 * the confirmation email. NO authentication required — the token in the
 * URL is the auth.
 *
 * Renders the structured deal alongside the original email so the agent
 * can visually verify the parse before clicking confirm. Once confirmed,
 * the token rotates so the link can't be reused.
 */

import { db } from "@/db";
import { deals, dealEmails, shows, artists, venues, agents } from "@/db/schema";
import { eq } from "drizzle-orm";
import { formatShowDateFull } from "@/lib/format";
import { Logomark } from "@/components/brand/logo";
import { DealTypeBadge, PlainBadge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, Field } from "@/components/ui/card";
import { CheckCircle2, AlertCircle } from "lucide-react";
import type { ParsedBonus } from "@/lib/dealParser";
import { ConfirmButton } from "./confirm-button";

export default async function ConfirmDealPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const row = (
    await db
      .select({
        deal: deals,
        show: shows,
        artist: artists,
        venue: venues,
        agent: agents,
      })
      .from(deals)
      .leftJoin(shows, eq(deals.showId, shows.id))
      .leftJoin(artists, eq(shows.artistId, artists.id))
      .leftJoin(venues, eq(shows.venueId, venues.id))
      .leftJoin(agents, eq(artists.agentId, agents.id))
      .where(eq(deals.confirmationToken, token))
  )[0];

  if (!row || !row.show || !row.artist || !row.venue) {
    return <NotFoundState />;
  }

  const { deal, show, artist, venue, agent } = row;
  const isConfirmed = deal.confirmationStatus === "confirmed";

  // Fetch original email for side-by-side
  let rawEmail: string | null = null;
  if (deal.parsedFromEmailId) {
    const rows = await db
      .select()
      .from(dealEmails)
      .where(eq(dealEmails.id, deal.parsedFromEmailId));
    rawEmail = rows[0]?.rawText ?? null;
  }

  const bonuses: ParsedBonus[] = deal.bonusesJson
    ? JSON.parse(deal.bonusesJson)
    : [];

  return (
    <div className="min-h-screen bg-gradient-to-b from-brand-50/30 via-canvas to-canvas">
      {/* Hero */}
      <div className="max-w-5xl mx-auto px-8 pt-16 pb-12">
        <div className="flex items-center gap-3 mb-12">
          <Logomark size={32} />
          <div>
            <div className="font-display text-[16px] font-medium text-ink-900 leading-none" style={{ letterSpacing: "-0.02em" }}>
              Greenroom
            </div>
            <div className="text-[10px] text-ink-400 mt-1 leading-none uppercase tracking-[0.1em]">
              {venue.name}
            </div>
          </div>
        </div>

        <div className="mb-2">
          <div className="eyebrow mb-3">Deal confirmation</div>
          <h1
            className="font-display text-[52px] font-medium text-ink-900 leading-[1.02]"
            style={{ letterSpacing: "-0.025em", fontOpticalSizing: "auto" }}
          >
            {artist.name}
          </h1>
          <div className="text-[14px] text-ink-500 mt-3">
            {formatShowDateFull(show.date)} · {venue.name}, {venue.city}
          </div>
        </div>
      </div>

      {/* Status banner */}
      {isConfirmed ? (
        <div className="max-w-5xl mx-auto px-8 mb-8">
          <div className="rounded-lg border border-brand-300/60 bg-brand-50/40 p-5 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-brand-700 mt-0.5 shrink-0" />
            <div>
              <div className="text-[14px] font-semibold text-brand-900 mb-0.5">
                Deal confirmed
              </div>
              <p className="text-[12.5px] text-ink-700 leading-relaxed">
                You confirmed this deal on{" "}
                {deal.confirmedByAgentAt
                  ? new Date(deal.confirmedByAgentAt).toLocaleDateString("en-US", {
                      year: "numeric",
                      month: "long",
                      day: "numeric",
                    })
                  : "—"}
                . This is now the source-of-truth deal for settlement.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="max-w-5xl mx-auto px-8 mb-8">
          <div className="rounded-lg border border-amber-200/60 bg-amber-50/40 p-5 flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-amber-700 mt-0.5 shrink-0" />
            <div>
              <div className="text-[14px] font-semibold text-amber-900 mb-0.5">
                Review and confirm
              </div>
              <p className="text-[12.5px] text-ink-700 leading-relaxed">
                {venue.name} parsed your deal email into the structured form
                below. Once you confirm, this becomes the source of truth for
                settlement — same artifact on both sides, no ambiguity to
                chase down at 2am. If anything looks off, reply to{" "}
                <span className="font-medium text-ink-900">{agent?.name ?? "the booker"}</span>{" "}
                instead of confirming.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Deal terms + original email */}
      <div className="max-w-5xl mx-auto px-8 grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 mb-12">
        <Card accent="brand">
          <CardHeader>
            <div>
              <CardTitle>Deal terms</CardTitle>
              <CardDescription>How {venue.name} will settle this show.</CardDescription>
            </div>
            <DealTypeBadge type={deal.dealType} />
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Field label="Guarantee" mono value={fmtMoney(deal.guaranteeAmount)} />
              <Field
                label="Percentage"
                mono
                value={
                  deal.percentage != null
                    ? `${(deal.percentage * 100).toFixed(0)}% ${deal.percentageBasis ? `of ${deal.percentageBasis}` : ""}`
                    : "—"
                }
              />
              <Field label="Expense cap" mono value={fmtMoney(deal.expenseCap)} />
              <Field label="Hospitality cap" mono value={fmtMoney(deal.hospitalityCap)} />
            </div>

            {deal.marketingRecoupAmount != null && (
              <div className="rounded-lg ring-1 ring-amber-200/50 bg-amber-50/40 p-4">
                <div className="eyebrow text-[10px] text-amber-800 mb-1.5">
                  Marketing recoup
                </div>
                <div className="text-[14px] text-ink-900 font-mono tabular">
                  {fmtMoney(deal.marketingRecoupAmount)}
                </div>
                <div className="text-[12px] text-ink-700 mt-1.5 leading-relaxed font-sans">
                  {deal.marketingRecoupInsideCap === null
                    ? "(position not yet resolved)"
                    : deal.marketingRecoupInsideCap
                      ? "Counted within the expense cap above."
                      : "Deducted from gross before percentage applies — separate from the expense cap."}
                </div>
              </div>
            )}

            {bonuses.length > 0 && (
              <div className="rounded-lg ring-1 ring-brand-200/40 bg-brand-50/20 p-4">
                <div className="eyebrow text-[10px] text-brand-800 mb-2.5">Bonuses</div>
                <ul className="space-y-2">
                  {bonuses.map((b, i) => (
                    <li key={i} className="text-[12.5px] text-ink-800 flex items-start gap-2">
                      <span className="inline-flex items-center px-1.5 py-px rounded text-[9px] font-mono uppercase tracking-wider bg-white ring-1 ring-brand-200/50 text-brand-800 shrink-0 mt-0.5">
                        {b.type.replace(/_/g, " ")}
                      </span>
                      <span className="leading-relaxed">{b.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>

        {rawEmail && (
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Original email</CardTitle>
                <CardDescription>What you sent — for cross-reference.</CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              <pre className="text-[11px] text-ink-700 leading-relaxed whitespace-pre-wrap font-mono max-h-[420px] overflow-y-auto">
                {rawEmail}
              </pre>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Confirm CTA */}
      {!isConfirmed && (
        <div className="max-w-5xl mx-auto px-8 pb-16">
          <Card>
            <CardContent className="py-8">
              <div className="text-center max-w-md mx-auto">
                <h2
                  className="font-display text-[24px] font-medium text-ink-900 mb-2"
                  style={{ letterSpacing: "-0.02em" }}
                >
                  Lock this in?
                </h2>
                <p className="text-[13px] text-ink-600 leading-relaxed mb-6">
                  By confirming, you&apos;re agreeing that the structured terms
                  above match the deal — the same artifact will drive
                  settlement. No surprises at 2am.
                </p>
                <ConfirmButton token={token} />
                <p className="text-[11.5px] text-ink-400 mt-4">
                  Or reply to the original email if something looks wrong.
                </p>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Footer */}
      <div className="max-w-5xl mx-auto px-8 pb-12 text-center">
        <p className="text-[11px] text-ink-400">
          Sent via Greenroom — operational backbone for indie venues.
        </p>
      </div>
    </div>
  );
}

function NotFoundState() {
  return (
    <div className="min-h-screen flex items-center justify-center px-8">
      <div className="text-center max-w-md">
        <Logomark size={40} className="mx-auto mb-6" />
        <h1
          className="font-display text-[32px] font-medium text-ink-900 mb-3"
          style={{ letterSpacing: "-0.02em" }}
        >
          This link isn&apos;t valid
        </h1>
        <p className="text-[13.5px] text-ink-600 leading-relaxed">
          The confirmation link either expired, was already used, or never
          existed. Check your inbox for a fresh confirmation email — or reach
          out to the venue&apos;s booker directly.
        </p>
      </div>
    </div>
  );
}

function fmtMoney(n: number | null | undefined): string {
  if (n == null) return "—";
  return `$${n.toLocaleString()}`;
}
