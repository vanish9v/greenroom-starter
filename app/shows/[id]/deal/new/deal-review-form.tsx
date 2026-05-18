"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Loader2,
  Mail,
  CheckCircle2,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Field,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { DealTypeBadge, PlainBadge } from "@/components/ui/badge";
import { saveDealAction, requestClarificationAction } from "./actions";
import type { ParsedDealFields, ParsedAmbiguity } from "@/lib/dealParser";

const AMBIGUITY_FIELD_LABELS: Record<ParsedAmbiguity["field"], string> = {
  marketing_recoup_position: "Marketing recoup position",
  percentage_basis: "Percentage basis",
  bonus_trigger: "Bonus trigger",
  cap_scope: "Cap scope",
};

type Resolution = { ambiguityId: string; optionId: string };
type ClarificationState = { sent: boolean; previewOpen: boolean; body: string };

export function DealReviewForm({
  showId,
  dealEmailId,
  rawEmail,
  initialDeal,
  initialAmbiguities,
  agentName,
  agentEmail,
}: {
  showId: string;
  dealEmailId: string;
  rawEmail: string;
  initialDeal: ParsedDealFields;
  initialAmbiguities: ParsedAmbiguity[];
  agentName: string | null;
  agentEmail: string | null;
}) {
  const router = useRouter();
  const [deal, setDeal] = useState<ParsedDealFields>(initialDeal);
  const [resolutions, setResolutions] = useState<Resolution[]>([]);
  const [clarifications, setClarifications] = useState<
    Record<string, ClarificationState>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [isSaving, startSaving] = useTransition();

  const unresolved = initialAmbiguities.filter(
    (a) => !resolutions.some((r) => r.ambiguityId === a.id),
  );
  const canSave = unresolved.length === 0;

  function selectOption(amb: ParsedAmbiguity, optionId: string) {
    setResolutions((prev) => [
      ...prev.filter((r) => r.ambiguityId !== amb.id),
      { ambiguityId: amb.id, optionId },
    ]);

    // Apply structural side effects to the deal
    if (amb.field === "marketing_recoup_position") {
      setDeal((d) => ({
        ...d,
        marketingRecoupInsideCap: optionId === "inside_cap",
      }));
    } else if (amb.field === "percentage_basis") {
      setDeal((d) => ({
        ...d,
        percentageBasis: optionId === "of_gross" ? "gross" : "net",
      }));
    }
    // bonus_trigger / cap_scope: resolution is captured for audit but
    // doesn't auto-modify other fields (informational disambiguation).
  }

  function openClarification(amb: ParsedAmbiguity) {
    const draft = draftClarificationBody({
      ambiguity: amb,
      agentName,
      rawEmail,
    });
    setClarifications((prev) => ({
      ...prev,
      [amb.id]: { sent: false, previewOpen: true, body: draft },
    }));
  }

  async function sendClarification(amb: ParsedAmbiguity) {
    const state = clarifications[amb.id];
    if (!state) return;
    try {
      await requestClarificationAction({
        showId,
        ambiguityId: amb.id,
        ambiguityField: amb.field,
        toAddress: agentEmail ?? "agent@unknown.com",
        body: state.body,
      });
      setClarifications((prev) => ({
        ...prev,
        [amb.id]: { ...state, sent: true, previewOpen: false },
      }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Clarification send failed");
    }
  }

  async function handleSave() {
    setError(null);
    startSaving(async () => {
      try {
        await saveDealAction({
          showId,
          dealEmailId,
          deal,
          resolutions,
        });
        router.push(`/shows/${showId}`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Save failed");
      }
    });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-6">
      {/* Left column: ambiguities + structured form + save */}
      <div className="space-y-5 min-w-0">
        {/* Banner */}
        {initialAmbiguities.length > 0 && (
          <div className="rounded-lg border border-amber-200/60 bg-amber-50/40 px-5 py-4 flex gap-3">
            <AlertTriangle className="h-4 w-4 text-amber-700 mt-0.5 shrink-0" />
            <div>
              <div className="text-[13px] font-semibold text-amber-900">
                {initialAmbiguities.length} ambiguit
                {initialAmbiguities.length === 1 ? "y" : "ies"} to resolve
              </div>
              <p className="text-[12px] text-ink-700 mt-1 leading-relaxed">
                The deal email contains language with multiple valid readings.
                Pick the correct interpretation for each — or email the agent
                for clarification. These are the same kinds of ambiguities that
                caused the Coastal Spell dispute in March 2025.
              </p>
            </div>
          </div>
        )}

        {/* Ambiguity cards */}
        {initialAmbiguities.map((amb) => {
          const resolution = resolutions.find((r) => r.ambiguityId === amb.id);
          const clar = clarifications[amb.id];
          return (
            <Card key={amb.id} accent={resolution ? "brand" : "amber"}>
              <CardHeader>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    {resolution ? (
                      <PlainBadge variant="brand">Resolved</PlainBadge>
                    ) : clar?.sent ? (
                      <PlainBadge variant="sky">Clarification requested</PlainBadge>
                    ) : (
                      <PlainBadge variant="amber">Needs decision</PlainBadge>
                    )}
                    <span className="eyebrow text-[9px] text-ink-400">
                      {AMBIGUITY_FIELD_LABELS[amb.field]}
                    </span>
                  </div>
                  <CardTitle className="text-[14px] leading-snug">
                    {amb.message}
                  </CardTitle>
                </div>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {amb.options.map((opt) => {
                  const isSelected = resolution?.optionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      onClick={() => selectOption(amb, opt.id)}
                      className={`w-full text-left rounded-lg border p-3.5 transition-all ${
                        isSelected
                          ? "border-brand-500 bg-brand-50/40 ring-1 ring-brand-200"
                          : "border-ink-200/60 bg-white hover:border-ink-300 hover:bg-ink-50/40"
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <div
                          className={`mt-0.5 w-4 h-4 rounded-full ring-2 shrink-0 ${
                            isSelected
                              ? "bg-brand-700 ring-brand-700"
                              : "bg-white ring-ink-300"
                          } flex items-center justify-center`}
                        >
                          {isSelected && <Check className="h-2.5 w-2.5 text-white" />}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-ink-900">
                            {opt.label}
                          </div>
                          {opt.description && (
                            <div className="text-[12px] text-ink-500 mt-1 leading-relaxed">
                              {opt.description}
                            </div>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}

                {/* Clarification affordance */}
                {!resolution && (
                  <div className="pt-2 border-t border-ink-100/80 mt-3">
                    {clar?.sent ? (
                      <div className="flex items-center gap-2 text-[11.5px] text-sky-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Clarification request sent to{" "}
                        {agentName ?? "the agent"}.
                      </div>
                    ) : clar?.previewOpen ? (
                      <ClarificationPreview
                        body={clar.body}
                        toAddress={agentEmail}
                        onChange={(b) =>
                          setClarifications((prev) => ({
                            ...prev,
                            [amb.id]: { ...clar, body: b },
                          }))
                        }
                        onCancel={() =>
                          setClarifications((prev) => {
                            const next = { ...prev };
                            delete next[amb.id];
                            return next;
                          })
                        }
                        onSend={() => sendClarification(amb)}
                      />
                    ) : (
                      <button
                        onClick={() => openClarification(amb)}
                        className="inline-flex items-center gap-1.5 text-[12px] text-brand-700 hover:text-brand-800 font-medium"
                      >
                        <Mail className="h-3 w-3" />
                        Email {agentName ?? "the agent"} for clarification
                      </button>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}

        {/* Structured deal preview */}
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Deal terms (structured)</CardTitle>
              <CardDescription>
                Extracted from the email. Will be saved as the source-of-truth
                deal once you resolve any open ambiguities.
              </CardDescription>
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
              <Field
                label="Hospitality cap"
                mono
                value={fmtMoney(deal.hospitalityCap)}
              />
            </div>

            {deal.marketingRecoupAmount != null && (
              <div className="rounded-lg ring-1 ring-ink-200/60 bg-canvas-soft p-4">
                <div className="eyebrow text-[10px] text-ink-500 mb-1.5">
                  Marketing recoup
                </div>
                <div className="text-[13px] text-ink-900 font-mono tabular">
                  {fmtMoney(deal.marketingRecoupAmount)}{" "}
                  <span className="text-ink-500 font-sans">
                    {deal.marketingRecoupInsideCap === null
                      ? "(position unresolved)"
                      : deal.marketingRecoupInsideCap
                        ? "(inside expense cap)"
                        : "(off gross — separate from cap)"}
                  </span>
                </div>
              </div>
            )}

            {deal.bonuses.length > 0 && (
              <div className="rounded-lg ring-1 ring-brand-200/40 bg-brand-50/20 p-4">
                <div className="eyebrow text-[10px] text-brand-800 mb-2.5">
                  Bonuses
                </div>
                <ul className="space-y-2">
                  {deal.bonuses.map((b, i) => (
                    <li
                      key={i}
                      className="text-[12.5px] text-ink-800 flex items-start gap-2"
                    >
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

        {error && (
          <div className="rounded-lg border border-rose-200/60 bg-rose-50/40 px-4 py-3 text-[13px] text-rose-800">
            {error}
          </div>
        )}

        {/* Save bar */}
        <div className="sticky bottom-4 z-10">
          <div className="rounded-lg border border-ink-200/80 bg-white shadow-[0_4px_16px_rgba(26,24,20,0.08)] px-5 py-4 flex items-center justify-between gap-4">
            <div className="text-[13px] min-w-0">
              {canSave ? (
                <span className="text-ink-700">
                  Ready to save. A confirmation email will be generated for{" "}
                  <span className="font-medium text-ink-900">
                    {agentName ?? "the agent"}
                  </span>
                  .
                </span>
              ) : (
                <span className="text-amber-700">
                  Resolve {unresolved.length} ambiguit
                  {unresolved.length === 1 ? "y" : "ies"} above to enable save.
                </span>
              )}
            </div>
            <Button
              onClick={handleSave}
              disabled={!canSave || isSaving}
              variant="brand"
              size="lg"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving…
                </>
              ) : (
                "Save & lock in deal"
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Right column: original email */}
      <div className="lg:sticky lg:top-4 lg:self-start">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Original email</CardTitle>
              <CardDescription>
                The agent&apos;s deal message — the source the parser read.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <pre className="text-[11.5px] text-ink-700 leading-relaxed whitespace-pre-wrap font-mono max-h-[600px] overflow-y-auto">
              {rawEmail}
            </pre>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ClarificationPreview({
  body,
  toAddress,
  onChange,
  onSend,
  onCancel,
}: {
  body: string;
  toAddress: string | null;
  onChange: (body: string) => void;
  onSend: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="rounded-lg ring-1 ring-ink-200/60 bg-white p-3 space-y-2.5">
      <div className="text-[10.5px] text-ink-500 uppercase tracking-wider font-semibold">
        To: <span className="font-mono normal-case tracking-normal text-ink-700">{toAddress ?? "—"}</span>
      </div>
      <textarea
        value={body}
        onChange={(e) => onChange(e.target.value)}
        className="w-full min-h-[140px] p-3 text-[12px] font-mono leading-relaxed bg-canvas-soft border border-ink-200/60 rounded-md text-ink-900 focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-300 resize-y"
      />
      <div className="flex items-center justify-end gap-2">
        <Button onClick={onCancel} variant="ghost" size="sm">
          Cancel
        </Button>
        <Button onClick={onSend} variant="brand" size="sm">
          <Mail className="h-3.5 w-3.5" />
          Send
        </Button>
      </div>
    </div>
  );
}

function draftClarificationBody({
  ambiguity,
  agentName,
  rawEmail,
}: {
  ambiguity: ParsedAmbiguity;
  agentName: string | null;
  rawEmail: string;
}): string {
  const greeting = agentName ? `Hi ${agentName.split(" ")[0]},` : "Hi,";
  const opening =
    "Quick clarification on the deal email before I lock it in on our end:";
  const ask = ambiguity.message;
  const optionsList = ambiguity.options
    .map((o, i) => `  ${i + 1}. ${o.label}${o.description ? ` — ${o.description}` : ""}`)
    .join("\n");
  const close =
    "Want to make sure we both have it the same way so settlement is clean. " +
    "Thanks!\n\n— Mariana";

  // Include a one-line quote from the email if it's short enough
  const emailRef =
    rawEmail.length < 600
      ? `\n\nFor reference, the deal email said:\n\n${rawEmail
          .split("\n")
          .map((l) => `> ${l}`)
          .join("\n")}`
      : "";

  return `${greeting}\n\n${opening}\n\n${ask}\n\nWhich of these applies?\n\n${optionsList}${emailRef}\n\n${close}`;
}

function fmtMoney(n: number | null | undefined): string {
  if (n == null) return "—";
  return `$${n.toLocaleString()}`;
}
