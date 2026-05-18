/**
 * /dev/emails — Dev inspector for the outbound_emails table.
 *
 * This is the stand-in for a real inbox during the prototype demo. The
 * confirmation flow generates email records here instead of actually
 * sending; the agent's confirm link in the email is what makes it
 * possible to demo the full round-trip locally.
 *
 * Styled minimally — this is a dev tool, not a production surface.
 */

import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { db } from "@/db";
import { outboundEmails } from "@/db/schema";
import { desc } from "drizzle-orm";
import { PlainBadge } from "@/components/ui/badge";

const TYPE_LABELS: Record<string, { label: string; variant: "amber" | "brand" | "sky" }> = {
  confirmation_request: { label: "Confirmation request", variant: "amber" },
  confirmation_receipt: { label: "Confirmation receipt", variant: "brand" },
  clarification_request: { label: "Clarification", variant: "sky" },
};

export default async function DevEmailsPage() {
  const emails = await db
    .select()
    .from(outboundEmails)
    .orderBy(desc(outboundEmails.sentAt));

  return (
    <div className="px-12 py-10 max-w-5xl">
      <Link
        href="/shows"
        className="inline-flex items-center gap-1 text-[12px] text-ink-400 hover:text-ink-900 mb-8 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to product
      </Link>

      <div className="mb-10">
        <div className="eyebrow mb-3">Dev inspector</div>
        <h1
          className="font-display text-[36px] font-medium text-ink-900 leading-[1.05]"
          style={{ letterSpacing: "-0.02em", fontOpticalSizing: "auto" }}
        >
          Outbound emails
        </h1>
        <p className="text-[13px] text-ink-500 mt-3 max-w-2xl leading-relaxed">
          Every email Greenroom &quot;sends&quot; lands here. Stand-in for a
          real outbound queue during the prototype demo. Click an email to
          render its HTML body. Use the confirmation link in any confirmation
          request to play the agent and complete the round-trip.
        </p>
      </div>

      {emails.length === 0 ? (
        <div className="rounded-lg border border-ink-200/60 bg-canvas-soft p-12 text-center">
          <Mail className="h-8 w-8 text-ink-300 mx-auto mb-3" />
          <div className="text-[14px] text-ink-500">No emails yet.</div>
          <p className="text-[12px] text-ink-400 mt-1.5 max-w-md mx-auto leading-relaxed">
            Save a deal at <code className="font-mono text-[11px] bg-white px-1.5 py-0.5 rounded ring-1 ring-ink-200/60">/shows/[id]/deal/new</code> and a confirmation email will appear here.
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {emails.map((e) => {
            const t = TYPE_LABELS[e.emailType] ?? { label: e.emailType, variant: "amber" as const };
            return (
              <Link
                key={e.id}
                href={`/dev/emails/${e.id}`}
                className="block rounded-lg border border-ink-200/60 bg-white hover:bg-canvas-soft transition-colors px-5 py-3.5"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <PlainBadge variant={t.variant}>{t.label}</PlainBadge>
                      <span className="text-[11px] font-mono tabular text-ink-400 truncate">
                        → {e.toAddress}
                      </span>
                    </div>
                    <div className="text-[14px] font-medium text-ink-900 truncate">
                      {e.subject}
                    </div>
                  </div>
                  <div className="text-[11px] text-ink-400 font-mono tabular shrink-0">
                    {new Date(e.sentAt).toLocaleString()}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
