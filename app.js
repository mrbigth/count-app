(function(){
  'use strict';
  var VER = '0.2 (ทดสอบสแกน)', API_VER = 1, KEY = 'yhl_count_pair_v1', LOG_KEY = 'yhl_count_log_v1';
  var L = window.CountLogic, $ = function(id){ return document.getElementById(id); };
  var st = { pair: readPair(), boxes: [], loadedAt: 0, loading: false, mode: '', stream: null, run: 0, t0: 0, log: readLog(), unpairAsk: false, audio: null, zxReady: null };

  function readPair(){ try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); return p && L.parsePair('YHLCOUNT1|' + p.url + '|' + p.code); } catch(e){ return null; } }
  function readLog(){ try { return L.todayLog(JSON.parse(localStorage.getItem(LOG_KEY) || '[]'), Date.now()); } catch(e){ return []; } }
  function esc(s){ return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function status(msg, kind){ var el = $('status'); el.textContent = msg || ''; el.className = msg ? (kind || '') : 'hide'; }
  function show(){
    var cam = Boolean(st.mode);
    $('vCam').classList.toggle('hide', !cam);
    $('vPair').classList.toggle('hide', cam || Boolean(st.pair));
    $('vHome').classList.toggle('hide', cam || !st.pair);
    $('btnReload').classList.toggle('hide', !st.pair);
    $('btnReload').disabled = st.loading;
    $('btnScan').disabled = !st.loadedAt;
    $('btnScan').textContent = st.loadedAt ? '📷 สแกนกล่อง' : (st.loading ? 'กำลังโหลดรายการกล่อง…' : 'ยังไม่มีรายการกล่อง');
    $('btnUnpair').classList.toggle('hide', !st.pair || cam);
    $('btnUnpair').textContent = st.unpairAsk ? 'กดอีกครั้งเพื่อยืนยัน' : 'เลิกจับคู่เครื่องนี้';
    $('age').textContent = st.loadedAt ? st.boxes.length + ' กล่อง • โหลด' + L.ageText(Date.now() - st.loadedAt) : '';
  }

  // ===== คุยกับ Apps Script =====
  function call(action){
    var ctl = new AbortController(), tm = setTimeout(function(){ ctl.abort(); }, 60000);
    return fetch(st.pair.url, { method: 'POST', redirect: 'follow', credentials: 'omit', signal: ctl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, code: st.pair.code }) })
      .then(function(r){ return r.json(); })
      .then(function(j){
        if(j && j.ok) return j;
        // Apps Script รุ่นเก่ายังไม่รู้จักแอปนี้ จะตอบเรื่อง PIN
        if(j && j.error === 'INVALID_PIN') throw new Error('Apps Script ยังเป็นเวอร์ชันเก่า กรุณา Deploy เวอร์ชันใหม่ที่คอม');
        throw new Error((j && (j.message || j.error)) || 'ไม่ได้รับข้อมูล');
      }, function(e){ throw new Error(e && e.name === 'AbortError' ? 'รอนานเกิน 60 วินาที กดโหลดใหม่' : 'ต่ออินเทอร์เน็ตหรือ Apps Script ไม่ได้ กดโหลดใหม่'); })
      .finally(function(){ clearTimeout(tm); });
  }
  function load(){
    if(!st.pair || st.loading) return;
    var t = Date.now(), pair = st.pair;
    st.loading = true; show(); status('กำลังโหลดรายการกล่อง… 0 วิ');
    var tick = setInterval(function(){ status('กำลังโหลดรายการกล่อง… ' + Math.round((Date.now() - t) / 1000) + ' วิ'); }, 1000);
    call('count_m_boxes').then(function(r){
      if(pair !== st.pair) return;
      st.boxes = r.boxes || []; st.loadedAt = Date.now();
      status(r.apiVer !== API_VER ? '⚠️ แอปกับ Apps Script คนละเวอร์ชัน ปิดแล้วเปิดแอปใหม่' : '✅ โหลดแล้ว ' + st.boxes.length + ' กล่อง (' + ((Date.now() - t) / 1000).toFixed(1) + ' วิ)', r.apiVer !== API_VER ? 'warn' : 'ok');
    }).catch(function(e){ if(pair === st.pair) status('❌ ' + e.message, 'err'); })
      .finally(function(){ clearInterval(tick); st.loading = false; show(); });
  }

  // ===== กล้อง =====
  // เจอ = ติ๊ดสูง 1 ครั้ง, ซ้ำ = ติ๊ดกลาง 3 ครั้ง, ไม่พบ = เสียงต่ำ 2 ครั้ง
  function beep(kind){
    var a = st.audio; if(!a) return;
    try {
      (kind === 'hit' ? [0] : (kind === 'dup' ? [0, 0.16, 0.32] : [0, 0.18])).forEach(function(d){
        var o = a.createOscillator(), g = a.createGain();
        o.frequency.value = kind === 'hit' ? 1200 : (kind === 'dup' ? 700 : 280); g.gain.value = 0.25;
        o.connect(g); g.connect(a.destination); o.start(a.currentTime + d); o.stop(a.currentTime + d + 0.12);
      });
    } catch(e){}
  }
  function prepareZx(){
    if(!st.zxReady){
      ZXingWASM.prepareZXingModule({ overrides: { locateFile: function(p, pre){ return /\.wasm$/.test(p) ? new URL('zxing_reader.wasm?v=3.1.9', location.href).href : pre + p; } } });
      st.zxReady = ZXingWASM.readBarcodes(new ImageData(8, 8), { formats: ['Code128'] }).then(function(){ return true; });
      st.zxReady.catch(function(){ st.zxReady = null; });
    }
    return st.zxReady;
  }
  function stopCam(){
    st.run++; st.mode = '';
    if(st.stream) st.stream.getTracks().forEach(function(t){ t.stop(); });
    st.stream = null; $('video').srcObject = null;
    show();
  }
  function camError(e){
    var n = e && e.name;
    if(n === 'NotAllowedError') return 'ยังไม่ได้อนุญาตกล้อง: ' + (/Android/i.test(navigator.userAgent) ? 'Chrome → ⋮ → การตั้งค่า → การตั้งค่าเว็บไซต์ → กล้อง → อนุญาตเว็บนี้' : 'ตั้งค่า iPhone → แอป → Safari → กล้อง → อนุญาต') + ' แล้วเปิดแอปใหม่';
    if(n === 'NotFoundError' || n === 'OverconstrainedError') return 'ไม่พบกล้องในเครื่องนี้';
    if(n === 'NotReadableError') return 'กล้องถูกแอปอื่นใช้อยู่ ปิดแอปนั้นแล้วลองใหม่';
    return 'เปิดกล้องไม่ได้: ' + (e && e.message ? e.message : e);
  }
  function startCam(mode){
    if(st.mode) return;
    // iPhone เล่นเสียงได้เฉพาะเสียงที่เปิดจากการแตะ
    try { st.audio = st.audio || new (window.AudioContext || window.webkitAudioContext)(); st.audio.resume(); } catch(e){}
    var run = ++st.run;
    st.mode = mode; status(''); $('cam').className = mode === 'pair' ? 'sq' : ''; $('camMsg').textContent = 'กำลังเปิดกล้อง…'; $('zoomRow').classList.add('hide'); show();
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ stopCam(); status('❌ เบราว์เซอร์นี้เปิดกล้องไม่ได้ ต้องเปิดผ่านลิงก์ https', 'err'); return; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(function(s){
        if(run !== st.run){ s.getTracks().forEach(function(t){ t.stop(); }); return; }
        st.stream = s; $('video').srcObject = s;
        setupZoom(s.getVideoTracks()[0]);
        return $('video').play().then(prepareZx).then(function(){
          if(run !== st.run) return;
          $('camMsg').textContent = mode === 'pair' ? 'ส่อง QR บนจอคอมให้อยู่ในกรอบ' : 'วางบาร์โค้ดให้อยู่ในกรอบ';
          st.t0 = Date.now(); loop(run, mode);
        });
      }).catch(function(e){ if(run === st.run){ stopCam(); status('❌ ' + camError(e), 'err'); } });
  }
  function setupZoom(track){
    var c = track && track.getCapabilities ? track.getCapabilities() : {};
    if(!c.zoom || !(c.zoom.max > c.zoom.min)) return;
    $('zoomRow').classList.remove('hide');
    $('zoomRow').onclick = function(ev){
      var b = ev.target.closest('[data-zoom]'); if(!b) return;
      track.applyConstraints({ advanced: [{ zoom: Math.min(c.zoom.max, Math.max(c.zoom.min, Number(b.dataset.zoom))) }] }).then(function(){
        $('zoomRow').querySelectorAll('button').forEach(function(x){ x.classList.toggle('on', x === b); });
      }, function(){});
    };
  }
  // ตัดเฉพาะส่วนในกรอบ (ภาพถูกครอปแบบ cover) จะได้อ่านเร็วและไม่ไปติดสติกเกอร์ใบอื่น
  var cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  function grab(){
    var v = $('video'), vw = v.videoWidth, vh = v.videoHeight; if(!vw || !vh) return null;
    var r = v.getBoundingClientRect(), f = $('frame').getBoundingClientRect(), k = Math.max(r.width / vw, r.height / vh);
    var pad = 0.04 * r.width;
    var sx = (f.left - pad - r.left - (r.width - vw * k) / 2) / k, sy = (f.top - r.top - (r.height - vh * k) / 2) / k;
    var sw = (f.width + pad * 2) / k, sh = f.height / k;
    sx = Math.max(0, sx); sy = Math.max(0, sy); sw = Math.min(vw - sx, sw); sh = Math.min(vh - sy, sh);
    var s = Math.min(1, 1280 / sw);
    cv.width = Math.round(sw * s); cv.height = Math.round(sh * s);
    cx.drawImage(v, sx, sy, sw, sh, 0, 0, cv.width, cv.height);
    return cx.getImageData(0, 0, cv.width, cv.height);
  }
  function loop(run, mode){
    var voter = L.createVoter(2, 4, 2500), frame = 0, known = function(k){ return Boolean(L.findBox(st.boxes, k)); };
    var opt = mode === 'pair' ? { formats: ['QRCode'], maxNumberOfSymbols: 1 } : { formats: ['Code128', 'Code39', 'Code93', 'ITF', 'Codabar', 'QRCode'], tryHarder: true, maxNumberOfSymbols: 4 };
    var step = function(){
      if(run !== st.run) return;
      var img = grab();
      if(!img){ setTimeout(step, 100); return; }
      if(mode === 'scan'){
        img = L.prepImage(img, L.SCAN_MODES[frame++ % L.SCAN_MODES.length]);
        if(Date.now() - st.t0 > 5000) $('camMsg').textContent = 'ยังไม่ติด: ส่องบาร์โค้ดอีกอันบนป้าย ขยับหลบแสงสะท้อน หรือปิดกล้องแล้วพิมพ์เลขท้าย';
      }
      ZXingWASM.readBarcodes(img, opt).then(function(rs){
        if(run !== st.run) return;
        var texts = rs.filter(function(r){ return r.isValid !== false && r.text; }).map(function(r){ return r.text; });
        if(mode === 'pair'){ if(texts.length && onPair(texts[0])) return; }
        else { var v = voter.push(texts, known, Date.now()); if(v && onCode(v)) return; }
        setTimeout(step, 40);
      }, function(){ if(run === st.run) setTimeout(step, 200); });
    };
    step();
  }
  function onPair(text){
    var p = L.parsePair(text);
    if(!p){ $('camMsg').textContent = 'QR นี้ไม่ใช่ QR จับคู่ เปิดที่ปุ่ม 📱 มือถือ ในหน้านับที่คอม'; return false; }
    st.pair = p; st.boxes = []; st.loadedAt = 0;
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch(e){}
    beep('hit'); stopCam(); load();
    return true;
  }
  function onCode(v){
    var secs = ((Date.now() - st.t0) / 1000).toFixed(1), box = v.type === 'hit' ? L.findBox(st.boxes, v.code) : null;
    var run = st.run;
    var prev = addLog(v.code, box, 'สแกน ' + secs + ' วิ'), kind = !box ? 'miss' : (prev ? 'dup' : 'hit');
    $('cam').className = kind; $('camMsg').textContent = (kind === 'miss' ? '❌ ไม่อยู่ในรายการ ' : (kind === 'dup' ? '⚠️ สแกนซ้ำ ' : '✅ ')) + v.code;
    beep(kind);
    setTimeout(function(){ if(run !== st.run) return; stopCam(); result(v.code, box, prev); }, kind === 'dup' ? 1000 : 600);
    return true;
  }
  function addLog(code, box, how){
    var r = L.addScan(st.log, code, box, how, Date.now());
    st.log = r.log;
    try { localStorage.setItem(LOG_KEY, JSON.stringify(st.log)); } catch(e){}
    renderLog(); return r.prev;
  }
  function renderLog(){
    if(!st.log.length){ $('log').innerHTML = ''; return; }
    var hit = st.log.filter(function(x){ return x.ok; }).length, miss = st.log.length - hit, dup = st.log.reduce(function(s, x){ return s + x.n - 1; }, 0);
    $('log').innerHTML = '<b>วันนี้เจอ ' + hit + ' กล่อง' + (dup ? ' • ซ้ำ ' + dup + ' ครั้ง' : '') + (miss ? ' • ไม่อยู่ในรายการ ' + miss : '') + '</b>' + st.log.slice(0, 30).map(function(x){ return '<div>' + (x.ok ? '✅ ' : '❌ ') + esc(x.code) + (x.n > 1 ? ' <span class="pill warn">ซ้ำ ×' + Number(x.n) + '</span>' : '') + ' <span class="muted">' + esc(x.how) + '</span></div>'; }).join('');
  }
  function result(code, box, prev){
    $('result').innerHTML = (prev && box ? '<div class="card dup"><b>⚠️ กล่องนี้สแกนไปแล้ววันนี้</b><div class="muted">ครั้งล่าสุด ' + esc(L.ageText(Date.now() - prev.at)) + ' • รวมครั้งนี้ ' + (Number(prev.n) + 1) + ' ครั้ง</div></div>' : '') + (box
      ? '<div class="card hit"><div class="code">' + esc(box.trackCn) + '</div><div class="muted">' + esc((box.bills || []).join(', ')) + '</div>'
        + '<span class="pill">' + Number(box.skus) + ' SKU • ' + Number(box.qty) + ' ชิ้น</span><span class="pill">' + (box.isTvs ? 'TVS' : 'ลูกค้า') + '</span>'
        + (box.multi ? '<span class="pill warn">บิลนี้มี ' + Number(box.multi) + ' กล่อง</span>' : '') + (box.arrived ? '' : '<span class="pill warn">ยังไม่ขึ้นว่าถึงไทย</span>') + '</div>'
      : '<div class="card miss"><b>เลขนี้ไม่ใช่กล่องในรายการ</b><div class="code">' + esc(code) + '</div><div class="muted">ลองสแกนสติกเกอร์ใบอื่นบนกล่อง หรือกดโหลดใหม่ถ้าเพิ่งเพิ่มบิลที่คอม</div></div>');
  }

  $('btnPair').onclick = function(){ startCam('pair'); };
  $('btnScan').onclick = function(){ $('result').innerHTML = ''; startCam('scan'); };
  $('btnStop').onclick = stopCam;
  $('btnReload').onclick = load;
  $('btnUnpair').onclick = function(){
    if(!st.unpairAsk){ st.unpairAsk = true; show(); setTimeout(function(){ st.unpairAsk = false; show(); }, 4000); return; }
    try { localStorage.removeItem(KEY); localStorage.removeItem(LOG_KEY); } catch(e){}
    st.pair = null; st.boxes = []; st.loadedAt = 0; st.log = []; st.unpairAsk = false;
    $('result').innerHTML = ''; $('tail').value = ''; $('tailList').innerHTML = ''; renderLog(); status(''); show();
  };
  $('tail').oninput = function(){
    var q = $('tail').value, hits = L.findByTail(st.boxes, q);
    $('tailList').innerHTML = L.normCode(q).length < 4 ? '' : (hits.length ? hits.slice(0, 10).map(function(b){ return '<button data-pick="' + esc(b.trackKey) + '"><b>' + esc(b.trackCn) + '</b><br><span class="muted">' + esc((b.bills || []).join(', ')) + '</span></button>'; }).join('') : '<p class="muted">ไม่มีกล่องที่ลงท้ายด้วยเลขนี้</p>');
  };
  $('tailList').onclick = function(ev){
    var b = ev.target.closest('[data-pick]'); if(!b) return;
    var box = L.findBox(st.boxes, b.dataset.pick); if(!box) return;
    result(box.trackCn, box, addLog(box.trackCn, box, 'พิมพ์เลขท้าย'));
    $('tail').value = ''; $('tailList').innerHTML = ''; $('tail').blur(); window.scrollTo(0, 0);
  };
  // พับแอประหว่างสแกน iPhone จะหยุดกล้อง ปิดให้เรียบร้อยแล้วให้กดเปิดใหม่
  document.addEventListener('visibilitychange', function(){ if(document.hidden && st.mode) stopCam(); else show(); });
  setInterval(function(){ if(!document.hidden) show(); }, 30000);
  $('ver').textContent = 'เวอร์ชัน ' + VER;
  renderLog(); show(); load();
})();
