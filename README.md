# Postal Flow Canary Frontend

React operator dashboard for the Postal Flow Canary observability demo.

## Local Development

```bash
npm install
npm run dev
```

Default local URL: `http://127.0.0.1:5173`.

The dashboard expects the API at `VITE_POSTAL_API_BASE_URL`; by default it uses
`http://127.0.0.1:8787`.

## Verification

```bash
npm run typecheck
npm test
npm run build
```

## Observability Exercises

The dashboard can trigger parcel-flow scenarios and boundary failures:

- API unreachable browser network failure
- backend exception
- slow API response
- malformed JSON
- upstream `502`
- upstream `504`
- heartbeat ok/fail
- frontend runtime crash

Frontend hosting down is tested with an uptime monitor against the deployed web
URL, not from inside the already-loaded React app.
