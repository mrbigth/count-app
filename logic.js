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

  // เลขขนส่งมีแต่ตัวพิมพ์ใหญ่ ตัวเลข และขีด อย่างอื่นคืออ่านเพี้ยนหรือลิงก์
  function isCleanCode(t){ return /^[A-Z0-9-]{8,30}$/.test(String(t).trim()); }
  // บาร์โค้ดขาดทำให้เพี้ยน 1-2 ตัว: คืนกล่องเดียวที่ใกล้เคียง ถ้ามีกล่องอื่นใกล้พอกันไม่คืน (ผู้ใช้ต้องยืนยันเอง)
  function findNear(boxes, text){
    var k = normCode(text), best = null, d1 = 99, d2 = 99;
    if(k.length < 10) return null;
    (boxes || []).forEach(function(b){
      var c = normCode(b.trackKey), n = 0;
      if(c.length !== k.length) return;
      for(var i = 0; i < c.length; i++) if(c[i] !== k[i]) n++;
      if(n < d1){ d2 = d1; d1 = n; best = b; } else if(n < d2) d2 = n;
    });
    return d1 >= 1 && d1 <= 2 && d2 - d1 >= 2 ? best : null;
  }
  // เสนอกล่องเมื่อได้เลขเดิม 2 ครั้ง และไม่เสนอเลขที่เพิ่งกดว่าไม่ใช่
  function createGuess(rejected){
    var n = {};
    return function(code){ if(!code || rejected[code]) return false; n[code] = (n[code] || 0) + 1; return n[code] >= 2; };
  }

  // กันอ่านเพี้ยน: เลขเดิม 2 ครั้งถึงเชื่อ ; เลขที่ไม่อยู่ในรายการต้องอ่านซ้ำ 4 ครั้งก่อนบอกว่าไม่พบ
  function createVoter(needHit, needMiss, gapMs){
    var seen = {}, told = {};
    return {
      push: function(texts, isKnown, now){
        var i, k, miss = '';
        for(k in seen){ if(now - seen[k].at > gapMs) delete seen[k]; }
        for(i = 0; i < texts.length; i++){
          k = normCode(texts[i]);
          if(k.length < 5 || told[k]) continue;
          var s = seen[k] = seen[k] || { n: 0, at: 0 };
          s.n++; s.at = now;
          if(isKnown(k)){ if(s.n >= needHit) return { type: 'hit', code: k }; }
          // ลิงก์ใน QR หรือเลขอ่านเพี้ยน ไม่ใช่เลขขนส่ง อย่าเอามาบอกว่าไม่พบกล่อง
          else if(s.n >= needMiss && isCleanCode(texts[i])) miss = miss || k;
        }
        // เห็นกล่องที่รู้จักอยู่ด้วยแต่ยังไม่ครบ 2 ครั้ง รอก่อน อย่าเพิ่งบอกว่าไม่พบ
        for(k in seen){ if(isKnown(k)) return null; }
        // บอกครั้งเดียวต่อเลข แล้วสแกนต่อ (มักเป็นสติกเกอร์ใบที่แปะทับ)
        if(miss){ told[miss] = true; delete seen[miss]; }
        return miss ? { type: 'miss', code: miss } : null;
      }
    };
  }

  // สลับวิธีมองภาพทีละเฟรม: red = ปากกาแดง/ส้มหายไป, fold = เส้นปากกาดำหรือแสงสะท้อนที่พาดเฉียงหายไป, max = ปากกาน้ำเงิน/เขียวหายไป
  // sharp = เหมือน fold แต่แก้หมึกบวม
  var SCAN_MODES = ['red', 'fold', 'gray', 'sharp', 'max'], BANDS = 5, TILTS = 13;
  function toGray(px, mode){
    var n = px.length / 4, g = new Uint8ClampedArray(n);
    for(var i = 0, j = 0; i < n; i++, j += 4){
      g[i] = mode === 'gray' ? (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8 : (mode === 'max' ? Math.max(px[j], px[j + 1], px[j + 2]) : px[j]);
    }
    return g;
  }
  // แท่งบาร์โค้ดยาวตลอดแนวตั้ง แต่รอยขีดพาดแค่บางแถว: เอาค่ากลางของ 15 แถวตามแนวเอียงต่าง ๆ มาเป็นแถวใหม่
  function foldLines(g, w, h){
    var ROWS = 15, t = new Uint8Array(ROWS), lines = [];
    for(var b = 0; b < BANDS; b++){
      var cy = h * (0.25 + 0.5 * b / (BANDS - 1));
      for(var a = 0; a < TILTS; a++){
        var tilt = (a - 6) * 0.02, line = new Uint8ClampedArray(w);
        for(var x = 0; x < w; x++){
          var m = 0;
          for(var k = 0; k < ROWS; k++){
            var dy = (k / (ROWS - 1) - 0.5) * 0.18 * h, y = Math.round(cy + dy), xx = Math.round(x + dy * tilt);
            if(xx < 0 || xx >= w || y < 0 || y >= h) continue;
            var v = g[y * w + xx], q = m++;
            while(q > 0 && t[q - 1] > v){ t[q] = t[q - 1]; q--; }
            t[q] = v;
          }
          line[x] = m ? t[m >> 1] : 255;
        }
        lines.push(line);
      }
    }
    return lines;
  }
  // หมึกบวมจนช่องขาวแคบเกือบปิด: เร่งความต่างจากจุดรอบ ๆ ให้ช่องกลับมา
  function sharpen(v){
    var w = v.length, R = Math.max(3, Math.round(w / 200)), o = new Uint8ClampedArray(w);
    for(var x = 0; x < w; x++){
      var s = 0, n = 0;
      for(var k = Math.max(0, x - R); k <= Math.min(w - 1, x + R); k++){ s += v[k]; n++; }
      o[x] = v[x] + 2 * (v[x] - s / n);
    }
    return o;
  }
  function drawLines(lines, w){
    var S = 6, out = new Uint8ClampedArray(w * lines.length * S * 4).fill(255);
    lines.forEach(function(v, row){
      for(var r = 0; r < S; r++) for(var x = 0; x < w; x++){ var o = ((row * S + r) * w + x) * 4; out[o] = out[o + 1] = out[o + 2] = v[x]; }
    });
    return { data: out, width: w, height: lines.length * S };
  }
  // แถบละ 1 แถว เลือกมุมเอียงที่แท่งคมที่สุด
  function bestLines(g, w, h){
    var all = foldLines(g, w, h), out = [];
    for(var b = 0; b < BANDS; b++){
      var best = null, top = -1;
      for(var a = 0; a < TILTS; a++){
        var v = all[b * TILTS + a], e = 0;
        for(var x = 1; x < w; x++) e += Math.abs(v[x] - v[x - 1]);
        if(e > top){ top = e; best = v; }
      }
      out.push(best);
    }
    return out;
  }
  function prepImage(img, mode){
    var g = toGray(img.data, mode === 'fold' || mode === 'sharp' ? 'red' : mode), w = img.width, h = img.height;
    if(mode === 'fold') return drawLines(foldLines(g, w, h), w);
    if(mode === 'sharp') return drawLines(foldLines(g, w, h).map(sharpen), w);
    var out = new Uint8ClampedArray(w * h * 4);
    for(var i = 0, o = 0; i < g.length; i++, o += 4){ out[o] = out[o + 1] = out[o + 2] = g[i]; out[o + 3] = 255; }
    return { data: out, width: w, height: h };
  }

  // จดเลขที่สแกนวันนี้ เลขละแถว คืนครั้งก่อนหน้าถ้าเป็นเลขซ้ำ
  function sameDay(a, b){ return new Date(a).toDateString() === new Date(b).toDateString(); }
  function todayLog(log, now){ return (Array.isArray(log) ? log : []).filter(function(x){ return x && x.code && x.at && sameDay(x.at, now); }); }
  function findScan(log, code, now){
    var k = normCode(code);
    return todayLog(log, now).filter(function(x){ return normCode(x.code) === k; })[0] || null;
  }
  function addScan(log, code, ok, how, now){
    var list = todayLog(log, now), prev = findScan(list, code, now);
    var row = { code: code, ok: Boolean(ok), how: how, at: now, dup: Boolean(prev) };
    return { prev: prev, log: [row].concat(list.filter(function(x){ return x !== prev; })) };
  }
  // เลิกทำ: ใส่แถวที่ลบคืน ยกเว้นเลขที่สแกนใหม่ไปแล้วระหว่างนั้น
  function restoreLog(log, removed){
    var have = {}; log.forEach(function(x){ have[normCode(x.code)] = true; });
    return log.concat(removed.filter(function(x){ return !have[normCode(x.code)]; })).sort(function(a, b){ return b.at - a.at; });
  }

  // ===== ยอดนับ 1 แถว =====
  // t: ok ครบ, short ขาด n, dmg เสีย n, over เกิน n, found เจอ n + เสีย d หรือใช้เอง s (บิลหลายกล่อง มีได้อย่างเดียว) ; o = จำนวนสั่งตอนที่นับ
  function toCount(row, q){
    var n = Number(row.n) || 0, d = Number(row.d) || 0;
    if(row.t === 'short') return { g: q - n, i: n, d: 0 };
    if(row.t === 'dmg') return { g: q - n, i: n, d: 1 };
    if(row.t === 'self') return { g: q - n, i: n, d: 2 };
    if(row.t === 'over') return { g: q + n, i: 0, d: 0 };
    if(row.t === 'found'){ var s = Number(row.s) || 0; return s > 0 ? { g: n, i: s, d: 2 } : { g: n, i: d, d: d > 0 ? 1 : 0 }; }
    return { g: q, i: 0, d: 0 };
  }
  function fromCount(g, i, d, q, multi){
    if(g === q && !i) return { t: 'ok', n: 0, d: 0, o: q };
    if(multi) return d === 2 ? { t: 'found', n: g, d: 0, s: i, o: q } : { t: 'found', n: g, d: d ? i : 0, o: q };
    if(g > q) return { t: 'over', n: g - q, d: 0, o: q };
    if(d === 2) return { t: 'self', n: i, d: 0, o: q };
    return { t: d ? 'dmg' : 'short', n: d ? i : q - g, d: 0, o: q };
  }
  // ช่วงจำนวนที่ใส่ได้ กันยอดติดลบหรือว่าง
  function clampRow(row, q){
    var lim = function(v, lo, hi){ v = Math.floor(Number(v) || 0); return Math.min(hi, Math.max(lo, v)); };
    var r = { t: row.t, n: 0, d: 0, o: q };
    if(row.t === 'short' || row.t === 'dmg' || row.t === 'self') r.n = lim(row.n, 1, q);
    if(row.t === 'over') r.n = lim(row.n, 1, 9999);
    if(row.t === 'found'){ r.n = lim(row.n, 0, 9999); r.d = lim(row.d, 0, 9999); if(Number(row.s) > 0){ r.s = lim(row.s, 0, 9999); r.d = 0; } }
    return r;
  }
  // จำนวนสั่งเปลี่ยนไปจากตอนนับ = ต้องเช็กแถวนั้นใหม่
  function rowOf(rows, item){ var r = (rows || {})[item.h]; return r && r.o === item.q ? r : null; }
  function progress(items, rows){
    var done = 0, odd = [];
    items.forEach(function(it){ var r = rowOf(rows, it); if(!r) return; done++; if(r.t !== 'ok') odd.push(it); });
    return { done: done, total: items.length, left: items.length - done, odd: odd };
  }
  function toSaveRows(items, rows){
    return items.map(function(it){ var c = toCount(rowOf(rows, it), it.q); return [it.h, it.q, c.g, c.i, c.d]; });
  }
  function fromSaveRows(items, list, multi){
    var by = {}, out = {};
    (list || []).forEach(function(r){ by[r[0]] = r; });
    items.forEach(function(it){ var r = by[it.h]; if(r && r[1] === it.q) out[it.h] = fromCount(r[2], r[3], r[4], it.q, multi); });
    return out;
  }
  // เลขที่ต้องเขียนบนสติกเกอร์ของเรา เช่น STKMQ0145-YHL0145-x → YHL0145 ; ไม่มีเลข = ''
  function yhlNo(sku){ var m = /YHL\d+/i.exec(String(sku || '')); return m ? m[0].toUpperCase() : ''; }
  // เลข SKU ร้านจีนท้ายตัวเลือก: "50张 马-531" → 531 (กติกาเดียวกับ specShopCode ใน order_hud_shared.js) ; ไม่มี = ''
  function cnCode(spec){
    var s = String(spec || '').normalize('NFKC').replace(/&gt;/gi, '>').replace(/(?:>|;|尺寸).*$/, '').replace(/[A-Za-z]*[a-z][A-Za-z]*(?=-\d)/g, ' ').toUpperCase();
    var re = /(^|[^A-Z0-9])([A-Z]*)-([A-Z]{0,3}\d{2,}[A-Z]{0,2}(?:\+\d+[A-Z]{0,2})*)(?![A-Z0-9.*])/g, m, out = '';
    while((m = re.exec(s)) !== null){ if(!/\d(?:CM|MM|ML|G|KG)$/.test(m[3])) out = (m[2] && m[2].length <= 2 ? m[2] + '-' : '') + m[3]; }
    return out;
  }
  // ตัวเลือกที่ตัดเลขท้ายออก (เลขโชว์แยกไว้ข้างหน้าแล้ว) ; มีข้อความต่อท้ายเลข = คงไว้เต็ม
  function cnName(spec){
    var s = String(spec || '').trim(), c = cnCode(s), cut = s.normalize('NFKC');
    if(!c || cut.slice(-c.length).toUpperCase() !== c) return s;
    return cut.slice(0, -c.length).replace(/[-\s]+$/, '');
  }
  // เลขร้านจีนขัดกับเลขใน SKU เรา (กติกาเดียวกับ isCodeMismatch ใน order_hud_shared.js) ; อ่านเลขไม่ได้ = ไม่ถือว่าขัด
  function isCnMismatch(sku, spec){
    var a = /^STK[A-Z]{2}([A-Z]*\d[A-Z0-9+]*)$/.exec(String(sku || '').trim().toUpperCase().replace(/^NEW-/, '').split('-')[0]), c = cnCode(spec);
    if(!a || !c) return false;
    var nums = function(v){ return (v.match(/\d+/g) || []).map(function(n){ return String(Number(n)); }).join('+'); };
    var body = c.replace(/^[A-Z]*-/, ''), shelf = /^[LPQRT](?=\d)/.exec(a[1]);
    if(nums(body) !== nums(a[1])) return true;
    if((/^[A-Z]+/.exec(body) || [''])[0].split('').some(function(x){ return a[1].indexOf(x) < 0; })) return true;
    if(!shelf) return false;
    var hint = /(?:^|[^A-Z0-9])([A-Z])(?=[\u4e00-\u9fff])/.exec(String(spec).normalize('NFKC').replace(/&gt;/gi, '>').replace(/(?:>|;|尺寸).*$/, '').replace(/[A-Za-z]*[a-z][A-Za-z]*(?=-\d)/g, ' ').toUpperCase());
    return (c.replace(/[^A-Z]/g, '') || (hint ? hint[1] : '')).indexOf(shelf[0]) < 0;
  }
  // ลิงก์รูปย่อ → รูปเต็ม (กติกาเดียวกับ imgFull_ ที่หน้าคอม)
  function imgFull(u){
    return String(u || '').split('?')[0].replace(/(\.(?:jpe?g|png|gif|webp))_[^\/]*$/i, '$1').replace(/\.(?:\d+x\d+|search|summ)\.(jpe?g|png|webp)$/i, '.$1');
  }

  function ageText(ms){
    var m = Math.floor(ms / 60000);
    if(m < 1) return 'เมื่อสักครู่';
    if(m < 60) return m + ' นาทีที่แล้ว';
    var h = Math.floor(m / 60);
    return h < 24 ? h + ' ชั่วโมงที่แล้ว' : Math.floor(h / 24) + ' วันที่แล้ว';
  }

  root.CountLogic = { normCode: normCode, parsePair: parsePair, findBox: findBox, findByTail: findByTail, createVoter: createVoter, SCAN_MODES: SCAN_MODES, prepImage: prepImage, toGray: toGray, bestLines: bestLines, isCleanCode: isCleanCode, findNear: findNear, createGuess: createGuess, restoreLog: restoreLog, todayLog: todayLog, addScan: addScan, findScan: findScan, ageText: ageText, toCount: toCount, fromCount: fromCount, clampRow: clampRow, rowOf: rowOf, progress: progress, toSaveRows: toSaveRows, fromSaveRows: fromSaveRows, imgFull: imgFull, yhlNo: yhlNo, cnCode: cnCode, cnName: cnName, isCnMismatch: isCnMismatch };
})(typeof window !== 'undefined' ? window : globalThis);
