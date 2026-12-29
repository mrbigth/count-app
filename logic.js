/* กติกาของแอปนับของ (ไม่แตะหน้าจอ) ใช้ร่วมกับชุดทดสอบ */
(function(root){
  'use strict';
  function normCode(v){ return String(v == null ? '' : v).replace(/\s+/g, '').toUpperCase(); }

  // QR จากหน้าคอม: YHLCOUNT1|ลิงก์ Apps Script|รหัสมือถือ
  function parsePair(text){
    var p = String(text || '').trim().split('|');
    if(p.length !== 3 || p[0] !== 'YHLCOUNT1') return null;
    if(!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]{20,}\/exec$/.test(p[1])) return null;
    if(!/^[0-9a-f]{32,128}$/i.test(p[2])) return null;
    return { url: p[1], code: p[2] };
  }

  // เลขต้องตรงทั้งหมดเท่านั้น
  function findBox(boxes, code){
    var k = normCode(code);
    return k ? (boxes || []).filter(function(b){ return normCode(b.trackKey) === k; })[0] || null : null;
  }

  // พิมพ์เลขท้าย: คืนรายการให้แตะเลือกเอง ไม่เปิดกล่องให้
  function findByTail(boxes, tail){
    var k = normCode(tail);
    if(k.length < 4) return [];
    return (boxes || []).filter(function(b){ var t = normCode(b.trackKey); return t.slice(-k.length) === k; });
  }

  // กันอ่านเพี้ยน: เลขเดิม 2 ครั้งถึงเชื่อ ; เลขที่ไม่อยู่ในรายการต้องอ่านซ้ำ 4 ครั้งก่อนบอกว่าไม่พบ
  function createVoter(needHit, needMiss, gapMs){
    var seen = {};
    return {
      push: function(texts, isKnown, now){
        var i, k, miss = '';
        for(k in seen){ if(now - seen[k].at > gapMs) delete seen[k]; }
        for(i = 0; i < texts.length; i++){
          k = normCode(texts[i]);
          if(k.length < 5) continue;
          var s = seen[k] = seen[k] || { n: 0, at: 0 };
          s.n++; s.at = now;
          if(isKnown(k)){ if(s.n >= needHit) return { type: 'hit', code: k }; }
          else if(s.n >= needMiss) miss = miss || k;
        }
        // เห็นกล่องที่รู้จักอยู่ด้วยแต่ยังไม่ครบ 2 ครั้ง รอก่อน อย่าเพิ่งบอกว่าไม่พบ
        for(k in seen){ if(isKnown(k)) return null; }
        return miss ? { type: 'miss', code: miss } : null;
      },
      reset: function(){ seen = {}; }
    };
  }

  function ageText(ms){
    var m = Math.floor(ms / 60000);
    if(m < 1) return 'เมื่อสักครู่';
    if(m < 60) return m + ' นาทีที่แล้ว';
    var h = Math.floor(m / 60);
    return h < 24 ? h + ' ชั่วโมงที่แล้ว' : Math.floor(h / 24) + ' วันที่แล้ว';
  }

  root.CountLogic = { normCode: normCode, parsePair: parsePair, findBox: findBox, findByTail: findByTail, createVoter: createVoter, ageText: ageText };
})(typeof window !== 'undefined' ? window : globalThis);
