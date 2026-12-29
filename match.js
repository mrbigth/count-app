/* เทียบส่วนของบาร์โค้ดที่ยังเห็นกับบาร์โค้ดของทุกกล่องในรายการ (Code128) */
(function(root){
  'use strict';
  var P = '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112'.split(' ');
  function modules(vals){
    var sum = vals[0], out = [], i;
    for(i = 1; i < vals.length; i++) sum += i * vals[i];
    vals.concat([sum % 103, 106]).forEach(function(v){
      for(var j = 0; j < P[v].length; j++) for(var n = Number(P[v][j]); n > 0; n--) out.push(j % 2 ? 0 : 1);
    });
    return out;
  }
  function pairs(s){ return (s.match(/../g) || []).map(Number); }
  function chars(s){ return s.split('').map(function(c){ return c.charCodeAt(0) - 32; }); }
  // เลขเดียวกันพิมพ์ได้หลายแบบ: ไม่รู้ว่าขนส่งใช้แบบไหน จึงลองแบบที่ใช้กันทั่วไป
  function encodings(code){
    var m = /^([A-Z0-9-]*?)(\d*)$/.exec(code); if(!m || code.length < 8) return [];
    var head = m[1], d = m[2], out = [];
    if(!head){
      if(d.length % 2 === 0) out.push([105].concat(pairs(d)));
      else { out.push([105].concat(pairs(d.slice(0, -1)), [100], chars(d.slice(-1)))); out.push([104].concat(chars(d[0]), [99], pairs(d.slice(1)))); }
    } else {
      if(d.length >= 4){
        if(d.length % 2 === 0) out.push([104].concat(chars(head), [99], pairs(d)));
        else { out.push([104].concat(chars(head + d[0]), [99], pairs(d.slice(1)))); out.push([104].concat(chars(head), [99], pairs(d.slice(0, -1)), [100], chars(d.slice(-1)))); }
      }
      out.push([104].concat(chars(code)));
    }
    return out.map(modules);
  }
  var K = 2;
  function prepare(codes){
    var by = {};
    codes.forEach(function(code, ci){
      encodings(code).forEach(function(mod){
        var n = mod.length * K, t = new Float32Array(n), s = new Float64Array(n + 1), q = new Float64Array(n + 1), i;
        for(i = 0; i < n; i++){
          var a = mod[(i / K) | 0], b = i ? mod[((i - 1) / K) | 0] : 0, c = i < n - 1 ? mod[((i + 1) / K) | 0] : 0;
          t[i] = a * 0.5 + (b + c) * 0.25;
        }
        for(i = 0; i < n; i++){ s[i + 1] = s[i] + t[i]; q[i + 1] = q[i] + t[i] * t[i]; }
        (by[n] = by[n] || []).push({ ci: ci, t: t, s: s, q: q });
      });
    });
    return { codes: codes, groups: Object.keys(by).map(function(n){ return { n: Number(n), list: by[n] }; }) };
  }
  // หาช่วงที่มีแท่งถี่ ๆ ยาวที่สุดในแถว แล้วปรับให้ดำ=1 ขาว=0 ตามแสงรอบ ๆ
  function segment(v, w){
    var r = Math.max(6, Math.round(w * 0.018)), lo = new Uint8Array(w), hi = new Uint8Array(w), x, k;
    for(x = 0; x < w; x++){
      var a = 255, b = 0;
      for(k = Math.max(0, x - r); k <= Math.min(w - 1, x + r); k++){ if(v[k] < a) a = v[k]; if(v[k] > b) b = v[k]; }
      lo[x] = a; hi[x] = b;
    }
    var gap = Math.round(w * 0.02), best = null, st = -1, last = -1;
    for(x = 0; x <= w; x++){
      var on = x < w && hi[x] - lo[x] > 45;
      if(on){ if(st < 0) st = x; last = x; }
      if(st >= 0 && (x === w || x - last > gap)){ if(!best || last - st > best[1] - best[0]) best = [st, last]; st = -1; }
    }
    if(!best || best[1] - best[0] < w * 0.25) return null;
    var q = new Float32Array(w), L = -1, R = -1;
    for(x = 0; x < w; x++) q[x] = 1 - (v[x] - lo[x]) / Math.max(hi[x] - lo[x], 40);
    for(x = best[0]; x <= best[1]; x++) if(q[x] > 0.5 && hi[x] - lo[x] > 45){ if(L < 0) L = x; R = x; }
    return R - L < w * 0.25 ? null : { q: q, L: L, R: R };
  }
  var buf = new Float32Array(4096);
  function sample(q, w, x0, x1, n, i0, i1){
    var d = (x1 - x0) / n, sum = 0, sq = 0;
    for(var i = i0; i < i1; i++){
      var p = x0 + (i + 0.5) * d, j = Math.floor(p), f = p - j, a = j >= 0 && j < w ? q[j] : 0, b = j + 1 >= 0 && j + 1 < w ? q[j + 1] : 0;
      var s = a + (b - a) * f; buf[i] = s; sum += s; sq += s * s;
    }
    return { sum: sum, sd: Math.sqrt(Math.max(1e-9, sq - sum * sum / (i1 - i0))) };
  }
  // รอบคัด: ดูจุดเว้นจุดให้เร็ว
  function scoreFast(list, i0, i1){
    var top = 0, n = 0, bs = 0, bq = 0, i;
    for(i = i0; i < i1; i += 2){ n++; bs += buf[i]; bq += buf[i] * buf[i]; }
    var sd = Math.sqrt(Math.max(1e-9, bq - bs * bs / n)), N = i1 - i0;
    for(var c = 0; c < list.length; c++){
      var e = list[c], t = e.t, dot = 0, ts = e.s[i1] - e.s[i0], tq = e.q[i1] - e.q[i0];
      for(i = i0; i < i1; i += 2) dot += buf[i] * t[i];
      var r = (dot - bs * ts / N) / (sd * Math.sqrt(Math.max(1e-9, (tq - ts * ts / N) * n / N)));
      if(r > top) top = r;
    }
    return top;
  }
  function scoreAll(list, i0, i1, sm, out){
    var n = i1 - i0;
    for(var c = 0; c < list.length; c++){
      var e = list[c], t = e.t, dot = 0, ts = e.s[i1] - e.s[i0], tq = e.q[i1] - e.q[i0];
      for(var i = i0; i < i1; i++) dot += buf[i] * t[i];
      var r = (dot - sm.sum * ts / n) / (sm.sd * Math.sqrt(Math.max(1e-9, tq - ts * ts / n)));
      if(r > out[e.ci]) out[e.ci] = r;
    }
  }
  function flip(q, w){ var o = new Float32Array(w); for(var i = 0; i < w; i++) o[i] = q[w - 1 - i]; return o; }
  // lines: แถวที่ลบรอยขีดแล้ว ; คืนอันดับ 1 กับระยะห่างจากอันดับ 2
  function match(prep, lines, w){
    var out = new Float32Array(prep.codes.length);
    lines.forEach(function(v){
      var g = segment(v, w); if(!g) return;
      [0, 1].forEach(function(rev){
        var q = rev ? flip(g.q, w) : g.q, L = rev ? w - 1 - g.R : g.L, R = rev ? w - 1 - g.L : g.R, vis = R - L;
        prep.groups.forEach(function(gr){
          var n = gr.n, mods = n / K, hyps = [], m = vis / mods;
          var tryIt = function(x0, x1){
            var d = (x1 - x0) / n, i0 = Math.max(0, Math.ceil((L - x0) / d)), i1 = Math.min(n, Math.floor((R + 1 - x0) / d));
            if(i1 - i0 < n * 0.6) return;
            hyps.push([(sample(q, w, x0, x1, n, i0, i1), scoreFast(gr.list, i0, i1)), x0, x1]);
          };
          var a, b, st = m * 0.6;
          // เห็นครบ
          for(a = -4 * m; a <= 4 * m; a += st) for(b = -4 * m; b <= 4 * m; b += st) tryIt(L + a, R + b);
          // ถูกปิดด้านซ้าย หรือด้านขวา ไม่เกิน 40%
          for(a = 4 * m; a <= vis * 0.66; a += st * (1 + a / vis)) for(b = -2 * m; b <= 2 * m; b += st){ tryIt(L - a, R + b); tryIt(L + b, R + a); }
          hyps.sort(function(x, y){ return y[0] - x[0]; });
          hyps.slice(0, 10).forEach(function(h){
            for(var i = -2; i <= 2; i++) for(var j = -2; j <= 2; j++){
              var x0 = h[1] + i * m * 0.2, x1 = h[2] + j * m * 0.2, d = (x1 - x0) / n, i0 = Math.max(0, Math.ceil((L - x0) / d)), i1 = Math.min(n, Math.floor((R + 1 - x0) / d));
              if(i1 - i0 >= n * 0.6) scoreAll(gr.list, i0, i1, sample(q, w, x0, x1, n, i0, i1), out);
            }
          });
        });
      });
    });
    var i1 = -1, i2 = -1;
    for(var i = 0; i < out.length; i++){ if(i1 < 0 || out[i] > out[i1]){ i2 = i1; i1 = i; } else if(i2 < 0 || out[i] > out[i2]) i2 = i; }
    if(i1 < 0 || !out[i1]) return null;
    return { code: prep.codes[i1], score: out[i1], gap: out[i1] - (i2 < 0 ? 0 : out[i2]) };
  }
  // เสนอเฉพาะที่เหมือนชัดและทิ้งห่างอันดับ 2 (วัดจากป้ายจริง: เลขที่ไม่มีในรายการได้ห่างสุด 0.11)
  function isSure(r){ return Boolean(r && r.score >= 0.6 && r.gap >= 0.12); }
  root.CountMatch = { isSure: isSure, encodings: encodings, prepare: prepare, match: match };
})(typeof window !== 'undefined' ? window : globalThis);
