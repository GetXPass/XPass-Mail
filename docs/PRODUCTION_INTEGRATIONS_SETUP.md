# XPass production integrations setup

This checklist connects the integrations already implemented in XPass HQ. It does not deploy the application or run database migrations. Production secrets must be entered by an authorised XPass operator in the correct Cloudflare account.

## 1. Preflight

1. Confirm the Worker, D1 database, KV namespace, R2 bucket, custom domain and email bindings belong to XPass production.
2. Back up D1 and verify that the backup can be restored before applying migration `v3_60`.
3. Run `pnpm --dir mail-worker run check:integrations -- --env-file=.dev.vars` locally. The command reports only missing variable names and never prints secret values.
4. Keep every credential out of Git, screenshots, tickets and chat.

## 2. WhatsApp Business Cloud API

Create or select the XPass Meta app and its WhatsApp Business Account. Use the official XPass business number.

Configure these Worker secrets:

```text
WHATSAPP_ACCESS_TOKEN
WHATSAPP_APP_SECRET
WHATSAPP_VERIFY_TOKEN
WHATSAPP_PHONE_NUMBER_ID
```

Configure this non-secret variable if XPass needs a version other than the built-in default:

```text
WHATSAPP_API_VERSION=v22.0
```

Using Wrangler from `mail-worker`, an authorised operator can enter each secret interactively so it never appears in shell history:

```text
pnpm exec wrangler secret put WHATSAPP_ACCESS_TOKEN
pnpm exec wrangler secret put WHATSAPP_APP_SECRET
pnpm exec wrangler secret put WHATSAPP_VERIFY_TOKEN
pnpm exec wrangler secret put WHATSAPP_PHONE_NUMBER_ID
```

In Meta, register the production callback shown on **HQ → Connections → WhatsApp Business**. It ends in `/api/whatsapp/webhook`. Use the same verify token entered above and subscribe to the `messages` webhook field.

Validation:

- Meta webhook verification succeeds.
- An inbound test appears once in the shared inbox.
- The same Meta message ID cannot create a duplicate.
- Only members with **View WhatsApp** can open the inbox.
- Only members with **Send WhatsApp messages** can send.
- Only members with **Assign WhatsApp conversations** can change ownership.
- Only members with **Manage the WhatsApp inbox** can close or reopen conversations.
- Delivery status changes appear on outbound messages.
- A linked CRM contact opens from the conversation when the phone number matches.

## 3. Phone notifications

Generate one VAPID key pair in an approved local administrator environment. Configure:

```text
VAPID_PUBLIC_KEY
VAPID_PRIVATE_KEY
VAPID_SUBJECT=mailto:support@getxpass.net
```

Enter the public and private keys as Worker secrets. `VAPID_SUBJECT` may be a normal Worker variable. Never place the private key in the Vue application.

Validation:

- A member enables notifications from HQ and the subscription appears in D1.
- New mail produces one notification with a working HQ link.
- New WhatsApp produces one notification with a conversation link.
- A `404` or `410` push response removes the expired subscription.
- Mail receipt and webhook processing still succeed when push delivery fails.
- On iPhone/iPad, install HQ to the Home Screen before enabling notifications.

## 4. Self-hosted Reacher

Run Reacher in infrastructure controlled by XPass. The service must expose `POST /v0/check_email` to the Worker. Give it a private hostname or protect it with a network access layer. Some verification methods require outbound SMTP connectivity on port 25; confirm this with the hosting provider before relying on results.

Configure:

```text
REACHER_URL=https://reacher.internal.example
```

Do not add `/v0/check_email` to the variable; HQ appends that path. Configure retention so the verifier does not retain submitted lead addresses longer than necessary.

Validation:

- A valid test address returns a quality result on the CRM lead form.
- Timeout and service failure show “temporarily unavailable” but do not stop the lead from saving.
- The Connections page reports CRM email verification as connected only when `REACHER_URL` exists.

## 5. Access rollout

Use **Access Control → People** and review each person, not only the role name. For WhatsApp, decide all four controls separately: view, send, assign and manage. Confirm direct overrides do not contradict the intended baseline.

Control accounts (`rodney@getxpass.net`, `admin@getxpass.net`, and `lemaron@getxpass.net`) resolve the full permission catalogue and company scope. Test each real account after migration and before release.

## 6. Release order

1. Review and approve the code commit.
2. Rehearse migration `v3_60` on a staging copy.
3. Back up production D1.
4. Apply the reviewed migration.
5. Enter production secrets.
6. Register the Meta webhook.
7. Deploy through the protected release workflow.
8. Test login, mail receive/send, WhatsApp inbound/outbound, push, CRM lead save, roles and phone layouts.
9. Roll back the Worker if authentication or mail regresses. Database rollback requires the separately approved restore plan.
