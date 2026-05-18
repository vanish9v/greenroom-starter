"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2, FileText, Sparkles } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function DealPasteForm({
  showId,
  prefillEmail,
}: {
  showId: string;
  prefillEmail: string | null;
}) {
  const [rawEmail, setRawEmail] = useState(prefillEmail ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isParsing, startTransition] = useTransition();
  const router = useRouter();

  function handleParse() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await fetch("/api/parse-deal", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ showId, rawEmail }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Failed to parse deal email");
          return;
        }
        router.push(
          `/shows/${showId}/deal/new?dealEmailId=${encodeURIComponent(data.dealEmailId)}`,
        );
      } catch (e) {
        setError(e instanceof Error ? e.message : "Network error");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Paste the agent's deal email</CardTitle>
          <CardDescription>
            We&apos;ll extract the terms with AI and flag anything ambiguous
            before saving. The structured result becomes the source of truth
            for settlement — and gets confirmed back to the agent.
          </CardDescription>
        </div>
        <FileText className="h-4 w-4 text-ink-400 shrink-0" />
      </CardHeader>
      <CardContent className="space-y-4">
        <textarea
          value={rawEmail}
          onChange={(e) => setRawEmail(e.target.value)}
          placeholder="From: agent@wme.com&#10;Subject: Routing for March 15&#10;&#10;Hi Mariana, looking at routing for ... Deal: $5,000 vs 80% of net..."
          className="w-full min-h-[320px] p-4 text-[12.5px] font-mono leading-relaxed bg-canvas-soft border border-ink-200/60 rounded-lg text-ink-900 placeholder:text-ink-400 focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-300 transition-all resize-y"
          disabled={isParsing}
        />

        {error && (
          <div className="rounded-lg border border-rose-200/60 bg-rose-50/40 px-4 py-3 text-[13px] text-rose-800 leading-relaxed">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <div className="text-[11.5px] text-ink-400 flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" />
            Powered by Claude. Parse takes ~3–6 seconds.
          </div>
          <Button
            onClick={handleParse}
            disabled={!rawEmail.trim() || isParsing}
            variant="brand"
            size="lg"
          >
            {isParsing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Parsing…
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Parse deal email
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
