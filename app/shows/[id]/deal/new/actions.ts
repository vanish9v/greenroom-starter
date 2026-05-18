"use server";

import { revalidatePath } from "next/cache";
import { randomBytes } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  deals,
  dealEmails,
  outboundEmails,
  shows,
  artists,
  agents,
  venues,
} from "@/db/schema";
import { renderConfirmationEmail } from "@/lib/dealEmail";
import { formatShowDateFull } from "@/lib/format";
import type { ParsedDealFields, ParsedAmbiguity } from "@/lib/dealParser";

function appUrl(): string {
  return process.env.APP_URL ?? "http://localhost:3000";
}

type Resolution = { ambiguityId: string; optionId: string };

/**
 * Save the resolved structured deal.
 *
 *  1. Persist each resolution back into the `deal_emails.ambiguitiesJson`
 *     row (for audit — we want to know what Mariana picked and when).
 *  2. Upsert the `deals` row with the structured fields. If a deal already
 *     exists for the show (Coastal Spell does — from the seed), update it
 *     in place; otherwise create a new one.
 *  3. Mint a confirmation token so M4's email flow can build a public
 *     confirmation link.
 *  4. Set `confirmationStatus = "pending"` — M4 will hook the actual
 *     email send here.
 */
export async function saveDealAction({
  showId,
  dealEmailId,
  deal,
  resolutions,
}: {
  showId: string;
  dealEmailId: string;
  deal: ParsedDealFields;
  resolutions: Resolution[];
}) {
  // 1. Record resolutions back to the deal_emails row
  const dealEmailRow = (
    await db.select().from(dealEmails).where(eq(dealEmails.id, dealEmailId))
  )[0];

  if (dealEmailRow?.ambiguitiesJson) {
    const ambiguities = JSON.parse(
      dealEmailRow.ambiguitiesJson,
    ) as ParsedAmbiguity[];
    const now = new Date().toISOString();
    const updated = ambiguities.map((a) => {
      const r = resolutions.find((res) => res.ambiguityId === a.id);
      if (!r) return a;
      return {
        ...a,
        resolution: {
          optionId: r.optionId,
          resolvedAt: now,
          by: "mariana",
        },
      };
    });
    await db
      .update(dealEmails)
      .set({ ambiguitiesJson: JSON.stringify(updated) })
      .where(eq(dealEmails.id, dealEmailId));
  }

  // 2. Upsert the deal
  const confirmationToken = randomBytes(16).toString("hex");
  const existing = (
    await db.select().from(deals).where(eq(deals.showId, showId))
  )[0];

  const sharedFields = {
    showId,
    dealType: deal.dealType,
    guaranteeAmount: deal.guaranteeAmount,
    percentage: deal.percentage,
    percentageBasis: deal.percentageBasis,
    expenseCap: deal.expenseCap,
    hospitalityCap: deal.hospitalityCap,
    bonusesJson: JSON.stringify(deal.bonuses),
    marketingRecoupAmount: deal.marketingRecoupAmount,
    marketingRecoupInsideCap: deal.marketingRecoupInsideCap,
    parsedFromEmailId: dealEmailId,
    confirmationStatus: "pending" as const,
    confirmedByAgentAt: null,
    confirmationToken,
  };

  const dealId = existing?.id ?? `deal_${showId}`;
  if (existing) {
    await db
      .update(deals)
      .set(sharedFields)
      .where(eq(deals.id, existing.id));
  } else {
    await db.insert(deals).values({
      id: dealId,
      ...sharedFields,
      dealNotesFreetext: null,
      createdAt: new Date(),
    });
  }

  // 3. Generate + "send" the confirmation email to the agent
  const showRow = (
    await db
      .select({
        show: shows,
        artist: artists,
        agent: agents,
        venue: venues,
      })
      .from(shows)
      .leftJoin(artists, eq(shows.artistId, artists.id))
      .leftJoin(agents, eq(artists.agentId, agents.id))
      .leftJoin(venues, eq(shows.venueId, venues.id))
      .where(eq(shows.id, showId))
  )[0];

  if (showRow?.artist && showRow.venue) {
    const confirmationUrl = `${appUrl()}/confirm-deal/${confirmationToken}`;
    const email = renderConfirmationEmail({
      deal,
      artistName: showRow.artist.name,
      showDateFormatted: formatShowDateFull(showRow.show.date),
      venueName: showRow.venue.name,
      bookerName: "Mariana Reyes",
      agentName: showRow.agent?.name ?? null,
      confirmationUrl,
    });
    await db.insert(outboundEmails).values({
      id: `obe_conf_${dealId}_${Date.now()}`,
      dealId,
      toAddress: showRow.agent?.email ?? "agent@unknown.com",
      subject: email.subject,
      bodyHtml: email.html,
      bodyText: email.text,
      sentAt: new Date(),
      emailType: "confirmation_request",
    });
  }

  revalidatePath(`/shows/${showId}`);
  revalidatePath(`/shows/${showId}/settle`);
  revalidatePath(`/dev/emails`);
}

/**
 * Send a clarification request email to the agent for a specific
 * ambiguity. Stored to outbound_emails with emailType=clarification_request.
 *
 * This is the "Email agent for clarification" affordance — used when
 * Mariana doesn't want to guess at an ambiguity and wants an explicit
 * answer from the agent before locking in the structured deal.
 */
export async function requestClarificationAction({
  showId,
  ambiguityId,
  ambiguityField,
  toAddress,
  body,
}: {
  showId: string;
  ambiguityId: string;
  ambiguityField: ParsedAmbiguity["field"];
  toAddress: string;
  body: string;
}) {
  const subject =
    ambiguityField === "marketing_recoup_position"
      ? `Quick clarification: deal email — marketing recoup`
      : ambiguityField === "percentage_basis"
        ? `Quick clarification: deal email — percentage basis`
        : ambiguityField === "bonus_trigger"
          ? `Quick clarification: deal email — bonus trigger`
          : `Quick clarification: deal email`;

  const bodyHtml = `<pre style="font-family: ui-monospace, monospace; font-size: 13px; line-height: 1.55; white-space: pre-wrap; color: #1a1814;">${escapeHtml(body)}</pre>`;

  await db.insert(outboundEmails).values({
    id: `obe_clar_${ambiguityId}_${Date.now()}`,
    dealId: null, // No deal yet — clarifying before save
    toAddress,
    subject,
    bodyHtml,
    bodyText: body,
    sentAt: new Date(),
    emailType: "clarification_request",
  });

  revalidatePath(`/shows/${showId}`);
  revalidatePath(`/dev/emails`);
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
