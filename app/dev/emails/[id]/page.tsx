/**
 * /dev/emails/[id] — Render a single outbound email's HTML body.
 *
 * The HTML is rendered inside an iframe sandbox so the email's inline
 * styles don't bleed into the surrounding Greenroom UI.
 */

import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Copy } from "lucide-react";
import { db } from "@/db";
import { outboundEmails } from "@/db/schema";
import { eq } from "drizzle-orm";
import { PlainBadge } from "@/components/ui/badge";

const TYPE_LABELS: Record<string, { label: string; variant: "amber" | "brand" | "sky" }> = {
  confirmation_request: { label: "Confirmation request", variant: "amber" },
  confirmation_receipt: { label: "Confirmation receipt", variant: "brand" },
  clarification_request: { label: "Clarification", variant: "sky" },
};

export default async function DevEmailDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const rows = await db
    .select()
    .from(outboundEmails)
    .where(eq(outboundEmails.id, id));
  const email = rows[0];
  if (!email) notFound();

  const t = TYPE_LABELS[email.emailType] ?? { label: email.emailType, variant: "amber" as const };

  return (
    <div className="px-12 py-10 max-w-4xl">
      <Link
        href="/dev/emails"
        className="inline-flex items-center gap-1 text-[12px] text-ink-400 hover:text-ink-900 mb-8 transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to inbox
      </Link>

      {/* Email metadata */}
      <div className="rounded-lg border border-ink-200/60 bg-canvas-soft p-5 mb-6">
        <div className="flex items-center gap-2 mb-3">
          <PlainBadge variant={t.variant}>{t.label}</PlainBadge>
          <span className="text-[11px] font-mono tabular text-ink-400">
            {new Date(email.sentAt).toLocaleString()}
          </span>
        </div>
        <div className="space-y-1.5 text-[13px]">
          <div className="flex gap-3">
            <span className="text-ink-400 w-12">To:</span>
            <span className="text-ink-900 font-mono">{email.toAddress}</span>
          </div>
          <div className="flex gap-3">
            <span className="text-ink-400 w-12">Subject:</span>
            <span className="text-ink-900 font-medium">{email.subject}</span>
          </div>
        </div>
      </div>

      {/* HTML rendering */}
      <div className="rounded-lg border border-ink-200/60 overflow-hidden bg-white mb-6">
        <div className="border-b border-ink-200/60 px-4 py-2.5 bg-canvas-soft flex items-center justify-between">
          <div className="eyebrow text-[10px] text-ink-500">HTML preview</div>
        </div>
        <iframe
          srcDoc={email.bodyHtml}
          title="Email body"
          className="w-full min-h-[700px] bg-white"
          sandbox="allow-same-origin"
        />
      </div>

      {/* Plain text fallback */}
      <details className="rounded-lg border border-ink-200/60 bg-white overflow-hidden">
        <summary className="px-4 py-2.5 cursor-pointer bg-canvas-soft hover:bg-ink-50 transition-colors text-[12px] text-ink-700 font-medium flex items-center gap-2">
          <Copy className="h-3 w-3" />
          Plain text version
        </summary>
        <pre className="p-5 text-[12px] font-mono leading-relaxed whitespace-pre-wrap text-ink-700">
          {email.bodyText}
        </pre>
      </details>
    </div>
  );
}
