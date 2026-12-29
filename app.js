(function(){
  'use strict';
  var VER = '0.3.3 (ทดสอบสแกน)', API_VER = 1, KEY = 'yhl_count_pair_v1', LOG_KEY = 'yhl_count_log_v1', STALE_MS = 1800000;
  var L = window.CountLogic, $ = function(id){ return document.getElementById(id); };
  var st = { pair: readPair(), boxes: [], loadedAt: 0, loading: false, mode: '', stream: null, run: 0, t0: 0, log: readLog(), unpairAsk: false, audio: null, zxReady: null, typing: false, abc: false, guess: null, rejected: {}, missed: '', holdMsg: 0, worker: null, busy: false, clearAsk: false, undo: null, undoTm: 0 };

  function readPair(){ try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); return p && L.parsePair('YHLCOUNT1|' + p.url + '|' + p.code); } catch(e){ return null; } }
  function readLog(){ try { return L.todayLog(JSON.parse(localStorage.getItem(LOG_KEY) || '[]'), Date.now()); } catch(e){ return []; } }
  function esc(s){ return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function status(msg, kind){ var el = $('status'); el.textContent = msg || ''; el.className = msg ? (kind || '') : 'hide'; }
  function show(){
    var cam = Boolean(st.mode);
    $('vCam').classList.toggle('hide', !cam);
    $('vPair').classList.toggle('hide', cam || Boolean(st.pair));
    $('vHome').classList.toggle('hide', cam || !st.pair);
    $('typeBox').classList.toggle('hide', !st.typing);
    $('log').classList.toggle('hide', st.typing);
    $('btnType').textContent = '⌨️ พิมพ์เลขแทน ' + (st.typing ? '▴' : '▾');
    $('btnType').setAttribute('aria-expanded', String(st.typing));
    $('btnReload').classList.toggle('hide', !st.pair);
    $('btnReload').disabled = st.loading;
    $('btnScan').disabled = !st.loadedAt || st.loading;
    $('btnType').disabled = !st.loadedAt;
    $('btnScan').textContent = st.loading ? 'กำลังโหลดรายการกล่อง…' : (st.loadedAt ? '📷 สแกนกล่อง' : 'ยังไม่มีรายการกล่อง');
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
    if(!st.pair || st.loading) return Promise.resolve(false);
    var t = Date.now(), pair = st.pair;
    st.loading = true; show(); status('กำลังโหลดรายการกล่อง… 0 วิ');
    var tick = setInterval(function(){ status('กำลังโหลดรายการกล่อง… ' + Math.round((Date.now() - t) / 1000) + ' วิ'); }, 1000);
    return call('count_m_boxes').then(function(r){
      if(pair !== st.pair) return false;
      st.boxes = r.boxes || []; st.loadedAt = Date.now();
      status(r.apiVer !== API_VER ? '⚠️ แอปกับ Apps Script คนละเวอร์ชัน ปิดแล้วเปิดแอปใหม่' : '✅ โหลดแล้ว ' + st.boxes.length + ' กล่อง (' + ((Date.now() - t) / 1000).toFixed(1) + ' วิ)', r.apiVer !== API_VER ? 'warn' : 'ok');
      return true;
    }).catch(function(e){ if(pair === st.pair) status('❌ ' + e.message, 'err'); return false; })
      .finally(function(){ clearInterval(tick); st.loading = false; show(); });
  }

  // ===== กล้อง =====
  // iPhone เล่นเสียงได้เฉพาะเสียงที่เปิดจากการแตะ
  function initAudio(){ try { st.audio = st.audio || new (window.AudioContext || window.webkitAudioContext)(); st.audio.resume(); } catch(e){} }
  // เจอ = ติ๊ดสูง 1 ครั้ง, ต้องยืนยัน = ติ๊ดสูง 2 ครั้ง, ซ้ำ = ติ๊ดกลาง 3 ครั้ง, ไม่พบ = เสียงต่ำ 2 ครั้ง
  function beep(kind){
    var a = st.audio; if(!a) return;
    try {
      (kind === 'hit' ? [0] : (kind === 'dup' ? [0, 0.16, 0.32] : (kind === 'ask' ? [0, 0.2] : [0, 0.18]))).forEach(function(d){
        var o = a.createOscillator(), g = a.createGain();
        o.frequency.value = kind === 'hit' ? 1200 : (kind === 'dup' ? 700 : (kind === 'ask' ? 1000 : 280)); g.gain.value = 0.25;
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
    initAudio();
    var run = ++st.run;
    st.mode = mode; status(''); $('cam').className = mode === 'pair' ? 'sq' : ''; $('camMsg').textContent = 'กำลังเปิดกล้อง…'; $('zoomRow').classList.add('hide'); $('btnTorch').classList.add('hide'); $('btnTorch').classList.remove('on');
    $('btnCamType').classList.toggle('hide', mode === 'pair'); $('btnCamType').classList.remove('pri'); st.missed = ''; st.holdMsg = 0; if(mode === 'scan') startWorker(); show();
    if(!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ stopCam(); status('❌ เบราว์เซอร์นี้เปิดกล้องไม่ได้ ต้องเปิดผ่านลิงก์ https', 'err'); return; }
    navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then(function(s){
        if(run !== st.run){ s.getTracks().forEach(function(t){ t.stop(); }); return; }
        st.stream = s; $('video').srcObject = s;
        setupZoom(s.getVideoTracks()[0]);
        return $('video').play().then(prepareZx).then(function(){
          if(run !== st.run) return;
          $('camMsg').textContent = mode === 'pair' ? 'ส่อง QR บนจอคอมให้อยู่ในกรอบ' : 'กำลังสแกน… วางบาร์โค้ดให้อยู่ในกรอบ';
          st.t0 = Date.now(); loop(run, mode);
        });
      }).catch(function(e){ if(run === st.run){ stopCam(); status('❌ ' + camError(e), 'err'); } });
  }
  function setupZoom(track){
    var c = track && track.getCapabilities ? track.getCapabilities() : {};
    if(c.torch){
      $('btnTorch').classList.remove('hide');
      $('btnTorch').onclick = function(){
        var on = !$('btnTorch').classList.contains('on');
        track.applyConstraints({ advanced: [{ torch: on }] }).then(function(){ $('btnTorch').classList.toggle('on', on); }, function(){ $('btnTorch').classList.add('hide'); });
      };
    }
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
  // เทียบกับรายการกล่องในอีกเธรด ถ้าเครื่องเปิดไม่ได้ก็แค่ไม่มีการเสนอกล่อง
  function startWorker(){
    st.busy = false;
    try {
      if(!st.worker){
        st.worker = new Worker('match-worker.js?v=3');
        st.worker.onmessage = function(ev){ st.busy = false; if(ev.data.run === st.run && st.mode === 'scan') suggest(ev.data.code); };
        st.worker.onerror = function(){ st.worker = null; st.busy = true; };
      }
      st.worker.postMessage({ codes: st.boxes.map(function(b){ return L.normCode(b.trackKey); }) });
    } catch(e){ st.worker = null; }
    st.guess = L.createGuess(st.rejected);
  }
  function suggest(code){
    if(!st.guess(code)) return false;
    var box = L.findBox(st.boxes, code); if(!box) return false;
    // กรอบเหลืองแวบหนึ่งก่อนถาม จะได้ไม่เหมือนกล้องดับไปเอง
    var mine = ++st.run;
    var old = scanned(box);
    beep(old ? 'dup' : 'ask'); $('cam').className = old ? 'dup' : 'ask'; $('camMsg').textContent = old ? '⚠️ สแกนซ้ำ ' + box.trackCn : '🔍 เจอกล่องที่น่าจะใช่';
    setTimeout(function(){ if(mine === st.run){ stopCam(); if(old) dupBox(box, code); else askBox(box, code); } }, old ? 1000 : 500);
    return true;
  }
  // สแกนแล้ว: บอกว่าซ้ำเลยไม่ต้องกดอะไร เหลือปุ่มเล็กไว้เผื่อเทียบผิดกล่อง
  function dupBox(box, code){
    result(box.trackCn, box, true);
    $('result').insertAdjacentHTML('beforeend', '<button class="notThis" data-no="' + esc(code) + '">เลขไม่ตรงกับป้าย? สแกนต่อ</button>');
  }
  function askBox(box, code){
    $('result').innerHTML = '<div class="card dup"><b>น่าจะเป็นกล่องนี้ ใช่ไหม</b><div class="muted">บาร์โค้ดอ่านได้ไม่ครบ เทียบเลขกับบนป้ายก่อนกด</div>' + boxInfo(box)
      + '<button class="big pri" data-yes="' + esc(box.trackKey) + '">ใช่ กล่องนี้</button><button class="big" data-no="' + esc(code) + '">ไม่ใช่ สแกนต่อ</button></div>';
    window.scrollTo(0, 0);
  }
  // ขาว = กำลังสแกน, ฟ้า = กำลังเทียบกับรายการจริง ๆ (เครื่องที่เทียบไม่ได้จะไม่ขึ้นฟ้า)
  function phase(waited){
    if(Date.now() < st.holdMsg) return;
    var matching = waited > 2500 && Boolean(st.worker), late = waited > 7000, c = matching ? 'match' : '';
    var msg = late ? 'ยังไม่ติด ลองบาร์โค้ดอีกอันบนป้าย หรือพิมพ์เลขแทน' : (matching ? '🔍 กำลังเทียบกับรายการ ถือนิ่งไว้' : 'กำลังสแกน… วางบาร์โค้ดให้อยู่ในกรอบ');
    if($('cam').className !== c) $('cam').className = c;
    if($('camMsg').textContent !== msg) $('camMsg').textContent = msg;
    $('btnCamType').classList.toggle('pri', late);
  }
  function loop(run, mode){
    var voter = L.createVoter(2, 4, 2500), frame = 0, known = function(k){ return Boolean(L.findBox(st.boxes, k)); };
    var opt = mode === 'pair' ? { formats: ['QRCode'], maxNumberOfSymbols: 1 } : { formats: ['Code128', 'Code39', 'Code93', 'ITF', 'Codabar', 'QRCode'], tryHarder: true, maxNumberOfSymbols: 8, returnErrors: true };
    var step = function(){
      if(run !== st.run) return;
      var img = grab();
      if(!img){ setTimeout(step, 100); return; }
      if(mode === 'scan'){
        var waited = Date.now() - st.t0;
        if(waited > 2500 && st.worker && !st.busy){ st.busy = true; var px = new Uint8ClampedArray(img.data); st.worker.postMessage({ run: run, data: px, width: img.width, height: img.height }, [px.buffer]); }
        img = L.prepImage(img, L.SCAN_MODES[frame++ % L.SCAN_MODES.length]);
        phase(waited);
      }
      ZXingWASM.readBarcodes(img, opt).then(function(rs){
        if(run !== st.run) return;
        var texts = rs.filter(function(r){ return r.isValid !== false && r.text; }).map(function(r){ return r.text; });
        if(mode === 'pair'){ if(texts.length && onPair(texts[0])) return; }
        else {
          var v = voter.push(texts, known, Date.now());
          if(v && onCode(v)) return;
          // อ่านเพี้ยนหรือเลขตรวจสอบไม่ผ่าน แต่ใกล้กล่องเดียวในรายการมาก
          for(var i = 0; i < rs.length; i++){
            if(!rs[i].text || (rs[i].isValid !== false && L.isCleanCode(rs[i].text))) continue;
            var near = L.findNear(st.boxes, rs[i].text);
            if(near && suggest(L.normCode(near.trackKey))) return;
          }
        }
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
    // ไม่อยู่ในรายการ มักเป็นสติกเกอร์ใบอื่น เตือนแล้วสแกนต่อ
    if(v.type === 'miss'){
      st.missed = v.code; beep('miss'); addLog(v.code, null, 'สแกน');
      $('cam').className = 'miss'; $('camMsg').textContent = '❌ ' + v.code + ' ไม่อยู่ในรายการ ส่องบาร์โค้ดอื่นต่อได้เลย';
      st.holdMsg = Date.now() + 2500;
      return false;
    }
    var box = L.findBox(st.boxes, v.code), prev = addLog(v.code, box, 'สแกน'), kind = prev ? 'dup' : 'hit', run = st.run;
    $('cam').className = kind; $('camMsg').textContent = (prev ? '⚠️ สแกนซ้ำ ' : '✅ ') + v.code;
    beep(kind);
    setTimeout(function(){ if(run !== st.run) return; stopCam(); result(v.code, box, prev); }, prev ? 1000 : 600);
    return true;
  }
  function saveLog(){ try { localStorage.setItem(LOG_KEY, JSON.stringify(st.log)); } catch(e){} renderLog(); }
  // จดด้วยเลขเดียวกันเสมอ ไม่ว่าจะสแกน ยืนยันเอง หรือพิมพ์เลข
  function scanned(box){ return Boolean(L.findScan(st.log, box.trackKey, Date.now())); }
  var DUP_CARD = '<div class="card dup"><b>⚠️ กล่องนี้สแกนแล้ว</b></div>';
  function addLog(code, box, how){
    var r = L.addScan(st.log, box ? box.trackKey : code, box, how, Date.now());
    st.log = r.log; saveLog(); return r.prev;
  }
  function renderLog(){
    var hit = st.log.filter(function(x){ return x.ok; }).length, miss = st.log.length - hit;
    $('log').innerHTML = (st.undo ? '<div class="undo"><span>ลบแล้ว ' + st.undo.length + ' เลข</span><button data-undo="1">เลิกทำ</button></div>' : '')
      + (st.log.length ? '<div class="logHead"><b>วันนี้เจอ ' + hit + ' กล่อง' + (miss ? ' • ไม่อยู่ในรายการ ' + miss : '') + '</b><button data-clear="1">' + (st.clearAsk ? 'ยืนยันล้าง?' : 'ล้างทั้งหมด') + '</button></div>' : '')
      + st.log.map(function(x){ return '<div class="logRow"><span>' + (x.ok ? '✅ ' : '❌ ') + tail4(x.code) + ' <span class="muted">' + esc(String(x.how).replace(/ [\d.]+ วิ$/, '')) + '</span></span><button data-del="' + esc(x.code) + '" aria-label="ลบ ' + esc(x.code) + '">✕</button></div>'; }).join('');
  }
  function removeLog(rows){
    st.undo = rows; st.clearAsk = false;
    st.log = st.log.filter(function(x){ return rows.indexOf(x) < 0; });
    clearTimeout(st.undoTm); st.undoTm = setTimeout(function(){ st.undo = null; renderLog(); }, 5000);
    saveLog();
  }
  function tail4(code){ var c = String(code); return esc(c.slice(0, -4)) + '<b class="tail">' + esc(c.slice(-4)) + '</b>'; }
  function boxInfo(box){
    return '<div class="code">' + tail4(box.trackCn) + '</div><div class="muted">' + esc((box.bills || []).join(', ')) + '</div>'
      + '<span class="pill">' + Number(box.skus) + ' SKU • ' + Number(box.qty) + ' ชิ้น</span><span class="pill">' + (box.isTvs ? 'TVS' : 'ลูกค้า') + '</span>'
      + (box.multi ? '<span class="pill warn">บิลนี้มี ' + Number(box.multi) + ' กล่อง</span>' : '') + (box.arrived ? '' : '<span class="pill warn">ยังไม่ขึ้นว่าถึงไทย</span>');
  }
  function result(code, box, prev){
    $('result').innerHTML = box
      ? (prev ? DUP_CARD : '') + '<div class="card hit">' + boxInfo(box) + '</div>'
      : '<div class="card miss"><b>เลขนี้ไม่ใช่กล่องในรายการ</b><div class="code">' + tail4(code) + '</div><div class="muted">ลองสแกนสติกเกอร์ใบอื่นบนกล่อง หรือกดโหลดใหม่ถ้าเพิ่งเพิ่มบิลที่คอม</div></div>';
    window.scrollTo(0, 0);
  }
  // เปิดกล่องจากการยืนยันหรือพิมพ์เลข
  function openBox(key, how){
    var box = L.findBox(st.boxes, key); if(!box) return;
    var prev = addLog(box.trackCn, box, how);
    beep(prev ? 'dup' : 'hit'); result(box.trackCn, box, prev);
  }

  // ===== พิมพ์เลขท้าย 4 ตัว =====
  function openType(){
    if(st.mode) stopCam();
    $('result').innerHTML = ''; st.typing = true; $('tail').value = ''; setAbc(false); show(); renderType(); $('tail').focus();
    // แป้นพิมพ์บังครึ่งจอล่าง เลื่อนช่องขึ้นบนสุดให้เห็นผล
    $('btnType').scrollIntoView({ block: 'start' });
  }
  function closeType(){ st.typing = false; $('tail').blur(); show(); window.scrollTo(0, 0); }
  function setAbc(on){ st.abc = on; $('tail').setAttribute('inputmode', on ? 'text' : 'numeric'); $('btnAbc').textContent = on ? '123' : 'ABC'; }
  function renderType(){
    var q = L.normCode($('tail').value).slice(0, 4), hits = L.findByTail(st.boxes, q), cells = '';
    for(var i = 0; i < 4; i++) cells += '<span class="' + (i === Math.min(q.length, 3) ? 'on' : '') + '">' + esc(q[i] || '') + '</span>';
    $('cells').innerHTML = cells;
    $('tailMsg').textContent = q.length < 4 ? (q.length ? 'อีก ' + (4 - q.length) + ' ตัว' : 'ดูเลขยาวใต้บาร์โค้ดบนป้ายจีน') : (!hits.length ? 'ไม่มีกล่องที่ลงท้าย ' + q + ' ตรวจเลขอีกครั้ง หรือกดโหลดใหม่' : (hits.length === 1 ? 'พบ 1 กล่อง เทียบเลขเต็มกับบนป้าย' : '⚠️ มี ' + hits.length + ' กล่องเลขท้ายซ้ำ ดูเลขเต็มบนป้าย'));
    $('tailList').innerHTML = hits.map(function(b){ return '<div class="card">' + boxInfo(b) + (scanned(b) ? '<span class="pill warn">⚠️ สแกนแล้ว</span>' : '') + '<button class="big pri" data-pick="' + esc(b.trackKey) + '">ใช่ กล่องนี้</button></div>'; }).join('');
    if(q.length === 4) $('btnType').scrollIntoView({ block: 'start' });
  }

  $('btnPair').onclick = function(){ startCam('pair'); };
  $('btnScan').onclick = function(){
    if(st.typing) closeType();
    $('result').innerHTML = ''; st.rejected = {}; initAudio();
    if(Date.now() - st.loadedAt < STALE_MS){ startCam('scan'); return; }
    // รายการเก่าเกิน 30 นาที โหลดก่อน กันบอกผิดว่าไม่อยู่ในรายการ
    load().then(function(ok){
      if(!st.pair || st.typing || st.mode || document.hidden) return;
      startCam('scan');
      if(!ok) status('⚠️ โหลดรายการใหม่ไม่ได้ กำลังใช้รายการเดิม', 'warn');
    });
  };
  $('btnStop').onclick = function(){ var m = st.mode === 'scan' ? st.missed : ''; stopCam(); if(m) result(m, null); };
  $('btnType').onclick = function(){ if(st.typing) closeType(); else openType(); };
  $('btnCamType').onclick = openType;
  $('btnAbc').onclick = function(){ setAbc(!st.abc); $('tail').blur(); $('tail').focus(); };
  $('result').onclick = function(ev){
    var b = ev.target.closest('button'); if(!b) return;
    if(b.dataset.yes) openBox(b.dataset.yes, 'ยืนยันเอง');
    if(b.dataset.no){ st.rejected[b.dataset.no] = true; $('result').innerHTML = ''; startCam('scan'); }
  };
  $('log').onclick = function(ev){
    var b = ev.target.closest('button'); if(!b) return;
    if(b.dataset.del) removeLog(st.log.filter(function(x){ return x.code === b.dataset.del; }));
    else if(b.dataset.undo){ st.log = L.restoreLog(st.log, st.undo || []); st.undo = null; saveLog(); }
    else if(b.dataset.clear){
      if(st.clearAsk){ removeLog(st.log.slice()); return; }
      st.clearAsk = true; renderLog(); setTimeout(function(){ st.clearAsk = false; renderLog(); }, 4000);
    }
  };
  $('btnReload').onclick = load;
  $('btnUnpair').onclick = function(){
    if(!st.unpairAsk){ st.unpairAsk = true; show(); setTimeout(function(){ st.unpairAsk = false; show(); }, 4000); return; }
    try { localStorage.removeItem(KEY); localStorage.removeItem(LOG_KEY); } catch(e){}
    st.pair = null; st.boxes = []; st.loadedAt = 0; st.log = []; st.undo = null; st.typing = false; st.unpairAsk = false;
    $('result').innerHTML = ''; $('tail').value = ''; $('tailList').innerHTML = ''; renderLog(); status(''); show();
  };
  $('tail').oninput = renderType;
  $('tailList').onclick = function(ev){
    var b = ev.target.closest('[data-pick]'); if(!b) return;
    closeType(); openBox(b.dataset.pick, 'พิมพ์เลข');
  };
  // พับแอประหว่างสแกน iPhone จะหยุดกล้อง ปิดให้เรียบร้อยแล้วให้กดเปิดใหม่
  document.addEventListener('visibilitychange', function(){ if(document.hidden && st.mode) stopCam(); else show(); });
  setInterval(function(){ if(!document.hidden) show(); }, 30000);
  $('ver').textContent = 'เวอร์ชัน ' + VER;
  renderLog(); show(); load();
})();
