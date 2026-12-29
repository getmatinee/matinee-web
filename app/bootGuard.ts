// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Last-resort boot report inlined ahead of every other script, in ES5 with inline styles because it runs where the bundle may not

// Matches the browserslist floor in package.json
const REQUIRED_CHROME = 101

const BOOT_TIMEOUT_MS = 15000

export const BOOT_GUARD_SCRIPT = `(function(){
var REQ=${REQUIRED_CHROME},MS=${BOOT_TIMEOUT_MS},panel=null;
var boot={failed:null,timer:0};
window.__matineeBoot=boot;
window.addEventListener('error',function(e){
if(!boot.failed){boot.failed=String(e.message||'')+' at '+String(e.filename||'')+':'+String(e.lineno||0)}
});
window.addEventListener('unhandledrejection',function(e){
if(!boot.failed){boot.failed=String((e&&e.reason)||'')}
});
function chromeVersion(){
var m=/(?:Chrome|CriOS)\\/(\\d+)/.exec(navigator.userAgent);
return m?parseInt(m[1],10):0
}
function el(tag,style,text){
var n=document.createElement(tag);
n.setAttribute('style',style);
if(text){n.appendChild(document.createTextNode(text))}
return n
}
function show(){
if(panel){return}
var v=chromeVersion(),old=v>0&&v<REQ,wv=navigator.userAgent.indexOf('; wv)')>0;
panel=el('div','position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;background:#131110;color:#f2efea;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:24px;overflow:auto;-webkit-box-sizing:border-box;box-sizing:border-box');
var box=el('div','max-width:32em;margin:0 auto;padding-top:12vh');
box.appendChild(el('h1','margin:0 0 12px;font-size:22px;font-weight:600',old?'Matinee needs a newer browser engine':'Matinee could not start'));
box.appendChild(el('p','margin:0 0 16px;color:#b8b2a9',old?(wv?'This device provides version '+v+' of the browser engine. Matinee needs '+REQ+' or newer. Updating the app that supplies it fixes this, and does not require a newer Android version. Settings, Developer options, WebView implementation names that app.':'This browser is version '+v+'. Matinee needs '+REQ+' or newer.'):'The app loaded but never finished starting. This is usually a server that is not answering, or a network that blocks it.'));
if(old&&wv){
var a=el('a','display:inline-block;padding:10px 18px;border-radius:8px;background:#b5502e;color:#fff;text-decoration:none','Open the Play Store');
a.setAttribute('href','https://play.google.com/store/apps/details?id=com.google.android.webview');
box.appendChild(a)
}else if(!old){
var b=el('button','padding:10px 18px;border-radius:8px;border:0;background:#b5502e;color:#fff;font:inherit;cursor:pointer','Try again');
b.onclick=function(){location.reload()};
box.appendChild(b)
}
if(boot.failed){
box.appendChild(el('p','margin:20px 0 6px;color:#b8b2a9;font-size:13px','Details'));
box.appendChild(el('pre','margin:0;padding:10px;border-radius:6px;background:#1d1a18;color:#b8b2a9;font:12px/1.4 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word',boot.failed))
}
panel.appendChild(box);
(document.body||document.documentElement).appendChild(panel)
}
boot.ok=function(){
if(boot.timer){clearTimeout(boot.timer);boot.timer=0}
if(panel&&panel.parentNode){panel.parentNode.removeChild(panel);panel=null}
};
boot.timer=setTimeout(show,MS)
})()`

declare global {
  interface Window {
    __matineeBoot?: { ok?: () => void }
  }
}
