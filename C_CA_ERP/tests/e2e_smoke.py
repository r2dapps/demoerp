"""
End-to-end smoke test for CA Firm Manager.

Covers the acceptance workflows in docs/TESTING.md: client persistence, lead conversion,
compliance, reminders, documents, tasks, invoices with partial payment, backup and restore,
mobile layout and console errors.

Requirements: Python 3.9+, `pip install playwright`, `python -m playwright install chromium`.
Usage:
    python serve.py 8765                              (from the project root, separate terminal)
    python tests/e2e_smoke.py [--url http://127.0.0.1:8765/] [--headed]

The test runs in a fresh browser profile and never touches your real data.
"""

import argparse
import json
import os
import sys
import tempfile

from playwright.sync_api import sync_playwright, expect

errors = []
steps = []


def step(name):
    steps.append(name)
    print(f"[{len(steps):02d}] {name}")


def click_action(page, action, within=None, nth=0):
    root = page.locator(within) if within else page
    root.locator(f'[data-action="{action}"]').nth(nth).click()


def modal(page):
    return page.locator(".modal-backdrop").last


def fill_form(page, values):
    m = modal(page)
    for name, value in values.items():
        el = m.locator(f'[name="{name}"]').first
        tag = el.evaluate("e => e.tagName.toLowerCase()")
        if tag == "select":
            el.select_option(value)
        else:
            el.fill(str(value))


def save_modal(page):
    click_action(page, "form-save", ".modal-backdrop >> nth=-1")
    expect(page.locator(".modal-backdrop")).to_have_count(0, timeout=5000)


def go(page, base, path):
    page.goto(f"{base}#/{path}")
    page.wait_for_selector("#view > *", timeout=10000)
    page.wait_for_timeout(250)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://127.0.0.1:8765/")
    ap.add_argument("--headed", action="store_true")
    args = ap.parse_args()
    base = args.url
    tmp = tempfile.mkdtemp(prefix="cafm-e2e-")

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=not args.headed)
        ctx = browser.new_context(accept_downloads=True, viewport={"width": 1366, "height": 900})
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        step("Startup page on first run")
        page.goto(f"{base}#/dashboard")
        welcome = page.locator(".overlay form[data-welcome]")
        expect(welcome).to_be_visible(timeout=10000)
        expect(page.locator("#splash")).to_have_count(0, timeout=5000)
        welcome.locator('[name="name"]').fill("Test Associates")
        welcome.locator('[name="state"]').select_option("Karnataka")
        welcome.locator('[name="wantsPin"]').uncheck()
        welcome.locator('button[type="submit"]').click()
        expect(page.locator(".overlay")).to_have_count(0)
        expect(page.locator("h1")).to_have_text("Dashboard")
        expect(page.locator("#brand-name")).to_have_text("Test Associates")

        step("Firm details")
        go(page, base, "settings/firm")
        page.fill('form[data-form="firm"] [name="name"]', "Test Associates")
        page.fill('form[data-form="firm"] [name="gstin"]', "29ABCDE1234F1Z5")
        page.fill('form[data-form="firm"] [name="pan"]', "ABCDE1234F")
        page.select_option('form[data-form="firm"] [name="state"]', "Karnataka")
        click_action(page, "save-firm")
        expect(page.locator("#brand-name")).to_have_text("Test Associates")

        step("Add employee")
        go(page, base, "employees")
        click_action(page, "emp-new")
        fill_form(page, {"name": "Asha Rao", "email": "asha@example.com", "mobile": "9876543210"})
        save_modal(page)
        expect(page.locator("#emp-list")).to_contain_text("Asha Rao")

        step("Add service to catalogue")
        go(page, base, "billing/services")
        click_action(page, "svc-new")
        fill_form(page, {"name": "GST return filing", "sac": "998231", "fee": "2000"})
        save_modal(page)
        expect(page.locator("#view")).to_contain_text("GST return filing")

        step("1. Add a client")
        go(page, base, "clients")
        click_action(page, "new-client")
        fill_form(page, {"name": "Kumar Traders", "type": "Proprietorship", "pan": "ABCPK1234L", "gstin": "29ABCPK1234L1Z2", "mobile": "9123456780", "email": "kumar@example.com", "state": "Karnataka"})
        modal(page).locator('[name="assignedTo"]').select_option(label="Asha Rao")
        save_modal(page)
        expect(page.locator("#clients-list")).to_contain_text("Kumar Traders")

        step("Validation rejects a bad PAN")
        click_action(page, "new-client")
        fill_form(page, {"name": "Bad PAN Co", "type": "Individual", "pan": "123"})
        click_action(page, "form-save", ".modal-backdrop >> nth=-1")
        expect(modal(page).locator(".field.has-error")).to_have_count(1)
        click_action(page, "modal-close", ".modal-backdrop >> nth=-1")

        step("2-3. Refresh and confirm persistence")
        page.reload()
        page.wait_for_selector("#clients-list table")
        expect(page.locator("#clients-list")).to_contain_text("Kumar Traders")
        expect(page.locator("#clients-list")).to_contain_text("CL-0001")

        step("4. Create a lead")
        go(page, base, "leads")
        click_action(page, "new-lead")
        fill_form(page, {"name": "Meena Shah", "mobile": "9988776655", "email": "meena@example.com", "expectedFee": "15000"})
        save_modal(page)
        expect(page.locator("#leads-list")).to_contain_text("Meena Shah")

        step("5. Convert the lead into a client")
        click_action(page, "convert-lead")
        m = modal(page)
        expect(m.locator('[name="name"]')).to_have_value("Meena Shah")
        m.locator('[name="type"]').select_option("Individual")
        save_modal(page)
        page.wait_for_url("**/#/clients/*")
        expect(page.locator("#view")).to_contain_text("Converted from lead")
        go(page, base, "leads")
        expect(page.locator("#leads-list")).to_contain_text("Converted")

        step("6-7. Create a GST compliance record with a due date")
        go(page, base, "compliance/gst")
        click_action(page, "cmp-new")
        m = modal(page)
        m.locator('[name="clientId"]').select_option(label="Kumar Traders (CL-0001)")
        m.locator('[name="type"]').fill("GSTR-3B")
        m.locator('[name="period"]').fill("Mar 2026")
        m.locator('[name="dueDate"]').fill("2020-01-20")
        save_modal(page)
        expect(page.locator("#cmp-list")).to_contain_text("GSTR-3B")
        expect(page.locator("#cmp-list")).to_contain_text("Overdue")

        step("Add a calendar reminder")
        go(page, base, "calendar")
        page.locator('.page-header [data-action="cal-add"]').click()
        fill_form(page, {"title": "Call Kumar about documents"})
        save_modal(page)
        expect(page.locator(".cal")).to_contain_text("Call Kumar")

        step("8. Upload a document")
        sample = os.path.join(tmp, "bank-statement.txt")
        with open(sample, "w", encoding="utf-8") as f:
            f.write("Sample statement content for test\n")
        go(page, base, "documents")
        click_action(page, "doc-upload")
        with page.expect_file_chooser() as fc:
            click_action(page, "upl-pick", ".modal-backdrop >> nth=-1")
        fc.value.set_files(sample)
        m = modal(page)
        m.locator('[name="clientId"]').select_option(label="Kumar Traders (CL-0001)")
        m.locator('[name="category"]').select_option("Bank Statement")
        click_action(page, "upl-save", ".modal-backdrop >> nth=-1")
        expect(page.locator(".modal-backdrop")).to_have_count(0)
        expect(page.locator("#docs-list")).to_contain_text("bank-statement.txt")

        step("9. Verify the document")
        click_action(page, "doc-verify", "#docs-list")
        expect(page.locator("#docs-list")).to_contain_text("Verified")

        step("10-11. Create a task and assign an employee")
        go(page, base, "tasks")
        click_action(page, "task-new")
        m = modal(page)
        m.locator('[name="title"]').fill("Collect purchase invoices")
        m.locator('[name="clientId"]').select_option(label="Kumar Traders (CL-0001)")
        m.locator('[name="assignedTo"]').select_option(label="Asha Rao")
        m.locator('[name="dueDate"]').fill("2030-01-15")
        save_modal(page)
        expect(page.locator("#tasks-list")).to_contain_text("Asha Rao")
        go(page, base, "tasks/board")
        expect(page.locator(".kanban")).to_contain_text("Collect purchase invoices")

        step("12. Generate an invoice")
        go(page, base, "billing/new")
        page.select_option("#ed-client", label="Kumar Traders (CL-0001)")
        page.locator('#ed-lines [data-li="serviceId"]').first.select_option(label="GST return filing")
        page.wait_for_timeout(200)
        expect(page.locator("#ed-totals")).to_contain_text("2,360.00")
        page.locator('[data-action="ed-save"][data-mode="issue"]').click()
        page.wait_for_url("**/#/billing/invoice/*")
        expect(page.locator("h1")).to_contain_text("INV/")

        step("13. Record a partial payment")
        click_action(page, "inv-pay", ".page-header")
        fill_form(page, {"amount": "1000"})
        modal(page).locator('[name="mode"]').select_option("Cash")
        save_modal(page)

        step("14. Verify outstanding balance")
        expect(page.locator(".page-header")).to_contain_text("Partially Paid")
        expect(page.locator("#view")).to_contain_text("Rs 1,360.00")

        step("Overpayment is rejected")
        click_action(page, "inv-pay", ".page-header")
        fill_form(page, {"amount": "5000"})
        click_action(page, "form-save", ".modal-backdrop >> nth=-1")
        expect(page.locator(".toast--error")).to_contain_text("exceeds")
        click_action(page, "modal-close", ".modal-backdrop >> nth=-1")

        step("Dashboard shows live figures")
        go(page, base, "dashboard")
        expect(page.locator(".stats")).to_contain_text("2")
        expect(page.locator(".chart svg")).to_have_count(1)

        step("15. Export a backup")
        go(page, base, "settings/data")
        with page.expect_download() as dl:
            click_action(page, "backup-full")
        backup_path = os.path.join(tmp, "backup.json")
        dl.value.save_as(backup_path)
        with open(backup_path, encoding="utf-8") as f:
            backup = json.load(f)
        assert backup["app"] == "ca-firm-manager"
        assert len(backup["data"]["clients"]) == 2, backup["counts"]
        assert len(backup["data"]["files"]) == 1

        step("Delete all data")
        click_action(page, "wipe-all")
        click_action(page, "confirm-ok", ".modal-backdrop >> nth=-1")
        modal(page).locator('[name="value"]').fill("DELETE")
        click_action(page, "prompt-ok", ".modal-backdrop >> nth=-1")
        page.wait_for_timeout(500)
        go(page, base, "clients")
        expect(page.locator("#clients-list")).to_contain_text("No clients yet")

        step("16. Restore the backup")
        go(page, base, "settings/data")
        with page.expect_file_chooser() as fc:
            click_action(page, "restore-pick")
        fc.value.set_files(backup_path)
        click_action(page, "restore-replace", ".modal-backdrop >> nth=-1")
        modal(page).locator('[name="value"]').fill("REPLACE")
        click_action(page, "prompt-ok", ".modal-backdrop >> nth=-1")
        expect(page.locator(".modal-backdrop").last).to_contain_text("Restore complete")
        click_action(page, "modal-close", ".modal-backdrop >> nth=-1")

        step("17. Verify records and relationships")
        go(page, base, "clients")
        expect(page.locator("#clients-list")).to_contain_text("Kumar Traders")
        page.locator("#clients-list a", has_text="Kumar Traders").click()
        page.wait_for_selector(".tabs")
        page.locator(".tabs a", has_text="Invoices").click()
        expect(page.locator("#view")).to_contain_text("Partially Paid")
        page.locator(".tabs a", has_text="Documents").click()
        expect(page.locator("#view")).to_contain_text("bank-statement.txt")
        page.locator(".tabs a", has_text="Compliance").click()
        expect(page.locator("#view")).to_contain_text("GSTR-3B")
        page.locator(".tabs a", has_text="Tasks").click()
        expect(page.locator("#view")).to_contain_text("Collect purchase invoices")
        go(page, base, "documents")
        click_action(page, "doc-preview", "#docs-list")
        expect(modal(page)).to_contain_text("Sample statement content")
        click_action(page, "modal-close", ".modal-backdrop >> nth=-1")

        step("Set a 4-digit PIN")
        go(page, base, "settings/security")
        click_action(page, "pin-set")
        m = modal(page)
        m.locator('[name="pin"]').fill("2580")
        m.locator('[name="confirm"]').fill("2581")
        click_action(page, "pin-save", ".modal-backdrop >> nth=-1")
        expect(m.locator(".field__error")).to_contain_text("do not match")
        m.locator('[name="confirm"]').fill("2580")
        click_action(page, "pin-save", ".modal-backdrop >> nth=-1")
        code = page.locator(".recovery-code").inner_text(timeout=10000).strip()
        assert len(code) == 14, code
        click_action(page, "code-saved", ".modal-backdrop >> nth=-1")
        expect(page.locator(".modal-backdrop")).to_have_count(0)
        expect(page.locator("#view")).to_contain_text("PIN lock")
        expect(page.locator("#view")).to_contain_text("Change PIN")

        step("Backup does not contain the PIN hash")
        go(page, base, "settings/data")
        with page.expect_download() as dl:
            click_action(page, "backup-lite")
        lite_path = os.path.join(tmp, "backup-lite.json")
        dl.value.save_as(lite_path)
        with open(lite_path, encoding="utf-8") as f:
            assert "pinHash" not in f.read()

        step("Lock screen on reload, wrong then correct PIN")
        page.reload()
        lock = page.locator(".overlay .pin-pad")
        expect(lock).to_be_visible(timeout=10000)
        expect(page.locator("#view")).to_be_empty()
        page.keyboard.type("1111")
        expect(page.locator(".pin-message")).to_contain_text("Incorrect PIN")
        page.keyboard.type("2580")
        expect(page.locator(".overlay")).to_have_count(0, timeout=10000)
        expect(page.locator("h1")).to_have_text("Settings")

        step("Lock now keeps the open page and unlocks with the keypad")
        go(page, base, "clients")
        click_action(page, "toggle-profile")
        click_action(page, "lock-now", "#profile-panel")
        expect(lock).to_be_visible()
        for k in "2580":
            page.locator(f'.pin-key[data-key="{k}"]').click()
        expect(page.locator(".overlay")).to_have_count(0, timeout=10000)
        expect(page.locator("#clients-list")).to_contain_text("Kumar Traders")

        step("Recovery code removes a forgotten PIN")
        page.reload()
        expect(lock).to_be_visible(timeout=10000)
        page.locator('.pin-link[data-key="forgot"]').click()
        page.locator('.overlay [name="code"]').fill(code.lower())
        page.locator('.overlay button[type="submit"]').click()
        expect(page.locator(".overlay")).to_have_count(0, timeout=10000)
        go(page, base, "settings/security")
        expect(page.locator("#view")).to_contain_text("Set PIN")

        step("PIN chosen on the startup page is not asked again straight away")
        fresh = browser.new_context(viewport={"width": 1280, "height": 800})
        fp = fresh.new_page()
        fp.on("pageerror", lambda e: errors.append(f"fresh pageerror: {e}"))
        fp.goto(base)
        fw = fp.locator(".overlay form[data-welcome]")
        fw.locator('[name="name"]').fill("Second Firm")
        fw.locator('button[type="submit"]').click()
        fp.locator('[name="pin"]').fill("4826")
        fp.locator('[name="confirm"]').fill("4826")
        fp.locator('[data-action="pin-save"]').click()
        fp.locator('[data-action="code-saved"]').click()
        expect(fp.locator("h1")).to_have_text("Dashboard")
        expect(fp.locator(".overlay")).to_have_count(0)
        fp.reload()
        expect(fp.locator(".overlay .pin-pad")).to_be_visible(timeout=10000)
        fresh.close()

        step("Mobile layout")
        mobile = browser.new_context(viewport={"width": 390, "height": 844}, is_mobile=True)
        mp = mobile.new_page()
        mp.on("pageerror", lambda e: errors.append(f"mobile pageerror: {e}"))
        mp.goto(f"{base}#/dashboard")
        mp.locator('.overlay [data-w="skip"]').click(timeout=10000)
        mp.wait_for_selector("#view h1")
        expect(mp.locator(".topbar__menu")).to_be_visible()
        mp.click(".topbar__menu")
        expect(mp.locator("#app")).to_have_class("app is-nav-open")
        overflow = mp.evaluate("document.documentElement.scrollWidth - window.innerWidth")
        assert overflow <= 1, f"horizontal overflow {overflow}px on mobile"
        mp.screenshot(path=os.path.join(tmp, "mobile-dashboard.png"), full_page=True)
        page.screenshot(path=os.path.join(tmp, "desktop-documents.png"), full_page=True)
        mobile.close()

        browser.close()

    print(f"\nScreenshots and downloads: {tmp}")
    if errors:
        print("\nBrowser errors:")
        for e in errors:
            print("  ", e)
        sys.exit(1)
    print(f"All {len(steps)} steps passed with no console errors.")


if __name__ == "__main__":
    main()
