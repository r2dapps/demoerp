# Deployment

The application is a set of static files. Any web server that serves them over `https://` or `http://localhost` with correct MIME types works. There is no build step.

## Local machine

```
python serve.py           # http://127.0.0.1:8080/
python serve.py 9000      # another port
```

`serve.py` binds to 127.0.0.1 only, so other machines on the network cannot reach it.

Data is tied to the exact origin (scheme + host + port). `http://127.0.0.1:8080` and `http://localhost:8080` are different origins with separate data. Always open the same address.

## GitHub Pages

1. Push the repository (the project root contains `index.html`).
2. Repository Settings > Pages > Deploy from branch > `main` / root.
3. Open `https://<user>.github.io/<repo>/`.

All paths are relative, so a sub-path works. Each person who opens the site has their own separate data in their own browser. A public GitHub Pages site exposes the application code (not data) to anyone; this is acceptable because no secrets are in the code.

## Office intranet / internal server

Serve the folder from Nginx, IIS or Apache on an internal hostname with HTTPS. Recommended response headers (the page already sets a Content-Security-Policy through a meta tag; a header is stronger):

```
Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' https:; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=()
```

Nginx MIME check: `.js` must be served as `text/javascript` (default `mime.types` already does this).

## Changing the Content-Security-Policy

`index.html` contains the policy. `connect-src` allows `https:` and localhost for integration proxies. If you add a CDN-loaded SDK (Firebase), add its origin to `script-src` and `connect-src`.

## Updating the application

Replace the files. Data in IndexedDB is kept. If a release changes `SCHEMA_VERSION`, the migration in `adapters/indexeddb.js` runs on next load; other open tabs are asked to reload. Download a backup before upgrading.

## Browser support

Current Chrome, Edge, Firefox and Safari (desktop and mobile). Requires ES modules, IndexedDB with Blob storage, `crypto.randomUUID` or `crypto.getRandomValues`. Private browsing modes may block or wipe IndexedDB.
