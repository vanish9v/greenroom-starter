# Greenroom — Deal-as-Source-of-Truth Demo

**Target length: 7 minutes (within the 5–10 minute window the case asks for).**

This is the click-through script for the Loom walkthrough. Follow the steps; the timing notes are rough but get you to ~7 minutes.

## Before recording

```bash
# Fresh state for the demo
npm run db:reset

# Set your Anthropic key in .env.local (not committed)
cp .env.example .env.local
# then edit .env.local and set ANTHROPIC_API_KEY=sk-ant-...

# Start the dev server
npm run dev
# → http://localhost:3000
```

Open three browser tabs ahead of time so you don't fumble during recording:
- Tab 1: `http://localhost:3000/shows/show_coastal_spell_dispute` (the dispute show)
- Tab 2: `http://localhost:3000/dev/emails` (the email inbox stand-in)
- Tab 3: `data/dispute-thread.md` open in your editor (for the framing read)

---

## Beat sheet (7:00)

### 0:00 – 0:45 · Frame the problem

**What to show:** Open `data/dispute-thread.md`. Scroll to Mariana's final message ("This one cost us $720..."). Read one or two lines aloud.

**What to say:**

> "Real story from the case data. March 14 last year — Coastal Spell played The Crescent. The deal email contained one sentence: *'expenses capped at $2,500, marketing recoup of $900 against gross.'* Two valid readings. WME read it one way, Mariana read it the other. By the time it got sorted: $720 lost, hours of senior labor burned, agent goodwill bruised."
>
> "The root cause: that sentence is ambiguous, and there was no version of the deal *in the system* that both parties had agreed to. The deal was a ghost. That's the problem this slice solves."

### 0:45 – 1:30 · Show the current state

**What to show:** Tab 1 — `/shows/show_coastal_spell_dispute`.

**What to do:**
1. Point at the disputed badge near the top
2. Scroll down to the deal terms card — point at the free-text `dealNotesFreetext` field
3. Click "Settle show" → land on the settle page
4. Point at the lifecycle bar showing "Disputed"

**What to say:**

> "Today this is what Mariana sees. The deal lives in a prose field that nobody can compute against. The settlement tool flags it as disputed but offers no way to *resolve* the dispute — and the math itself isn't even runnable because vs deals aren't supported by the in-app engine. Eighty-two percent of customers default to spreadsheets at this point."

### 1:30 – 2:00 · Frame the slice

**What to show:** Back to the show detail page. Point at the "Set up deal" button next to "Settle show".

**What to say:**

> "We picked one thing: make the deal a structured, AI-parsed, agent-confirmed artifact. The bet is that trust between venues and agencies gets forged at the deal-negotiation stage, not at the 2am settlement table. Disputes are downstream symptoms of upstream ambiguity. Fix the cause."
>
> "Here's the prototype."

### 2:00 – 3:30 · Demo the parser

**What to do:**
1. Click "Set up deal" → navigates to `/shows/show_coastal_spell_dispute/deal/new`
2. **Trick:** for a clean demo, navigate to the URL `/shows/show_coastal_spell_dispute/deal/new?demo=1` instead. The textarea pre-fills with the seeded Coastal Spell email so you don't have to copy-paste live.
3. Point at the paste form. Show the textarea contains the email from Andrea Pelletier
4. Click **"Parse deal email"**
5. Wait 3–6 seconds for the LLM to return

**What to say while waiting:**

> "This calls Claude with a system prompt that explicitly enumerates four ambiguity classes — recoup position, percentage basis, bonus trigger, and cap scope. The model can only return one of those four if something's unclear; the schema is enforced via structured outputs. It can't make up its own categories, and it can't silently guess."

### 3:30 – 4:30 · Resolve the ambiguity

**What to do:**
1. The page is now in review state. Point at the structured fields on the left — vs deal, $5,000 guarantee, 80% of net, $2,500 expense cap, $500 hospitality, $900 marketing recoup, +$1,000 sellout-threshold bonus
2. Point at the amber ambiguity callout at the top: "Marketing recoup position is unclear"
3. **Don't click resolve yet.** Click "Email Daniel for clarification" — show the pre-drafted email that gets generated, with options enumerated for the agent. Cancel out of that.
4. Now click the "Inside the cap" option — point at how the "Marketing recoup" field below updates to "(inside expense cap)" in real time
5. Switch to "Outside the cap — off gross" — point at the update again
6. **Pick one for the demo — try "Outside the cap"** so the math will show the $11,565 (the dispute number)
7. Point at the structured deal preview at the bottom — gradient brand-accent card, all fields populated
8. Point at the original email on the right side for cross-reference
9. Click **"Save & lock in deal"**

**What to say:**

> "Mariana resolves the ambiguity by picking one — and structurally, the AI has FORCED the choice. She can't save the deal until every flagged ambiguity has a resolution. There's no silent guessing."
>
> "If she doesn't know the answer, she clicks 'Email for clarification' — Greenroom drafts a precise email to Daniel laying out the options. Daniel replies, she resolves, then saves. Same outcome, but now in the system, with an audit trail."

### 4:30 – 5:00 · The confirmation round-trip

**What to do:**
1. After save, you're back on `/shows/show_coastal_spell_dispute`. Point at the new "pending agent confirmation" status if visible.
2. Open Tab 2: `/dev/emails`. Most recent email at the top — the confirmation request that just got generated.
3. Click into it. Point at the HTML rendering of the email — clean, professional, deal terms unambiguous.
4. Find the "Confirm this deal" button in the email. **Click it as if you were Daniel.**
5. Land on `/confirm-deal/[token]`. Show the poster-style confirmation page — this is what the agent actually sees.
6. Click **"Confirm this deal"**.
7. Page reloads — "Deal confirmed" banner appears.

**What to say:**

> "Greenroom generated a confirmation email for Daniel. He clicks the link — public route, no Greenroom login needed — and sees the structured deal alongside his original email. Side by side. He confirms in one click. That confirmation flips the deal's status to 'confirmed' and rotates the token so the link can't be reused."

### 5:00 – 6:00 · The math, finally

**What to do:**
1. Navigate to `/shows/show_coastal_spell_dispute/settle`
2. Point at the new green provenance banner: "Computed from structured deal — confirmed by Daniel Hwang on May 18. Same artifact on both sides."
3. Point at the worksheet — line-by-line breakdown showing gross, fees, recoup deducted from gross (outside cap), capped expenses, net, × 80%, final total $11,565
4. Point at the bonus row showing the gross-threshold bonus didn't trigger (gross $19,840 < $25,000)

**What to say:**

> "Now the settle page does what it couldn't before — runs the math against the structured deal. The provenance row at the top says where the numbers came from: confirmed by Daniel on this date. No disputes possible; both parties literally agreed to this exact structure."
>
> "If you go back and pick 'Inside the cap' instead, the math comes out to $12,285 — same number the real dispute settled at. The $720 difference between the two readings is exactly the cost of the original dispute. That's the thing this slice prevents."

### 6:00 – 7:00 · Memo highlights + cuts

**What to do:** Briefly switch to the memo (open as a PDF or in a doc reader). Walk through:
1. The bet (trust is built upstream)
2. What we built (parse + confirm round-trip)
3. What we explicitly cut (walkouts, ratchets, 2am audit UI, real-time prediction)
4. The validation plan (parser accuracy, confirmation rate, dispute reduction)
5. What ships next (TM-on-phone, audit trails of the conversation, agent dashboard)

**What to say:**

> "The bet is upstream prevention. The cuts are deliberate: we're not building audit trails of the 2am conversation, we're not building real-time prediction, we're not building dispute resolution flows — because if the upstream bet pays off, those become much less load-bearing. We can defend that cut in the interview by pointing at this: same artifact, both sides, no ambiguity. Coastal Spell doesn't happen."
>
> "Thanks for watching."

---

## Backup notes

**If the parser fails or hallucinates during recording:**
- Re-run the parse — the prompt is deterministic-ish, second run usually works
- If it's still broken: navigate to `/shows/show_coastal_spell_dispute/deal/new?demo=1` and refresh — the form will pre-fill the email, you can paste a *manually-edited* version to give the parser cleaner input
- Worst case: have a screen recording of the parser working from an earlier dry run, splice it in

**If the dev server is slow or hangs:**
- Open another terminal: `npm run db:reset` then `npm run dev` again
- The Anthropic call sometimes takes 5–8 seconds — wait it out, don't click anything

**If you want a different demo run:**
- Pick "Inside the cap" on the resolve step → math shows $12,285 (no dispute counterfactual)
- Pick "Outside the cap" on the resolve step → math shows $11,565 (what the dispute would have cost the venue)

**The single most important moment to nail:** the parse → ambiguity flag → resolve → math changes in real time. That's the visceral proof the slice works.
