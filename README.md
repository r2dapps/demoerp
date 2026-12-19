# demoerp — CA Firm Manager

Local-first CA Firm Management applications for Indian CA practices (INR, IST, April–March FY/AY), built with zero build tools and IndexedDB persistence. Production starts empty with zero demo data.

## Repository Structure

Both implementations live in permanent folders on `main` so GitHub Pages can serve both URLs simultaneously without switching Pages settings:

| Folder | Status | GitHub Pages URL | Notes |
| --- | --- | --- | --- |
| `G_CA_ERP/` | Ready | `https://r2dapps.github.io/demoerp/G_CA_ERP/` | Vanilla JS ES Modules, IndexedDB v1 behind `StorageAdapter` contract, optional 4-digit PIN lock, startup setup screen |
| `C_CA_ERP/` | In progress | `https://r2dapps.github.io/demoerp/C_CA_ERP/` | Local development in progress (not yet committed or pushed) |

## Branch Strategy

- `main`: Repository overview (`README.md`) plus permanent `G_CA_ERP/` and `C_CA_ERP/` folders for live GitHub Pages hosting.
- `gemini`: Development branch for `G_CA_ERP/`.
- `claude`: Local branch initialized for `C_CA_ERP/` work (not pushed yet).

## Local Run (`G_CA_ERP`)

On Windows, use the included server so `.js` modules are served with the required `text/javascript` MIME type:

```powershell
python G_CA_ERP/serve.py 8080
```

Open `http://localhost:8080`.

## GitHub Pages Setup

In **Settings → Pages**:
- Source: **Deploy from a branch**
- Branch: **`main`**, Folder: **`/ (root)`**

## Data & Security Notes

- All core features operate in manual mode offline using browser IndexedDB.
- External integrations (WhatsApp, Email, AI, OCR, Payment Gateway, n8n) are disabled by default and require a secure user-hosted backend proxy for private API credentials.
- No demo or placeholder records are loaded in production builds.
- Local browser data is tied to the origin and device; export JSON backups regularly from Settings.
