(function(){
  'use strict';
  var VER = '0.4.6', API_VER = 3, DRAFT_KEY = 'yhl_count_draft_v1', DEV_KEY = 'yhl_count_dev_v1', KEY = 'yhl_count_pair_v1', LOG_KEY = 'yhl_count_log_v1', STALE_MS = 1800000;
  var L = window.CountLogic, $ = function(id){ return document.getElementById(id); };
  var st = { pair: readPair(), boxes: [], loadedAt: 0, loading: false, mode: '', stream: null, run: 0, t0: 0, log: readLog(), unpairAsk: false, audio: null, zxReady: null, typing: false, abc: false, guess: null, rejected: {}, missed: '', holdMsg: 0, worker: null, busy: false, clearAsk: false, undo: null, undoTm: 0,
    drafts: readDrafts(), dev: readDev(), saved: {}, box: null, edit: null, open: '', back: null, backTm: 0, sum: false, clash: null, view: null, imgBad: {}, sending: false, skipPop: 0 };

  function readPair(){ try { var p = JSON.parse(localStorage.getItem(KEY) || 'null'); return p && L.parsePair('YHLCOUNT1|' + p.url + '|' + p.code); } catch(e){ return null; } }
  function readLog(){ try { return L.todayLog(JSON.parse(localStorage.getItem(LOG_KEY) || '[]'), Date.now()); } catch(e){ return []; } }
  function esc(s){ return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function status(msg, kind){ var el = $('status'); el.textContent = msg || ''; el.className = msg ? (kind || '') : 'hide'; }
  function show(){
    var cam = Boolean(st.mode);
    $('vCam').classList.toggle('hide', !cam);
    $('vPair').classList.toggle('hide', cam || Boolean(st.pair));
    $('vHome').classList.toggle('hide', cam || !st.pair || Boolean(st.box));
    $('vItems').classList.toggle('hide', !st.box);
    $('bar').classList.toggle('hide', !st.box);
    $('typeBox').classList.toggle('hide', !st.typing);
    $('log').classList.toggle('hide', st.typing);
    $('btnType').textContent = '⌨️ พิมพ์เลขแทน ' + (st.typing ? '▴' : '▾');
    $('btnType').setAttribute('aria-expanded', String(st.typing));
    $('btnReload').classList.toggle('hide', !st.pair || Boolean(st.box));
    $('btnReload').disabled = st.loading;
    $('btnScan').disabled = !st.loadedAt || st.loading;
    $('btnType').disabled = !st.loadedAt;
    $('btnScan').textContent = st.loading ? 'กำลังโหลดรายการกล่อง…' : (st.loadedAt ? '📷 สแกนกล่อง' : 'ยังไม่มีรายการกล่อง');
    $('btnUnpair').classList.toggle('hide', !st.pair || cam || Boolean(st.box));
    $('btnUnpair').textContent = st.unpairAsk ? (pendings().length ? 'ยอดที่ยังไม่ส่งจะหาย กดยืนยัน' : 'กดอีกครั้งเพื่อยืนยัน') : 'เลิกจับคู่เครื่องนี้';
    $('age').textContent = st.loadedAt ? st.boxes.length + ' กล่อง • โหลด' + L.ageText(Date.now() - st.loadedAt) : '';
  }

  // ===== คุยกับ Apps Script =====
  function call(action, extra){
    var ctl = new AbortController(), tm = setTimeout(function(){ ctl.abort(); }, 60000);
    return fetch(st.pair.url, { method: 'POST', redirect: 'follow', credentials: 'omit', signal: ctl.signal,
      headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({}, extra || {}, { action: action, code: st.pair.code })) })
      .then(function(r){ return r.json(); })
      .then(function(j){
        if(j && j.ok) return j;
        // Apps Script รุ่นเก่ายังไม่รู้จักแอปนี้ จะตอบเรื่อง PIN
        if(j && j.error === 'INVALID_PIN') throw new Error('Apps Script ยังเป็นเวอร์ชันเก่า กรุณา Deploy เวอร์ชันใหม่ที่คอม');
        var err = new Error((j && (j.message || j.error)) || 'ไม่ได้รับข้อมูล'); err.code = j && j.error; err.data = j; throw err;
      }, function(e){ throw new Error(e && e.name === 'AbortError' ? 'รอนานเกิน 60 วินาที ลองใหม่อีกครั้ง' : 'ต่ออินเทอร์เน็ตหรือ Apps Script ไม่ได้ ลองใหม่อีกครั้ง'); })
      .finally(function(){ clearTimeout(tm); });
  }
  function load(){
    if(!st.pair || st.loading) return Promise.resolve(false);
    var t = Date.now(), pair = st.pair;
    st.loading = true; show(); status('กำลังโหลดรายการกล่อง… 0 วิ');
    var tick = setInterval(function(){ status('กำลังโหลดรายการกล่อง… ' + Math.round((Date.now() - t) / 1000) + ' วิ'); }, 1000);
    return call('count_m_boxes').then(function(r){
      if(pair !== st.pair) return false;
      st.boxes = r.boxes || []; st.loadedAt = Date.now(); st.saved = r.saved || {}; st.imgBad = {};
      // เก็บแล้วแต่เครื่องอื่นแก้ทีหลัง ใช้ยอดล่าสุดของเซิร์ฟเวอร์
      Object.keys(st.drafts).forEach(function(k){ var d = st.drafts[k], s = st.saved[k]; if(d.sent && s && s.id !== d.base) delete st.drafts[k]; });
      saveDrafts(); renderLog();
      if(st.box){ var nb = L.findBox(st.boxes, st.box.trackKey); if(nb && (nb.items || []).length && !st.sending && !st.edit){ st.box = nb; renderItems(); } }
      status(r.apiVer !== API_VER ? (r.apiVer < API_VER ? '⚠️ สแกนได้ แต่ยังนับของไม่ได้ ต้อง Deploy Apps Script เวอร์ชันใหม่ที่คอม' : '⚠️ มีแอปเวอร์ชันใหม่ ปิดแล้วเปิดแอปใหม่') : '✅ โหลดแล้ว ' + st.boxes.length + ' กล่อง (' + ((Date.now() - t) / 1000).toFixed(1) + ' วิ)' + (r.imgErr ? ' • รูปโหลดไม่ได้' : ''), r.apiVer !== API_VER || r.imgErr ? 'warn' : 'ok');
      setTimeout(flush, 0);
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
    $('result').insertAdjacentHTML('beforeend', openBtn(box) + '<button class="notThis" data-no="' + esc(code) + '">เลขไม่ตรงกับป้าย? สแกนต่อ</button>');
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
    setTimeout(function(){ if(run !== st.run) return; stopCam(); found(box, prev); }, prev ? 1000 : 600);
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
  function logText(x){
    var b = x.ok ? L.findBox(st.boxes, x.code) : null, s = b ? boxState(b) : '', pg;
    if(s === 'sent') return '📦 เก็บแล้ว';
    if(s === 'pending') return '⏳ ยังไม่ได้ส่ง';
    if(s === 'part'){ pg = L.progress(b.items || [], st.drafts[tk(b)].rows); return 'นับ ' + pg.done + '/' + pg.total; }
    return String(x.how).replace(/ [\d.]+ วิ$/, '');
  }
  function renderLog(){
    var wait = pendings().length;
    $('pend').innerHTML = wait ? '<div class="card dup row2"><b>⏳ ยังไม่ได้ส่ง ' + wait + ' กล่อง</b><button data-flush="1"' + (st.sending ? ' disabled' : '') + '>' + (st.sending ? 'กำลังส่ง…' : 'ส่งใหม่') + '</button></div>' : '';
    var hit = st.log.filter(function(x){ return x.ok; }).length, miss = st.log.length - hit;
    $('log').innerHTML = (st.undo ? '<div class="undo"><span>ลบแล้ว ' + st.undo.length + ' เลข</span><button data-undo="1">เลิกทำ</button></div>' : '')
      + (st.log.length ? '<div class="logHead"><b>วันนี้เจอ ' + hit + ' กล่อง' + (miss ? ' • ไม่อยู่ในรายการ ' + miss : '') + '</b><button data-clear="1">' + (st.clearAsk ? 'ยืนยันล้าง?' : 'ล้างทั้งหมด') + '</button></div>' : '')
      + st.log.map(function(x){ return '<div class="logRow"><span>' + (x.ok ? '✅ ' : '❌ ') + (x.ok ? '<button class="lk" data-open="' + esc(x.code) + '">' + tail4(x.code) + '</button>' : tail4(x.code)) + ' <span class="muted">' + esc(logText(x)) + '</span></span><button data-del="' + esc(x.code) + '" aria-label="ลบ ' + esc(x.code) + '">✕</button></div>'; }).join('');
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
    beep(prev ? 'dup' : 'hit'); found(box, prev);
  }
  function openBtn(box){ var s = boxState(box); return (box.items || []).length ? '<button class="big pri" data-open="' + esc(box.trackKey) + '">' + (s === 'sent' ? 'ดู / แก้ยอดที่เก็บไว้' : (s ? 'นับต่อ' : 'เปิดรายการ')) + '</button>' : ''; }
  // เก็บยอดแล้ว = บอกก่อน ไม่เปิดให้นับซ้ำทันที ; ยังไม่เก็บ = เปิดรายการเลย
  function found(box, prev){
    if(!box.items){ result(box.trackCn, box, prev); return; }
    if(boxState(box) === 'sent'){
      result(box.trackCn, box, null);
      $('result').insertAdjacentHTML('afterbegin', '<div class="card dup"><b>⚠️ กล่องนี้เก็บยอดแล้ว</b></div>');
      $('result').insertAdjacentHTML('beforeend', openBtn(box));
      return;
    }
    openItems(box, prev ? '⚠️ กล่องนี้สแกนแล้ว นับต่อได้เลย' : '');
  }

  // ===== รายการของในกล่อง: ดูของเทียบรูปแล้วเช็กเอง =====
  function readDrafts(){
    try {
      var d = JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') || {};
      Object.keys(d).forEach(function(k){ if(!d[k] || !d[k].rows || Date.now() - d[k].at > 2592000000) delete d[k]; });
      return d;
    } catch(e){ return {}; }
  }
  function newId(){ return Date.now().toString(36) + Math.random().toString(36).slice(2, 12); }
  function readDev(){
    var v = ''; try { v = localStorage.getItem(DEV_KEY) || ''; } catch(e){}
    if(!/^[0-9a-z]{6,40}$/.test(v)){ v = newId(); try { localStorage.setItem(DEV_KEY, v); } catch(e){} }
    return v;
  }
  function saveDrafts(){
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(st.drafts)); }
    catch(e){ status('⚠️ เครื่องนี้จำยอดไว้ไม่ได้ อย่าปิดแอปก่อนกดเก็บกล่อง', 'warn'); }
  }
  function tk(box){ return L.normCode(box.trackKey); }
  // sent เก็บแล้ว, pending รอส่ง, part นับค้าง, '' ยังไม่นับ
  function boxState(box){
    var d = st.drafts[tk(box)];
    if(d && d.pending) return 'pending';
    if(d && d.sent) return 'sent';
    if(d && Object.keys(d.rows).length) return 'part';
    return st.saved[tk(box)] ? 'sent' : '';
  }
  function draftOf(box){
    var k = tk(box), d = st.drafts[k], s = st.saved[k];
    if(!d){
      d = st.drafts[k] = { rows: {}, note: '', id: '', base: '', at: Date.now() };
      if(s) takeSaved(box, d, s);
    }
    return d;
  }
  function takeSaved(box, d, s){
    d.rows = L.fromSaveRows(box.items || [], s.rows, Boolean(box.multi)); d.note = s.note || '';
    d.id = d.base = s.id; d.sent = true; d.pending = false; d.at = Date.now();
  }
  function touch(){
    var d = draftOf(st.box); d.at = Date.now(); d.id = ''; d.sent = false; d.pending = false;
    st.sum = false; st.clash = null; saveDrafts();
  }
  function openItems(box, note){
    if(!(box.items || []).length){ result(box.trackCn, box, null); status('⚠️ ไม่มีรายการสินค้าของกล่องนี้ให้เช็ก กรุณานับที่คอม', 'warn'); return; }
    st.box = box; st.edit = null; st.open = ''; st.sum = false; st.clash = null; st.back = null;
    $('result').innerHTML = ''; $('note').value = draftOf(box).note;
    history.pushState({ v: 'items' }, '');
    status(note || '', 'warn'); show(); renderItems(); window.scrollTo(0, 0);
  }
  function leaveItems(pop){
    var box = st.box; if(!box) return;
    if(st.view) closeView();
    var d = st.drafts[tk(box)];
    if(d && !d.sent && !d.pending && !Object.keys(d.rows).length && !d.note) delete st.drafts[tk(box)];
    saveDrafts(); st.box = null; clearTimeout(st.backTm);
    status(''); show(); renderLog(); window.scrollTo(0, 0);
    if(!pop){ st.skipPop++; history.back(); }
  }
  function unit(it){ return it.p > 1 ? 'ชุด' : 'ชิ้น'; }
  function title(it){ return it.spec && !/^\d{9,}$/.test(it.spec) ? it.spec : (it.name || it.sku || '-'); }
  // ชื่อสั้นในแถบล่างและสรุป: เลข YHL นำหน้าเสมอ
  function label(it){ return (L.yhlNo(it.sku) || it.sku || 'ไม่มี SKU') + ' ' + cnText(it); }
  // เลขร้านจีนนำหน้า ขึ้นครั้งเดียว
  function cnText(it){ var c = L.cnCode(it.spec); return c ? (c + ' ' + L.cnName(it.spec)).trim() : title(it); }
  function sameYhl(it){ var n = L.yhlNo(it.sku); return n ? st.box.items.filter(function(x){ return L.yhlNo(x.sku) === n; }).length : 0; }
  function rowText(it, r){
    var c = L.toCount(r, it.q), u = unit(it);
    if(st.box.multi) return 'กล่องนี้ ' + c.g + (c.i ? (c.d === 2 ? ' • 🎁 ใช้เอง ' : ' • เสีย ') + c.i : '');
    return 'รับ ' + c.g + '/' + it.q + ' ' + u + (r.t === 'short' ? ' • ขาด ' + r.n : (r.t === 'dmg' ? ' • เสีย ' + r.n : (r.t === 'self' ? ' • 🎁 ใช้เอง ' + r.n : (r.t === 'over' ? ' • เกิน ' + r.n : ''))));
  }
  function miniQtyHtml(it, r){
    var c = L.toCount(r, it.q), u = it.p > 1 ? ' ชุด' : '';
    if(st.box.multi) return '<span>กล่องนี้ ' + c.g + u + '</span>' + (c.i ? (c.d === 2 ? '<span class="mq-sub self">🎁 ใช้เอง ' : '<span class="mq-sub dmg">เสีย ') + c.i + '</span>' : '');
    var main = 'รับ ' + c.g + '/' + it.q + u, sub = '';
    if(r.t === 'short') sub = '<span class="mq-sub short">ขาด ' + r.n + '</span>';
    else if(r.t === 'dmg') sub = '<span class="mq-sub dmg">เสีย ' + r.n + '</span>';
    else if(r.t === 'self') sub = '<span class="mq-sub self">🎁 ใช้เอง ' + r.n + '</span>';
    else if(r.t === 'over') sub = '<span class="mq-sub over">เกิน ' + r.n + '</span>';
    return '<span>' + main + '</span>' + sub;
  }
  function imgHtml(it, big){
    var full = L.imgFull(it.u), bad = st.imgBad, list = (big ? [full, it.u] : [it.u, full]).filter(function(u){ return u && !bad[u]; });
    return list.length ? '<img src="' + esc(list[0]) + '" alt="" data-h="' + it.h + '" data-big="' + (big ? 1 : '') + '" referrerpolicy="no-referrer"' + (big ? '' : ' loading="lazy"') + '>' : '<span>' + (it.u ? 'รูปไม่ขึ้น' : 'ไม่มีรูป') + '</span>';
  }
  function imgWarn(it){
    if(!it.u) return '';
    var f = L.imgFull(it.u);
    if(!it.m) return '⚠️ รูปอาจไม่ตรงลาย' + (it.s ? ' (รูปของ: ' + it.s + ')' : '');
    return st.box.items.some(function(x){ return x.h !== it.h && x.u && L.imgFull(x.u) === f; }) ? '⚠️ รูปซ้ำกับรายการอื่น ดูชื่อลายด้วย' : '';
  }
  function ordText(it){ return (st.box.multi ? 'ทั้งบิลสั่ง ' : 'สั่ง ') + '<b>' + it.q + '</b> ' + unit(it) + (it.p > 1 ? ' <span class="pack">ชุดละ ' + it.p + ' ชิ้น</span>' : ''); }
  function info(it, big){
    var w = imgWarn(it), t = title(it);
    var no = L.yhlNo(it.sku), cc = L.cnCode(it.spec);
    return (no ? '<div class="yno">' + no + '</div><div class="sku">' + esc(it.sku) + '</div>' : '<div class="yno none">' + esc(it.sku || 'ไม่มี SKU') + '</div>')
      + '<div class="spec">' + (cc ? '<b class="cno" title="เลข SKU ร้านจีน">' + esc(cc) + '</b> ' + esc(L.cnName(it.spec)) : esc(t)) + '</div>'
      + (L.isCnMismatch(it.sku, it.spec) ? '<div class="iwarn"><b>⚠️ เลขร้านจีนไม่ตรงกับ SKU</b> ดูของก่อนเขียนเลข</div>' : '') + (sameYhl(it) > 1 ? '<div class="iwarn"><b>⚠️ ' + no + ' มี ' + sameYhl(it) + ' รายการในกล่องนี้</b> นับแยกกัน</div>' : '') + (it.name && it.name !== t ? '<div class="muted">' + esc(it.name) + '</div>' : '')
      + (big ? '' : '<div class="ord">' + ordText(it) + '</div>')
      + (it.n ? '<span class="pill warn">ต้องสร้าง SKU ที่คอม</span>' : '') + (it.c ? '<span class="pill cust">ของลูกค้า</span>' : '') + (w ? '<div class="iwarn">' + esc(w) + '</div>' : '');
  }
  function stepper(k, label, v){ return '<div class="step"><span>' + label + '</span><button data-step="' + k + ',-1" aria-label="ลด">−</button><input type="number" inputmode="numeric" min="0" data-num="' + k + '" value="' + v + '" aria-label="' + label + '"><button data-step="' + k + ',1" aria-label="เพิ่ม">+</button></div>'; }
  function editText(it){ var c = L.toCount(L.clampRow(st.edit.row, it.q), it.q); return st.box.multi ? 'เจอในกล่องนี้ ' + (c.g + c.i) + ' ' + unit(it) : 'รับของดี ' + c.g + ' จาก ' + it.q + ' ' + unit(it); }
  function oddName(t){ return { short: 'ขาด', dmg: 'เสีย', self: 'ใช้เอง', over: 'เกิน' }[t]; }
  function editSteps(it, e){
    return (st.box.multi ? stepper('n', 'ของดี', e.row.n) + stepper('d', 'เสีย', e.row.d) + stepper('s', '🎁 ใช้เอง', e.row.s || 0) : stepper('n', oddName(e.row.t), e.row.n)) + '<div class="muted editTxt">' + editText(it) + '</div>';
  }
  function actions(it){
    var multi = Boolean(st.box.multi), e = st.edit && st.edit.h === it.h ? st.edit : null, r = L.rowOf(draftOf(st.box).rows, it);
    if(e) return editSteps(it, e)
      + '<div class="acts two"><button data-act="cancel">ยกเลิก</button><button class="pri" data-act="save">ตกลง</button></div>';
    return (multi
      ? '<div class="acts m"><button class="okb" data-act="ok">✓ มาครบ ' + it.q + '</button><button data-act="found">ใส่จำนวน</button><button data-act="none">ไม่มี</button></div>'
      : '<div class="acts"><button class="okb" data-act="ok">✓ ครบ</button><button data-act="short">ขาด</button><button data-act="dmg">เสีย</button><button data-act="self">ใช้เอง</button><button data-act="over">เกิน</button></div>')
      + (r ? '<button class="unchk" data-act="clear">ยกเลิกเช็ก (ตอนนี้ ' + esc(rowText(it, r)) + ')</button>' : '');
  }
  function itemCard(it){ return '<div class="item" data-h="' + it.h + '"><div class="top"><button class="pic" data-view="' + it.h + '" aria-label="ดูรูปใหญ่">' + imgHtml(it) + '</button><div class="inf">' + info(it) + '</div></div>' + actions(it) + '</div>'; }
  function miniRow(it, r){ return '<button class="mini' + (r.t === 'ok' ? '' : (r.t === 'self' ? ' self' : ' odd')) + '" data-mini="' + it.h + '"><span class="mpic">' + imgHtml(it) + '</span><span class="mtx"><b>' + (r.t === 'ok' ? '✅ ' : (r.t === 'self' ? '🎁 ' : '⚠️ ')) + esc(L.yhlNo(it.sku) || it.sku || 'ไม่มี SKU') + '</b><span class="muted">' + esc(cnText(it)) + '</span></span><span class="mq">' + miniQtyHtml(it, r) + '</span></button>'; }
  function renderItems(){
    var box = st.box; if(!box) return;
    var d = draftOf(box), items = box.items, pg = L.progress(items, d.rows), size = {}, told = {}, left = '', doneOdd = '', doneOk = '';
    var cs = { short: 0, dmg: 0, self: 0, over: 0 };
    items.forEach(function(it){ if(it.g) size[it.g] = (size[it.g] || 0) + 1; });
    items.forEach(function(it){
      var r = L.rowOf(d.rows, it);
      if(r){
        var html = st.open === it.h ? itemCard(it) : miniRow(it, r);
        if(r.t !== 'ok'){
          doneOdd += html;
          if(box.multi){ var mc = L.toCount(r, it.q); if(mc.i > 0) cs[mc.d === 2 ? 'self' : 'dmg']++; }
          else if(cs.hasOwnProperty(r.t)) cs[r.t]++;
        } else {
          doneOk += html;
        }
        return;
      }
      if(it.g && size[it.g] > 1 && !told[it.g]){ told[it.g] = true; left += '<div class="grp">⚠️ สินค้านี้มี ' + size[it.g] + ' ลายคล้ายกัน ดูลายให้ตรงก่อนกด</div>'; }
      left += itemCard(it);
    });
    var done = doneOdd + doneOk;
    var pills = '';
    if(cs.short) pills += '<span class="mq-sub short">ขาด ' + cs.short + '</span>';
    if(cs.dmg) pills += '<span class="mq-sub dmg">เสีย ' + cs.dmg + '</span>';
    if(cs.self) pills += '<span class="mq-sub self">🎁 ใช้เอง ' + cs.self + '</span>';
    if(cs.over) pills += '<span class="mq-sub over">เกิน ' + cs.over + '</span>';
    $('boxHead').innerHTML = '<div class="code">' + tail4(box.trackCn) + '</div><div class="muted">' + esc((box.bills || []).join(', ')) + ' • ' + (box.isTvs ? 'TVS' : 'ลูกค้า') + '</div>'
      + (box.multi ? '<div class="grp">📦 บิลนี้แบ่งมา ' + Number(box.multi) + ' กล่อง ใส่เฉพาะของที่เจอในกล่องนี้</div>' : '');
    $('prog').textContent = 'เช็กแล้ว ' + pg.done + '/' + pg.total;
    $('items').innerHTML = left + (done ? '<div class="doneHead"><span>เช็กแล้ว ' + pg.done + ' รายการ' + (pills ? '' : ' (แตะเพื่อแก้)') + '</span>' + pills + '</div>' + done : '');
    renderBar();
  }
  function renderBar(){
    var box = st.box, d = draftOf(box), pg = L.progress(box.items, d.rows), h = '';
    if(st.clash) h = '<div class="sum"><b>กล่องนี้มีเครื่องอื่นเก็บยอดไว้แล้ว เมื่อ ' + hm(st.clash.at) + '</b><div class="acts two"><button data-bar="theirs">ใช้ยอดเครื่องนั้น</button><button data-bar="mine">ใช้ยอดของฉันแทน</button></div></div>';
    else if(st.sum) h = '<div class="sum"><b>ตรวจอีกครั้งก่อนเก็บ</b>' + pg.odd.map(function(it){ var row = L.rowOf(d.rows, it); return '<div>' + (row && row.t === 'self' ? '🎁 ' : '⚠️ ') + esc(label(it)) + ' — ' + esc(rowText(it, row)) + '</div>'; }).join('') + (d.note ? '<div>📝 ' + esc(d.note) + '</div>' : '') + '</div>';
    if(st.back && !st.sum && !st.clash) h += '<div class="undo"><span>' + esc(st.back.text) + '</span><button data-bar="undo">ย้อนกลับ</button></div>';
    if(!st.clash) h += '<div class="acts ' + (st.sum ? 'two' : 'one') + '">' + (st.sum ? '<button data-bar="edit">กลับไปแก้</button>' : '')
      + '<button class="pri keep" data-bar="keep"' + (pg.left || d.sent || st.sending ? ' disabled' : '') + '>' + (st.sending ? 'กำลังเก็บ…' : (pg.left ? 'เหลืออีก ' + pg.left + ' รายการ' : (d.sent ? '✅ เก็บแล้ว' : (d.pending ? '📤 ส่งใหม่' : (st.sum ? 'ยืนยัน เก็บกล่องนี้' : '📦 เก็บกล่องนี้'))))) + '</button></div>';
    $('bar').innerHTML = h;
  }
  function hm(at){ var d = new Date(at); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' น.'; }
  function item(h){ return st.box && st.box.items.filter(function(x){ return x.h === h; })[0]; }
  function setRow(it, row, text){
    var d = draftOf(st.box), prev = d.rows[it.h];
    if(row) d.rows[it.h] = L.clampRow(row, it.q); else delete d.rows[it.h];
    st.back = { h: it.h, prev: prev, text: text + ' ' + label(it) };
    clearTimeout(st.backTm); st.backTm = setTimeout(function(){ st.back = null; if(st.box) renderBar(); var u = $('viewer').querySelector('.undo'); if(u) u.remove(); }, 6000);
    st.edit = null; st.open = ''; touch(); renderItems();
  }
  function act(it, a){
    if(a === 'ok') setRow(it, { t: 'ok' }, '✓ ครบ');
    else if(a === 'none') setRow(it, { t: 'found', n: 0, d: 0 }, 'ไม่มีในกล่องนี้');
    else if(a === 'clear') setRow(it, null, 'ยกเลิกเช็ก');
    else if(a === 'cancel'){ st.edit = null; st.open = ''; renderItems(); }
    else if(a === 'save'){ var r = L.clampRow(st.edit.row, it.q), full = L.toCount(r, it.q); if(st.box.multi && full.g === it.q && !full.i) r = { t: 'ok' }; setRow(it, r, r.t === 'ok' ? '✓ ครบ' : (oddName(r.t) ? oddName(r.t) + ' ' + r.n : 'กล่องนี้ ' + r.n + (r.s ? ' ใช้เอง ' + r.s : (r.d ? ' เสีย ' + r.d : '')))); }
    else {
      var old = L.rowOf(draftOf(st.box).rows, it);
      st.edit = { h: it.h, row: old && old.t === a ? { t: a, n: old.n, d: old.d, s: old.s } : { t: a, n: 1, d: 0 } };
      renderItems();
    }
  }
  // นับไว้ตอนบิลมีกล่องเดียว แล้วกลายเป็นหลายกล่อง: เปิดแก้ต้องได้ของดี/เสีย/ใช้เองเท่าเดิม
  function multiRow_(r, it){ if(!st.box.multi || r.t === 'found') return null; var c = L.toCount(r, it.q); return L.fromCount(c.g, c.i, c.d, -1, true); }
  // บิลหลายกล่องใส่ได้ทีละอย่าง: เสีย หรือ ใช้เอง ใส่ช่องหนึ่งแล้วอีกช่องกลับเป็น 0
  function editNum(k, v, it){ var was = st.edit.row; was[k] = v; if(st.box.multi && Number(v) > 0){ if(k === 'd') was.s = 0; if(k === 's') was.d = 0; } st.edit.row = Object.assign(L.clampRow(st.edit.row, it.q)); document.querySelectorAll('.editTxt').forEach(function(x){ x.textContent = editText(it); });
    document.querySelectorAll('[data-num]').forEach(function(x){ if(x.dataset.num !== k) x.value = st.edit.row[x.dataset.num] || 0; }); }
  function undoRow(){ var d = draftOf(st.box), b = st.back; if(b.prev) d.rows[b.h] = b.prev; else delete d.rows[b.h]; st.back = null; st.edit = null; st.open = ''; touch(); renderItems(); return b.h; }

  // ===== รูปเต็มจอ =====
  function openView(h){
    if(st.edit){ st.edit = null; renderItems(); }
    var rows = draftOf(st.box).rows, un = st.box.items.filter(function(x){ return !L.rowOf(rows, x); }), dn = st.box.items.filter(function(x){ return L.rowOf(rows, x); });
    st.view = { keys: un.concat(dn).map(function(x){ return x.h; }), i: 0 }; st.view.i = st.view.keys.indexOf(h);
    history.pushState({ v: 'view' }, ''); renderView();
  }
  function closeView(pop){ if(!st.view) return; st.view = null; st.edit = null; $('viewer').className = 'hide'; $('viewer').innerHTML = ''; if(!pop){ st.skipPop++; history.back(); } }
  function moveView(n){ var v = st.view, i = v.i + n; if(!st.edit && i >= 0 && i < v.keys.length){ v.i = i; v.at = Date.now(); v.auto = false; renderView(); } }
  function renderView(){
    var v = st.view, it = item(v.keys[v.i]); if(!it){ closeView(); return; }
    var r = L.rowOf(draftOf(st.box).rows, it), odd = r && r.t !== 'ok', multi = Boolean(st.box.multi), e = st.edit;
    $('viewer').className = '';
    $('viewer').innerHTML = '<div class="vtop"><b>' + (v.i + 1) + '/' + v.keys.length + '</b>' + (r && !odd ? '<span class="pill">✅ ' + esc(rowText(it, r)) + '</span>' : '<span></span>') + '<button data-v="close">✕ ปิด</button></div>'
      + '<div class="vimg">' + imgHtml(it, true) + (st.back && !e ? '<div class="undo"><span>' + esc(st.back.text) + '</span><button data-v="undo">ย้อนกลับ</button></div>' : '') + '</div><div class="vinf">' + info(it, true) + '</div>'
      + '<div class="ord vord"><span class="ord-tag' + (it.q > 1 ? ' gt1' : '') + '">' + ordText(it) + '</span>' + (e ? '' : '<button class="odd' + (odd ? (r.t === 'self' ? ' self' : ' has') : '') + '" data-v="odd">' + (odd ? (r.t === 'self' ? '🎁 ' : '⚠️ ') + esc(multi ? rowText(it, r) : oddName(r.t) + ' ' + r.n) + ' • แก้' : (multi ? 'มาไม่ครบ?' : 'ไม่ครบ?')) + '</button>') + '</div>'
      + (e ? viewEdit(it, e, odd) : '<div class="acts v"><button data-v="prev" aria-label="ก่อนหน้า"' + (v.i ? '' : ' disabled') + '>◀</button>'
        + (odd ? '<button class="pri" data-v="skip">ถัดไป ▶</button>' : '<button class="okb" data-v="ok">✓ ' + (multi ? 'มาครบ ' + it.q : 'ครบ') + '</button>')
        + '<button data-v="next" aria-label="ถัดไป"' + (v.i < v.keys.length - 1 ? '' : ' disabled') + '>▶</button></div>');
  }
  // แถวล่างตอนใส่จำนวน: ซ่อน ◀ ▶ จนกว่าจะบันทึกหรือยกเลิก ; แถวที่บันทึกไม่ครบไว้แล้วมีปุ่มแก้เป็นครบ
  function viewEdit(it, e, odd){
    var kinds = st.box.multi ? '<button data-v="none">ไม่มีในกล่องนี้</button>' : ['short', 'dmg', 'self', 'over'].map(function(k){ return '<button data-v="' + k + '"' + (e.row.t === k ? ' class="' + (k === 'self' ? 'sel-self' : 'sel') + '" aria-pressed="true"' : '') + '>' + oddName(k) + '</button>'; }).join('');
    return '<div class="acts kinds">' + kinds + (odd ? '<button class="full" data-v="ok">✓ ครบ</button>' : '') + '</div>' + editSteps(it, e)
      + '<div class="acts save"><button data-v="cancel">ยกเลิก</button><button class="pri" data-v="save">บันทึก แล้วไปต่อ ▶</button></div>';
  }
  // ไปรายการถัดไปที่ยังไม่เช็ก ; ครบหมดแล้ว = กลับหน้ารายการ
  function viewNext(){
    var v = st.view, rows = draftOf(st.box).rows, next = -1;
    for(var n = 1; n < v.keys.length; n++){ var j = (v.i + n) % v.keys.length; if(!L.rowOf(rows, item(v.keys[j]))){ next = j; break; } }
    st.tapAt = Date.now();
    if(next < 0) closeView(); else { v.i = next; v.at = st.tapAt; v.auto = true; renderView(); }
  }
  // กันนิ้วกดเบิ้ลไปโดนรายการถัดไปหรือปุ่มเก็บกล่อง
  function tapGuard(){ return Date.now() - (st.tapAt || 0) < 400; }
  function viewAct(a){
    var v = st.view, it = item(v.keys[v.i]);
    if(a === 'close'){ closeView(); return; }
    if(a === 'undo'){ if(!st.back) return; var k = v.keys.indexOf(undoRow()); if(k >= 0) v.i = k; v.at = Date.now(); v.auto = true; renderView(); return; }
    if(Date.now() - (v.at || 0) < 400 && (v.auto || (a !== 'prev' && a !== 'next'))) return;
    if(a === 'prev' || a === 'next') moveView(a === 'next' ? 1 : -1);
    else if(a === 'skip') viewNext();
    else if(a === 'ok' || a === 'none' || a === 'save'){ act(it, a); viewNext(); }
    else if(a === 'cancel'){ st.edit = null; renderView(); }
    else if(a === 'odd'){ var r = L.rowOf(draftOf(st.box).rows, it); st.edit = { h: it.h, row: r && r.t !== 'ok' ? multiRow_(r, it) || { t: r.t, n: r.n, d: r.d, s: r.s } : { t: st.box.multi ? 'found' : 'short', n: 1, d: 0 } }; renderView(); }
    else if(oddName(a) && st.edit){ st.edit.row = L.clampRow({ t: a, n: st.edit.row.n, d: 0 }, it.q); renderView(); }
  }

  // ===== เก็บกล่อง =====
  // ส่งซ้ำด้วยเลขเดิมได้ เซิร์ฟเวอร์ไม่บันทึกซ้ำ
  function send(box, d){
    d.id = d.id || newId(); d.pending = true; saveDrafts();
    var id = d.id, k = tk(box);
    return call('count_m_save', { track: k, id: id, base: d.base || '', dev: st.dev, note: d.note, rows: L.toSaveRows(box.items, d.rows) }).then(function(r){
      st.saved[k] = r.saved;
      if(d.id === id){ d.base = id; d.sent = true; d.pending = false; saveDrafts(); }
      return r.saved;
    }).catch(function(e){
      // ถูกปฏิเสธจริงจึงเลิกค้างส่ง ถ้าเน็ตหลุดยังค้างไว้
      if(e.code === 'CONFLICT'){ d.pending = false; st.saved[k] = e.data.saved; saveDrafts(); }
      else if(e.code === 'BAD_DATA' || e.code === 'TOO_BIG'){ d.pending = false; d.id = ''; saveDrafts(); }
      throw e;
    });
  }
  function keep(){
    var box = st.box, d = draftOf(box), pg = L.progress(box.items, d.rows), t = Date.now();
    if(pg.left || st.sending) return;
    if((pg.odd.length || d.note) && !st.sum && !d.pending){ st.sum = true; renderBar(); return; }
    st.sending = true; renderBar(); lockItems(true);
    var tick = setInterval(function(){ status('กำลังเก็บยอด… ' + Math.round((Date.now() - t) / 1000) + ' วิ'); }, 1000);
    status('กำลังเก็บยอด…');
    send(box, d).then(function(){
      st.sending = false; clearInterval(tick); lockItems(false); beep('hit');
      if(st.box === box) leaveItems();
      if(!st.mode && !st.box) $('result').innerHTML = '<div class="card hit"><b>📦 เก็บแล้ว</b>' + boxInfo(box) + '<div class="muted">ยอดจะขึ้นที่หน้านับในคอมเอง</div></div>';
      renderLog();
    }, function(e){
      st.sending = false; clearInterval(tick); lockItems(false); beep('miss');
      if(e.code === 'CONFLICT' && st.box === box){ st.clash = e.data.saved; status(''); }
      else status('❌ ' + e.message + (d.pending ? ' • ยอดยังอยู่ในเครื่องนี้' : ''), 'err');
      if(st.box) renderBar(); renderLog();
    });
  }
  function lockItems(on){ $('items').classList.toggle('lock', on); $('note').disabled = on; }
  function pendings(){ return st.boxes.filter(function(b){ return (st.drafts[tk(b)] || {}).pending; }); }
  function flush(){
    if(st.sending) return;
    var list = pendings(); if(!list.length) return;
    st.sending = true; renderLog();
    var fail = '', step = function(){
      var b = list.shift();
      if(!b){ st.sending = false; if(fail) status('⚠️ ' + fail, 'warn'); else status('✅ ส่งยอดที่ค้างครบแล้ว', 'ok'); renderLog(); if(st.box) renderItems(); return; }
      var d = draftOf(b);
      if(L.progress(b.items || [], d.rows).left){ d.pending = false; saveDrafts(); fail = 'บิลของ ' + b.trackCn + ' เปลี่ยนไป เปิดกล่องแล้วเช็กแถวที่เหลือ'; step(); return; }
      send(b, d).then(step, function(e){ fail = b.trackCn + ': ' + e.message; step(); });
    };
    step();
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
      if(!st.pair || st.typing || st.mode || st.box || document.hidden) return;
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
    if(b.dataset.open){ var ob = L.findBox(st.boxes, b.dataset.open); if(ob) openItems(ob); return; }
    if(b.dataset.yes) openBox(b.dataset.yes, 'ยืนยันเอง');
    if(b.dataset.no){ st.rejected[b.dataset.no] = true; $('result').innerHTML = ''; startCam('scan'); }
  };
  $('log').onclick = function(ev){
    var b = ev.target.closest('button'); if(!b) return;
    if(b.dataset.open){ var ob = L.findBox(st.boxes, b.dataset.open); if(ob && ob.items) openItems(ob); else status('⚠️ กล่องนี้ไม่อยู่ในรายการล่าสุดแล้ว', 'warn'); return; }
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
    try { localStorage.removeItem(KEY); localStorage.removeItem(LOG_KEY); localStorage.removeItem(DRAFT_KEY); } catch(e){}
    st.pair = null; st.boxes = []; st.loadedAt = 0; st.log = []; st.drafts = {}; st.saved = {}; st.undo = null; st.typing = false; st.unpairAsk = false;
    $('result').innerHTML = ''; $('tail').value = ''; $('tailList').innerHTML = ''; renderLog(); status(''); show();
  };
  $('tail').oninput = renderType;
  $('tailList').onclick = function(ev){
    var b = ev.target.closest('[data-pick]'); if(!b) return;
    closeType(); openBox(b.dataset.pick, 'พิมพ์เลข');
  };
  // ===== ปุ่มในหน้ารายการ =====
  $('btnBack').onclick = function(){ leaveItems(); };
  $('pend').onclick = function(ev){ if(ev.target.closest('[data-flush]')) flush(); };
  $('note').oninput = function(){ draftOf(st.box).note = $('note').value.slice(0, 200); touch(); renderBar(); };
  function stepBy(b, box, it){
    var p = b.dataset.step.split(','); editNum(p[0], (Number(st.edit.row[p[0]]) || 0) + Number(p[1]), it);
    box.querySelector('[data-num="' + p[0] + '"]').value = st.edit.row[p[0]] || 0;
  }
  $('items').onclick = function(ev){
    var b = ev.target.closest('button'); if(!b || st.sending || tapGuard()) return;
    if(b.dataset.mini){ st.open = b.dataset.mini; st.edit = null; renderItems(); return; }
    if(b.dataset.view){ openView(b.dataset.view); return; }
    var card = b.closest('[data-h].item'), it = card && item(card.dataset.h); if(!it) return;
    if(b.dataset.step){ stepBy(b, card, it); return; }
    if(b.dataset.act) act(it, b.dataset.act);
  };
  ['items', 'viewer'].forEach(function(id){
    $(id).addEventListener('input', function(ev){ var k = ev.target.dataset.num; if(k && st.edit) editNum(k, ev.target.value, item(st.edit.h)); });
    $(id).addEventListener('change', function(ev){ var k = ev.target.dataset.num; if(k && st.edit) ev.target.value = st.edit.row[k] || 0; });
  });
  $('bar').onclick = function(ev){
    var b = ev.target.closest('button'), a = b && b.dataset.bar; if(!a || st.sending || tapGuard()) return;
    var d = draftOf(st.box);
    if(a === 'keep') keep();
    else if(a === 'edit'){ st.sum = false; renderBar(); }
    else if(a === 'undo')undoRow();
    else if(a === 'theirs'){ takeSaved(st.box, d, st.clash); saveDrafts(); $('note').value = d.note; st.clash = null; st.sum = false; status('ใช้ยอดที่เครื่องอื่นเก็บไว้แล้ว', 'ok'); renderItems(); }
    else if(a === 'mine'){ d.base = st.clash.id; st.clash = null; st.sum = true; saveDrafts(); keep(); }
  };
  $('viewer').onclick = function(ev){
    var b = ev.target.closest('button'); if(!b || !st.view) return;
    if(b.dataset.step && st.edit) stepBy(b, $('viewer'), item(st.edit.h)); else if(b.dataset.v) viewAct(b.dataset.v);
  };
  var tx = 0, ty = 0;
  $('viewer').addEventListener('touchstart', function(ev){ tx = ev.touches.length === 1 ? ev.touches[0].clientX : NaN; ty = ev.touches[0].clientY; }, { passive: true });
  $('viewer').addEventListener('touchend', function(ev){ var t = ev.changedTouches[0], dx = t.clientX - tx; if(st.view && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(t.clientY - ty)) moveView(dx < 0 ? 1 : -1); }, { passive: true });
  // รูปโหลดไม่ขึ้น: ลองอีกขนาดก่อน แล้วค่อยขึ้นข้อความ
  document.addEventListener('error', function(ev){
    var im = ev.target; if(!im || im.tagName !== 'IMG' || !im.dataset.h || !st.box) return;
    st.imgBad[im.getAttribute('src')] = true;
    var it = item(im.dataset.h); if(it) im.outerHTML = imgHtml(it, im.dataset.big === '1');
  }, true);
  // ปุ่มย้อนกลับของเครื่อง: ปิดรูป แล้วปิดรายการ ไม่ออกจากแอป
  window.addEventListener('popstate', function(){ if(st.skipPop){ st.skipPop--; return; } if(st.view) closeView(true); else if(st.box) leaveItems(true); });
  // พับแอประหว่างสแกน iPhone จะหยุดกล้อง ปิดให้เรียบร้อยแล้วให้กดเปิดใหม่
  document.addEventListener('visibilitychange', function(){ if(document.hidden && st.mode) stopCam(); else show(); });
  setInterval(function(){ if(!document.hidden) show(); }, 30000);
  $('ver').textContent = 'เวอร์ชัน ' + VER;
  renderLog(); show(); load();
})();
