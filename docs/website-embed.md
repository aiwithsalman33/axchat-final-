# Website embed forms

Keep your website's own form (a contact form, a quote calculator, anything) and send every submission into the CRM. Each one becomes a **lead**, a **contact** (when there is a phone number) and, if you want, a **deal**. Each is tagged with the form's name and starts your **automations**.

This is different from a hosted form (`/f/<id>`), which the CRM builds and shows. With a website form, your site keeps its look and its fields. The CRM receives whatever the site sends, and you decide where each field goes.

There are two ways to send submissions. Pick one per form; both lead to the same place.

| | **From my website (browser script)** | **From my server (webhook)** |
| --- | --- | --- |
| Best for | WordPress, Wix, Webflow, Shopify, plain HTML, React and Next.js pages | A Node or PHP backend (shared hosting included), Firebase functions, Zapier, Make, n8n |
| You add | A `<script>` tag on the page | One HTTP POST from your server |
| Proves who is sending | The page's address (**Allowed websites**) | A secret (`Authorization: Bearer whsec_…`) |
| Needs an `Origin` header | Yes | No |

Field mapping, deals, tags, the assignee, automations, pause and the activity log work the same for both.

## Setup (about five minutes)

Go to **Forms → New website form**. The wizard's steps:

1. **Basics.** A name and the kind of form (contact form, quote or calculator, other).
2. **Connection: "How will the data be sent?"** Choose **From my website (browser script)** or **From my server (webhook)**. For the script, add your website's address, e.g. `https://www.example.com` (see [Allowed websites](#allowed-websites)). The webhook needs no address.
3. **In the CRM.** Lead, **Add to Deals** (pipeline and stage, or **+ New pipeline…**), tags, who it is assigned to, captcha (script only), WhatsApp consent text and how long responses are kept.
4. **Capture** (script only). How the script finds your form (see below). The default, **Attribute**, is the safest.
5. **Install.** The form is created.
   - Script: pick your platform (HTML, React / Vite, Next.js, WordPress, Webflow / Wix / Shopify), copy the snippet and paste it. The wizard shows **Script detected on &lt;site&gt;** as soon as a page with the script loads.
   - Webhook: the wizard shows the URL and the **secret, once**. Copy it now. Then pick a sample (cURL, Node.js, PHP, Firebase / Express, Zapier / Make / n8n) and add it to your server. See [Server webhook](#server-webhook).

   Then click **Send test submission** or send a real one. **Last received** appears when it arrives.

Everything can be changed later in the form's **Embed on website** tab, including the connection method.

## Allowed websites

The browser script is accepted only from listed sites. The browser sends the page's **origin** (`scheme://host[:port]`, never the path), and it must match an entry exactly:

- `https://example.com` and `https://www.example.com` are **different sites**. When you add one, the tab offers the other as a one-click chip (**Also add https://www.example.com**).
- `https://*.example.com` accepts every subdomain (`www.`, `shop.` …) but **not** `example.com` itself. The tab warns you and offers the bare domain as a chip.
- `http://` and `https://` are different, and so are ports. `http://localhost:3000` works only if you add it.
- Whatever you type is cleaned up: `www.Example.com/contact` becomes `https://www.example.com`.

**Test from this domain**: paste the address of the page with your form. The tab shows **Your browser sends https://…** (the exact value the CRM compares) and whether it is accepted. If it isn't, it says why (www, `*.`, http/https, port, not listed) and offers to add it.

## Capture modes

### Attribute (recommended)

```html
<script src="https://YOUR-CRM/embed.js" async></script>

<form data-axchat="PUBLIC_ID"> … </form>
```

Only forms with `data-axchat` are captured. Other forms on the page (newsletter, search, login) are never touched. Forms added later (single-page apps) are captured too, because the script listens on the document.

### CSS selector

```html
<script src="https://YOUR-CRM/embed.js" data-form="PUBLIC_ID" data-selector="#contact-form" async></script>
```

Use this for forms you can't edit. The selector must point at your form. A broad selector like `form` matches every form on the page, so the tab warns you; use an id or class. Without `data-selector`, the script captures only `data-axchat` forms.

### From your code (calculators, multi-step forms, apps)

```html
<script src="https://YOUR-CRM/embed.js" async></script>
<script>
  window.axchat = window.axchat || { q: [], submit: function () { var a = arguments; return new Promise(function (r) { window.axchat.q.push([a, r]) }) } };
  window.axchat.submit('PUBLIC_ID', {
    name: 'Visitor name',
    phone: '+1 555 0100',
    product: 'Option chosen',
    estimate_total: 1200
  }).then(function (result) { /* { ok: true, reference: 'AB12CD34' } or { ok: false } */ });
</script>
```

`submit()` always returns a promise that resolves. It never throws or rejects. The first line queues calls made before the script has loaded.

**Multi-step forms.** Use one id for the whole visit (8–64 letters, digits, `-` or `_`; `window.axchat.id()` makes one once the script has loaded) and pass it on every step: `window.axchat.submit('PUBLIC_ID', fields, { submission_id: id })`. For 24 hours, later steps merge into the same response (the latest value of each field wins). The lead, contact and deal are filled in as details arrive, without a second deal, notification or automation run.

### In React and Next.js

- **React / Vite:** add the script to `index.html`, put `data-axchat="PUBLIC_ID"` on the form element, keep your own `onSubmit`.
- **Next.js:** `<Script src="https://YOUR-CRM/embed.js" strategy="afterInteractive" />` from `next/script` in the layout, and `data-axchat` on the form. The script listens in the capture phase, so it reads the fields even when your handler calls `preventDefault()`.

The tab shows the exact snippet for each platform, with your public id.

## What the script does

- It reads the fields when the form is submitted and sends them in the background (`fetch` with `keepalive`, falling back to `sendBeacon`). It never stops, delays or changes your form's own submit; if sending fails, nothing happens on the page.
- It sends each field's label, type and `autocomplete` value with it, so the CRM can recognise a phone or email field that has an odd name.
- It skips passwords, files, buttons, disabled fields, hidden security tokens (CSRF, nonces), and card fields (`autocomplete="cc-…"`, names like `card_number` or `cvv`). A Cloudflare Turnstile widget's answer is sent as the captcha.
- Pressing submit twice with the same answers within 10 seconds sends them once.
- Once per browser session it pings the CRM, which records that the script is installed and on which site. No visitor data is sent.
- `data-debug="true"` on the script tag logs what it does in the browser console.
- `/embed.js` is a static file of under 5 KB with no dependencies, cached for an hour.

## Server webhook

Send each submission from your own server with one HTTP POST. There's no `Origin` or CORS check, so it works from a Node API, PHP on shared hosting, a Firebase function, or Zapier, Make and n8n.

```
POST https://YOUR-CRM/api/hooks/website/PUBLIC_ID
Authorization: Bearer whsec_…
Content-Type: application/json
```

The form's **Embed on website** tab shows the exact URL, the secret controls and ready-made samples with your URL in them. The samples use the placeholder `whsec_YOUR_SECRET`; keep the real secret in an environment variable or a config file on your server, never in browser code.

### Authentication

Use one of these:

- **Secret (simplest).** `Authorization: Bearer whsec_…`, or the header `X-Webhook-Secret: whsec_…` if your tool can't set `Authorization`.
- **Signature.** Don't send the secret at all. Send `X-Timestamp` (Unix seconds or milliseconds) and `X-Signature: sha256=<hex>`, where `<hex>` is HMAC-SHA256 of `<X-Timestamp>.<raw body>`. The HMAC key is the **SHA-256 hex digest of your secret** (not the secret itself). Requests older or newer than 5 minutes are refused. A signed request without an `external_id` uses its signature as the id, so a replay of the same request is stored once.

  ```js
  const key = crypto.createHash('sha256').update(secret).digest('hex')
  const ts = String(Math.floor(Date.now() / 1000))
  const sig = crypto.createHmac('sha256', key).update(`${ts}.${body}`).digest('hex')
  // headers: { 'X-Timestamp': ts, 'X-Signature': `sha256=${sig}` }
  ```

  The key is the hash because the CRM stores only the hash. Trade-off: anyone who could read the CRM's database with the server's own role could sign requests. Bearer mode only needs the hash to *check* a secret, so it doesn't have this property. Both are safe for normal use; pick bearer unless your tool prefers signatures.

**Make the secret** in the wizard (it's made with the form) or with **Make secret** in the tab. It is shown **once**. If you lose it, click **Rotate secret**: a new one is shown and the old one stops working at once.

A wrong public id, a missing or wrong secret, a stale signature, a paused form and a deleted form all get the **same** `401 {"ok":false,"error":"unauthorized"}`. The real reason is shown to the form's admins in **Blocked requests**.

### Body

JSON (`application/json`) or a normal form post (`application/x-www-form-urlencoded`), up to 256 KB.

Wrapped:

```json
{
  "fields": { "name": "Asha", "phone": "+91 98000 00000", "quote": { "total": 1200, "items": [{ "name": "Logo" }] } },
  "external_id": "order-1001",
  "source": "zapier",
  "submitted_at": "2026-12-14T09:30:00Z"
}
```

Or flat: `{ "name": "Asha", "phone": "+91 98000 00000", "message": "Hi" }`. In a flat body every key except `external_id`, `submission_id`, `source`, `submitted_at`, `page_url`, `utm` and `utm_*` is a field.

- **Nothing is dropped.** Nested objects become dot keys (`quote.total`). A list of plain values stays one field (`"tags": ["a","b"]` → `a, b`). A list of objects becomes `quote.items.0.name`. PHP-style keys work too: `quote[total]` → `quote.total`. In the CRM the dots become underscores (`quote_total`), so you can map them in **Field mapping** like any other field. At most 95 fields per submission; passwords and card fields are never stored.
- **`external_id`** (optional, any string or number up to 500 characters, e.g. an order or entry id) makes the call **idempotent**: a repeat with the same id doesn't make a second lead. Within 24 hours of the first, a repeat **merges** into the same response (the newest value of each field wins), filling in the lead, contact and deal without a second notification or automation run.
- **`source`** becomes the UTM source when you don't send `utm_source`.
- **`submitted_at`** (ISO date or Unix time) is used if it's within the last 7 days; otherwise the arrival time is used.
- Spam checks (honeypot, timing, captcha) don't apply to the webhook. Size limits, rate limits and the workspace's monthly quota do.

The submission goes through exactly the same steps as a browser-script one: field mapping, lead, contact (with a phone), deal, tags, assignee, automations. The tab's **Last received** line shows it came from your server.

### Replies

| Status | Body | Meaning |
| --- | --- | --- |
| 200 | `{"ok":true,"response_id":"…","reference":"AB12CD34"}` | Stored, or merged into an earlier submission with the same `external_id` |
| 400 | `{"ok":false,"error":"…"}` | Not JSON or a form post, or no fields |
| 401 | `{"ok":false,"error":"unauthorized"}` | Wrong URL or secret, stale signature, paused or deleted form |
| 413 | `{"ok":false,"error":"too_large"}` | Over 256 KB |
| 429 | `{"ok":false,"error":"rate_limited"}` or `"quota_exceeded"` | Too many (see `Retry-After`), or the workspace's monthly quota is used |

Retry on 429 and 5xx; don't retry 400, 401 or 413 without fixing the request.

### Samples

The tab has copy-ready samples with your URL: cURL, Node.js (`fetch`, with an `axios` line), PHP, Firebase / Express, and notes for Zapier / Make / n8n. The PHP one, for example, works on shared hosting such as Hostinger, because it needs only PHP's built-in cURL extension:

```php
<?php
$url = "https://YOUR-CRM/api/hooks/website/PUBLIC_ID";
$secret = getenv('CRM_WEBHOOK_SECRET') ?: 'whsec_YOUR_SECRET';
$body = json_encode([
  'external_id' => $orderId ?? null,
  'fields' => ['name' => $_POST['name'] ?? '', 'email' => $_POST['email'] ?? '', 'phone' => $_POST['phone'] ?? '', 'message' => $_POST['message'] ?? ''],
]);
$ch = curl_init($url);
curl_setopt_array($ch, [
  CURLOPT_POST => true,
  CURLOPT_POSTFIELDS => $body,
  CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $secret],
  CURLOPT_RETURNTRANSFER => true,
  CURLOPT_TIMEOUT => 10,
]);
$response = curl_exec($ch);
$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);
if ($status !== 200) error_log('CRM webhook failed: ' . $status . ' ' . $response);
```


## Field mapping

Out of the box the CRM recognises fields by their `autocomplete` value, their type (`email`, `tel`), their name and their label, in that order:

| Contact field | Recognised as |
| --- | --- |
| Name | `name`, `full_name`, `your-name` …; or `first_name` + `last_name` |
| Email | `type="email"`, `autocomplete="email"`, `email`, `mail` … |
| Phone | `type="tel"`, `autocomplete="tel"`, `phone`, `mobile`, `whatsapp`, `contact_number` … |
| Company / City | `company`, `organisation` … / `city`, `town` … |

Every other field is kept under its own name in **Other details**.

The **Field mapping** table in the tab lists the fields your site actually sent (from the last 50 real submissions) and what the CRM detected. You can choose where each one goes:

- a contact field (full name, first or last name, email, phone, company, city)
- **Contact note**: the value is added as a note on the contact
- **WhatsApp consent**: a checkbox; a yes is stored with the consent text you set
- a **custom field** (or **+ New custom field…** to create one there)
- **Ignore**: never stored

Mapping applies to new submissions. It works for any site: nothing is written per customer.

The CRM converts phone numbers to international format using the workspace's default phone country. If a number can't be read, the CRM keeps it as typed on the lead.

## Deals

In the tab's CRM section, turn on **Add to Deals** and choose:

- **Pipeline and stage.** If you leave them empty, the deal goes to the first pipeline and its first stage.
- **Deal title**, e.g. `{{name}} – {{answers.product}}`. You can use `{{name}}`, `{{form}}` and `{{answers.<field name>}}`.
- **Deal value from**: the field that holds the amount (pick it from the fields your site sent). Values like `$ 1,200`, `₹ 96,000` and `1,20,000/-` are understood.

Each submission gets at most one deal, even when it is retried or merged: the deal is tied to the response's lead, which is unique. A merged step can fill in a missing contact, or a value on an open deal that has none; it never changes a deal your team has already worked on.

Open the deal from the response (**Open deal**) or from the Deals board, where you can filter by **Website forms**, **Meta leads** or **Other**.

## Automations

Automations with the **Form submitted** trigger, which you can limit to particular forms, run for website forms. Messages, deal titles and webhook bodies can use `{{answers.<field name>}}`, `{{form.title}}`, `{{lead.name}}`, `{{lead.phone}}` and `{{lead.email}}`.

A **Create deal** step works for a lead with no phone, and therefore no contact. **Add tag** and **Remove tag** steps skip such a lead ("skipped (no contact)") and the run carries on.

## Submissions without a phone number

A contact in this CRM is a WhatsApp number, so a submission with only an email doesn't create a contact. The phone requirement is not relaxed for website forms. You still get:

- the lead, marked **no phone** in Leads
- its deal
- a link to an existing contact with the same email, if there is one

## Status, pause and test

The tab and the Forms list show a status chip:

| Chip | Meaning |
| --- | --- |
| **Receiving** | Submissions are arriving. |
| **Script not detected** | Browser script: no page with the script has loaded yet. |
| **Waiting for first submission** | The script was seen (or the webhook is set up), but nothing has arrived yet. |
| **Last attempt blocked: &lt;reason&gt;** | The newest request was refused. See **Blocked requests**. |
| **Paused** | The form is paused. |

The tab also shows:

- **Script detected on &lt;site&gt;** (script), or whether a webhook secret is set (webhook).
- **Last received**, marked when it was a test, spam or from your server.
- **Blocked requests** (admins): the requests this form refused in the last 30 days (up to 50), each with a plain-English fix. For a refused website, one click adds it to **Allowed websites**. The sender only ever gets a generic error; the reason is shown here.
- **This month's website submissions** for the whole workspace against its quota.
- **Not added to the CRM**: responses that were stored but whose contact, lead or deal failed, with **Try again**. Agents can retry, here or on each response.
- **Activity**: who created, edited, paused, resumed or deleted the form, made a new public id or a new webhook secret (admins only).

**Pause** stops storing submissions at once. The browser script still gets a normal `200 { ok: true }` reply, so visitors see nothing wrong. The webhook gets the generic `401`, so your server can notice. **Resume** takes them again.

**Send test submission** stores a clearly marked test ("Test lead (CRM test)", `test@example.com`, no phone, so no contact) through the same path as a real one, as a script or a webhook submission depending on the connection. Tests are flagged on the response and as **Test** in Leads.

**What gets recorded as blocked:** a site not on the list, a wrong or missing secret, a paused form, spam, too many requests, a body over the size limit, and a body that can't be read. A request for an unknown or deleted public id can't be tied to a form, so it isn't recorded. The same refusal is recorded at most once every 10 seconds, so a flood can't fill the list. Only the reason, the method, the site (`scheme://host`) and a keyed hash of the IP are stored, never field values.

## Security

- **Workspace.** The workspace always comes from the form row found by its public id. Nothing in the request can choose a workspace, and a submission can never read or write another workspace's data.
- **No secret in the snippet.** The public id only identifies the form; it grants nothing else.
- **Webhook secrets.** One per form: 32 random bytes, shown once when made or rotated. Only its SHA-256 hash is stored, in a table that no workspace member can read (not even owners); requests are checked in constant time. **Rotate secret** replaces it at once. A secret or public id works for exactly one form in one workspace.
- **Allowed websites.** Requests are accepted only from listed sites. A site must match exactly on scheme, host and port, or be a subdomain of a `*.` entry with the same scheme and port. The CRM echoes the site's own address in the CORS header, never `*`, and answers the preflight. Anything else gets 403.
- **New public ID.** **New public ID** changes the id at once. Every snippet and webhook URL with the old id stops working (it is answered like an unknown form), so update your site or server.
- **Roles.** Only admins and owners create, edit, pause, rotate or delete forms, change the connection, make or rotate the webhook secret, see blocked requests and send tests. Agents and viewers can see responses; agents can mark spam and retry failed ones.
- **Rate limits and size.** Each IP address can send 10 submissions a minute and 50 a day to a form. Each form takes at most 300 a minute from all IPs together. Each workspace has a monthly quota (`EMBED_MONTHLY_QUOTA`, default 10,000); past it, submissions get `429 quota_exceeded`. Script requests over 64 KB are refused, and at most 60 fields are kept. Webhook requests may be up to 256 KB, with at most 95 fields; each IP can send 120 a minute to a form. Values are capped at 5,000 characters each, HTML is removed and every value is validated.
- **Spam.** A bot that fills the hidden `website` honeypot, or submits less than 2 seconds after the page loaded, is stored as spam. It gets the same success reply, so it can't tell. The webhook skips these checks (a server has no page load and may send a `website` field); only the secret, size and rate limits apply.
- **Captcha.** You can require Cloudflare Turnstile. Turn it on only if your form already shows the Turnstile widget with this workspace's site key.
- **Logs and audit.** Answers are never written to server logs or to the audit log; the audit log records ids and setting names only.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| "Last attempt blocked: Website not allowed" | Open **Blocked requests**: it shows the exact site that was refused. Add it (one click), or use **Test from this domain**. The usual slip is `www.` vs no `www.`, or a `*.` entry without the bare domain. |
| "Script not detected" | The snippet is on the page and the page's address is in **Allowed websites** (with or without `www.`). Add `data-debug="true"` and open the browser console. |
| Webhook answers 401 | Check the URL (the public id) and the secret. If you rotated the secret, put the new one on your server. A paused form also answers 401. **Blocked requests** shows which it was. |
| Webhook answers 400 | Send JSON with `Content-Type: application/json`, or a normal form post, with at least one field. |
| A server request gets 403 from `/api/embed/…/submit` | That's the browser endpoint, which needs an allowed `Origin`. Servers use `/api/hooks/website/PUBLIC_ID` with the secret. |
| Detected, but nothing received | Attribute mode: the `<form>` has `data-axchat="PUBLIC_ID"`. Selector mode: `data-selector` matches the form. Your form must fire a real `submit`; for custom widgets, call `window.axchat.submit`. |
| 403 in the browser's network tab | The site isn't listed, or the public id was changed (paste the new snippet). |
| 429 `quota_exceeded` | The workspace used this month's website submissions. Raise `EMBED_MONTHLY_QUOTA` on the server. |
| Phone or email not recognised | Set it in **Field mapping**. |
| "Not added to the CRM" | Read the error, fix the cause (e.g. a deleted pipeline), then **Try again**. |

## The endpoints, for developers

The server webhook, `POST https://YOUR-CRM/api/hooks/website/PUBLIC_ID`, is described in [Server webhook](#server-webhook).

The browser script's endpoint is `POST https://YOUR-CRM/api/embed/PUBLIC_ID/submit` (and `OPTIONS` for CORS preflight).

The body can be JSON, sent as `application/json` or `text/plain`, or `application/x-www-form-urlencoded`:

```json
{
  "submission_id": "8-64 chars [A-Za-z0-9_-]",
  "fields": { "name": "…", "anything": "…" },
  "meta": { "anything": { "label": "Your mobile", "type": "tel", "autocomplete": "tel" } },
  "page_url": "https://www.example.com/contact",
  "referrer": "https://www.google.com/",
  "utm": { "utm_source": "google" },
  "website": "",
  "ts": 1765600000000,
  "elapsed_ms": 8000,
  "captcha": "turnstile token, when required"
}
```

In a form-encoded post, every key that isn't one of the envelope keys above is treated as a field.

| Status | Meaning |
| --- | --- |
| 200 | Stored, merged, held as spam, or the form is paused: `{ "ok": true, "reference": "AB12CD34" \| null }` |
| 400 | Not JSON or a form post, or the captcha is missing or failed |
| 403 | The site isn't on the form's list, or there is no such website form |
| 413 | The body is too large |
| 422 | No fields |
| 429 | Too many submissions (`Retry-After`), or `quota_exceeded` |

`POST https://YOUR-CRM/api/embed/PUBLIC_ID/ping` is the script's install ping. It always answers 204 with no body. Only a listed site gets CORS headers, and only its address and the time are stored.

## Quick start: send your form from your server

For a customer whose site posts its form to their own server (PHP, Node, Firebase …):

1. **Create the form.** In the CRM, open **Forms → New website form**. Give it a name (e.g. "Contact us") and pick the kind of form.
2. **Choose "From my server (webhook)"** on the **How will the data be sent?** step. Set what should happen in the CRM (pipeline, tags, who gets it), then click **Create form**.
3. **Copy the secret now.** It starts with `whsec_` and is shown only once. Store it on your server, e.g. as the environment variable `CRM_WEBHOOK_SECRET` or in your config file. Never put it in your website's HTML or JavaScript.
4. **Copy the sample** for your server (**PHP** for most shared hosting such as Hostinger, **Node.js** for a Node API, **Firebase / Express**, or the **Zapier / Make / n8n** settings). The URL is already filled in. Put the code where your form is handled, after your own processing, and change the field names to match your form.
5. **Send a test.** Click **Send test submission** in the CRM, then submit your real form once. Both show up under **Responses** and **Leads** within seconds, and the status changes to **Receiving**.

If nothing arrives, open the form's **Embed on website** tab: **Blocked requests** says what went wrong (usually a wrong secret) and how to fix it.
