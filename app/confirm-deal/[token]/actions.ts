"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  deals,
  outboundEmails,
  shows,
  artists,
  venues,
  agents,
} from "@/db/schema";
import { formatShowDateFull } from "@/lib/format";

/**
 * Confirms a deal via its token.
 *
 *  1. Looks up the deal by token (returns early if not found / already
 *     confirmed).
 *  2. Sets confirmationStatus = "confirmed", confirmedByAgentAt = now().
 *  3. Generates and logs a confirmation receipt email back to the venue
 *     so Mariana sees that the agent signed off.
 *  4. Invalidates the token (sets to null) so the link can't be reused.
 */
export async function confirmDealAction({ token }: { token: string }) {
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

  if (!row) {
    throw new Error("Confirmation link is invalid or expired.");
  }
  if (row.deal.confirmationStatus === "confirmed") {
    // Idempotent — no-op
    return;
  }

  const now = new Date();
  await db
    .update(deals)
    .set({
      confirmationStatus: "confirmed",
      confirmedByAgentAt: now,
      confirmationToken: null, // invalidate
    })
    .where(eq(deals.id, row.deal.id));

  // Generate a receipt email back to the booker
  if (row.artist && row.show && row.venue) {
    const dateText = formatShowDateFull(row.show.date);
    const agentName = row.agent?.name ?? "The agent";
    const bookerEmail = "mariana@thecrescentnashville.com"; // hardcoded per seed
    const subject = `Deal confirmed: ${row.artist.name} @ ${row.venue.name}, ${dateText}`;
    const text = `Hi Mariana,

${agentName} just confirmed the deal for ${row.artist.name} (${dateText}).

This is now locked as the source of truth — settlement will compute against the structured terms you saved. No 2am surprises on the deal itself.

— Greenroom`;
    const bodyHtml = `<div style="font-family: -apple-system, sans-serif; padding: 24px; max-width: 580px; margin: 0 auto;">
  <h2 style="font-family: Georgia, serif; color: #1a1814; font-size: 22px; margin: 0 0 16px 0;">Deal confirmed — ${escapeHtml(row.artist.name)}</h2>
  <p style="font-size: 14px; line-height: 1.6; color: #1a1814;">
    <strong>${escapeHtml(agentName)}</strong> confirmed the deal for <strong>${escapeHtml(row.artist.name)}</strong> on ${escapeHtml(dateText)}.
  </p>
  <p style="font-size: 13px; line-height: 1.6; color: #6B7280; margin-top: 18px;">
    This is now locked as the source of truth — settlement will compute against the structured terms you saved.
  </p>
</div>`;

    await db.insert(outboundEmails).values({
      id: `obe_receipt_${row.deal.id}_${Date.now()}`,
      dealId: row.deal.id,
      toAddress: bookerEmail,
      subject,
      bodyHtml,
      bodyText: text,
      sentAt: now,
      emailType: "confirmation_receipt",
    });
  }

  revalidatePath(`/confirm-deal/${token}`);
  revalidatePath(`/shows/${row.deal.showId}`);
  revalidatePath(`/shows/${row.deal.showId}/settle`);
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
