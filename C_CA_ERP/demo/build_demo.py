"""
Builds demo/demo-backup.json: a fictional dataset for evaluation and training.

It is NOT part of the application and is never loaded automatically. Load it through
Settings > Backup and data > Choose backup file, preferably in a separate browser profile.
All names, PANs, GSTINs, phone numbers and email addresses are fictional.

Usage: python demo/build_demo.py      (dates are generated relative to today)
"""

import json
import os
import uuid
from datetime import date, datetime, timedelta, timezone

TODAY = date.today()
NOW = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def d(offset):
    return (TODAY + timedelta(days=offset)).isoformat()


def fy_of(day):
    y = day.year if day.month >= 4 else day.year - 1
    return f"{y}-{str((y + 1) % 100).zfill(2)}"


FY = fy_of(TODAY)
PREV_FY = f"{int(FY[:4]) - 1}-{FY[2:4]}"


def rid():
    return str(uuid.uuid4())


def rec(**kw):
    return {"id": rid(), "createdAt": NOW, "updatedAt": NOW, **kw}


def r2(x):
    return round(x + 1e-9, 2)


def calc(items, discount, tax_mode):
    lines = []
    for it in items:
        gross = r2(it["qty"] * it["rate"])
        disc = r2(gross * it["discountPct"] / 100)
        lines.append((it, gross, disc, r2(gross - disc)))
    subtotal = r2(sum(l[1] for l in lines))
    line_disc = r2(sum(l[2] for l in lines))
    net = r2(subtotal - line_disc)
    inv_disc = min(r2(discount), net)
    taxable = cgst = sgst = igst = 0.0
    for it, gross, disc, n in lines:
        share = n / net if net else 0
        t = r2(n - inv_disc * share)
        taxable += t
        rate = 0 if tax_mode == "none" else it["gstRate"]
        if tax_mode == "inter":
            igst += t * rate / 100
        elif tax_mode == "intra":
            cgst += t * rate / 200
            sgst += t * rate / 200
    taxable, cgst, sgst, igst = r2(taxable), r2(cgst), r2(sgst), r2(igst)
    before = r2(taxable + cgst + sgst + igst)
    total = round(before)
    return {"subtotal": subtotal, "discountTotal": r2(line_disc + inv_disc), "taxable": taxable, "cgst": cgst, "sgst": sgst,
            "igst": igst, "tax": r2(cgst + sgst + igst), "roundOff": r2(total - before), "total": total}


services = [
    {"id": rid(), "name": "GST return filing (monthly)", "sac": "998231", "fee": 2500, "gstRate": 18, "active": True, "description": "GSTR-1 and GSTR-3B"},
    {"id": rid(), "name": "Income tax return filing", "sac": "998231", "fee": 3500, "gstRate": 18, "active": True, "description": ""},
    {"id": rid(), "name": "TDS return filing (quarterly)", "sac": "998231", "fee": 3000, "gstRate": 18, "active": True, "description": ""},
    {"id": rid(), "name": "ROC annual filing", "sac": "998221", "fee": 12000, "gstRate": 18, "active": True, "description": "AOC-4 and MGT-7A"},
]

settings_app = {
    "id": "app", "createdAt": NOW, "updatedAt": NOW, "setupCompleted": True,
    "firm": {"name": "Demo Firm (sample data)", "legalName": "Demo Firm", "pan": "AAAFD0000A", "gstin": "29AAAFD0000A1Z5",
             "registrationNo": "000000S", "address": "1 Sample Street", "city": "Bengaluru", "state": "Karnataka", "stateCode": "29",
             "pincode": "560001", "phone": "080 0000 0000", "email": "office@demo-firm.example", "website": "",
             "logo": "", "bankName": "Sample Bank", "bankAccount": "000000000000", "bankIfsc": "SMPL0000001", "bankBranch": "Main",
             "upiId": "demofirm@upi", "signatory": "Partner"},
    "services": services,
    "backup": {"lastBackupAt": None, "remindAfterDays": 7},
}

emp = [rec(code=f"EMP-{i + 1:03d}", name=n, role=r, email=f"{n.split()[0].lower()}@demo-firm.example", mobile=m, joinDate=d(-400 + i * 30), status="Active", notes="")
       for i, (n, r, m) in enumerate([("Partner One", "Partner", "9000000001"), ("Manager Two", "Manager", "9000000002"),
                                      ("Associate Three", "Associate", "9000000003"), ("Article Four", "Article Assistant", "9000000004")])]

client_rows = [
    ("Sample Traders", "Proprietorship", "ABCPS1234K", "29ABCPS1234K1Z3", "Karnataka", ["GST", "Income Tax"]),
    ("Example Textiles LLP", "LLP", "AAEFE1234L", "29AAEFE1234L1Z8", "Karnataka", ["GST", "Income Tax", "ROC/MCA"]),
    ("Placeholder Foods Pvt Ltd", "Private Limited", "AAECP1234M", "27AAECP1234M1Z2", "Maharashtra", ["GST", "TDS", "ROC/MCA", "Audit"]),
    ("Test Kumar", "Individual", "ABCPK5678N", "", "Karnataka", ["Income Tax"]),
    ("Model Exports", "Partnership Firm", "AAJFM1234P", "33AAJFM1234P1Z6", "Tamil Nadu", ["GST", "Income Tax", "TDS"]),
    ("Specimen Family HUF", "HUF", "AAAHS1234Q", "", "Karnataka", ["Income Tax"]),
]
clients = []
for i, (name, typ, pan, gstin, state, svcs) in enumerate(client_rows):
    clients.append(rec(code=f"CL-{i + 1:04d}", name=name, type=typ, status="Active", contactPerson="", pan=pan, gstin=gstin,
                       tan="", cin="", mobile=f"98000000{i + 10}", email=f"contact{i + 1}@client.example", address="",
                       city="", state=state, pincode="", assignedTo=emp[1 + i % 3]["id"], services=svcs, notes="", leadId=""))

lead_conv = rec(name="Specimen Family HUF", mobile="9800000015", email="contact6@client.example", service="Income Tax", source="Referral",
                assignedTo=emp[1]["id"], followUpDate="", expectedFee=3500, status="Converted", notes="", convertedClientId=clients[5]["id"], convertedAt=NOW)
clients[5]["leadId"] = lead_conv["id"]
leads = [
    lead_conv,
    rec(name="Prospect Alpha", mobile="9800000101", email="", service="GST", source="Website", assignedTo=emp[2]["id"],
        followUpDate=d(2), expectedFee=30000, status="New", notes="Wants monthly GST compliance", convertedClientId=""),
    rec(name="Prospect Beta", mobile="9800000102", email="beta@prospect.example", service="Audit", source="Referral", assignedTo=emp[1]["id"],
        followUpDate=d(-1), expectedFee=75000, status="Proposal Sent", notes="", convertedClientId=""),
]

compliance = []


def cmp(ci, cat, typ, period, due, status, emp_i, fy=FY, ack=""):
    c = rec(clientId=clients[ci]["id"], category=cat, type=typ, period=period, financialYear=fy,
            assessmentYear=(f"{int(fy[:4]) + 1}-{str((int(fy[:4]) + 2) % 100).zfill(2)}" if cat == "ITR" else ""),
            dueDate=due, assignedTo=emp[emp_i]["id"], status=status, filedOn=(d(-3) if status == "Filed" else ""),
            acknowledgement=ack, requiredDocuments="Sales register\nPurchase register" if cat == "GST" else "", notes="")
    compliance.append(c)
    return c


month = (TODAY.replace(day=1) - timedelta(days=1)).strftime("%b %Y")
cmp(0, "GST", "GSTR-1", month, d(-8), "Filed", 2, ack="AA290000000001X")
cmp(0, "GST", "GSTR-3B", month, d(1), "In Progress", 2)
cmp(1, "GST", "GSTR-1", month, d(-8), "Filed", 3, ack="AA290000000002X")
cmp(1, "GST", "GSTR-3B", month, d(1), "Awaiting Documents", 3)
cmp(2, "GST", "GSTR-3B", month, d(-2), "Not Started", 1)
cmp(4, "GST", "GSTR-3B", month, d(1), "Under Review", 2)
cmp(2, "TDS", "Form 26Q", "Q3", d(20), "Not Started", 1)
cmp(4, "TDS", "TDS Payment", month, d(-12), "Completed", 2)
cmp(3, "ITR", "ITR-2", "Annual", d(-60), "Filed", 2, fy=PREV_FY, ack="000000000000001")
cmp(5, "ITR", "ITR-2", "Annual", d(-60), "Filed", 1, fy=PREV_FY, ack="000000000000002")
cmp(1, "ROC", "LLP Form 11", "Annual", d(-5), "In Progress", 1, fy=PREV_FY)
cmp(2, "ROC", "AOC-4", "Annual", d(12), "Awaiting Documents", 1, fy=PREV_FY)

tasks = [
    rec(title="Collect purchase invoices for GSTR-3B", clientId=clients[1]["id"], complianceId=compliance[3]["id"], assignedTo=emp[3]["id"],
        reviewerId=emp[1]["id"], priority="High", dueDate=d(0), status="In Progress", description="", history=[{"at": NOW, "text": "Created"}]),
    rec(title="Reconcile ITC with GSTR-2B", clientId=clients[2]["id"], complianceId=compliance[4]["id"], assignedTo=emp[1]["id"],
        reviewerId=emp[0]["id"], priority="Urgent", dueDate=d(-1), status="To Do", description="", history=[{"at": NOW, "text": "Created"}]),
    rec(title="Prepare financial statements", clientId=clients[2]["id"], complianceId=compliance[11]["id"], assignedTo=emp[1]["id"],
        reviewerId=emp[0]["id"], priority="Medium", dueDate=d(7), status="Under Review", description="", history=[{"at": NOW, "text": "Created"}]),
    rec(title="Send engagement letter to Prospect Beta", clientId="", complianceId="", assignedTo=emp[0]["id"], reviewerId="",
        priority="Low", dueDate=d(3), status="To Do", description="", history=[{"at": NOW, "text": "Created"}]),
]


def item(svc, qty=1, disc=0):
    return {"serviceId": svc["id"], "description": svc["name"], "sac": svc["sac"], "qty": qty, "rate": svc["fee"], "discountPct": disc, "gstRate": svc["gstRate"]}


inv_specs = [
    (0, [item(services[0], 3)], 0, "intra", d(-40), "Paid", 1),
    (2, [item(services[0], 3), item(services[2])], 500, "inter", d(-20), "Partially Paid", 2),
    (4, [item(services[0], 3), item(services[1])], 0, "inter", d(-5), "Unpaid", 3),
]
invoices, payments = [], []
rct = 0
for n, (ci, items, disc, mode, dt, status, seq) in enumerate(inv_specs):
    t = calc(items, disc, mode)
    inv = rec(number=f"INV/{FY}/{seq:04d}", clientId=clients[ci]["id"], date=dt, dueDate=(date.fromisoformat(dt) + timedelta(days=15)).isoformat(),
              taxMode=mode, placeOfSupply=clients[ci]["state"], reference="", items=items, discount=disc, notes="", terms="", **t,
              paidAmount=0, balance=t["total"], status=status)
    paid = t["total"] if status == "Paid" else (round(t["total"] / 2) if status == "Partially Paid" else 0)
    if paid:
        rct += 1
        payments.append(rec(invoiceId=inv["id"], clientId=inv["clientId"], invoiceNumber=inv["number"], receiptNumber=f"RCT/{FY}/{rct:04d}",
                            date=(date.fromisoformat(dt) + timedelta(days=5)).isoformat(), amount=paid, mode=["UPI", "Bank Transfer"][n % 2],
                            reference=f"UTR00000{n}", chequeNo="", chequeDate="", bankName="", notes=""))
    inv["paidAmount"] = paid
    inv["balance"] = r2(t["total"] - paid)
    invoices.append(inv)

communications = [
    rec(clientId=clients[1]["id"], leadId="", type="Call", direction="Outgoing", date=f"{d(-2)}T11:30", employeeId=emp[3]["id"],
        subject="Purchase invoices pending", summary="Requested purchase invoices for the month. Client will send by tomorrow.", followUpDate=d(0), followUpDone=False),
    rec(clientId="", leadId=leads[2]["id"], type="Meeting", direction="Outgoing", date=f"{d(-6)}T16:00", employeeId=emp[1]["id"],
        subject="Audit proposal discussion", summary="Shared scope and fee. Awaiting confirmation.", followUpDate=d(-1), followUpDone=False),
    rec(clientId=clients[5]["id"], leadId=lead_conv["id"], type="Call", direction="Incoming", date=f"{d(-90)}T10:00", employeeId=emp[1]["id"],
        subject="Initial enquiry", summary="Enquiry for ITR filing; converted to client.", followUpDate="", followUpDone=False),
]

templates = [
    rec(name="Document request", channel="WhatsApp", subject="",
        body="Dear {{client.name}}, please share the sales and purchase registers for this month so we can file your GST returns on time. Regards, {{firm.name}}"),
    rec(name="Payment reminder", channel="Email", subject="Payment reminder from {{firm.name}}",
        body="Dear {{client.name}},\n\nThis is a reminder that an invoice from {{firm.name}} is due for payment. Please ignore if already paid.\n\nRegards,\n{{firm.name}}\n{{firm.phone}}"),
]

reminders = [rec(title="Call Prospect Alpha", date=d(2), time="11:00", clientId="", notify=True, notes="", done=False)]

activities = [rec(action="demo", message="Demo dataset loaded. All records are fictional.", entityType="", entityId="", clientId="", leadId="", at=NOW)]

counters = {"id": "counters", "createdAt": NOW, "updatedAt": NOW, "client": len(clients), "employee": len(emp),
            "invoice": {FY: len(invoices)}, "receipt": {FY: rct}}

data = {
    "settings": [settings_app, counters], "clients": clients, "leads": leads, "employees": emp, "compliance": compliance,
    "documents": [], "files": [], "tasks": tasks, "invoices": invoices, "payments": payments, "communications": communications,
    "templates": templates, "reminders": reminders, "activities": activities, "integrations": [],
}
backup = {"app": "ca-firm-manager", "format": 1, "schemaVersion": 1, "exportedAt": NOW, "includesFiles": False,
          "counts": {k: len(v) for k, v in data.items()}, "data": data}

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), "demo-backup.json")
with open(out, "w", encoding="utf-8") as f:
    json.dump(backup, f, indent=1)
print(f"Wrote {out}: " + ", ".join(f"{k} {v}" for k, v in backup["counts"].items() if v))
