"""Smoke test for the Level 1 ClaimDesk backend (stdlib only).

Usage:
  python smoke_test.py [base_url]        full suite (RESETS the database!)
  python smoke_test.py [base_url] --persist
                                         only check that a claim filed before
                                         a restart is still there afterwards

Full suite also files TEST-PERSIST-1 at the end: stop the server, start it
again, then run with --persist to prove data survives restarts.
"""
import base64
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta

args = [a for a in sys.argv[1:] if not a.startswith("--")]
# 127.0.0.1 by default: Python's "localhost" resolution pays ~2s per request
# on this machine (IPv6 ::1 tried against the IPv4-only bind).
BASE = (args[0] if args else "http://127.0.0.1:8000").rstrip("/")
PERSIST_ONLY = "--persist" in sys.argv[1:]

# A real (tiny) PNG, so photo upload/serve is tested with actual bytes.
PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlE"
    "QVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)

PASS = FAIL = 0


def check(name, cond, extra=""):
    global PASS, FAIL
    if cond:
        PASS += 1
        print(f"PASS  {name}")
    else:
        FAIL += 1
        print(f"FAIL  {name}  {extra}")


def call(method, path, body=None):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        BASE + path, method=method, data=data,
        headers={"Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            payload = json.loads(e.read() or b"{}")
        except Exception:
            payload = {}
        return e.code, payload


def call_multipart(path, field, filename, content, ctype="image/png"):
    boundary = "----claimdesk" + "b" * 30
    head = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="{field}"; filename="{filename}"\r\n'
        f"Content-Type: {ctype}\r\n\r\n"
    ).encode()
    body_bytes = head + content + f"\r\n--{boundary}--\r\n".encode()
    req = urllib.request.Request(
        BASE + path, method="POST", data=body_bytes,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"})
    try:
        with urllib.request.urlopen(req, timeout=10) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            payload = json.loads(e.read() or b"{}")
        except Exception:
            payload = {}
        return e.code, payload


def get_raw(path):
    try:
        with urllib.request.urlopen(BASE + path, timeout=10) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, b""


TEST_CLAIM = {
    "claim_id": "TEST-1001",
    "policy_no": "MP-1001",
    "claim_type": "accident",
    "incident_date": "2026-12-10",
    "reported_at": "2026-12-10T15:30:00",
    "garage_id": "G-01",
    "description": "Smoke test claim: bumper scraped against a pillar.",
    "declarations": {"driver_had_valid_licence": True, "alcohol_involved": False,
                     "commercial_use": False, "cause": "collision"},
    "documents_submitted": ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"],
    "estimate": [
        {"item": "Rear bumper", "part_type": "plastic", "amount_inr": 8000},
        {"item": "Labour", "part_type": "labour", "amount_inr": 2000},
    ],
}

TEST_PERSIST = {
    "claim_id": "TEST-PERSIST-1",
    "policy_no": "MP-1006",
    "claim_type": "glass",
    "incident_date": "2026-12-11",
    "reported_at": "2026-12-11T09:00:00",
    "garage_id": "G-01",
    "description": "Restart persistence marker claim.",
    "declarations": {"driver_had_valid_licence": True, "alcohol_involved": False,
                     "commercial_use": False, "cause": "collision"},
    "documents_submitted": ["RC", "PHOTOS", "REPAIR_ESTIMATE"],
    "estimate": [{"item": "Windshield", "part_type": "glass", "amount_inr": 6000}],
}


DEF_DECL = {"driver_had_valid_licence": True, "alcohol_involved": False,
            "commercial_use": False, "cause": "collision"}


def l2_claim(cid, policy, garage, ctype, incident, reported, docs, estimate, decl=None):
    return {"claim_id": cid, "policy_no": policy, "claim_type": ctype,
            "incident_date": incident, "reported_at": reported,
            "garage_id": garage, "description": "Level 2 engine test " + cid,
            "declarations": dict(DEF_DECL, **(decl or {})),
            "documents_submitted": docs, "estimate": estimate}


ALL_DOCS = ["RC", "DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"]
GLASS_DOCS = ["RC", "PHOTOS", "REPAIR_ESTIMATE"]
THEFT_DOCS = ["RC", "DRIVING_LICENCE", "FIR", "BOTH_KEYS"]

# Level 2 vectors (hand-computed from the playbook; none of these are the
# judges' practice claims). Expected: status, flags, payout, missing, notif.
L2_CASES = [
    ("R1 policy inactive (M-7)",
     l2_claim("TEST-L2-R1", "MP-1005", "G-06", "accident", "2026-12-05",
              "2026-12-05T10:00:00", ALL_DOCS,
              [{"item": "Bumper", "part_type": "plastic", "amount_inr": 5000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}]),
     {"status": "REJECT_RECOMMENDED", "flags": ["POLICY_INACTIVE"], "payable": 0,
      "missing": [], "notif": ["ACK"]}),
    ("R2 exclusion: no licence",
     l2_claim("TEST-L2-EX1", "MP-1002", "G-03", "accident", "2026-11-25",
              "2026-11-25T10:00:00", ALL_DOCS,
              [{"item": "Bumper", "part_type": "plastic", "amount_inr": 4000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}],
              {"driver_had_valid_licence": False}),
     {"status": "REJECT_RECOMMENDED", "flags": ["EXCLUSION"], "payable": 0,
      "missing": [], "notif": ["ACK"]}),
    ("R2 exclusion: alcohol",
     l2_claim("TEST-L2-EX2", "MP-1009", "G-09", "accident", "2026-12-01",
              "2026-12-01T10:00:00", ALL_DOCS,
              [{"item": "Bumper", "part_type": "plastic", "amount_inr": 4000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}],
              {"alcohol_involved": True}),
     {"status": "REJECT_RECOMMENDED", "flags": ["EXCLUSION"], "payable": 0,
      "missing": [], "notif": ["ACK"]}),
    ("R2 exclusion: commercial use",
     l2_claim("TEST-L2-EX3", "MP-1010", "G-10", "accident", "2026-11-05",
              "2026-11-05T10:00:00", ALL_DOCS,
              [{"item": "Bumper", "part_type": "plastic", "amount_inr": 4000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}],
              {"commercial_use": True}),
     {"status": "REJECT_RECOMMENDED", "flags": ["EXCLUSION"], "payable": 0,
      "missing": [], "notif": ["ACK"]}),
    ("R2 exclusion: mechanical breakdown",
     l2_claim("TEST-L2-EX4", "MP-1006", "G-01", "accident", "2026-11-01",
              "2026-11-01T10:00:00", ALL_DOCS,
              [{"item": "Engine", "part_type": "metal", "amount_inr": 4000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}],
              {"cause": "mechanical_breakdown"}),
     {"status": "REJECT_RECOMMENDED", "flags": ["EXCLUSION"], "payable": 0,
      "missing": [], "notif": ["ACK"]}),
    ("R4 high value (+EARLY flag, R4 beats R5)",
     l2_claim("TEST-L2-HV", "MP-1007", "G-07", "accident", "2026-12-05",
              "2026-12-05T10:00:00", ALL_DOCS,
              [{"item": "Glass panels", "part_type": "glass", "amount_inr": 500000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 300000}]),
     {"status": "SENIOR_REVIEW", "flags": ["EARLY_CLAIM", "HIGH_VALUE"],
      "payable": 799000, "missing": [], "notif": ["ACK"]}),
    ("R4 theft pays IDV - deductible",
     l2_claim("TEST-L2-THEFT", "MP-1002", "G-03", "theft", "2026-12-02",
              "2026-12-02T10:00:00", THEFT_DOCS,
              [{"item": "Vehicle (theft)", "part_type": "total", "amount_inr": 400000}]),
     {"status": "SENIOR_REVIEW", "flags": ["HIGH_VALUE"], "payable": 419000,
      "missing": [], "notif": ["ACK"]}),
    ("R4 total-loss candidate (>75% of IDV)",
     l2_claim("TEST-L2-TL", "MP-1009", "G-09", "accident", "2026-12-06",
              "2026-12-06T10:00:00", ALL_DOCS,
              [{"item": "Body kit", "part_type": "plastic", "amount_inr": 100000},
               {"item": "Paint", "part_type": "paint", "amount_inr": 30000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 10000}]),
     {"status": "SENIOR_REVIEW", "flags": ["TOTAL_LOSS_CANDIDATE"], "payable": 81500,
      "missing": [], "notif": ["ACK"]}),
    ("R5 late intimation (8 days)",
     l2_claim("TEST-L2-LATE", "MP-1012", "G-11", "accident", "2026-12-01",
              "2026-12-09T10:00:00", ALL_DOCS,
              [{"item": "Bumper", "part_type": "plastic", "amount_inr": 4000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}]),
     {"status": "MANUAL_REVIEW", "flags": ["LATE_INTIMATION"], "payable": 2000,
      "missing": [], "notif": ["ACK"]}),
    ("R5 duplicate suspected (within 3 days)",
     l2_claim("TEST-L2-DUPB", "MP-1010", "G-10", "glass", "2026-12-03",
              "2026-12-03T10:00:00", GLASS_DOCS,
              [{"item": "Windshield", "part_type": "glass", "amount_inr": 3000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 500}]),
     {"status": "MANUAL_REVIEW", "flags": ["DUPLICATE_SUSPECTED"], "payable": 2500,
      "missing": [], "notif": ["ACK"]}),
    ("R6 payout smaller than NCB at stake",
     l2_claim("TEST-L2-NCB", "MP-1004", "G-05", "glass", "2026-12-01",
              "2026-12-01T10:00:00", GLASS_DOCS,
              [{"item": "Windshield", "part_type": "glass", "amount_inr": 2000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 500}]),
     {"status": "CUSTOMER_CONFIRMATION_PENDING", "flags": ["NCB_ADVISORY"],
      "payable": 1500, "missing": [], "notif": ["ACK", "NCB_ADVISORY"]}),
    ("R7 boundary: payout exactly 25k at network garage",
     l2_claim("TEST-L2-FAST", "MP-1006", "G-01", "glass", "2026-12-02",
              "2026-12-02T10:00:00", GLASS_DOCS,
              [{"item": "Windshield", "part_type": "glass", "amount_inr": 25000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}]),
     {"status": "FAST_TRACK_APPROVED", "flags": [], "payable": 25000,
      "missing": [], "notif": ["ACK", "APPROVED"]}),
    ("R8 small payout but non-network garage",
     l2_claim("TEST-L2-MANUAL", "MP-1001", "G-02", "glass", "2026-11-20",
              "2026-11-20T10:00:00", GLASS_DOCS,
              [{"item": "Windshield", "part_type": "glass", "amount_inr": 5000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}]),
     {"status": "MANUAL_REVIEW", "flags": [], "payable": 5000,
      "missing": [], "notif": ["ACK"]}),
    ("M-5 zero-dep exhausted: 3rd claim depreciates (flag only, still R7)",
     l2_claim("TEST-L2-ZDEP", "MP-1008", "G-08", "accident", "2026-06-10",
              "2026-06-10T10:00:00", ALL_DOCS,
              [{"item": "Bumper", "part_type": "plastic", "amount_inr": 10000},
               {"item": "Paint", "part_type": "paint", "amount_inr": 4000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 2000}]),
     {"status": "FAST_TRACK_APPROVED", "flags": ["ZERO_DEP_EXHAUSTED"], "payable": 9000,
      "missing": [], "notif": ["ACK", "APPROVED"]}),
    ("M-4 metal at 10% (car 13 months old)",
     l2_claim("TEST-L2-METAL10", "MP-1012", "G-11", "accident", "2026-11-25",
              "2026-11-25T10:00:00", ALL_DOCS,
              [{"item": "Door", "part_type": "metal", "amount_inr": 10000},
               {"item": "Labour", "part_type": "labour", "amount_inr": 1000}]),
     {"status": "FAST_TRACK_APPROVED", "flags": [], "payable": 9000,
      "missing": [], "notif": ["ACK", "APPROVED"]}),
    ("M-4 metal at 40% (car over 5 years old)",
     l2_claim("TEST-L2-METAL40", "MP-1002", "G-03", "accident", "2026-08-15",
              "2026-08-15T10:00:00", ALL_DOCS,
              [{"item": "Door", "part_type": "metal", "amount_inr": 10000}]),
     {"status": "FAST_TRACK_APPROVED", "flags": [], "payable": 5000,
      "missing": [], "notif": ["ACK", "APPROVED"]}),
]

# Filed first so the duplicate case has something to overlap with.
L2_DUP_A = l2_claim("TEST-L2-DUPA", "MP-1010", "G-10", "glass", "2026-12-01",
                     "2026-12-01T10:00:00", GLASS_DOCS,
                     [{"item": "Windshield", "part_type": "glass", "amount_inr": 8000},
                      {"item": "Labour", "part_type": "labour", "amount_inr": 2000}])


def run_persist_check():
    s, d = call("GET", "/api/claims/TEST-PERSIST-1")
    check("filed claim survived server restart",
          s == 200 and d.get("claim_id") == "TEST-PERSIST-1", (s, d))


def run_full_suite():
    # 1. reset to seed
    s, d = call("POST", "/api/admin/reset", {})
    check("reset returns ok", s == 200 and d.get("ok") is True, (s, d))
    check("reset seed counts (13 claims / 12 policies / 11 garages)",
          d.get("claims") == 13 and d.get("policies") == 12 and d.get("garages") == 11, d)

    # 2. health
    s, d = call("GET", "/")
    check("health endpoint", s == 200 and d.get("service") == "ClaimDesk API"
          and d.get("claims_in_db") == 13 and d.get("scenario_today") == "2026-12-12", d)

    # 3. policies
    s, d = call("GET", "/api/policies")
    check("list policies (12)", s == 200 and d["count"] == 12, (s, d))
    s, d = call("GET", "/api/policies?city=Bengaluru")
    check("policies filtered by city (3)", s == 200 and d["count"] == 3, d)
    s, d = call("GET", "/api/policies/MP-1001")
    check("policy detail mirrors source shape",
          s == 200 and d["holder_first_name"] == "Arjun"
          and d["vehicle"]["reg_no"] == "KA-01-AB-1234"
          and d["zero_dep_addon"] is True and d["ncb_percent"] == 20, d)
    s, d = call("GET", "/api/policies/MP-1001?reg_no=KA-01-AB-1234")
    check("policy lookup with matching reg_no", s == 200, (s, d))
    s, d = call("GET", "/api/policies/MP-1001?reg_no=WRONG-NUMBER")
    check("policy lookup with wrong reg_no -> 404 (no policy leaked)", s == 404, (s, d))
    s, d = call("GET", "/api/policies/MP-9999")
    check("unknown policy -> 404", s == 404)

    # 4. garages
    s, d = call("GET", "/api/garages")
    check("list garages (11)", s == 200 and d["count"] == 11, (s, d))
    s, d = call("GET", "/api/garages?city=Bengaluru")
    check("garages filtered by city (2)", s == 200 and d["count"] == 2, d)
    s, d = call("GET", "/api/garages?network=true")
    check("network garages (10)", s == 200 and d["count"] == 10, d)
    s, d = call("GET", "/api/garages?network=false")
    check("non-network garages (only G-02)", s == 200 and d["count"] == 1
          and d["garages"][0]["garage_id"] == "G-02", d)

    # 5. claims queue
    s, d = call("GET", "/api/claims")
    check("claims queue after reset (13)", s == 200 and d["count"] == 13, (s, d))
    s, d = call("GET", "/api/claims?status=DOCS_PENDING")
    check("filter by status DOCS_PENDING (4)", s == 200 and d["count"] == 4, d)
    s, d = call("GET", "/api/claims?policy_no=MP-1008")
    check("filter by policy_no (2)", s == 200 and d["count"] == 2, d)

    # 6. seed claim detail
    s, d = call("GET", "/api/claims/CL-0101")
    ok = (s == 200 and d["status"] == "SETTLED" and d["approved_amount_inr"] == 18000
          and d["policy"]["policy_no"] == "MP-1008"
          and d["policy"]["holder_first_name"] == "Priyanka"
          and d["garage"]["garage_id"] == "G-08"
          and len(d["documents_submitted"]) == 4
          and len(d["estimate"]) == 4
          and d["estimate_total_inr"] == 19000
          and d["declarations"]["cause"] == "collision"
          and len(d["audit"]) >= 1)
    check("seed claim detail (CL-0101)", ok, d)

    # 6.5 seed claims: the rules engine's payout must reproduce the seed's
    # recorded approved amounts (depreciation, zero-dep both states, theft).
    for cid, want in [("CL-0101", 18000), ("CL-0102", 26500), ("CL-0103", 5875),
                      ("CL-0104", 10000), ("CL-0106", 26500), ("CL-0110", 9800),
                      ("CL-0116", 379000)]:
        s, d = call("GET", f"/api/claims/{cid}")
        got = d.get("estimated_payable_inr")
        check(f"seed {cid}: engine payout {got} == expected {want}",
              s == 200 and got == want, d.get("estimated_payable_inr"))
    s, d = call("GET", "/api/claims/CL-0116")
    check("seed theft claim flagged HIGH_VALUE (B2 on every claim)",
          d["flags"] == ["HIGH_VALUE"] and d["triage_rule"] is None, d)

    # 7. filing — the rules engine runs end to end (Level 2)
    # TEST-1001: MP-1001 has zero-dep with 0 approved claims this year, so no
    # depreciation: 8000 + 2000 - 1000 = 9000, docs complete, G-01 network
    # => R7 fast-track with an APPROVED message.
    s, d = call("POST", "/api/claims", TEST_CLAIM)
    ok = (s == 200 and d["claim_id"] == "TEST-1001"
          and d["status"] == "FAST_TRACK_APPROVED" and d["flags"] == []
          and d["estimated_payable_inr"] == 9000 and d["missing_documents"] == []
          and d["notifications"] == ["ACK", "APPROVED"])
    check("file claim returns Part C contract shape (R7 fast-track)", ok, (s, d))
    s, d = call("POST", "/api/claims", TEST_CLAIM)
    minted_id = d.get("claim_id") if s == 200 else None
    ok = (s == 200 and minted_id and minted_id != "TEST-1001"
          and minted_id.startswith("CL-"))
    check("duplicate claim_id gets a fresh ID (no 409, no overwrite)", ok, (s, d))
    # The minted claim carries the same data => same-policy, same-incident
    # filing => DUPLICATE_SUSPECTED => R5 manual review.
    ok = (s == 200 and d["status"] == "MANUAL_REVIEW"
          and d["flags"] == ["DUPLICATE_SUSPECTED"]
          and d["notifications"] == ["ACK"])
    check("minted duplicate is flagged and sent to manual review", ok, (s, d))
    s, d = call("GET", "/api/claims/TEST-1001")
    ok = (s == 200 and d["description"] == TEST_CLAIM["description"]
          and d["reported_at"] == TEST_CLAIM["reported_at"])
    check("original claim untouched by duplicate filing", ok, d)
    if minted_id:
        s, d = call("GET", f"/api/claims/{minted_id}")
        ok = (s == 200 and d["claim_id"] == minted_id
              and any(a["action"] == "CLAIM_ID_MINTED" for a in d["audit"]))
        check("minted claim exists with CLAIM_ID_MINTED audit", ok, d)

    bad = dict(TEST_CLAIM, claim_id="TEST-BADPOL", policy_no="MP-9999")
    s, d = call("POST", "/api/claims", bad)
    check("unknown policy_no rejected (400)", s == 400, (s, d))
    bad = dict(TEST_CLAIM, claim_id="TEST-BADGAR", garage_id="G-99")
    s, d = call("POST", "/api/claims", bad)
    check("unknown garage_id rejected (400)", s == 400, (s, d))
    bad = dict(TEST_CLAIM, claim_id="TEST-BADDATE", incident_date="not-a-date")
    s, d = call("POST", "/api/claims", bad)
    check("bad incident_date rejected (400)", s == 400, (s, d))

    # 8. filed claim stored with lifecycle defaults
    s, d = call("GET", "/api/claims/TEST-1001")
    ok = (s == 200 and d["status"] == "FAST_TRACK_APPROVED" and d["reminders_sent"] == 0
          and d["status_updated_at"] == "2026-12-10T15:30:00"
          and d["last_reminder_at"] is None and d["approved_amount_inr"] is None
          and d["estimated_payable_inr"] == 9000 and d["triage_rule"] == "R7"
          and d["flags"] == [] and d["missing_documents"] == []
          and len(d["estimate"]) == 2 and d["estimate_total_inr"] == 10000
          and d["documents_submitted"] == ["DRIVING_LICENCE", "PHOTOS", "RC", "REPAIR_ESTIMATE"]
          and d["declarations"]["driver_had_valid_licence"] is True)
    check("filed claim persisted with engine verdict + lifecycle defaults", ok, d)
    check("calculated payout stored separately from the officer amount",
          d["approved_amount_inr"] is None and d["estimated_payable_inr"] == 9000
          and d["estimate_total_inr"] == 10000, d)
    check("filed claim has CLAIM_FILED audit entry",
          any(a["action"] == "CLAIM_FILED" for a in d["audit"]))
    check("filed claim has TRIAGED audit entry",
          any(a["action"] == "TRIAGED" and a["details"]["rule"] == "R7"
              for a in d["audit"]), d["audit"])
    check("filed claim has ACK + APPROVED in notification outbox",
          [n["template"] for n in d["notifications"]] == ["ACK", "APPROVED"],
          d["notifications"])

    # 9. ops status update
    s, d = call("PATCH", "/api/claims/TEST-1001/status",
               {"status": "APPROVED",
                "note": "Small claim, photos verified.",
                "actor": "officer_ravi"})
    check("status update", s == 200 and d["status"] == "APPROVED"
          and d["previous_status"] == "FAST_TRACK_APPROVED" and d["note_added"], (s, d))
    s, detail = call("GET", "/api/claims/TEST-1001")
    check("new status persisted + status_updated_at moved",
          detail["status"] == "APPROVED"
          and detail["status_updated_at"] != "2026-12-10T15:30:00", detail)
    check("STATUS_CHANGED audited", any(a["action"] == "STATUS_CHANGED" for a in detail["audit"]))
    check("customer detail never exposes officer notes",
          "notes" not in detail, list(detail.keys()))
    appr = [n for n in detail["notifications"] if n["template"] == "APPROVED"]
    check("APPROVED decision messages quote the calculated payout (B4)",
          len(appr) == 2 and any("9,000" in n["message"] for n in appr)
          and all(n["recipient"] == "CUSTOMER" for n in appr),
          detail["notifications"])
    s, d = call("GET", "/api/claims/TEST-1001/notes")
    check("officer notes served from the ops-only endpoint",
          s == 200 and any(n["note"] == "Small claim, photos verified."
                           for n in d["notes"]), (s, d))
    s, d = call("PATCH", "/api/claims/TEST-1001/status",
               {"status": "MANUAL_REVIEW", "actor": "officer_ravi"})
    check("small move back to review queue", s == 200, (s, d))
    s, d = call("GET", "/api/claims/TEST-1001")
    check("no new message for a small update (PO rule)",
          len([n for n in d["notifications"] if n["template"] != "ACK"]) == 2,
          d["notifications"])
    s, d = call("PATCH", "/api/claims/TEST-1001/status", {"status": "NOT_A_STATUS"})
    check("invalid status rejected (400)", s == 400, (s, d))
    s, d = call("PATCH", "/api/claims/NOPE-1/status", {"status": "SETTLED"})
    check("status update on missing claim (404)", s == 404)

    # 9.6 approved payout changes
    s, d = call("PATCH", "/api/claims/TEST-1001/amount", {"amount_inr": 8500})
    check("payout change without a reason rejected", s in (400, 422), (s, d))
    s, d = call("PATCH", "/api/claims/TEST-1001/amount",
                {"amount_inr": -5, "reason": "negative is invalid"})
    check("negative payout rejected", s in (400, 422), (s, d))
    s, d = call("PATCH", "/api/claims/TEST-1001/amount",
                {"amount_inr": 8500,
                 "reason": "Rubber strip line is cosmetic; approved less after calling the garage."})
    check("approved payout set with reason",
          s == 200 and d["approved_amount_inr"] == 8500
          and d["previous_amount_inr"] is None, (s, d))
    s, d = call("PATCH", "/api/claims/TEST-1001/amount",
                {"amount_inr": 9200,
                 "reason": "Re-checked photos; headlight polish is claimable."})
    check("second payout change records the previous value",
          s == 200 and d["previous_amount_inr"] == 8500, (s, d))
    s, d = call("GET", "/api/claims/TEST-1001")
    amount_audits = [a for a in d["audit"] if a["action"] == "AMOUNT_CHANGED"]
    ok = (d["approved_amount_inr"] == 9200 and len(amount_audits) == 2
          and amount_audits[0]["details"]["to"] == 8500
          and amount_audits[1]["details"]["from"] == 8500
          and amount_audits[1]["details"]["to"] == 9200
          and amount_audits[1]["details"]["reason"].startswith("Re-checked")
          and len(d["estimate"]) == 2 and d["estimate_total_inr"] == 10000
          and d["estimated_payable_inr"] == 9000)
    check("payout changes audited with reasons; calculated payout + estimate untouched", ok, d)
    s, d = call("PATCH", "/api/claims/NOPE-1/amount",
                {"amount_inr": 1, "reason": "missing claim"})
    check("payout change on missing claim (404)", s == 404)

    # 9.7 R3 at filing: partial docs -> DOCS_PENDING + DOCS_MISSING (B4);
    # a rejection stays silent until a human confirms it.
    partial = dict(TEST_CLAIM, claim_id="TEST-DOCS-1", documents_submitted=["RC"])
    s, d = call("POST", "/api/claims", partial)
    ok = (s == 200 and d["status"] == "DOCS_PENDING"
          and d["missing_documents"] == ["DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"]
          and d["notifications"] == ["ACK", "DOCS_MISSING"]
          and d["estimated_payable_inr"] == 9000)
    check("R3 filing: DOCS_PENDING, exact missing list, DOCS_MISSING message", ok, (s, d))
    s, d = call("GET", "/api/claims/TEST-DOCS-1")
    dm = [n for n in d["notifications"] if n["template"] == "DOCS_MISSING"]
    ok = (len(dm) == 1 and all(x in dm[0]["message"]
          for x in ("DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS")))
    check("DOCS_PENDING message lists exactly the missing documents (B4)", ok, dm)
    # officer-triggered DOCS_MISSING still works after a round trip
    s, d = call("PATCH", "/api/claims/TEST-DOCS-1/status",
                {"status": "MANUAL_REVIEW", "actor": "officer_ravi"})
    s, d = call("PATCH", "/api/claims/TEST-DOCS-1/status",
                {"status": "DOCS_PENDING", "actor": "officer_ravi"})
    s, d = call("GET", "/api/claims/TEST-DOCS-1")
    check("officer-triggered DOCS_PENDING sends another DOCS_MISSING",
          len([n for n in d["notifications"] if n["template"] == "DOCS_MISSING"]) == 2,
          d["notifications"])
    s, d = call("PATCH", "/api/claims/TEST-DOCS-1/status",
                {"status": "REJECT_RECOMMENDED", "actor": "officer_ravi"})
    s, d = call("GET", "/api/claims/TEST-DOCS-1")
    check("REJECT_RECOMMENDED sends no message (B4: human must confirm)",
          not any(n["template"] == "REJECTED" for n in d["notifications"]),
          d["notifications"])
    s, d = call("PATCH", "/api/claims/TEST-DOCS-1/status",
                {"status": "REJECTED", "actor": "officer_ravi"})
    s, d = call("GET", "/api/claims/TEST-DOCS-1")
    check("confirmed REJECTED sends the one final decision message",
          any(n["template"] == "REJECTED" for n in d["notifications"]),
          d["notifications"])

    # 9.5 damage photos (customer app upload)
    s, d = call_multipart("/api/claims/TEST-1001/photos", "file", "damage.png", PNG)
    check("upload damage photo", s == 200 and d.get("photo_id", 0) > 0
          and d.get("url"), (s, d))
    s, d = call("GET", "/api/claims/TEST-1001")
    ok = (s == 200 and len(d["photos"]) == 1 and d["photos"][0]["url"]
          and "PHOTOS" in d["documents_submitted"]
          and any(a["action"] == "PHOTO_UPLOADED" for a in d["audit"]))
    check("photo in claim detail + PHOTOS doc marked + audited", ok, d)
    st, blob = get_raw(d["photos"][0]["url"])
    check("photo file served back intact", st == 200 and blob == PNG, st)
    s, d = call_multipart("/api/claims/NOPE-1/photos", "file", "x.png", PNG)
    check("photo upload on missing claim (404)", s == 404, s)
    s, d = call_multipart("/api/claims/TEST-1001/photos", "file", "notes.txt", b"hi", "text/plain")
    check("non-photo file rejected (400)", s == 400, s)

    # 9.9 Level 2 rules engine vectors
    s, d = call("POST", "/api/claims", L2_DUP_A)
    ok = (s == 200 and d["status"] == "FAST_TRACK_APPROVED" and d["flags"] == []
          and d["estimated_payable_inr"] == 9000
          and d["notifications"] == ["ACK", "APPROVED"])
    check("L2 first of a pair files clean (no duplicate flag on A)", ok, (s, d))
    for name, claim, exp in L2_CASES:
        s, d = call("POST", "/api/claims", claim)
        ok = (s == 200 and d["claim_id"] == claim["claim_id"]
              and d["status"] == exp["status"]
              and d["flags"] == exp["flags"]
              and d["estimated_payable_inr"] == exp["payable"]
              and sorted(d["missing_documents"]) == sorted(exp["missing"])
              and d["notifications"] == exp["notif"])
        check(f"L2 {name}", ok, (s, d))
    s, d = call("GET", "/api/claims/TEST-L2-NCB")
    ncb = [n for n in d["notifications"] if n["template"] == "NCB_ADVISORY"]
    check("NCB_ADVISORY message carries payout and NCB at stake",
          len(ncb) == 1 and "1,500" in ncb[0]["message"]
          and "4,000" in ncb[0]["message"], ncb)
    s, d = call("GET", "/api/claims/TEST-L2-HV")
    check("ops detail carries the triage rule + reason",
          d["triage_rule"] == "R4" and "high-value" in d["triage_reason"], d)
    s, d = call("GET", "/api/claims")
    ok = all("flags" in c and "estimated_payable_inr" in c for c in d["claims"])
    check("queue rows expose flags + calculated payout", ok)

    # 10. officer notes + audit
    s, d = call("POST", "/api/claims/TEST-1001/notes",
                {"note": "Customer called; will send the garage estimate by evening.",
                 "author": "officer_ravi"})
    check("add officer note", s == 200 and d["note_id"] > 0, (s, d))
    s, d = call("GET", "/api/claims/TEST-1001/audit")
    check("audit endpoint lists all actions",
          s == 200 and len(d["entries"]) >= 3
          and any(e["action"] == "NOTE_ADDED" for e in d["entries"]), d)
    s, d = call("GET", "/api/claims/NOPE-1/audit")
    check("audit on missing claim (404)", s == 404)

    # 11. B5 SLA job — the seed trio at the judges' timestamp
    def sla_acts(d):
        return [(a["claim_id"], a["action"]) for a in d.get("actions", [])]

    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-12T18:00:00"})
    acts = sla_acts(d)
    ok = (s == 200
          and all(set(a.keys()) == {"claim_id", "action"} for a in d.get("actions", []))
          and ("CL-0111", "REMINDER_SENT") in acts
          and ("CL-0113", "AUTO_CLOSED") in acts
          and ("CL-0115", "SLA_BREACH") in acts)
    check("run-sla at 2026-12-12T18:00 fires the seed trio (S1, S2, S3)", ok, acts)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-12T18:00:00"})
    check("run-sla again with the same now is a no-op",
          s == 200 and d["actions"] == [], (s, d))
    s, d = call("GET", "/api/claims/CL-0111")
    rem = [n for n in d["notifications"] if n["template"] == "REMINDER"]
    ok = (d["reminders_sent"] == 2
          and d["last_reminder_at"] == "2026-12-12T18:00:00"
          and len(rem) == 1 and rem[0]["recipient"] == "CUSTOMER"
          and all(x in rem[0]["message"] for x in ("DRIVING_LICENCE", "REPAIR_ESTIMATE"))
          and any(a["action"] == "REMINDER_SENT" and a["actor"] == "sla_job"
                  for a in d["audit"]))
    check("S1: reminder #2 sent, lists what's missing, audited", ok, d)
    s, d = call("GET", "/api/claims/CL-0113")
    ok = (d["status"] == "AUTO_CLOSED"
          and any(n["template"] == "AUTO_CLOSED" and n["recipient"] == "CUSTOMER"
                  for n in d["notifications"])
          and any(a["action"] == "AUTO_CLOSED" and a["actor"] == "sla_job"
                  for a in d["audit"]))
    check("S2: claim auto-closed, AUTO_CLOSED message + audit", ok, d)
    s, d = call("GET", "/api/claims/CL-0115")
    br = [n for n in d["notifications"] if n["template"] == "SLA_BREACH"]
    ok = (d["status"] == "MANUAL_REVIEW"
          and d["status_updated_at"] == "2026-12-10T09:00:00"
          and len(br) == 1 and br[0]["recipient"] == "OPS_LEAD"
          and any(a["action"] == "SLA_BREACH" for a in d["audit"]))
    check("S3: breach alert to the ops lead; status and clock untouched", ok, d)

    # 11a. S1/S2 lifecycle on a fresh claim (controlled clocks)
    s, d = call("POST", "/api/claims",
               l2_claim("TEST-SLA-1", "MP-1001", "G-01", "accident",
                        "2026-11-19", "2026-11-20T10:00:00", ["RC"],
                        [{"item": "Bumper", "part_type": "plastic", "amount_inr": 4000},
                         {"item": "Labour", "part_type": "labour", "amount_inr": 1000}]))
    check("SLA fixture files into DOCS_PENDING (R3)",
          s == 200 and d["status"] == "DOCS_PENDING"
          and sorted(d["missing_documents"]) == sorted(
              ["DRIVING_LICENCE", "REPAIR_ESTIMATE", "PHOTOS"]), (s, d))
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-11-21T10:00:00"})
    check("S1: nothing before 72h",
          ("TEST-SLA-1", "REMINDER_SENT") not in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-11-23T10:00:00"})
    check("S1: reminder #1 at exactly 72h",
          ("TEST-SLA-1", "REMINDER_SENT") in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-11-23T10:00:00"})
    check("S1: same-now rerun sends nothing", d["actions"] == [], d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-11-26T10:00:00"})
    check("S1: reminder #2 after another 72h",
          ("TEST-SLA-1", "REMINDER_SENT") in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-11-29T10:00:00"})
    check("S1: reminder #3 after another 72h",
          ("TEST-SLA-1", "REMINDER_SENT") in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-05T09:00:00"})
    check("S1 stops at 3 reminders; S2 not yet at 14d23h",
          ("TEST-SLA-1", "REMINDER_SENT") not in sla_acts(d)
          and ("TEST-SLA-1", "AUTO_CLOSED") not in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-05T10:00:00"})
    check("S2: auto-close at exactly 15 days",
          ("TEST-SLA-1", "AUTO_CLOSED") in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-05T10:00:00"})
    check("S2: same-now rerun closes nothing new", d["actions"] == [], d)
    s, d = call("GET", "/api/claims/TEST-SLA-1")
    ok = (d["status"] == "AUTO_CLOSED" and d["reminders_sent"] == 3
          and [n["template"] for n in d["notifications"]].count("REMINDER") == 3
          and any(n["template"] == "AUTO_CLOSED" for n in d["notifications"])
          and [a["action"] for a in d["audit"]].count("REMINDER_SENT") == 3
          and any(a["action"] == "AUTO_CLOSED" for a in d["audit"]))
    check("S2 lifecycle end state: 3 reminders, closed, all audited", ok, d)

    # 11b. S3 boundary, once-per-status, and re-breach after a status change
    s, d = call("POST", "/api/claims",
               l2_claim("TEST-SLA-2", "MP-1001", "G-02", "glass",
                        "2026-12-06", "2026-12-08T10:00:00", GLASS_DOCS,
                        [{"item": "Windshield", "part_type": "glass", "amount_inr": 5000},
                         {"item": "Labour", "part_type": "labour", "amount_inr": 1000}]))
    check("SLA fixture files into MANUAL_REVIEW",
          s == 200 and d["status"] == "MANUAL_REVIEW", (s, d))
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-10T10:00:00"})
    check("S3: exactly 48h is not a breach",
          ("TEST-SLA-2", "SLA_BREACH") not in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-10T10:01:00"})
    check("S3: breach fires just past 48h",
          ("TEST-SLA-2", "SLA_BREACH") in sla_acts(d), d)
    s, d = call("POST", "/api/admin/run-sla", {"now": "2026-12-11T10:00:00"})
    check("S3: no repeat while the status is unchanged",
          ("TEST-SLA-2", "SLA_BREACH") not in sla_acts(d), d)
    s, d = call("PATCH", "/api/claims/TEST-SLA-2/status",
                {"status": "SENIOR_REVIEW", "actor": "officer_ravi"})
    s, d = call("GET", "/api/claims/TEST-SLA-2")
    epoch = d["status_updated_at"]  # the officer's move starts a new SLA clock
    again = (datetime.fromisoformat(epoch) + timedelta(hours=49)
             ).strftime("%Y-%m-%dT%H:%M:%S")
    s, d = call("POST", "/api/admin/run-sla", {"now": again})
    ok = (("TEST-SLA-2", "SLA_BREACH") in sla_acts(d)
          and ("CL-0115", "SLA_BREACH") not in sla_acts(d))
    check("S3: re-breach after the status changes and sits 48h+ again", ok, sla_acts(d))
    s, d = call("POST", "/api/admin/run-sla", {"now": again})
    check("S3: no duplicate breach on the rerun",
          ("TEST-SLA-2", "SLA_BREACH") not in sla_acts(d), d)
    s, d = call("GET", "/api/claims/TEST-SLA-2")
    br2 = [n for n in d["notifications"] if n["template"] == "SLA_BREACH"]
    check("two breach alerts recorded, both to the ops lead",
          d["status"] == "SENIOR_REVIEW" and len(br2) == 2
          and all(n["recipient"] == "OPS_LEAD" for n in br2), br2)


    # 12. file the marker claim used by the restart test
    s, d = call("POST", "/api/claims", TEST_PERSIST)
    check("filed persistence marker claim", s == 200 and d["claim_id"] == "TEST-PERSIST-1", (s, d))


if PERSIST_ONLY:
    run_persist_check()
else:
    run_full_suite()

print(f"\n{PASS} passed, {FAIL} failed")
sys.exit(0 if FAIL == 0 else 1)
