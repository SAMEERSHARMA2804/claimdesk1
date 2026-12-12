"""ClaimDesk Level 2 rules engine — the SureDrive playbook as plain code.

Part A (policy math):  M-2 IDV cap, M-3 deductible, M-4 depreciation by part
type (metal by car age in full months), M-5 zero-dep limited to the first 2
approved claims per policy year, M-6 exclusions, M-7 active policy, M-9 NCB.

Part B (ops playbook): B1 document checklists, B2 flags, B3 first-match-wins
triage R1-R8, B4 filing notifications.

No LLM calls, no hard-coded answers: every number is computed from the
claim, its policy, its garage and the other claims already in the database.
`evaluate()` runs at filing; `compute_facts()` also runs over the seed
claims (display only — seed statuses are never touched).
"""
import json
from datetime import date

DEDUCTIBLE_INR = 1000            # M-3: customer bears this on every claim
HIGH_VALUE_INR = 100_000          # B2: estimated payout above this
FAST_TRACK_MAX_INR = 25_000       # R7: payout at or below this
TOTAL_LOSS_RATIO = 0.75          # B2: gross estimate above 75% of IDV
EARLY_WITHIN_DAYS = 15           # B2: incident less than 15 days after start
LATE_AFTER_DAYS = 7              # B2: reported more than 7 days after incident
DUPLICATE_WITHIN_DAYS = 3        # B2: another incident within 3 days
ZERO_DEP_FREE_CLAIMS = 2         # M-5: first 2 approved claims per year

# M-4 depreciation by part type. Metal depends on car age (metal_dep_rate).
# Unknown part types depreciate 0% (never punish the customer for our data).
DEP_BY_PART = {
    "plastic": 0.50,
    "rubber": 0.50,
    "fibreglass": 0.30,
    "glass": 0.00,
    "paint": 0.25,
    "labour": 0.00,
}

# M-6: nothing payable if the cause was mechanical/electrical breakdown or
# wear and tear (plus the declaration-based exclusions below).
EXCLUDED_CAUSES = {"mechanical_breakdown", "electrical_breakdown", "wear_and_tear"}

# M-5: what "approved" means when counting zero-dep claims.
APPROVED_STATUSES = ("FAST_TRACK_APPROVED", "APPROVED", "SETTLED")

# B1: documents required by claim type.
REQUIRED_DOCS = {
    "accident": ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    "theft": ["RC", "DRIVING_LICENCE", "FIR", "BOTH_KEYS"],
    "flood": ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
    "glass": ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
}


def _d(iso_date: str) -> date:
    return date.fromisoformat(str(iso_date)[:10])


def _inr(n) -> str:
    return "₹" + format(int(n), ",d")


# ------------------------------------------------------------- M-4 metal

def full_months(start: date, end: date) -> int:
    """Complete months from start to end. A month counts as complete only
    when the day of the month has been reached (playbook M-4)."""
    months = (end.year - start.year) * 12 + (end.month - start.month)
    if end.day < start.day:
        months -= 1
    return max(0, months)


def metal_dep_rate(car_age_months: int) -> float:
    if car_age_months <= 6:
        return 0.00
    if car_age_months <= 12:
        return 0.05
    if car_age_months <= 24:
        return 0.10
    if car_age_months <= 36:
        return 0.15
    if car_age_months <= 48:
        return 0.25
    if car_age_months <= 60:
        return 0.35
    return 0.40


def dep_rate(part_type, policy: dict, incident: date) -> float:
    """Depreciation rate for one estimate line."""
    if part_type == "metal":
        age = full_months(_d(policy["first_registration_date"]), incident)
        return metal_dep_rate(age)
    return DEP_BY_PART.get(part_type, 0.00)


# ------------------------------------------------- M-5 / B2 database lookups

def approved_zero_dep_count(conn, policy: dict) -> int:
    """Approved claims this policy year on this policy (M-5). The claim being
    evaluated is never inserted yet, so it cannot count itself."""
    return conn.execute(
        "SELECT COUNT(*) AS n FROM claims "
        "WHERE policy_no = ? AND status IN (?,?,?) "
        "AND incident_date >= ? AND incident_date <= ?",
        (policy["policy_no"], *APPROVED_STATUSES,
         policy["start_date"], policy["end_date"]),
    ).fetchone()["n"]


def duplicate_of(conn, policy_no: str, incident: date):
    """Another claim on the same policy (not REJECTED/AUTO_CLOSED) with an
    incident date within 3 days of this one (B2)."""
    rows = conn.execute(
        "SELECT claim_id, incident_date FROM claims "
        "WHERE policy_no = ? AND status NOT IN ('REJECTED', 'AUTO_CLOSED')",
        (policy_no,),
    ).fetchall()
    for r in rows:
        if abs((_d(r["incident_date"]) - incident).days) <= DUPLICATE_WITHIN_DAYS:
            return r["claim_id"]
    return None


# ------------------------------------------------------------ policy math

def policy_is_active(policy: dict, incident: date) -> bool:
    """M-7: incident date between start_date and end_date, inclusive."""
    return _d(policy["start_date"]) <= incident <= _d(policy["end_date"])


def exclusion_reasons(declarations: dict):
    """M-6: which exclusions apply, in plain words."""
    d = declarations or {}
    reasons = []
    if d.get("driver_had_valid_licence") is False:
        reasons.append("the driver had no valid licence")
    if d.get("alcohol_involved") is True:
        reasons.append("alcohol or drugs were involved")
    if d.get("commercial_use") is True:
        reasons.append("a private car was used commercially")
    if d.get("cause") in EXCLUDED_CAUSES:
        reasons.append(
            "the cause was mechanical or electrical breakdown / wear and tear")
    return reasons


def payout_estimate(claim: dict, policy: dict, zero_dep_applies: bool) -> int:
    """Payout estimate (playbook): each line after depreciation, minus the
    ₹1,000 deductible, clamped to [0, IDV], rounded. Theft pays IDV − 1,000.
    With zero-dep (M-5) no depreciation is applied at all."""
    if claim["claim_type"] == "theft":
        pay = policy["idv_inr"] - DEDUCTIBLE_INR
    else:
        incident = _d(claim["incident_date"])
        total = 0
        for line in claim.get("estimate") or []:
            rate = 0.0 if zero_dep_applies else dep_rate(
                line.get("part_type"), policy, incident)
            total += round(line["amount_inr"] * (1 - rate))
        pay = total - DEDUCTIBLE_INR
    return max(0, min(pay, policy["idv_inr"]))


def ncb_at_stake(policy: dict) -> int:
    """M-9: NCB the customer would lose if this claim is paid."""
    return round(policy["ncb_percent"] * policy["base_od_premium_inr"] / 100)


# ------------------------------------------------------------ B1 + B2 facts

def compute_facts(conn, claim: dict, policy: dict, garage: dict) -> dict:
    """B1 missing documents + B2 flags + payout math. Pure derived data —
    also safe to run over seed claims for display."""
    incident = _d(claim["incident_date"])
    reported = _d(claim["reported_at"])
    required = REQUIRED_DOCS.get(claim["claim_type"], [])
    submitted = set(claim.get("documents_submitted") or [])
    missing = [d for d in required if d not in submitted]
    gross = sum(l["amount_inr"] for l in claim.get("estimate") or [])

    zero_dep_count = approved_zero_dep_count(conn, policy)
    zero_dep_applies = bool(policy["zero_dep_addon"]) and \
        zero_dep_count < ZERO_DEP_FREE_CLAIMS
    payable = payout_estimate(claim, policy, zero_dep_applies)

    flags = []
    days_since_start = (incident - _d(policy["start_date"])).days
    if 0 <= days_since_start < EARLY_WITHIN_DAYS:
        flags.append("EARLY_CLAIM")
    if (reported - incident).days > LATE_AFTER_DAYS:
        flags.append("LATE_INTIMATION")
    dup = duplicate_of(conn, policy["policy_no"], incident)
    if dup:
        flags.append("DUPLICATE_SUSPECTED")
    if claim["claim_type"] != "theft" and gross > TOTAL_LOSS_RATIO * policy["idv_inr"]:
        flags.append("TOTAL_LOSS_CANDIDATE")
    if payable > HIGH_VALUE_INR:
        flags.append("HIGH_VALUE")
    if policy["zero_dep_addon"] and zero_dep_count >= ZERO_DEP_FREE_CLAIMS:
        flags.append("ZERO_DEP_EXHAUSTED")

    return {
        "missing_documents": missing,
        "flags": flags,
        "gross_estimate_inr": gross,
        "estimated_payable_inr": payable,
        "ncb_at_stake_inr": ncb_at_stake(policy),
        "zero_dep_applies": zero_dep_applies,
        "duplicate_of": dup,
    }


# ------------------------------------------------- B3 triage + B4 notifications

def _msgs(claim_id, facts, status, payable):
    """B4 customer messages for the triage outcome. ACK is written by
    add_claim and always comes first; REJECT_RECOMMENDED sends nothing
    (a human must confirm a rejection before the customer is told)."""
    out = []
    if status == "DOCS_PENDING":
        listing = ", ".join(facts["missing_documents"])
        out.append(("DOCS_MISSING",
                    f"Your claim {claim_id} needs a few more documents "
                    f"before we can decide: {listing}. Please send them when you can."))
    elif status == "FAST_TRACK_APPROVED":
        out.append(("APPROVED",
                    f"Good news — your claim {claim_id} is approved. "
                    f"Approved amount: {_inr(payable)}. The garage can start work."))
    elif status == "CUSTOMER_CONFIRMATION_PENDING":
        out.append(("NCB_ADVISORY",
                    f"Before we go ahead: your claim {claim_id} would pay about "
                    f"{_inr(payable)}, but claiming would reset your no-claim "
                    f"bonus, which is worth {_inr(facts['ncb_at_stake_inr'])} at "
                    "your next renewal. Please confirm you want to continue."))
    return out


def triage(claim: dict, policy: dict, garage: dict, facts: dict) -> dict:
    """B3: the first matching rule wins. Returns status, the rule that fired,
    a human-readable reason, the final flags and the payable amount."""
    incident = _d(claim["incident_date"])
    flags = list(facts["flags"])
    claim_id = claim["claim_id"]

    # R1 — policy not active on the incident date (M-7)
    if not policy_is_active(policy, incident):
        flags.append("POLICY_INACTIVE")
        return {"rule": "R1", "status": "REJECT_RECOMMENDED", "flags": flags,
                "estimated_payable_inr": 0,
                "reason": f"Policy was not active on the incident date "
                          f"({claim['incident_date']} is outside "
                          f"{policy['start_date']} to {policy['end_date']})."}

    # R2 — any exclusion applies (M-6)
    excl = exclusion_reasons(claim.get("declarations"))
    if excl:
        flags.append("EXCLUSION")
        return {"rule": "R2", "status": "REJECT_RECOMMENDED", "flags": flags,
                "estimated_payable_inr": 0,
                "reason": "Excluded under M-6: " + "; ".join(excl) + "."}

    payable = facts["estimated_payable_inr"]

    # R3 — any required document missing
    if facts["missing_documents"]:
        listing = ", ".join(facts["missing_documents"])
        return {"rule": "R3", "status": "DOCS_PENDING", "flags": flags,
                "estimated_payable_inr": payable,
                "reason": f"Missing documents: {listing}."}

    # R4 — theft, total-loss candidate or high value
    if claim["claim_type"] == "theft":
        reason = (f"Theft claim — estimated payout is the IDV "
                  f"({_inr(policy['idv_inr'])}) minus the ₹1,000 deductible.")
    elif "TOTAL_LOSS_CANDIDATE" in flags:
        reason = (f"Gross estimate {_inr(facts['gross_estimate_inr'])} is more than "
                  f"75% of the {_inr(policy['idv_inr'])} IDV (total-loss candidate).")
    elif "HIGH_VALUE" in flags:
        reason = (f"Estimated payout {_inr(payable)} is above the "
                  f"{_inr(HIGH_VALUE_INR)} high-value line.")
    else:
        reason = None
    if reason:
        return {"rule": "R4", "status": "SENIOR_REVIEW", "flags": flags,
                "estimated_payable_inr": payable, "reason": reason}

    # R5 — early, late or suspected duplicate
    fired = [f for f in ("EARLY_CLAIM", "LATE_INTIMATION", "DUPLICATE_SUSPECTED")
             if f in flags]
    if fired:
        detail = []
        if "EARLY_CLAIM" in fired:
            detail.append(f"filed less than {EARLY_WITHIN_DAYS} days into the policy")
        if "LATE_INTIMATION" in fired:
            detail.append(f"reported more than {LATE_AFTER_DAYS} days after the incident")
        if "DUPLICATE_SUSPECTED" in fired:
            detail.append(f"overlaps claim {facts['duplicate_of']}")
        return {"rule": "R5", "status": "MANUAL_REVIEW", "flags": flags,
                "estimated_payable_inr": payable,
                "reason": "Needs a human check: " + "; ".join(detail) + "."}

    # R6 — payout is smaller than the NCB the customer would lose (M-9)
    ncb = facts["ncb_at_stake_inr"]
    if ncb > 0 and payable < ncb:
        flags.append("NCB_ADVISORY")
        return {"rule": "R6", "status": "CUSTOMER_CONFIRMATION_PENDING",
                "flags": flags, "estimated_payable_inr": payable,
                "reason": (f"Payout {_inr(payable)} is less than the {_inr(ncb)} "
                           "no-claim bonus at stake — the customer should decide "
                           "whether claiming is worth it.")}

    # R7 — small payout at a network garage
    if payable <= FAST_TRACK_MAX_INR and garage["network"]:
        return {"rule": "R7", "status": "FAST_TRACK_APPROVED", "flags": flags,
                "estimated_payable_inr": payable,
                "reason": (f"Payout {_inr(payable)} is at or under "
                           f"{_inr(FAST_TRACK_MAX_INR)} and {garage['name']} "
                           "is a network garage.")}

    # R8 — anything else
    why = (f"Payout {_inr(payable)} is above { _inr(FAST_TRACK_MAX_INR)}"
           if payable > FAST_TRACK_MAX_INR
           else f"{garage['name']} is not a network garage")
    return {"rule": "R8", "status": "MANUAL_REVIEW", "flags": flags,
            "estimated_payable_inr": payable,
            "reason": f"No other rule matched: {why}."}


def evaluate(conn, claim: dict, policy: dict, garage: dict) -> dict:
    """Full Level 2 verdict for a newly filed claim: facts + triage +
    the B4 notifications to write after the ACK."""
    facts = compute_facts(conn, claim, policy, garage)
    verdict = triage(claim, policy, garage, facts)
    verdict["missing_documents"] = facts["missing_documents"]
    verdict["ncb_at_stake_inr"] = facts["ncb_at_stake_inr"]
    verdict["notifications"] = _msgs(
        claim["claim_id"], facts, verdict["status"], verdict["estimated_payable_inr"])
    return verdict
