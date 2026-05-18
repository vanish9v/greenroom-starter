/**
 * Deal calculation logic for the in-app settlement tool.
 *
 * Originally built when most deals were flat guarantees. Extended by the
 * deal-as-source-of-truth slice to handle the two deal shapes that drove
 * 82% of customers to spreadsheets:
 *
 *   1. flat                 — $X guaranteed, optional sellout bonus
 *   2. percentage_of_gross  — X% of gross, no expense deductions
 *   3. vs (standard)        — guarantee vs % of net, whichever greater
 *   4. percentage_of_net    — % of (net minus capped expenses)
 *
 * The vs and percentage_of_net paths handle the marketing-recoup seam from
 * the Coastal Spell dispute: if the deal has a recoup amount but the
 * `marketingRecoupInsideCap` boolean is null, the engine REFUSES to settle
 * (returns supported: false with reason "unresolved ambiguity"). Math
 * can't run on an ambiguous deal — the human must pick the interpretation
 * first via /shows/[id]/deal/new.
 *
 * Still NOT supported (out of scope for v1):
 *   - vs flavors: walkout pots, tier ratchets, vs-gross
 *   - door deals
 *   - tier ratchets (separate from vs-flavor)
 *   - comps that count toward gross
 *
 * For these, the tool returns { supported: false } and the UI shows the
 * "this deal type isn't yet supported" empty state.
 */

import type { Deal, Expense, TicketSale, Bonus } from "@/db/schema";

export type SettlementCalculation =
  | {
      supported: true;
      grossBoxOffice: number;
      netBoxOffice: number;
      totalExpenses: number;
      totalToArtist: number;
      steps: { label: string; value: number; note?: string }[];
      finalFormula: string;
      // Bonuses that were applied. Empty array if no bonuses on the deal,
      // or if no bonuses triggered.
      bonusesApplied: { label: string; amount: number; reason: string }[];
      // Bonuses that exist on the deal but didn't trigger (helpful context).
      bonusesNotTriggered: { label: string; amount: number; reason: string }[];
    }
  | {
      supported: false;
      reason: string;
      dealType: Deal["dealType"];
    };

interface CalcInput {
  deal: Deal;
  ticketSales: TicketSale[];
  expenses: Expense[];
  // Capacity is needed to evaluate sellout bonuses. Optional — if omitted,
  // sellout bonuses are reported as "can't determine".
  venueCapacity?: number;
  ticketsSold?: number;
}

export function parseBonuses(deal: Deal): Bonus[] {
  if (!deal.bonusesJson) return [];
  try {
    const parsed = JSON.parse(deal.bonusesJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function calculateSettlement(input: CalcInput): SettlementCalculation {
  const { deal, ticketSales, expenses, venueCapacity, ticketsSold } = input;

  const grossBoxOffice = ticketSales.reduce((sum, t) => sum + t.gross, 0);
  const totalFees = ticketSales.reduce((sum, t) => sum + t.fees, 0);
  const netBoxOffice = grossBoxOffice - totalFees;
  const totalExpenses = expenses
    .filter((e) => !e.absorbedByVenue)
    .reduce((sum, e) => sum + e.amount, 0);

  const tickets =
    ticketsSold ?? ticketSales.reduce((sum, t) => sum + (t.qty ?? 0), 0);

  // ---------- flat guarantee ----------
  if (deal.dealType === "flat") {
    if (deal.guaranteeAmount == null) {
      return {
        supported: false,
        reason: "Flat deal is missing a guarantee amount.",
        dealType: deal.dealType,
      };
    }
    const bonusResult = applyBonuses(parseBonuses(deal), {
      gross: grossBoxOffice,
      tickets,
      capacity: venueCapacity,
    });

    return {
      supported: true,
      grossBoxOffice,
      netBoxOffice,
      totalExpenses,
      totalToArtist: deal.guaranteeAmount + bonusResult.totalApplied,
      steps: [
        {
          label: "Flat guarantee",
          value: deal.guaranteeAmount,
          note: "No expense deductions. The guarantee is the floor.",
        },
        ...bonusResult.applied.map((b) => ({
          label: b.label,
          value: b.amount,
          note: b.reason,
        })),
      ],
      finalFormula: bonusResult.applied.length
        ? `flat ${deal.guaranteeAmount} + bonuses ${bonusResult.totalApplied} = ${(deal.guaranteeAmount + bonusResult.totalApplied).toFixed(2)}`
        : `flat guarantee = ${deal.guaranteeAmount}`,
      bonusesApplied: bonusResult.applied,
      bonusesNotTriggered: bonusResult.notTriggered,
    };
  }

  // ---------- percentage of gross ----------
  if (deal.dealType === "percentage_of_gross") {
    if (deal.percentage == null) {
      return {
        supported: false,
        reason: "Percentage-of-gross deal is missing a percentage.",
        dealType: deal.dealType,
      };
    }
    const payout = grossBoxOffice * deal.percentage;
    const bonusResult = applyBonuses(parseBonuses(deal), {
      gross: grossBoxOffice,
      tickets,
      capacity: venueCapacity,
    });

    return {
      supported: true,
      grossBoxOffice,
      netBoxOffice,
      totalExpenses,
      totalToArtist: payout + bonusResult.totalApplied,
      steps: [
        { label: "Gross box office", value: grossBoxOffice },
        {
          label: `× ${(deal.percentage * 100).toFixed(0)}%`,
          value: payout,
          note: "Percentage of gross — no expense deductions.",
        },
        ...bonusResult.applied.map((b) => ({
          label: b.label,
          value: b.amount,
          note: b.reason,
        })),
      ],
      finalFormula: bonusResult.applied.length
        ? `gross × ${deal.percentage} + bonuses = ${(payout + bonusResult.totalApplied).toFixed(2)}`
        : `gross × ${deal.percentage} = ${payout.toFixed(2)}`,
      bonusesApplied: bonusResult.applied,
      bonusesNotTriggered: bonusResult.notTriggered,
    };
  }

  // ---------- vs (standard flavor) ----------
  if (deal.dealType === "vs") {
    if (deal.guaranteeAmount == null) {
      return {
        supported: false,
        reason: "Vs deal is missing a guarantee amount.",
        dealType: deal.dealType,
      };
    }
    if (deal.percentage == null) {
      return {
        supported: false,
        reason: "Vs deal is missing a percentage.",
        dealType: deal.dealType,
      };
    }

    // Ambiguity gate: if a recoup amount exists but its position in the
    // math hasn't been resolved, we refuse to settle. The whole point of
    // the slice is that the engine never silently picks an interpretation.
    if (
      deal.marketingRecoupAmount != null &&
      deal.marketingRecoupInsideCap == null
    ) {
      return {
        supported: false,
        reason:
          "Marketing recoup position is unresolved. Open the deal entry " +
          "and pick whether the recoup sits inside or outside the expense cap.",
        dealType: deal.dealType,
      };
    }

    const recoup = deal.marketingRecoupAmount ?? 0;
    const recoupInsideCap = !!deal.marketingRecoupInsideCap;

    // Two ways to apply the recoup:
    //   - inside cap: it counts toward the deductible expense pool
    //   - outside cap: it comes off gross before percentage applies
    let grossAfterRecoup = grossBoxOffice;
    let expensePool = totalExpenses;
    if (recoup > 0) {
      if (recoupInsideCap) expensePool += recoup;
      else grossAfterRecoup = grossBoxOffice - recoup;
    }

    const netAfterRecoup = grossAfterRecoup - totalFees;
    const cappedExpenses = Math.min(expensePool, deal.expenseCap ?? Infinity);
    const netAfterExpenses = Math.max(0, netAfterRecoup - cappedExpenses);
    const pctPayout = netAfterExpenses * deal.percentage;
    const baseTotal = Math.max(deal.guaranteeAmount, pctPayout);
    const overridesGuarantee = pctPayout > deal.guaranteeAmount;

    // Bonuses only paid when the artist hit the percentage (i.e. the
    // percentage payout was the binding side of the max). Matches the
    // seed's computeSettlement.
    const bonusResult = applyBonuses(parseBonuses(deal), {
      gross: grossBoxOffice,
      tickets,
      capacity: venueCapacity,
    });
    const bonusesApplied = overridesGuarantee ? bonusResult.applied : [];
    const bonusesNotTriggered = overridesGuarantee
      ? bonusResult.notTriggered
      : bonusResult.applied
          .map((b) => ({
            ...b,
            reason:
              "Percentage didn't beat guarantee — vs-deal bonuses don't trigger when the guarantee floor is binding",
          }))
          .concat(bonusResult.notTriggered);
    const bonusTotal = bonusesApplied.reduce((s, b) => s + b.amount, 0);
    const totalToArtist = baseTotal + bonusTotal;

    const steps: { label: string; value: number; note?: string }[] = [
      { label: "Gross box office", value: grossBoxOffice },
    ];
    if (recoup > 0 && !recoupInsideCap) {
      steps.push({
        label: "− Marketing recoup",
        value: recoup,
        note: "Outside the expense cap — deducted from gross before percentage applies",
      });
    }
    steps.push({
      label: "− Fees",
      value: totalFees,
      note: "Credit card + ticketing platform",
    });
    steps.push({
      label:
        deal.expenseCap != null
          ? `− Expenses (capped at ${deal.expenseCap.toLocaleString()})`
          : "− Expenses",
      value: cappedExpenses,
      note:
        recoup > 0 && recoupInsideCap
          ? `Includes ${recoup.toLocaleString()} marketing recoup inside the cap`
          : undefined,
    });
    steps.push({
      label: "Net after expenses",
      value: netAfterExpenses,
    });
    steps.push({
      label: `× ${(deal.percentage * 100).toFixed(0)}%`,
      value: pctPayout,
      note: overridesGuarantee
        ? "Percentage of net exceeds guarantee — artist gets the percentage"
        : "Percentage of net falls below guarantee — guarantee floor is binding",
    });
    if (!overridesGuarantee) {
      steps.push({
        label: "Guarantee floor (binding)",
        value: deal.guaranteeAmount,
        note: `vs deal: max(${deal.guaranteeAmount.toLocaleString()}, ${pctPayout.toFixed(0)}) = guarantee`,
      });
    }
    for (const b of bonusesApplied) {
      steps.push({ label: b.label, value: b.amount, note: b.reason });
    }

    return {
      supported: true,
      grossBoxOffice,
      netBoxOffice,
      totalExpenses,
      totalToArtist,
      steps,
      finalFormula: overridesGuarantee
        ? `(gross${recoup > 0 && !recoupInsideCap ? " − recoup" : ""} − fees − capped expenses) × ${deal.percentage} = ${pctPayout.toFixed(2)} (beat $${deal.guaranteeAmount.toLocaleString()} guarantee)`
        : `max(guarantee $${deal.guaranteeAmount.toLocaleString()}, ${(deal.percentage * 100).toFixed(0)}% net = $${pctPayout.toFixed(2)}) = $${deal.guaranteeAmount.toLocaleString()}`,
      bonusesApplied,
      bonusesNotTriggered,
    };
  }

  // ---------- percentage of net ----------
  if (deal.dealType === "percentage_of_net") {
    if (deal.percentage == null) {
      return {
        supported: false,
        reason: "Percentage-of-net deal is missing a percentage.",
        dealType: deal.dealType,
      };
    }
    if (
      deal.marketingRecoupAmount != null &&
      deal.marketingRecoupInsideCap == null
    ) {
      return {
        supported: false,
        reason:
          "Marketing recoup position is unresolved. Open the deal entry " +
          "and pick whether the recoup sits inside or outside the expense cap.",
        dealType: deal.dealType,
      };
    }

    const recoup = deal.marketingRecoupAmount ?? 0;
    const recoupInsideCap = !!deal.marketingRecoupInsideCap;

    let grossAfterRecoup = grossBoxOffice;
    let expensePool = totalExpenses;
    if (recoup > 0) {
      if (recoupInsideCap) expensePool += recoup;
      else grossAfterRecoup = grossBoxOffice - recoup;
    }

    const netAfterRecoup = grossAfterRecoup - totalFees;
    const cappedExpenses = Math.min(expensePool, deal.expenseCap ?? Infinity);
    const netAfterExpenses = Math.max(0, netAfterRecoup - cappedExpenses);
    const pctPayout = netAfterExpenses * deal.percentage;

    const bonusResult = applyBonuses(parseBonuses(deal), {
      gross: grossBoxOffice,
      tickets,
      capacity: venueCapacity,
    });
    const totalToArtist = pctPayout + bonusResult.totalApplied;

    const steps: { label: string; value: number; note?: string }[] = [
      { label: "Gross box office", value: grossBoxOffice },
    ];
    if (recoup > 0 && !recoupInsideCap) {
      steps.push({
        label: "− Marketing recoup",
        value: recoup,
        note: "Outside the expense cap — deducted from gross before percentage applies",
      });
    }
    steps.push({ label: "− Fees", value: totalFees });
    steps.push({
      label:
        deal.expenseCap != null
          ? `− Expenses (capped at ${deal.expenseCap.toLocaleString()})`
          : "− Expenses",
      value: cappedExpenses,
      note:
        recoup > 0 && recoupInsideCap
          ? `Includes ${recoup.toLocaleString()} marketing recoup inside the cap`
          : undefined,
    });
    steps.push({ label: "Net after expenses", value: netAfterExpenses });
    steps.push({
      label: `× ${(deal.percentage * 100).toFixed(0)}%`,
      value: pctPayout,
      note: "Percentage of net — no guarantee floor",
    });
    for (const b of bonusResult.applied) {
      steps.push({ label: b.label, value: b.amount, note: b.reason });
    }

    return {
      supported: true,
      grossBoxOffice,
      netBoxOffice,
      totalExpenses,
      totalToArtist,
      steps,
      finalFormula: `(gross${recoup > 0 && !recoupInsideCap ? " − recoup" : ""} − fees − capped expenses) × ${deal.percentage} = ${pctPayout.toFixed(2)}`,
      bonusesApplied: bonusResult.applied,
      bonusesNotTriggered: bonusResult.notTriggered,
    };
  }

  // ---------- everything else: not supported ----------
  const friendlyName: Record<Deal["dealType"], string> = {
    flat: "Flat guarantee",
    percentage_of_gross: "Percentage of gross",
    percentage_of_net: "Percentage of net",
    vs: "Vs deal (guarantee vs %)",
    door: "Door deal",
  };

  return {
    supported: false,
    dealType: deal.dealType,
    reason:
      `${friendlyName[deal.dealType]} deals aren't supported in the in-app tool yet. ` +
      `Power users at venues like The Crescent default to spreadsheets for these. ` +
      `Walkout pots, tier ratchets, and vs-gross flavors are out of scope for v1.`,
  };
}

/** Evaluate a list of bonuses against the show's actual numbers. */
function applyBonuses(
  bonuses: Bonus[],
  ctx: { gross: number; tickets: number; capacity?: number },
) {
  const applied: { label: string; amount: number; reason: string }[] = [];
  const notTriggered: { label: string; amount: number; reason: string }[] = [];

  for (const b of bonuses) {
    if (b.type === "gross_threshold") {
      if (ctx.gross >= b.threshold) {
        applied.push({
          label: b.label,
          amount: b.amount,
          reason: `Gross ${ctx.gross.toLocaleString()} ≥ ${b.threshold.toLocaleString()}`,
        });
      } else {
        notTriggered.push({
          label: b.label,
          amount: b.amount,
          reason: `Gross ${ctx.gross.toLocaleString()} < ${b.threshold.toLocaleString()}`,
        });
      }
    } else if (b.type === "sellout") {
      if (ctx.capacity != null && ctx.tickets >= ctx.capacity * 0.95) {
        applied.push({
          label: b.label,
          amount: b.amount,
          reason: `${ctx.tickets} of ${ctx.capacity} sold`,
        });
      } else {
        notTriggered.push({
          label: b.label,
          amount: b.amount,
          reason:
            ctx.capacity != null
              ? `${ctx.tickets} of ${ctx.capacity} sold (sellout = ≥95%)`
              : `Capacity unknown — can't evaluate`,
        });
      }
    } else if (b.type === "attendance_threshold") {
      if (ctx.tickets >= b.threshold) {
        applied.push({
          label: b.label,
          amount: b.amount,
          reason: `${ctx.tickets} ≥ ${b.threshold}`,
        });
      } else {
        notTriggered.push({
          label: b.label,
          amount: b.amount,
          reason: `${ctx.tickets} < ${b.threshold}`,
        });
      }
    } else if (b.type === "tier_ratchet") {
      // Tier ratchets fundamentally change the percentage structure. The
      // current engine only supports flat % of gross — we can't apply a
      // ratcheting structure on top of it without knowing which deal type
      // it's modifying. Report as not-applicable.
      notTriggered.push({
        label: b.label,
        amount: 0,
        reason: "Tier ratchets need vs-deal or % of net support — not yet handled",
      });
    }
  }

  return {
    applied,
    notTriggered,
    totalApplied: applied.reduce((s, b) => s + b.amount, 0),
  };
}
