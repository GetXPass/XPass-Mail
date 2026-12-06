# Mobile mail notifications

XPass HQ now has two mail-alert paths:

1. While HQ is open, the global mail socket shows an in-app alert on every page and a browser notification when the page is hidden.
2. When HQ is closed, Web Push can notify an enrolled device without delaying or blocking mail delivery.

## Production setup

Generate one VAPID key pair and configure these Worker secrets/variables in the production environment:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`
- `VAPID_SUBJECT` (use a monitored `mailto:` address)

The private key must never be placed in the Vue build or committed to Git. The public key is returned by the authenticated `/api/push/config` endpoint.

After deployment, each member enables notifications from the bell in HQ and accepts the browser prompt. Android browsers can receive push after enrollment. On iPhone/iPad, the member must first add XPass HQ to the Home Screen, open the installed app, and enable notifications there.

If VAPID is not configured, mail continues to be received normally and open-session alerts continue to work; closed-app push is reported as unavailable rather than failing mail delivery.
