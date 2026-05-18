/**
 * Confirmation email rendering.
 *
 * Takes a structured deal and produces a professional email body in
 * plain-text and HTML forms. The email's job is to make the deal terms
 * unambiguous in prose — including the disambiguated marketing recoup
 * position — and provide a one-click confirmation link for the agent.
 *
 * The HTML uses inline styles only (email clients strip <style> tags).
 * Kept simple — no images, no fancy components — readable in any client.
 */

import type { ParsedDealFields } from "./dealParser";

export type ConfirmationEmailInput = {
  deal: ParsedDealFields;
  artistName: string;
  showDateFormatted: string;
  venueName: string;
  bookerName: string;
  agentName: string | null;
  confirmationUrl: string;
};

export function renderConfirmationEmail(
  input: ConfirmationEmailInput,
): { subject: string; text: string; html: string } {
  const {
    deal,
    artistName,
    showDateFormatted,
    venueName,
    bookerName,
    agentName,
    confirmationUrl,
  } = input;

  const subject = `Deal confirmation — ${artistName} @ ${venueName}, ${showDateFormatted}`;
  const greeting = agentName ? `Hi ${agentName.split(" ")[0]},` : "Hi,";
  const dealLines = buildDealLines(deal);

  const text = `${greeting}

Confirming the deal we put together for ${artistName} @ ${venueName} on ${showDateFormatted}.

Deal terms (structured):

${dealLines.map((l) => `  - ${l}`).join("\n")}

This was generated from the deal email you sent us, parsed into our system, and reviewed line by line on our end. The numbers above are how we'll run settlement — the structured form means there's no ambiguity left to chase down at 2am.

Confirm here: ${confirmationUrl}

If anything looks off, just reply to this email and we'll fix it before locking it in. Once you click confirm, this becomes the source of truth — same artifact on both sides.

Thanks,
${bookerName}
${venueName}`;

  const html = renderHtml({
    greeting,
    artistName,
    showDateFormatted,
    venueName,
    bookerName,
    dealLines,
    confirmationUrl,
  });

  return { subject, text, html };
}

function buildDealLines(deal: ParsedDealFields): string[] {
  const lines: string[] = [];

  switch (deal.dealType) {
    case "flat":
      lines.push(
        `Flat guarantee: ${fmtMoney(deal.guaranteeAmount)}${
          deal.bonuses.length ? " + bonuses (below)" : " — no expense deductions"
        }`,
      );
      break;
    case "vs":
      lines.push(
        `Vs deal: ${fmtMoney(deal.guaranteeAmount)} guarantee vs ${fmtPct(deal.percentage)} of ${
          deal.percentageBasis ?? "(basis TBD)"
        }, whichever is greater`,
      );
      break;
    case "percentage_of_net":
      lines.push(
        `${fmtPct(deal.percentage)} of net (after fees and capped expenses)`,
      );
      break;
    case "percentage_of_gross":
      lines.push(
        `${fmtPct(deal.percentage)} of gross (no expense deductions)`,
      );
      break;
    case "door":
      lines.push("Door deal: artist receives ticket revenue minus capped venue costs");
      break;
  }

  if (deal.expenseCap != null) {
    lines.push(`Expense cap: ${fmtMoney(deal.expenseCap)}`);
  }
  if (deal.hospitalityCap != null) {
    lines.push(`Hospitality cap: ${fmtMoney(deal.hospitalityCap)}`);
  }
  if (deal.marketingRecoupAmount != null) {
    const position =
      deal.marketingRecoupInsideCap === null
        ? "position TBD"
        : deal.marketingRecoupInsideCap
          ? "counted WITHIN the expense cap"
          : "deducted from gross BEFORE percentage applies (separate from expense cap)";
    lines.push(
      `Marketing recoup: ${fmtMoney(deal.marketingRecoupAmount)} (${position})`,
    );
  }

  for (const b of deal.bonuses) {
    lines.push(`Bonus: ${b.label}`);
  }

  return lines;
}

function renderHtml(args: {
  greeting: string;
  artistName: string;
  showDateFormatted: string;
  venueName: string;
  bookerName: string;
  dealLines: string[];
  confirmationUrl: string;
}): string {
  const dealRows = args.dealLines
    .map(
      (l) =>
        `<tr><td style="padding: 4px 0; vertical-align: top;"><span style="color: #B5732B;">▸</span></td><td style="padding: 4px 0 4px 8px; vertical-align: top; color: #1a1814; line-height: 1.55;">${escapeHtml(l)}</td></tr>`,
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="UTF-8">
<title>${escapeHtml(args.artistName)} — Deal Confirmation</title>
</head>
<body style="margin: 0; padding: 24px; background: #FAF7F0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif; color: #1a1814;">
  <table cellpadding="0" cellspacing="0" border="0" style="max-width: 580px; margin: 0 auto; background: #ffffff; border: 1px solid rgba(26,24,20,0.08); border-radius: 12px; overflow: hidden;">
    <tr>
      <td style="padding: 28px 32px 0 32px;">
        <div style="font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 1.2px; color: #B5732B; margin-bottom: 8px;">
          Deal confirmation · ${escapeHtml(args.venueName)}
        </div>
        <h1 style="font-family: Georgia, 'Times New Roman', serif; font-size: 28px; font-weight: 500; color: #1a1814; margin: 0 0 4px 0; letter-spacing: -0.02em;">
          ${escapeHtml(args.artistName)}
        </h1>
        <div style="font-size: 13px; color: #6B7280;">
          ${escapeHtml(args.showDateFormatted)}
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 24px 32px 0 32px;">
        <p style="font-size: 14px; line-height: 1.6; color: #1a1814; margin: 0 0 12px 0;">
          ${escapeHtml(args.greeting)}
        </p>
        <p style="font-size: 14px; line-height: 1.6; color: #1a1814; margin: 0 0 20px 0;">
          Confirming the deal we put together for <strong>${escapeHtml(args.artistName)}</strong> at <strong>${escapeHtml(args.venueName)}</strong> on <strong>${escapeHtml(args.showDateFormatted)}</strong>.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <div style="background: #FAF7F0; border: 1px solid rgba(26,24,20,0.08); border-radius: 8px; padding: 16px 20px;">
          <div style="font-size: 10.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 1.2px; color: #6B7280; margin-bottom: 8px;">
            Deal terms
          </div>
          <table cellpadding="0" cellspacing="0" border="0" style="font-size: 13px;">
            ${dealRows}
          </table>
        </div>
      </td>
    </tr>
    <tr>
      <td style="padding: 24px 32px 0 32px;">
        <p style="font-size: 13.5px; line-height: 1.6; color: #1a1814; margin: 0 0 20px 0;">
          This was generated from the deal email you sent us, parsed into our system, and reviewed line by line on our end. The numbers above are how we'll run settlement — same artifact on both sides, no ambiguity to chase down at 2am.
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding: 0 32px;">
        <table cellpadding="0" cellspacing="0" border="0" style="margin: 0 auto;">
          <tr>
            <td style="border-radius: 8px; background: #B5732B;">
              <a href="${escapeHtml(args.confirmationUrl)}" style="display: inline-block; padding: 12px 24px; font-size: 14px; font-weight: 600; color: #ffffff; text-decoration: none; border-radius: 8px;">
                Confirm this deal
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding: 16px 32px 0 32px;">
        <p style="font-size: 12px; line-height: 1.55; color: #6B7280; text-align: center; margin: 0;">
          Or copy this link: <span style="color: #B5732B;">${escapeHtml(args.confirmationUrl)}</span>
        </p>
      </td>
    </tr>
    <tr>
      <td style="padding: 28px 32px;">
        <p style="font-size: 12.5px; line-height: 1.6; color: #6B7280; margin: 0 0 6px 0;">
          If anything looks off, just reply and we'll fix it before locking in.
        </p>
        <p style="font-size: 13px; line-height: 1.6; color: #1a1814; margin: 0;">
          Thanks,<br>
          <strong>${escapeHtml(args.bookerName)}</strong><br>
          ${escapeHtml(args.venueName)}
        </p>
      </td>
    </tr>
  </table>
  <div style="max-width: 580px; margin: 12px auto 0 auto; text-align: center; font-size: 10.5px; color: #9CA3AF;">
    Sent via Greenroom · the operational backbone for indie venues
  </div>
</body>
</html>`;
}

function fmtMoney(n: number | null): string {
  if (n == null) return "—";
  return `$${n.toLocaleString()}`;
}

function fmtPct(n: number | null): string {
  if (n == null) return "(percentage TBD)";
  return `${(n * 100).toFixed(0)}%`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
