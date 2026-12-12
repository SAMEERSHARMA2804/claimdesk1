# Product note: ClaimDesk (one page)

**Name:** Sameer
**Date:** 12 Dec 2026

---

## 1. Who I'm building for

**The customer: a policyholder standing next to a dented car.**
They have just had a small accident — the worst day of their month, on their phone, possibly shaken. They don't know what IDV, depreciation or NCB mean and shouldn't have to. The moment they're in: *"Is this covered, what do I need to give you, and when do I get paid?"* They want to finish filing in minutes and then not chase anyone for updates. (Grounded in the supplied world: e.g. Neha, MP-1006, a 2019 Baleno in Bengaluru who reversed into a pole.)

**The ops person: a claims officer on claim #200 of the day.**
Hundreds of claims arrive daily and most are simple. Their moment: they don't want to hand-investigate every rear-bumper claim — they want the routine ones already triaged with the reasoning shown, and to spend their attention only on the claims that genuinely need a human (theft, total loss, high value, late intimation, duplicates). They also need to see *why* the engine decided something, because they own the decision, not the software.

## 2. My bet

**A customer who has just had an accident should not have to navigate a complicated claim form, and a claims officer should not have to manually investigate every straightforward claim.**

So ClaimDesk inverts the form: the customer gives only what a human must supply — which policy (number + registration), what happened, when, where the car is, photos — and the engine computes everything a machine can compute *at the moment of filing*: which documents this claim type needs, the payout with depreciation/zero-dep/deductible/IDV, the risk flags, and the route (R1–R8). The customer gets a verdict in plain language in seconds, not a "we'll get back to you".

Where you'll see it in the app:

- **Instant plain-language outcome.** "Approved for ₹6,750, cashless at Silk Board Motors" — or "one thing missing: the repair estimate" — or the NCB honesty moment: *"This windshield claim pays ₹3,300 but would cost you ₹3,825 in lost no-claim bonus. Your call."* (That's the playbook's R6 turned into a customer decision, not fine print.)
- **Photos-first filing.** Uploading damage photos *is* the PHOTOS document, so the most common document gap is closed during filing, not chased by email later.
- **Ops sees the reasoning, not just the result.** Every claim carries its rule trace ("R7: payout ₹6,750 ≤ ₹25,000, network garage → FAST_TRACK_APPROVED"), and every ops action is audited. Rejections are only ever *recommended* — a human confirms before the customer hears anything.
- **The queue sorts itself.** SLA clocks (72h reminders, 15-day auto-close, 48h breach alerts) run as a job, so documents get chased without a human remembering to.

## 3. My two screens

**Customer screen — filing (mobile-first). The single most important thing: what happens next, in plain language.**

```
┌────────────────────────────────────────────┐
│  ClaimDesk            MP-1006 · Baleno     │
│                                            │
│  Sorry about the bumper. Let's sort this   │
│  out in a couple of minutes.               │
│                                            │
│  What happened?     [ Accident        ▾ ]  │
│  When?              [ 01 Dec 2026       ]  │
│  Where's the car?   [ Silk Board Motors ✓ ]│
│                      cashless · Bengaluru  │
│  Damage photos      [ 📷 3 added      ]    │
│  Documents you have  [✓] RC   [ ] DL       │
│                      [ ] Estimate  [✓] Ph. │
│                                            │
│  [        File my claim        ]           │
└────────────────────────────────────────────┘

 →  ✓ Filed. APPROVED for ₹6,750 — cashless at
     Silk Board Motors. Timeline below shows
     what happens next.
```

**Ops screen — queue + claim detail. The single most important thing: why the engine routed this claim here, and the one action to take.**

```
┌ Queue ──────────────────────────────────────────────────┐
│ [All ▾] [Needs attention ▾]        sort: [SLA risk ▾]   │
│ CL-0115  MP-1002  MANUAL_REVIEW   ⚠ SLA breach 3h   →   │
│ CL-0111  MP-1010  DOCS_PENDING    reminder due      →   │
│ CL-0116  MP-1006  SENIOR_REVIEW   theft ₹3.8L       →   │
└──────────────────────────────────────────────────────────┘
┌ Claim detail ────────────────────────────────────────────┐
│ Engine decision: R7 — payout ₹6,750 ≤ ₹25,000, network   │
│ garage → FAST_TRACK_APPROVED   [audit trail ▾]           │
│ Docs ✓✓✓✓  Photos 📷📷📷  Estimate ₹12,000  NCB at stake ₹4,000 │
│ [Confirm rejection] [Approve] [Request docs] [+ Note]    │
└───────────────────────────────────────────────────────────┘
```

## 4. My assumptions

The rules leave a few things open. I'm emailing my PO these questions; until I hear back, these are my working assumptions (also logged in my decision log):

1. **Total loss ≠ IDV payout (unless theft).** M-2 says "for theft or total loss, the payout is the IDV minus the deductible", but the payout formula section only defines IDV−1,000 for theft. *Assumption:* only theft pays IDV−1,000; a `TOTAL_LOSS_CANDIDATE` pays the normal line-item estimate, and the flag's job is to route it to SENIOR_REVIEW (R4). Hidden claims will almost certainly test this.
2. **Flags are computed on every claim, including rejected ones.** B2 says "computed on every new claim", so a rejected claim can carry `EXCLUSION` plus, say, `LATE_INTIMATION`; I still list missing documents and report payout ₹0.
3. **SLA clocks run on claim time, not server time.** A newly filed claim gets `status_updated_at = reported_at`, so the on-demand `run-sla` job with a given `now` behaves consistently; the duplicate window is |Δdays| ≤ 3 ("within 3 days", inclusive); and when a customer accepts an NCB advisory, the claim re-routes through R1–R8 skipping R6.

## 5. Plan and cuts

**Plan:** Backend + DB + seed/reset and the three API endpoints first, verified with `check_practice.py` → 7/7 (30 pts of correctness). Then the customer app (filing → outcome → timeline), then the ops queue/detail with the rule trace. Level 3 only with my PO's go-ahead after L1+L2 pass.

**Cuts for today:** no cloud storage (photos on disk), no real messages (notifications go to an outbox), no payment rails (cashless vs reimbursement is status + copy, not money movement), no multi-user auth. All effort goes to Level 1 polish and Level 2 exactness — 80% of the score.
