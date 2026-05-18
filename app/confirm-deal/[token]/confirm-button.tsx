"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { confirmDealAction } from "./actions";

export function ConfirmButton({ token }: { token: string }) {
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleConfirm() {
    setError(null);
    startTransition(async () => {
      try {
        await confirmDealAction({ token });
        setConfirmed(true);
        // Reload after a brief delay so the page re-renders in confirmed state
        setTimeout(() => window.location.reload(), 600);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Confirmation failed");
      }
    });
  }

  if (confirmed) {
    return (
      <div className="inline-flex items-center gap-2 text-brand-700 text-[14px] font-medium">
        <CheckCircle2 className="h-5 w-5" />
        Confirmed!
      </div>
    );
  }

  return (
    <div>
      <Button
        onClick={handleConfirm}
        disabled={isPending}
        variant="brand"
        size="lg"
        className="px-8 py-2.5 text-[14px]"
      >
        {isPending ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Confirming…
          </>
        ) : (
          <>
            <CheckCircle2 className="h-4 w-4" />
            Confirm this deal
          </>
        )}
      </Button>
      {error && (
        <div className="mt-3 text-[12.5px] text-rose-700">{error}</div>
      )}
    </div>
  );
}
