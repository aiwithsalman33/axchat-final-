/*! CRM website embed (docs/website-embed.md). Never blocks the page's own form. */
(function (w,d) {
'use strict'
var prev=w.axchat
if (prev&&prev.v) return
var me=d.currentScript,base='',loaded=Date.now(),ID=/^[\w-]{12,32}$/
var at=function (n) { return me?me.getAttribute(n) : null }
try { base=new URL(me.src).origin } catch (x) {}
var debug=at('data-debug')==='true'
var UTM=['utm_source','utm_medium','utm_campaign','utm_term','utm_content','ref']
function log() { if (debug&&w.console) console.log.apply(console,['[axchat]'].concat([].slice.call(arguments))) }
function rid() {
var s=''
try { var a=w.crypto.getRandomValues(new Uint8Array(12)); for (var i=0; i<12; i++) s += (a[i]+256).toString(16).slice(1) }
catch (x) { s=(Date.now().toString(36)+Math.random().toString(36).slice(2)+'xxxxxxxx').slice(0,24) }
return s
}
function utm() {
var o={}
try { var p=new URLSearchParams(location.search); UTM.forEach(function (k) { if (p.get(k)) o[k]=p.get(k) }) } catch (x) {}
return o
}
function beacon(url,body) {
try { return !!(navigator.sendBeacon&&navigator.sendBeacon(url,new Blob([body],{type: 'text/plain;charset=UTF-8' }))) } catch (x) { return false }
}
function send(id,fields,opt) {
opt=opt||{}
return new Promise(function (done) {
try {
if (!base||!ID.test(id)) return log('unknown form',id),done({ ok: false })
var url=base+'/api/embed/'+id+'/submit',body=JSON.stringify({
submission_id: opt.submission_id||rid(),fields: fields&&typeof fields==='object'?fields : {},meta: opt.meta,
page_url: location.href,referrer: d.referrer,utm: utm(),website: opt.website||'',
ts: loaded,elapsed_ms: Date.now()-loaded,captcha: opt.captcha
})
if (!w.fetch) return done({ ok: beacon(url,body) })
w.fetch(url,{method: 'POST',credentials: 'omit',keepalive: body.length<6e4,headers: { 'Content-Type': 'text/plain;charset=UTF-8' },body: body })
.then(function (r) {
return r.json().catch(function () { return {} }).then(function (j) {
log('sent',r.status,j)
done({ ok: r.ok&&!!j.ok,reference: j.reference||null })
})
})
.catch(function (e) { log(e); done({ ok: beacon(url,body) }) })
} catch (e) { log(e); done({ ok: false }) }
})
}
function hidden(el) {
return el.type==='hidden'||el.getAttribute('tabindex')==='-1'||el.getAttribute('aria-hidden')==='true'||el.offsetParent===null
}
function label(el) {
var l=el.labels&&el.labels[0]
return ((l&&l.textContent)||el.getAttribute('aria-label')||el.placeholder||'').replace(/\s+/g,' ').trim().slice(0,200)
}
function read(form) {
var o={},meta={},hp='',cap='',els=form.elements||[]
for (var i=0; i<els.length; i++) {
var el=els[i],t=(el.type||'').toLowerCase(),v=el.value,ac=(el.getAttribute('autocomplete')||'').toLowerCase()
var n=el.name||el.id||el.getAttribute('aria-label')||el.placeholder
if (!n||el.disabled||/^(password|file|submit|button|reset|image)$/.test(t)||typeof v!=='string') continue
if (n==='cf-turnstile-response') { cap=v; continue }
if (el.hasAttribute('data-axchat-hp')||(n==='website'&&hidden(el))) { hp=v; continue }
if (/^cc-|password|one-time-code/.test(ac)||/card.?(num|no)|cvv|cvc|cc.?(num|exp|csc)/i.test(n)) continue
if ((t==='hidden'&&/csrf|xsrf|token|nonce|captcha|^_/i.test(n))||(/^(checkbox|radio)$/.test(t)&&!el.checked)) continue
if (el.multiple&&el.options) v=[].filter.call(el.options,function (x) { return x.selected }).map(function (x) { return x.value })
o[n]=n in o?[].concat(o[n],v) : v
if (!meta[n]) meta[n]={label: label(el),type: t,autocomplete: ac }
}
return {fields: o,meta: meta,website: hp,captcha: cap }
}
var formId=at('data-form'),sel=at('data-selector')
if (formId&&!sel) log('no data-selector: only form[data-axchat]')
function target(f) {
var a=f.getAttribute('data-axchat')
if (a) return a
try { return formId&&sel&&f.matches(sel)?formId : null } catch (x) { return log('bad selector',sel),null }
}
d.addEventListener('submit',function (e) {
try {
var f=e.target,id=f&&f.tagName==='FORM'&&target(f)
if (!id) return
var data=read(f),key=id+JSON.stringify(data.fields),last=f.__axchat
if (last&&last.key===key&&Date.now()-last.at<1e4) return log('dup')
f.__axchat={key: key,at: Date.now() }
send(id,data.fields,{website: data.website,meta: data.meta,captcha: data.captcha })
} catch (x) { log(x) }
},true)
var pinged={}
function ping() {
try {
var ids=formId?[formId] : []
;[].forEach.call(d.querySelectorAll('form[data-axchat]'),function (f) { ids.push(f.getAttribute('data-axchat')) })
ids.forEach(function (id) {
if (!ID.test(id)||pinged[id]||!base) return
pinged[id]=1
var k='axchat-ping-'+id
try { if (w.sessionStorage.getItem(k)) return; w.sessionStorage.setItem(k,'1') } catch (x) {}
beacon(base+'/api/embed/'+id+'/ping','{}')
})
} catch (x) { log(x) }
}
if (d.readyState==='loading') d.addEventListener('DOMContentLoaded',ping); else ping()
setTimeout(ping,3e3)
w.axchat={v: 2,submit: send,id: rid }
;((prev&&prev.q)||[]).forEach(function (c) { send.apply(null,c[0]).then(c[1]) })
log('ready',base)
})(window,document)
