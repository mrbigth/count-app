/* เทียบรายการนอกจอหลัก กล้องจะได้ไม่กระตุก */
importScripts('logic.js?v=3', 'match.js?v=3');
var prep = null;
onmessage = function(ev){
  var d = ev.data;
  if(d.codes){ prep = CountMatch.prepare(d.codes); return; }
  var r = null;
  try { r = prep && CountMatch.match(prep, CountLogic.bestLines(CountLogic.toGray(d.data, 'red'), d.width, d.height), d.width); } catch(e){}
  postMessage({ run: d.run, code: CountMatch.isSure(r) ? r.code : '' });
};
