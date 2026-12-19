# Demo data

The application ships empty and never creates sample records. For evaluation, training or screenshots, a separate fictional dataset is provided.

| File | Purpose |
|---|---|
| `demo/demo-backup.json` | A backup file containing a fictional firm, 4 employees, 6 clients, 3 leads (one converted), 12 compliance records, 4 tasks, 3 invoices with payments, communications, templates and a reminder |
| `demo/build_demo.py` | Regenerates the file with dates relative to today, so due dates and overdue items look current |

All names, PANs, GSTINs, phone numbers, bank details and email addresses are fictional and use reserved example domains. They must not be used for real filings or invoices.

## Loading the demo

Use a separate browser profile, a private window, or a different port (data is stored per origin), so the demo never mixes with real data.

1. Optional: `python demo/build_demo.py` to refresh dates.
2. Start the app on a separate port: `python serve.py 8090`.
3. Open `http://127.0.0.1:8090/`, go to Settings > Backup and data > Choose backup file, select `demo/demo-backup.json`.
4. Choose **Replace all data** and type `REPLACE`.

The demo contains no document files; upload your own test files to try the Documents module.

## Removing the demo

Settings > Backup and data > Delete all data, type `DELETE`. Or clear site data for that origin in the browser.

## Production

Do not deploy the `demo/` folder to a production site if you do not want it visible. It is not referenced by the application code.
