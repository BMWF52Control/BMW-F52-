# StarLine Open API integration

The StarLine adapter is intentionally fail-closed until StarLine approves the Open API application and provides the applicable authorization and endpoint documentation.

## Server environment

After approval, configure these values in the hosting provider's secret/environment settings (Render), not in GitHub and not in the browser:

- `STARLINE_APP_ID`
- `STARLINE_APP_SECRET`

Do not commit real credentials or paste them into chat.

## Current endpoints

- `GET /api/starline/status` — reports whether the two credential variables are present. It never returns their values.
- `GET /api/starline/vehicle` — returns HTTP 503 with `STARLINE_ADAPTER_PENDING` until the approved API authorization flow and endpoint mapping are implemented.

## Activation checklist after approval

1. Review the exact API version, authorization flow, scopes, device/account binding, rate limits, and command restrictions in StarLine's approved documentation.
2. Implement token acquisition and refresh on the server only.
3. Add server-side timeouts, rate limiting, and safe error handling.
4. Implement read-only vehicle telemetry first and validate it against the StarLine account.
5. Add commands only after their documented parameters and safety constraints are verified.
6. Never expose the App Secret or access tokens to the PWA.

No live StarLine requests or vehicle commands are made by this foundation.
