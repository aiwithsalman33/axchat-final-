/**
 * Sample code for a website form's server webhook, with the form's real
 * URL and a placeholder secret (the real one is shown only once). Pure and
 * browser-safe: the settings page builds these.
 */

export const WEBHOOK_SAMPLES = ['curl', 'node', 'php', 'firebase', 'nocode'] as const
export type WebhookSample = (typeof WEBHOOK_SAMPLES)[number]

/** Shown in every sample instead of the real secret (which is shown only once). */
export const SECRET_PLACEHOLDER = 'whsec_YOUR_SECRET'

/** The webhook URL of a form. */
export function webhookUrl(origin: string, publicId: string): string {
  return `${origin.replace(/\/+$/, '')}/api/hooks/website/${publicId}`
}

const q = (s: string) => JSON.stringify(s)

/** Ready-to-copy code for each kind of sender, with the real URL and a placeholder secret. */
export function webhookSample(kind: WebhookSample, url: string): string {
  if (kind === 'curl') {
    return [
      `curl -X POST ${q(url)} \\`,
      `  -H "Authorization: Bearer ${SECRET_PLACEHOLDER}" \\`,
      '  -H "Content-Type: application/json" \\',
      `  -d '{"external_id":"order-1001","fields":{"name":"Visitor name","email":"visitor@example.com","phone":"+1 555 0100","message":"Hello"}}'`,
    ].join('\n')
  }
  if (kind === 'node') {
    return [
      '// Node 18+ (built-in fetch). Keep the secret in an environment variable.',
      `const res = await fetch(${q(url)}, {`,
      "  method: 'POST',",
      '  headers: {',
      "    Authorization: `Bearer ${process.env.CRM_WEBHOOK_SECRET}`,",
      "    'Content-Type': 'application/json',",
      '  },',
      '  body: JSON.stringify({',
      '    external_id: order.id, // optional: a repeat with the same id is stored once',
      '    fields: { name, email, phone, message, quote: { total, items } },',
      '  }),',
      '})',
      "if (!res.ok) console.error('CRM webhook failed', res.status, await res.text())",
      '',
      '// axios:',
      `// await axios.post(${q(url)}, body, { headers: { Authorization: \`Bearer \${process.env.CRM_WEBHOOK_SECRET}\` } })`,
    ].join('\n')
  }
  if (kind === 'php') {
    return [
      '<?php',
      '// Works on shared hosting (Hostinger, cPanel …): needs only the curl extension.',
      `$url = ${q(url)};`,
      `$secret = getenv('CRM_WEBHOOK_SECRET') ?: '${SECRET_PLACEHOLDER}';`,
      '$body = json_encode([',
      "  'external_id' => $orderId ?? null,",
      "  'fields' => ['name' => $_POST['name'] ?? '', 'email' => $_POST['email'] ?? '', 'phone' => $_POST['phone'] ?? '', 'message' => $_POST['message'] ?? ''],",
      ']);',
      '$ch = curl_init($url);',
      'curl_setopt_array($ch, [',
      '  CURLOPT_POST => true,',
      '  CURLOPT_POSTFIELDS => $body,',
      "  CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $secret],",
      '  CURLOPT_RETURNTRANSFER => true,',
      '  CURLOPT_TIMEOUT => 10,',
      ']);',
      '$response = curl_exec($ch);',
      '$status = curl_getinfo($ch, CURLINFO_HTTP_CODE);',
      "if ($status !== 200) error_log('CRM webhook failed: ' . $status . ' ' . $response);",
    ].join('\n')
  }
  if (kind === 'firebase') {
    return [
      '// Firebase Functions (v2) / Express: forward your form to the CRM.',
      "import { onRequest } from 'firebase-functions/v2/https'",
      '',
      '// Store the secret once with: firebase functions:secrets:set CRM_WEBHOOK_SECRET',
      "export const contact = onRequest({ secrets: ['CRM_WEBHOOK_SECRET'] }, async (req, res) => {",
      `  const r = await fetch(${q(url)}, {`,
      "    method: 'POST',",
      "    headers: { Authorization: `Bearer ${process.env.CRM_WEBHOOK_SECRET}`, 'Content-Type': 'application/json' },",
      '    body: JSON.stringify({ fields: req.body }),',
      '  })',
      '  res.status(r.ok ? 200 : 502).json({ ok: r.ok })',
      '})',
    ].join('\n')
  }
  return [
    'Zapier ("Webhooks by Zapier" → POST), Make ("HTTP → Make a request") or n8n ("HTTP Request"):',
    `  URL:      ${url}`,
    '  Method:   POST',
    '  Body:     JSON (or form fields), one key per field: name, email, phone, message …',
    `  Header:   Authorization = Bearer ${SECRET_PLACEHOLDER}`,
    'Map an id from the trigger (order or entry id) to external_id so a retried step is stored once.',
  ].join('\n')
}
