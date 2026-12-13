/*! CRM website embed (docs/website-embed.md). Never blocks the page's own form. */
(function (w, d) {
 'use strict'
 var prev = w.axchat
 if (prev && prev.v) return
 var me = d.currentScript, base = '', loaded = Date.now()
 var at = function (n) { return me ? me.getAttribute(n) : null }
 try { base = new URL(me.src).origin } catch {}
 var debug = at('data-debug') === 'true'
 var UTM = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'ref']
 function log() { if (debug && w.console) console.log.apply(console, ['[axchat]'].concat([].slice.call(arguments))) }
 function rid() {
  var s = ''
  try { var a = w.crypto.getRandomValues(new Uint8Array(12)); for (var i = 0; i < 12; i++) s += (a[i] + 256).toString(16).slice(1) }
  catch { s = (Date.now().toString(36) + Math.random().toString(36).slice(2) + 'xxxxxxxx').slice(0, 24) }
  return s
 }
 function utm() {
  var o = {}
  try { var p = new URLSearchParams(location.search); UTM.forEach(function (k) { if (p.get(k)) o[k] = p.get(k) }) } catch {}
  return o
 }
 function beacon(url, body) {
  try { return !!(navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: 'text/plain;charset=UTF-8' }))) } catch { return false }
 }
 function send(id, fields, opt) {
  opt = opt || {}
  return new Promise(function (done) {
   try {
    if (!base || !/^[\w-]{12,32}$/.test(id)) return log('unknown form', id), done({ ok: false })
    var url = base + '/api/embed/' + id + '/submit', body = JSON.stringify({
     submission_id: opt.submission_id || rid(), fields: fields && typeof fields === 'object' ? fields : {},
     page_url: location.href, referrer: d.referrer, utm: utm(), website: opt.website || '',
     ts: loaded, elapsed_ms: Date.now() - loaded, captcha: opt.captcha
    })
    if (!w.fetch) return done({ ok: beacon(url, body) })
    w.fetch(url, { method: 'POST', credentials: 'omit', keepalive: body.length < 6e4, headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: body })
     .then(function (r) {
      return r.json().catch(function () { return {} }).then(function (j) {
       log('sent', r.status, j)
       done({ ok: r.ok && !!j.ok, reference: j.reference || null })
      })
     })
     .catch(function (e) { log('fetch failed', e); done({ ok: beacon(url, body) }) })
   } catch (e) { log(e); done({ ok: false }) }
  })
 }
 function hidden(el) {
  return el.type === 'hidden' || el.getAttribute('tabindex') === '-1' || el.getAttribute('aria-hidden') === 'true' || el.offsetParent === null
 }
 function read(form) {
  var o = {}, hp = '', els = form.elements || []
  for (var i = 0; i < els.length; i++) {
   var el = els[i], t = (el.type || '').toLowerCase(), v = el.value
   var n = el.name || el.id || el.getAttribute('aria-label') || el.placeholder
   if (!n || el.disabled || /^(password|file|submit|button|reset|image)$/.test(t) || typeof v !== 'string') continue
   if (el.hasAttribute('data-axchat-hp') || (n === 'website' && hidden(el))) { hp = v; continue }
   if ((t === 'hidden' && /csrf|xsrf|token|nonce|captcha|^_/i.test(n)) || (/^(checkbox|radio)$/.test(t) && !el.checked)) continue
   if (el.multiple && el.options) v = [].filter.call(el.options, function (x) { return x.selected }).map(function (x) { return x.value })
   o[n] = n in o ? [].concat(o[n], v) : v
  }
  return { fields: o, website: hp }
 }
 var formId = at('data-form'), sel = at('data-selector')
 if (formId) d.addEventListener('submit', function (e) {
  try {
   var f = e.target
   if (!f || f.tagName !== 'FORM' || (sel && !f.matches(sel))) return
   var data = read(f), key = JSON.stringify(data.fields), last = f.__axchat
   if (last && last.key === key && Date.now() - last.at < 1e4) return log('duplicate ignored')
   f.__axchat = { key: key, at: Date.now() }
   send(formId, data.fields, { website: data.website })
  } catch (x) { log(x) }
 }, true)
 w.axchat = { v: 1, submit: send }
 ;((prev && prev.q) || []).forEach(function (c) { send.apply(null, c[0]).then(c[1]) })
 log('ready', base)
})(window, document)
