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
          // ลิงก์ใน QR หรือเลขอ่านเพี้ยน ไม่ใช่เลขขนส่ง อย่าเอามาบอกว่าไม่พบกล่อง
          else if(s.n >= needMiss && /^[A-Z0-9-]{8,30}$/.test(k)) miss = miss || k;
        }
        // เห็นกล่องที่รู้จักอยู่ด้วยแต่ยังไม่ครบ 2 ครั้ง รอก่อน อย่าเพิ่งบอกว่าไม่พบ
        for(k in seen){ if(isKnown(k)) return null; }
        return miss ? { type: 'miss', code: miss } : null;
      },
      reset: function(){ seen = {}; }
    };
  }

  // สลับวิธีมองภาพทีละเฟรม: red = ปากกาแดง/ส้มหายไป, fold = เส้นปากกาดำหรือแสงสะท้อนที่พาดเฉียงหายไป, max = ปากกาน้ำเงิน/เขียวหายไป
  var SCAN_MODES = ['red', 'fold', 'gray', 'max'];
  function toGray(px, mode){
    var n = px.length / 4, g = new Uint8ClampedArray(n);
    for(var i = 0, j = 0; i < n; i++, j += 4){
      g[i] = mode === 'gray' ? (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8 : (mode === 'max' ? Math.max(px[j], px[j + 1], px[j + 2]) : px[j]);
    }
    return g;
  }
  // แท่งบาร์โค้ดยาวตลอดแนวตั้ง แต่รอยขีดพาดแค่บางแถว: เอาค่ากลางของ 15 แถวตามแนวเอียงต่าง ๆ มาเป็นแถวใหม่
  function foldRows(g, w, h){
    var BANDS = 5, ROWS = 15, TILTS = 13, S = 6, H = BANDS * TILTS * S, out = new Uint8ClampedArray(w * H * 4).fill(255), t = new Uint8Array(ROWS), row = 0;
    for(var b = 0; b < BANDS; b++){
      var cy = h * (0.25 + 0.5 * b / (BANDS - 1));
      for(var a = 0; a < TILTS; a++, row++){
        var tilt = (a - 6) * 0.02;
        for(var x = 0; x < w; x++){
          var m = 0;
          for(var k = 0; k < ROWS; k++){
            var dy = (k / (ROWS - 1) - 0.5) * 0.18 * h, y = Math.round(cy + dy), xx = Math.round(x + dy * tilt);
            if(xx < 0 || xx >= w || y < 0 || y >= h) continue;
            var v = g[y * w + xx], q = m++;
            while(q > 0 && t[q - 1] > v){ t[q] = t[q - 1]; q--; }
            t[q] = v;
          }
          var mid = m ? t[m >> 1] : 255;
          for(var r = 0; r < S; r++){ var o = ((row * S + r) * w + x) * 4; out[o] = out[o + 1] = out[o + 2] = mid; }
        }
      }
    }
    return { data: out, width: w, height: H };
  }
  function prepImage(img, mode){
    var g = toGray(img.data, mode === 'fold' ? 'red' : mode), w = img.width, h = img.height;
    if(mode === 'fold') return foldRows(g, w, h);
    var out = new Uint8ClampedArray(w * h * 4);
    for(var i = 0, o = 0; i < g.length; i++, o += 4){ out[o] = out[o + 1] = out[o + 2] = g[i]; out[o + 3] = 255; }
    return { data: out, width: w, height: h };
  }

  // จดเลขที่สแกนวันนี้ เลขละแถว คืนครั้งก่อนหน้าถ้าเป็นเลขซ้ำ
  function sameDay(a, b){ return new Date(a).toDateString() === new Date(b).toDateString(); }
  function todayLog(log, now){ return (Array.isArray(log) ? log : []).filter(function(x){ return x && x.code && x.at && sameDay(x.at, now); }); }
  function addScan(log, code, ok, how, now){
    var k = normCode(code), list = todayLog(log, now), prev = list.filter(function(x){ return normCode(x.code) === k; })[0] || null;
    var row = { code: code, ok: Boolean(ok), how: how, at: now, n: prev ? prev.n + 1 : 1 };
    return { prev: prev, log: [row].concat(list.filter(function(x){ return x !== prev; })) };
  }

  function ageText(ms){
    var m = Math.floor(ms / 60000);
    if(m < 1) return 'เมื่อสักครู่';
    if(m < 60) return m + ' นาทีที่แล้ว';
    var h = Math.floor(m / 60);
    return h < 24 ? h + ' ชั่วโมงที่แล้ว' : Math.floor(h / 24) + ' วันที่แล้ว';
  }

  root.CountLogic = { normCode: normCode, parsePair: parsePair, findBox: findBox, findByTail: findByTail, createVoter: createVoter, SCAN_MODES: SCAN_MODES, prepImage: prepImage, todayLog: todayLog, addScan: addScan, ageText: ageText };
})(typeof window !== 'undefined' ? window : globalThis);
