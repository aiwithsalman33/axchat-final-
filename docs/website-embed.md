# Website embed forms

Keep your website's own form (a contact form, a quote calculator, anything) and send every submission into the CRM. Each one becomes a **lead**, a **contact** (when there is a phone number) and, if you want, a **deal**. Each is tagged with the form's name and starts your **automations**.

This is different from a hosted form (`/f/<id>`), which the CRM builds and shows. With an embed form, your site keeps its look and its fields. The CRM receives whatever the site sends, and you decide where each field goes.

## Setup (about five minutes)

Go to **Forms → New website form**. The wizard has four steps:

1. **Basics.** A name, the kind of form (contact form, quote or calculator, other) and your website's address, e.g. `https://www.example.com`. Only listed sites can send submissions. If your site works both with and without `www.`, add both, or add `https://*.example.com` to accept every subdomain (it does not include `example.com` itself). `http://localhost:3000` works only if you add it.
2. **In the CRM.** Lead, **Add to Deals** (pipeline and stage, or **+ New pipeline…**), tags, who it is assigned to, captcha, WhatsApp consent text and how long responses are kept.
3. **Capture.** How the script finds your form (see below). The default, **Attribute**, is the safest.
4. **Install.** The form is created. Pick your platform (HTML, React / Vite, Next.js, WordPress, Webflow / Wix / Shopify), copy the snippet and paste it. Then click **Send test submission** or submit your real form once. The wizard shows **Script detected on &lt;site&gt;** as soon as a page with the script loads, and **Last received** when a submission arrives.

Everything is editable later in the form's **Embed on website** tab.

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

The tab shows:

- **Active / Paused**, and **Script detected on &lt;site&gt;** (or that no script has been seen yet). The Forms list shows the same (Active, Paused or No script detected) with the number held as spam.
- **Last received**, marked when it was a test or spam.
- **This month's website submissions** for the whole workspace against its quota.
- **Not added to the CRM**: responses that were stored but whose contact, lead or deal failed, with **Try again**. Agents can retry, here or on each response.
- **Activity**: who created, edited, paused, resumed, rotated or deleted the form (admins only).

**Pause** stops storing submissions at once. Your site still gets a normal `200 { ok: true }` reply, so visitors see nothing wrong. **Resume** takes them again.

**Send test submission** stores a clearly marked test ("Test lead (CRM test)", `test@example.com`, no phone, so no contact) through the same path as a real one. Tests are flagged on the response and as **Test** in Leads.

## Security

- **Workspace.** The workspace always comes from the form row found by its public id. Nothing in the request can choose a workspace, and a submission can never read or write another workspace's data.
- **No secret in the snippet.** The public id only identifies the form; it grants nothing else.
- **Allowed websites.** Requests are accepted only from listed sites. A site must match exactly on scheme, host and port, or be a subdomain of a `*.` entry with the same scheme and port. The CRM echoes the site's own address in the CORS header, never `*`, and answers the preflight. Anything else gets 403.
- **New public ID.** **New public ID** in the Install section changes the id at once. Every snippet with the old id stops working (it is answered like an unknown form), so paste the new snippet.
- **Roles.** Only admins and owners create, edit, pause, rotate or delete forms and send tests. Agents and viewers can see responses; agents can mark spam and retry failed ones.
- **Rate limits and size.** Each IP address can send 10 submissions a minute and 50 a day to a form. Each form takes at most 300 a minute from all IPs together. Each workspace has a monthly quota (`EMBED_MONTHLY_QUOTA`, default 10,000); past it, submissions get `429 quota_exceeded`. Requests over 64 KB are refused. At most 60 fields are kept, 5,000 characters each. HTML is removed and every value is validated.
- **Spam.** A bot that fills the hidden `website` honeypot, or submits less than 2 seconds after the page loaded, is stored as spam. It gets the same success reply, so it can't tell.
- **Captcha.** You can require Cloudflare Turnstile. Turn it on only if your form already shows the Turnstile widget with this workspace's site key.
- **Logs and audit.** Answers are never written to server logs or to the audit log; the audit log records ids and setting names only.

## Troubleshooting

| What you see | What to check |
| --- | --- |
| "No script detected" | The snippet is on the page and the page's address is in **Allowed websites** (with or without `www.`). Add `data-debug="true"` and open the browser console. |
| Detected, but nothing received | Attribute mode: the `<form>` has `data-axchat="PUBLIC_ID"`. Selector mode: `data-selector` matches the form. Your form must fire a real `submit`; for custom widgets, call `window.axchat.submit`. |
| 403 in the network tab | The site isn't listed, or the public id was changed (paste the new snippet). |
| 429 `quota_exceeded` | The workspace used this month's website submissions. Raise `EMBED_MONTHLY_QUOTA` on the server. |
| Phone or email not recognised | Set it in **Field mapping**. |
| "Not added to the CRM" | Read the error, fix the cause (e.g. a deleted pipeline), then **Try again**. |

## The endpoints, for developers

`POST https://YOUR-CRM/api/embed/PUBLIC_ID/submit` (and `OPTIONS` for CORS preflight)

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
