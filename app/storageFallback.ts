// Copyright (C) 2024-2026 Swissmakers GmbH
// Author: Michael André Reber
// License: AGPL-3.0-or-later
// https://github.com/getmatinee/matinee

// Keeps the app usable where the browser blocks or has no room for its storage, with a copy in memory that lasts until the page closes

// Keys are own properties of the copy, since Object.keys lists those of the real storage
export const STORAGE_FALLBACK_SCRIPT = `(function(){
function Memory(){}
var has=Object.prototype.hasOwnProperty;
Memory.prototype={
getItem:function(k){return has.call(this,k)?this[k]:null},
setItem:function(k,v){this[k]=String(v)},
removeItem:function(k){delete this[k]},
clear:function(){for(var k in this){if(has.call(this,k)){delete this[k]}}},
key:function(i){return Object.keys(this)[i]||null},
get length(){return Object.keys(this).length}
};
['localStorage','sessionStorage'].forEach(function(name){
var copy=new Memory();
try{
var store=window[name];
try{store.setItem('matinee.probe','1');store.removeItem('matinee.probe');return}catch(e){}
Object.keys(store).forEach(function(k){copy.setItem(k,store.getItem(k))})
}catch(e){}
try{Object.defineProperty(window,name,{configurable:true,value:copy})}catch(e){}
})
})()`
