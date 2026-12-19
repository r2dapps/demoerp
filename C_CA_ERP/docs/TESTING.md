# Testing

## Automated smoke test

`tests/e2e_smoke.py` drives a real Chromium browser through every acceptance workflow below, in a fresh profile, and fails on any browser console error or uncaught exception.

```
pip install playwright
python -m playwright install chromium
python serve.py 8765                    # terminal 1
python tests/e2e_smoke.py --url http://127.0.0.1:8765/     # terminal 2
python tests/e2e_smoke.py --headed      # watch it run
```

It prints the folder holding the downloaded backup and screenshots (desktop and mobile).

Last recorded run: 30 steps passed, no console errors (Chromium, Windows 10). The run includes the startup page, PIN set, lock on reload, wrong PIN, lock now, recovery code and a PIN chosen on the startup page.

## Manual acceptance checklist

Use a fresh browser profile or Settings > Backup and data > Delete all data.

| # | Workflow | Expected |
|---|---|---|
| 1 | Clients > New client with name, type, PAN, GSTIN, mobile | Saved with ID CL-0001; listed |
| 2 | Reload the page | |
| 3 | Clients list | Client still present |
| 4 | Leads > New lead | Listed with status New |
| 5 | Convert the lead | Client form prefilled; after save the client page shows "Converted from lead"; lead shows Converted and cannot be edited; lead communications appear on the client |
| 6 | Compliance > GST > New record for the client | Listed under GST and All |
| 7 | Give it a past due date | Shows Overdue; counted on Dashboard and sidebar badge; appears in alerts |
| 8 | Documents > Upload, link to client and compliance record | Listed with status Pending; storage usage updates |
| 9 | Verify the document; reject another with a reason | Status Verified; Rejected shows the reason |
| 10 | Tasks > New task linked to client | Listed; appears on Board |
| 11 | Assign an employee and reviewer | Employee workload counts update |
| 12 | Billing > New invoice, pick a catalogue service, Save and issue | Number INV/<FY>/0001; CGST+SGST for same-state client, IGST for other state |
| 13 | Record payment for part of the total | Status Partially Paid; receipt RCT/<FY>/0001 |
| 14 | Check balance | Balance = total - paid on invoice, client page, dashboard |
| 15 | Settings > Backup and data > Download full backup | JSON file downloaded |
| 16 | Delete all data, then Restore > Replace | Summary shows added counts |
| 17 | Open the client | Compliance, document (preview works), task, invoice, payment and lead history all present and linked |

### Startup and PIN

| # | Workflow | Expected |
|---|---|---|
| S1 | Open the application in a fresh profile | Splash screen, then the startup page |
| S2 | Enter firm name, keep the PIN box ticked, Get started | PIN setup opens; after saving, a recovery code is shown once; dashboard opens without asking for the PIN |
| S3 | Reload | Lock screen; the page behind is empty |
| S4 | Enter a wrong PIN five times | Message shows remaining attempts, then a 30 second delay; the delay survives a reload |
| S5 | Enter the correct PIN | Dashboard opens |
| S6 | Profile menu > Lock now while a form is half filled; unlock | The form and its input are still there |
| S7 | Settings > Security > Automatic lock 5 minutes; leave idle | Locks after about 5 minutes |
| S8 | Lock screen > Forgot PIN > recovery code | Unlocks and removes the PIN |
| S9 | Delete all data or Restore > Replace with a PIN set | PIN is asked before the typed confirmation |
| S10 | Download a backup and search it for `pinHash` | Not present |

## Additional checks

- Validation: invalid PAN, GSTIN not matching PAN, invalid mobile, due date before invoice date, payment above balance are all rejected with a clear message.
- Duplicates: same GSTIN on two clients is blocked; CSV import skips rows matching existing GSTIN or PAN; merge restore skips records with clashing unique keys.
- Calendar: month and week views show compliance, tasks, follow-ups, invoice due dates and reminders; toggles hide types; clicking a date adds a reminder.
- Notifications: enable browser notifications in Settings; an overdue item triggers one notification per day while the app is open.
- Print: invoice and receipt open the print dialog; "Save as PDF" produces a one-page A4 document.
- CSV: export from each module opens correctly in a spreadsheet; client import template round-trips.
- Mobile (390 px wide): sidebar opens from the menu button; no horizontal page scroll; tables scroll inside their cards; modals are full screen.
- Console: no errors during any of the above.

## Unit-level checks worth adding (Phase 6)

- `calcInvoice` with line discounts, invoice discount, intra/inter/none tax, rounding.
- `amountInWords` for 0, paise, lakhs, crores.
- `fyOf` and `ayFromFy` around 31 March / 1 April.
- `validateBackup` with malformed input.
- `parseCSVRows` with quotes, embedded newlines, BOM.

These are pure functions in `src/core/utils.js`, `src/services/billing.js`, `src/services/backup.js` and `src/services/csv.js` and can be tested with Node's built-in test runner (`node --test`) without a browser.
