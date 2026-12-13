# Website embed forms

Keep your website's own form (a contact form, a quote calculator, anything) and send every submission into the CRM. Each one becomes a **lead**, a **contact** (when there is a phone number) and, if you want, a **deal**. Each is tagged with the form's name and starts your **automations**.

This is different from a hosted form (`/f/<id>`), which the CRM builds and shows. With an embed form, your site keeps its look and its fields. The CRM receives whatever the site sends.

## Setup (about five minutes)

1. **Create the form.** Go to **Forms → New website form**, give it a name, and enter your website's address, e.g. `https://www.example.com`.
2. **Allow your site.** In the form's **Embed on website** tab, check **Allowed websites**. Only those exact addresses can send submissions. If your site works both with and without `www.`, add both. `http://localhost:3000` works only if you add it.
3. **Copy the snippet** from the same tab:
   - **A: Capture your form automatically.** Best for ordinary HTML, WordPress, Webflow and React forms. Change the CSS selector if you only want one form, e.g. `#contact-form`.
   - **B: Send from your own code.** Use this for calculators, multi-step widgets, or anything that doesn't submit a `<form>`.
4. **Paste it on your website.** Put it at the end of every page that has the form, just before the closing body tag. In WordPress, use a "Custom HTML" block or your theme's footer scripts.
5. **Test it.** Click **Send test submission**, then submit your real form once. **Last received** updates within 15 seconds. The submission shows under the form's **Responses**, in **Leads**, in **Contacts → Form leads** and on the **Deals** board.

## Snippet A: automatic capture

```html
<script src="https://YOUR-CRM/embed.js" data-form="PUBLIC_ID" data-selector="#contact-form" async></script>
```

- It listens for the form's `submit` event before your own code runs, reads the fields and sends them in the background (`fetch` with `keepalive`, falling back to `sendBeacon`).
- It never stops, delays or changes your form's own submit. If sending fails, nothing happens on the page.
- It skips passwords, file inputs, buttons, disabled fields and hidden security tokens (CSRF, nonces, captcha answers).
- A field without a `name` uses its `id`, `aria-label` or placeholder as its key.
- Pressing submit twice with the same answers within 10 seconds sends them once.
- `data-selector` may match several forms. Leave it out to capture every form on the page.
- Add `data-debug="true"` to log what it does in the browser console.

## Snippet B: send from your own code

```html
<script src="https://YOUR-CRM/embed.js" async></script>
<script>
  window.axchat = window.axchat || { q: [], submit: function () { var a = arguments; return new Promise(function (r) { window.axchat.q.push([a, r]) }) } };
  window.axchat.submit('PUBLIC_ID', {
    name: 'Ravi Kumar',
    phone: '9876543210',
    area_sqft: 1200,
    turf_type: 'Premium 40mm',
    estimate_total: 96000
  }).then(function (result) { /* { ok: true, reference: 'AB12CD34' } or { ok: false } */ });
</script>
```

`submit()` always returns a promise that resolves. It never throws or rejects. The first line queues calls made before the script has loaded.

## Which fields go where

The CRM recognises these field names, ignoring case, spaces and dashes:

| Contact field | Field names on your site |
| --- | --- |
| Name | `name`, `full_name`, `fullname`, `your-name`, `contact_name`; or `first_name` + `last_name` |
| Email | `email`, `mail`, `email_address`, `your-email` |
| Phone | `phone`, `mobile`, `tel`, `telephone`, `whatsapp`, `contact_number`, `phone_number` |
| Company / City | `company`, `organisation` … / `city`, `town`, `location` |

The CRM converts phone numbers to international format using the workspace's default phone country (+91, India, unless it has been changed). If a number can't be read, the CRM keeps it as typed on the lead.

**Every other field is kept**, under its own name, as **Other details**. You see it on the response, in the lead's answers, in the deal's notes, in exports and in webhooks (`form.submitted`, `lead.created`).

## Deals

In the tab's CRM section, turn on **Add to Deals** and choose:

- **Pipeline and stage.** If you leave them empty, the deal goes to the first pipeline and its first stage. Choose **+ New pipeline…** to create one with the standard stages (New lead → Won) without leaving the form.
- **Deal title**, e.g. `{{name}} – {{answers.turf_type}} turf`. You can use `{{name}}`, `{{form}}` and `{{answers.<field name>}}`.
- **Deal value from**: the field that holds the amount, e.g. `estimate_total`. Values like `₹ 96,000` and `1,20,000/-` are understood.

Each submission gets at most one deal, even when a submission is retried.

Meta lead ads work the same way. In **Settings → Meta Ads & Leads → Lead form fields**, open a form to set its **Add to Deals** switch (on by default), pipeline and stage. On the Deals board you can filter by **Website forms**, **Meta leads** or **Other**. Leads that arrived before a form sent them to Deals are added with **Add N leads**.

## Automations

Automations with the **Form submitted** trigger, which you can limit to particular forms, run for embed forms too. Messages, deal titles and webhook bodies can use:

- `{{answers.<field name>}}`
- `{{form.title}}`
- `{{lead.name}}`, `{{lead.phone}}`, `{{lead.email}}`

A **Create deal** step also works for a lead with no phone, and therefore no contact.

## Submissions without a phone number

A contact in this CRM is a WhatsApp number, so a submission with only an email doesn't create a contact. You still get:

- the lead, marked **no phone** in Leads
- its deal
- a link to an existing contact with the same email, if there is one

## Security

- **Allowed websites.** Requests are accepted only from the websites you list, matched exactly on scheme, host and port. The CRM sends the site's own address back in the CORS header, never `*`. Requests from any other site are refused (403).
- **Account.** The workspace always comes from the form. Nothing in the request can choose a workspace.
- **Rate limits and size.** Each IP address can submit to each form 5 times a minute and 50 times a day. Requests over 64 KB are refused. At most 60 fields are kept, 5,000 characters each. HTML is removed.
- **Spam.** A bot that fills the hidden `website` honeypot, or submits less than 2 seconds after the page loaded, is stored as spam. It gets the same success reply, so it can't tell.
- **Captcha.** You can require Cloudflare Turnstile under **Require a captcha**. Turn it on only if your form already shows the Turnstile widget with this workspace's site key. The token is sent as `captcha`, or as `cf-turnstile-response` in a form post.
- **Duplicates.** Each submission carries a random `submission_id`. If the same id arrives twice, the CRM stores it once and sends the same reply both times.
- **Logs.** Answers are never written to server logs.

## The endpoint, for developers

`POST https://YOUR-CRM/api/embed/PUBLIC_ID/submit` (and `OPTIONS` for CORS preflight)

The body can be JSON, sent as `application/json` or `text/plain`, or `application/x-www-form-urlencoded`:

```json
{
  "submission_id": "8-64 chars [A-Za-z0-9_-]",
  "fields": { "name": "…", "anything": "…" },
  "page_url": "https://www.example.com/contact",
  "referrer": "https://www.google.com/",
  "utm": { "utm_source": "google" },
  "website": "",
  "ts": 1765600000000,
  "elapsed_ms": 8000
}
```

In a form-encoded post, every key that isn't one of the envelope keys above is treated as a field.

| Status | Meaning |
| --- | --- |
| 200 | Stored, or held as spam, or a repeat: `{ "ok": true, "reference": "AB12CD34" \| null }` |
| 400 | Not JSON or a form post, or the captcha is missing or failed |
| 403 | The site isn't on the form's list, or there is no such embed form |
| 410 | The form is closed |
| 413 | The body is too large |
| 422 | No fields |
| 429 | Too many submissions; wait for `Retry-After` |

`/embed.js` is a static file of under 4 KB with no dependencies. It is cached for an hour.
