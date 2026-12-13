import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'

/**
 * public/embed.js in a real DOM (jsdom): what it reads from a site's form,
 * that it never gets in the way of the site's own submit, the manual API,
 * the queue, and failing quietly.
 */

const CODE = readFileSync(join(process.cwd(), 'public', 'embed.js'), 'utf8')
const CRM = 'https://crm.example.com'
const ID = 'EmBeDfOrM1234567'

interface Setup {
  attrs?: Record<string, string>
  html?: string
  fetchImpl?: (url: string, init: RequestInit) => Promise<unknown>
  beacon?: (url: string, data: unknown) => boolean
  before?: (w: Window & typeof globalThis) => void
}

function load({ attrs = {}, html = '', fetchImpl, beacon, before }: Setup = {}) {
  const dom = new JSDOM(`<!doctype html><body>${html}</body>`, {
    url: 'https://www.gameon.in/contact?utm_source=google&utm_campaign=summer',
    referrer: 'https://www.google.com/',
    runScripts: 'outside-only',
  })
  const w = dom.window as unknown as Window & typeof globalThis
  const fetch = vi.fn(
    fetchImpl ??
      (async () => ({ ok: true, status: 200, json: async () => ({ ok: true, reference: 'REF12345' }) })),
  )
  ;(w as unknown as { fetch: unknown }).fetch = fetch
  const sendBeacon = vi.fn(beacon ?? (() => true))
  Object.defineProperty(w.navigator, 'sendBeacon', { value: sendBeacon, configurable: true })
  before?.(w)
  const script = w.document.createElement('script')
  script.setAttribute('src', `${CRM}/embed.js`)
  for (const [k, v] of Object.entries(attrs)) script.setAttribute(k, v)
  w.document.body.appendChild(script)
  const run = () => {
    Object.defineProperty(w.document, 'currentScript', { value: script, configurable: true })
    ;(dom.window as unknown as { eval: (s: string) => void }).eval(CODE)
    Object.defineProperty(w.document, 'currentScript', { value: null, configurable: true })
  }
  run()
  const sentBody = (i = 0) => JSON.parse(String((fetch.mock.calls[i][1] as RequestInit).body))
  return { dom, w, fetch, sendBeacon, run, sentBody }
}

const FORM = `
  <form id="contact-form">
    <input name="name" value="Ravi Kumar">
    <input name="email" type="email" value="ravi@example.com">
    <input name="phone" type="tel" value="98765 43210">
    <input name="password" type="password" value="hunter2">
    <input name="cv" type="file">
    <input name="_csrf" type="hidden" value="tok">
    <input name="source_page" type="hidden" value="contact">
    <input name="website" type="text" tabindex="-1" value="">
    <input name="agree" type="checkbox" value="yes">
    <input name="news" type="checkbox" value="yes" checked>
    <select name="turf"><option value="basic">Basic</option><option value="premium" selected>Premium</option></select>
    <textarea name="message">Hello there</textarea>
    <input aria-label="Area (sq ft)" value="1200">
    <input name="off" value="x" disabled>
    <button type="submit" name="go" value="1">Send</button>
  </form>
  <form id="newsletter"><input name="email" value="other@example.com"></form>`

function submit(w: Window & typeof globalThis, selector: string) {
  const form = w.document.querySelector(selector)!
  const event = new w.Event('submit', { bubbles: true, cancelable: true })
  form.dispatchEvent(event)
  return event
}

describe('embed.js', () => {
  it('stays under 4 KB with no dependencies', () => {
    expect(Buffer.byteLength(CODE)).toBeLessThan(4096)
    expect(CODE).not.toMatch(/\bimport\b|\brequire\(/)
  })

  it('captures the matching form on submit, without passwords, files, buttons or CSRF tokens', () => {
    const { w, fetch, sentBody } = load({ html: FORM, attrs: { 'data-form': ID, 'data-selector': '#contact-form' } })
    let siteHandled = false
    w.document.querySelector('#contact-form')!.addEventListener('submit', () => {
      siteHandled = true
    })
    const event = submit(w, '#contact-form')

    expect(siteHandled).toBe(true)
    expect(event.defaultPrevented).toBe(false)
    expect(fetch).toHaveBeenCalledTimes(1)
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe(`${CRM}/api/embed/${ID}/submit`)
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', keepalive: true })
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('text/plain;charset=UTF-8')

    const body = sentBody()
    expect(body.fields).toEqual({
      name: 'Ravi Kumar',
      email: 'ravi@example.com',
      phone: '98765 43210',
      source_page: 'contact',
      news: 'yes',
      turf: 'premium',
      message: 'Hello there',
      'Area (sq ft)': '1200',
    })
    expect(body.website).toBe('')
    expect(body.submission_id).toMatch(/^[0-9a-f]{24}$/)
    expect(body.page_url).toBe('https://www.gameon.in/contact?utm_source=google&utm_campaign=summer')
    expect(body.referrer).toBe('https://www.google.com/')
    expect(body.utm).toEqual({ utm_source: 'google', utm_campaign: 'summer' })
    expect(typeof body.ts).toBe('number')
    expect(typeof body.elapsed_ms).toBe('number')
  })

  it('sends the honeypot value when a bot fills it', () => {
    const { w, sentBody } = load({ html: FORM, attrs: { 'data-form': ID } })
    ;(w.document.querySelector('[name=website]') as HTMLInputElement).value = 'http://spam.biz'
    submit(w, '#contact-form')
    expect(sentBody().website).toBe('http://spam.biz')
    expect(sentBody().fields.website).toBeUndefined()
  })

  it('only the forms the selector matches; every form without one', () => {
    const one = load({ html: FORM, attrs: { 'data-form': ID, 'data-selector': '#contact-form' } })
    submit(one.w, '#newsletter')
    expect(one.fetch).not.toHaveBeenCalled()

    const all = load({ html: FORM, attrs: { 'data-form': ID } })
    submit(all.w, '#newsletter')
    submit(all.w, '#contact-form')
    expect(all.fetch).toHaveBeenCalledTimes(2)
  })

  it('ignores the same answers sent twice in a row, but not changed answers', () => {
    const { w, fetch } = load({ html: FORM, attrs: { 'data-form': ID } })
    submit(w, '#contact-form')
    submit(w, '#contact-form')
    expect(fetch).toHaveBeenCalledTimes(1)
    ;(w.document.querySelector('[name=message]') as HTMLTextAreaElement).value = 'Changed'
    submit(w, '#contact-form')
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('never breaks the site when sending fails', () => {
    const { w } = load({
      html: FORM,
      attrs: { 'data-form': ID },
      fetchImpl: () => {
        throw new Error('blocked by an extension')
      },
    })
    let siteHandled = false
    w.document.querySelector('#contact-form')!.addEventListener('submit', () => {
      siteHandled = true
    })
    expect(() => submit(w, '#contact-form')).not.toThrow()
    expect(siteHandled).toBe(true)
  })

  it('window.axchat.submit resolves { ok, reference } and never rejects', async () => {
    const { w, fetch, sentBody } = load()
    const api = (w as unknown as { axchat: { submit: (id: string, f: unknown, o?: unknown) => Promise<unknown> } }).axchat
    await expect(api.submit(ID, { name: 'Ravi', estimate_total: 96000 })).resolves.toEqual({ ok: true, reference: 'REF12345' })
    expect(sentBody().fields).toEqual({ name: 'Ravi', estimate_total: 96000 })
    await expect(api.submit('bad id', { a: 1 })).resolves.toEqual({ ok: false })
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('falls back to sendBeacon when fetch fails, and reports a refused submit as not ok', async () => {
    const failing = load({ fetchImpl: () => Promise.reject(new TypeError('Failed to fetch')) })
    const api = (failing.w as unknown as { axchat: { submit: (id: string, f: unknown) => Promise<unknown> } }).axchat
    await expect(api.submit(ID, { a: 'b' })).resolves.toEqual({ ok: true })
    expect(failing.sendBeacon).toHaveBeenCalledWith(`${CRM}/api/embed/${ID}/submit`, expect.anything())

    const refused = load({ fetchImpl: async () => ({ ok: false, status: 403, json: async () => ({ ok: false, code: 'forbidden' }) }) })
    const api2 = (refused.w as unknown as { axchat: { submit: (id: string, f: unknown) => Promise<unknown> } }).axchat
    await expect(api2.submit(ID, { a: 'b' })).resolves.toEqual({ ok: false, reference: null })
  })

  it('sends calls queued before it loaded', async () => {
    const resolved: unknown[] = []
    const { fetch } = load({
      before: (w) => {
        const stub = { q: [] as unknown[], submit: () => undefined }
        stub.q.push([[ID, { name: 'Early' }], (v: unknown) => resolved.push(v)])
        ;(w as unknown as { axchat: unknown }).axchat = stub
      },
    })
    await vi.waitFor(() => expect(resolved).toEqual([{ ok: true, reference: 'REF12345' }]))
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('loading the script twice listens once', () => {
    const { w, fetch, run } = load({ html: FORM, attrs: { 'data-form': ID } })
    run()
    submit(w, '#contact-form')
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('is silent unless data-debug="true"', () => {
    const quiet = vi.fn()
    const loud = vi.fn()
    load({ before: (w) => ((w.console as unknown as { log: unknown }).log = quiet) })
    load({ attrs: { 'data-debug': 'true' }, before: (w) => ((w.console as unknown as { log: unknown }).log = loud) })
    expect(quiet).not.toHaveBeenCalled()
    expect(loud).toHaveBeenCalledWith('[axchat]', 'ready', CRM)
  })
})
