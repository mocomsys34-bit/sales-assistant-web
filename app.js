// 영업 비서 웹페이지 — 구글 로그인 + 「보는 사람의 시트 권한」으로 시트를 읽고 쓴다. Apps Script · 팀 키 · 서버 없음.
//   · 채팅: 질문을 「질문」 탭에 한 줄로 적고, 폴링 에이전트(이 PC 의 Claude Code)가 그 줄 오른쪽에 단 답을 몇 초마다 읽어 보여 준다.
//   · 회의 녹음: 드라이브 「영업 회의록」 폴더(설정 탭에 적힌 폴더)에 올리고, 「질문」 탭에 첨부 링크와 함께 한 줄 — 에이전트가 받아쓰고 등록한다.
//   · 답 음성: 폴링 에이전트가 이 맥의 Qwen3-TTS 로 만든 음성을 드라이브 「영업 음성」 폴더에 올리고 「음성」 칸에 링크를 적는다 — 여기서 받아 튼다
//     (🔊 켜 두면 새 답이 오자마자 저절로). 브라우저 내장 음성은 쓰지 않는다(12-13 사용자 「품질이 너무 안 나옴」).
//   · 보드: 영업 단계 칸반 — 열은 시트 「단계」 탭(회사마다 다른 단계표), 카드는 「영업기회」 한 줄. 카드의 「▸ 다음 단계」는 시트를 직접 고치지 않고
//     「질문」 탭에 「[단계] …」 한 줄을 올린다 — 오케스트레이터(pipeline 스킬)가 그 단계의 문서를 만들고 단계 · 단계기록을 남긴다.
//   · 장부 보기: 영업기회 · 고객 · 이슈 · 활동 · 회의록 · 계약 · 유지보수 · 수금(계산서) · 일정 탭을 목록으로.
//   · 직접 입력: 일정 · 고객 · 계약 · 유지보수 · 수금 · 활동 · 이슈 · 지원은 「＋」 로 새 줄, 카드를 누르면 고치기(고르기 값은 「목록」 탭).
//     쓸 때마다 「변경기록」 탭에 「이름(화면)」 으로 한 줄. 지우기는 없음(시트에서 직접).
//   · 현황: 시트 「대시보드」 탭(수식)의 계산 결과를 그대로 — 이 페이지에서 따로 더하지 않는다.
// 설정: index.html 의 window.SALES_CONFIG = { clientId, domain } — 구글 OAuth 웹 클라이언트(이 페이지 주소가 「승인된 자바스크립트 원본」).
// 시트: 처음 한 번 주소를 붙여 넣거나 ?sheet=<주소 또는 ID> 링크로 연다(이 기기에 기억). 시트를 공유받지 못한 계정은 아무것도 못 본다.
(function () {
  'use strict'
  var CFG = Object.assign({ clientId: '', domain: '', title: '영업 비서' }, window.SALES_CONFIG || {})
  var SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly openid email profile'
  var SILENT = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA=='
  var API = 'https://sheets.googleapis.com/v4/spreadsheets/'
  var K = { auth: 'ss-auth', sheet: 'ss-sheet', speak: 'ss-speak', state: 'ss-oauth-state' }
  var VIEWS = [['chat', '채팅'], ['dash', '현황'], ['일정', '일정'], ['board', '보드'], ['고객', '고객'], ['유지보수', '유지보수'], ['수금', '계산서'], ['계약', '계약'], ['영업기회', '영업기회'], ['영업활동', '활동'], ['이슈', '이슈'], ['회의록', '회의록'], ['지원이력', 'CS 지원']]
  var $ = function (s, el) { return (el || document).querySelector(s) }
  var app = $('#app')
  var auth = load(K.auth)
  var view = 'chat', chatRows = [], seenVoice = {}, firstLoad = true, timer = null, busy = false
  var speakOn = localStorage.getItem(K.speak) !== '0' // (기본은 켬 — 이동 중에 듣는 앱)
  var player = new Audio(), unlocked = false, voiceUrl = {}, playingRow = null

  function load(k) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v && v.exp > Date.now() + 60000 ? v : null } catch (e) { return null } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  function nowKst() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') }
  function sheetId() { return localStorage.getItem(K.sheet) || CFG.sheetId || '' }
  function idFrom(s) { var m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(s || ''); return m ? m[1] : (/^[A-Za-z0-9_-]{20,}$/.test(String(s || '').trim()) ? String(s).trim() : '') }

  // ---------- 시트 고르기(?sheet= 링크 또는 붙여 넣기) ----------
  ;(function () {
    var p = new URLSearchParams(location.search).get('sheet')
    if (p && idFrom(p)) { localStorage.setItem(K.sheet, idFrom(p)); history.replaceState(null, '', location.pathname + location.hash) }
  })()

  // ---------- 로그인(Google Identity Services — 팝업, 아이폰 홈 화면 앱은 되돌아오기) ----------
  var IOS_APP = window.navigator.standalone === true
  var client = null
  function signIn() {
    if (IOS_APP || CFG.signIn === 'redirect') return redirectSignIn()
    if (!(window.google && google.accounts && google.accounts.oauth2)) return gate('구글 로그인을 불러오는 중이에요 — 잠시 뒤 다시 눌러 주세요.')
    if (!client) client = google.accounts.oauth2.initTokenClient({ client_id: CFG.clientId, scope: SCOPES, hd: CFG.domain || undefined,
      include_granted_scopes: true, callback: onToken, error_callback: function (e) { gate('로그인하지 못했어요 — ' + ((e && (e.message || e.type)) || '창이 닫혔어요')) } })
    client.requestAccessToken({ prompt: '', login_hint: (auth && auth.me && auth.me.email) || undefined })
  }
  function redirectSignIn() {
    var a = new Uint8Array(16); crypto.getRandomValues(a)
    var st = Array.prototype.map.call(a, function (b) { return ('0' + b.toString(16)).slice(-2) }).join('')
    sessionStorage.setItem(K.state, st)
    var q = { client_id: CFG.clientId, redirect_uri: location.origin + location.pathname, response_type: 'token', scope: SCOPES, include_granted_scopes: 'true', state: st, prompt: 'select_account' }
    if (CFG.domain) q.hd = CFG.domain
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams(q).toString())
  }
  function takeRedirect() {
    var h = location.hash || ''
    if (!/(?:^#|&)(?:access_token|error)=/.test(h)) return false
    var p = new URLSearchParams(h.slice(1)), want = sessionStorage.getItem(K.state)
    sessionStorage.removeItem(K.state)
    history.replaceState(null, '', location.pathname + location.search)
    if (!want || p.get('state') !== want) { gate('로그인 응답을 확인하지 못했어요 — 다시 로그인해 주세요.'); return true }
    onToken(p.get('error') ? { error: p.get('error') } : { access_token: p.get('access_token'), expires_in: p.get('expires_in'), scope: p.get('scope') })
    return true
  }
  function onToken(r) {
    if (!r || r.error || !r.access_token) return gate('로그인하지 못했어요 — ' + ((r && r.error) || '알 수 없는 오류'))
    var t = { access_token: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000, scope: String(r.scope || SCOPES) }
    fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + t.access_token } })
      .then(function (x) { return x.json() })
      .then(function (u) {
        if (CFG.domain && String(u.email || '').split('@')[1] !== CFG.domain) return gate(CFG.domain + ' 계정으로만 들어올 수 있어요.')
        t.me = { email: String(u.email || ''), name: String(u.name || u.email || '').trim() }
        auth = t
        localStorage.setItem(K.auth, JSON.stringify(t))
        start()
      }, function () { gate('사용자 정보를 읽지 못했어요 — 다시 로그인해 주세요.') })
  }
  function signOut() {
    try { if (auth) google.accounts.oauth2.revoke(auth.access_token, function () {}) } catch (e) {}
    localStorage.removeItem(K.auth); auth = null; gate()
  }

  // ---------- 시트 호출 ----------
  function api(path, opt) {
    if (!auth || auth.exp < Date.now() + 30000) { auth = null; gate('로그인 시간이 지났어요 — 다시 로그인해 주세요.'); return Promise.reject(new Error('auth')) }
    opt = opt || {}
    var h = { Authorization: 'Bearer ' + auth.access_token }
    if (opt.body) h['Content-Type'] = 'application/json'
    return fetch(API + sheetId() + path, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined })
      .then(function (r) {
        if (r.status === 401) { auth = null; localStorage.removeItem(K.auth); gate('로그인 시간이 지났어요 — 다시 로그인해 주세요.'); throw new Error('auth') }
        if (r.status === 403 || r.status === 404) {
          return r.json().catch(function () { return {} }).then(function (j) {
            var e = (j && j.error) || {}, why = String(e.status || '') + ' ' + String(e.message || '') + ' ' + JSON.stringify(e.details || '')
            if (/SCOPE_INSUFFICIENT|insufficient.*scope/i.test(why) || (auth.scope && auth.scope.indexOf('/auth/spreadsheets') < 0)) noAccess('scope')
            else noAccess(r.status === 404 ? 'missing' : '', e.message)
            throw new Error('access')
          })
        }
        if (!r.ok) throw new Error('시트가 답하지 않았어요(' + r.status + ')')
        return r.json()
      })
  }
  // 날짜 칸: 시트에는 날짜 값(일련번호, yyyy-mm-dd 표시)으로 쓰고, 서식이 빠져 숫자로 읽히면 'YYYY-MM-DD' 로 되돌린다
  var DATE_HEAD = /^(날짜|등록일|수정일|계약일|검수일|무상 종료일|다음 수금일|계약 종료일|시작일|종료일|청구 예정일|수금일|단계 변경일|최초 컨택일|완료일)$/
  var EPOCH = Date.UTC(1899, 11, 30)
  function fromSerial(h, v) { return DATE_HEAD.test(h) && typeof v === 'number' && v > 0 && v < 80000 ? new Date(EPOCH + Math.round(v) * 864e5).toISOString().slice(0, 10) : v }
  function toSerial(v) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v).trim()); if (!m) return v
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t)
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error('없는 날짜예요: ' + v)
    return Math.round((t - EPOCH) / 864e5)
  }
  function rng(tab, a1) { return encodeURIComponent("'" + tab + "'" + (a1 ? '!' + a1 : '')) }
  function readTab(tab) {
    return api('/values/' + rng(tab, 'A1:Z') + '?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING').then(function (j) {
      var v = j.values || [], head = (v[0] || []).map(function (x) { return String(x).trim() }), out = []
      for (var i = 1; i < v.length; i++) {
        var r = v[i] || []
        if (!r.some(function (c) { return String(c).trim() })) continue
        var o = { _row: i + 1 }
        head.forEach(function (h, j) { if (h) o[h] = r[j] == null ? '' : fromSerial(h, r[j]) })
        out.push(o)
      }
      return { head: head, rows: out }
    })
  }
  function readMany(tabs) {
    // 여러 탭을 한 번에(분당 읽기 한도를 아끼려고)
    var q = tabs.map(function (t) { return 'ranges=' + rng(t, 'A1:Z') }).join('&')
    return api('/values:batchGet?' + q + '&valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING').then(function (j) {
      var out = {}
      ;(j.valueRanges || []).forEach(function (vr, k) {
        var v = vr.values || [], head = (v[0] || []).map(function (x) { return String(x).trim() }), rows = []
        for (var i = 1; i < v.length; i++) {
          var r = v[i] || []
          if (!r.some(function (c) { return String(c).trim() })) continue
          var o = { _row: i + 1 }
          head.forEach(function (h, j) { if (h) o[h] = r[j] == null ? '' : fromSerial(h, r[j]) })
          rows.push(o)
        }
        out[tabs[k]] = { head: head, rows: rows }
      })
      return out
    })
  }
  function append(tab, row) {
    return api('/values/' + rng(tab, 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: [row] } })
  }

  // ---------- 화면 뼈대 ----------
  function gate(msg) {
    stopTimer()
    app.innerHTML = '<div class="gate"><div class="logo">💬</div><h1>' + esc(CFG.title) + '</h1>' +
      '<p>구글 계정으로 로그인하면 영업 관리 시트를 그대로 씁니다.<br>시트를 공유받은 사람만 들어올 수 있어요.</p>' +
      '<button class="primary" id="login">Google 계정으로 로그인</button>' + (msg ? '<p class="err">' + esc(msg) + '</p>' : '') + '</div>'
    $('#login').onclick = signIn
  }
  function askSheet(msg, relog) {
    stopTimer()
    app.innerHTML = '<div class="gate"><div class="logo">📗</div><h1>어느 시트를 쓸까요?</h1>' +
      '<p>영업 관리 구글 시트의 주소를 붙여 넣어 주세요. 이 기기에 기억합니다.</p>' +
      '<input id="sheetUrl" placeholder="https://docs.google.com/spreadsheets/d/…" autocomplete="off">' +
      '<button class="primary" id="useSheet">이 시트 쓰기</button>' + (msg ? '<p class="err">' + esc(msg) + '</p>' : '') +
      (relog ? '<p><button id="relog">다른 계정으로 다시 로그인</button></p>' : '') + '</div>'
    if (relog) $('#relog').onclick = function () { localStorage.removeItem(K.auth); auth = null; client = null; redirectSignIn() }
    $('#useSheet').onclick = function () {
      var id = idFrom($('#sheetUrl').value)
      if (!id) return askSheet('시트 주소가 아니에요 — docs.google.com/spreadsheets/d/… 로 시작하는 주소를 붙여 넣어 주세요.')
      localStorage.setItem(K.sheet, id); start()
    }
  }
  function noAccess(kind, detail) {
    var who = auth && auth.me ? auth.me.name + '(' + auth.me.email + ')' : '이 계정'
    if (kind === 'scope') {  // (구글 로그인 창에서 「시트 보기 · 수정」 체크를 끄면 — 공유와 상관없이 막힘)
      localStorage.removeItem(K.auth); auth = null
      return gate('로그인할 때 「Google Sheets 스프레드시트 보기, 수정…」 체크가 꺼져 있었어요. 다시 로그인하면서 모든 항목을 체크해 주세요.')
    }
    askSheet(who + ' 계정으로는 이 시트를 열 수 없어요' + (kind === 'missing' ? '(시트를 찾지 못함)' : '') +
      ' — 시트 주인에게 공유(편집자)를 부탁하거나 다른 시트 주소를 넣어 주세요.' + (detail ? ' [구글: ' + detail + ']' : ''), true)
  }
  // 메뉴 아이콘(선 그림 24px)
  var NAVI = {
    chat: 'M4 5h16v11H9l-5 4z', dash: 'M4 20V10M10 20V4M16 20v-7M22 20H2', '일정': 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5',
    board: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z', '고객': 'M4 21V8l8-5 8 5v13zM9 21v-6h6v6', '유지보수': 'M14.5 6.5a4 4 0 0 0-5.3 5.3L3 18l3 3 6.2-6.2a4 4 0 0 0 5.3-5.3l-2.6 2.6-2.4-.6-.6-2.4z',
    '수금': 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', '계약': 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5', '영업기회': 'M12 3a9 9 0 1 0 9 9M12 7a5 5 0 1 0 5 5M12 11a1 1 0 1 0 1 1M12 12l8-8',
    '영업활동': 'M3 12h4l3-8 4 16 3-8h4', '이슈': 'M12 3l10 18H2zM12 10v5M12 18v.5', '회의록': 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4', '지원이력': 'M4 13a8 8 0 0 1 16 0M4 13v4h3v-4zM20 13v4h-3v-4z'
  }
  function navIcon(k) { return '<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + (NAVI[k] || 'M4 4h16v16H4z') + '"/></svg>' }
  function shell() {
    app.innerHTML =
      '<header><div class="top"><span class="logo">' + esc(String(CFG.title || '영').charAt(0)) + '</span><b>' + esc(CFG.title) + '</b><span class="sp"></span>' +
      '<button class="icon" id="speak" title="새 답 음성을 저절로 틀기">' + (speakOn ? '🔊' : '🔇') + '</button>' +
      '<button class="icon av" id="menuBtn" title="메뉴">' + esc(String(auth.me.name || '?').charAt(0)) + '</button></div>' +
      '<nav id="tabs">' + VIEWS.map(function (v) { return '<button data-v="' + v[0] + '"' + (v[0] === view ? ' class="on"' : '') + '>' + navIcon(v[0]) + '<span>' + v[1] + '</span></button>' }).join('') + '</nav>' +
      '<div id="menu" hidden><div class="who">' + esc(auth.me.name) + '</div>' +
      '<a href="https://docs.google.com/spreadsheets/d/' + esc(sheetId()) + '/edit" target="_blank" rel="noopener">시트 열기</a>' +
      '<button id="changeSheet">다른 시트 쓰기</button><button id="logout">로그아웃</button></div></header>' +
      '<main id="main"></main>' +
      '<footer id="composer"' + (view === 'chat' ? '' : ' hidden') + '>' +
      '<button class="icon" id="mic" title="회의 녹음 올리기">🎙</button>' +
      '<textarea id="q" rows="1" placeholder="무엇이든 물어보세요"></textarea>' +
      '<button class="primary" id="send">보내기</button>' +
      '<input type="file" id="file" accept="audio/*,video/*,.m4a,.mp3,.wav,.aac,.ogg,.webm" hidden></footer>'
    $('#tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) go(b.getAttribute('data-v')) }
    $('#menuBtn').onclick = function () { $('#menu').hidden = !$('#menu').hidden }
    $('#logout').onclick = signOut
    $('#changeSheet').onclick = function () { localStorage.removeItem(K.sheet); askSheet() }
    $('#speak').onclick = toggleSpeak
    $('#send').onclick = function () { unlock(); send() }
    $('#mic').onclick = function () { $('#file').click() }
    $('#file').onchange = function () { var f = this.files[0]; this.value = ''; if (f) confirmUpload(f) }
    var q = $('#q')
    q.oninput = function () { q.style.height = 'auto'; q.style.height = Math.min(q.scrollHeight, 140) + 'px' }
    q.onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !/Mobi/.test(navigator.userAgent)) { e.preventDefault(); send() } }
  }
  function go(v) {
    view = v
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-v') === v) })
    $('#composer').hidden = v !== 'chat'
    $('#menu').hidden = true
    $('#main').innerHTML = '<div class="loading">불러오는 중…</div>'
    if (v === 'chat') { firstLoad = true; refreshChat() } else if (v === 'board') { stopTimer(); showBoard() } else if (v === 'dash') { stopTimer(); showDash() } else { stopTimer(); showTab(v) }
  }
  function start() {
    if (!auth) return gate()
    if (!sheetId()) return askSheet()
    shell(); go(view)
  }

  // ---------- 채팅 ----------
  function stopTimer() { if (timer) { clearTimeout(timer); timer = null } }
  function schedule() {
    stopTimer()
    if (view !== 'chat') return
    var pending = chatRows.some(function (r) { return r['질문자'] === auth.me.name && ((r['상태'] !== '완료' && r['상태'] !== '오류') || waitingVoice(r)) })
    timer = setTimeout(refreshChat, document.hidden ? 30000 : pending ? 3000 : 10000)
  }
  function refreshChat() {
    if (busy) return schedule()
    busy = true
    readTab('질문').then(function (t) {
      busy = false
      chatRows = t.rows.slice(-80)
      renderChat()
      schedule()
    }, function (e) { busy = false; if (e.message !== 'auth' && e.message !== 'access') { toast(e.message); schedule() } })
  }
  function status(r) {
    var s = String(r['상태'] || '')
    if (s === '완료' || s === '오류') return ''
    if (s === '받아쓰는 중') return '녹음을 받아쓰는 중…'
    if (s === '처리 중') return '답을 만드는 중…'
    return '접수 대기 중…'
  }
  function fmtAnswer(s) {
    var h = esc(s)
    h = h.replace(/(https?:\/\/[^\s<)]+)/g, function (u) { var label = /docs\.google\.com\/document/.test(u) ? '📄 문서 열기' : /drive\.google\.com/.test(u) ? '📁 파일 열기' : u; return '<a href="' + u + '" target="_blank" rel="noopener">' + label + '</a>' })
    h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    return h.split('\n').map(function (l) { return /^\s*[-•]\s+/.test(l) ? '<div class="li">' + l.replace(/^\s*[-•]\s+/, '') + '</div>' : l ? '<div>' + l + '</div>' : '<div class="gap"></div>' }).join('')
  }
  function renderChat() {
    var main = $('#main'), nearBottom = main.scrollHeight - main.scrollTop - main.clientHeight < 120
    if (!chatRows.length) {
      main.innerHTML = '<div class="empty"><p>질문을 적으면 시트의 「질문」 탭에 올라가고, 몇 초 뒤 영업 비서가 답을 답니다.</p>' +
        ['이번 달 챙길 일 알려줘', '한결정밀 어떻게 돼 가?', '담당자별 영업 현황', '오늘 새빛에너지 방문했어 — 견적 요청 받음'].map(function (x) { return '<button class="chip">' + esc(x) + '</button>' }).join('') +
        '<p class="hint">🎙 단추로 고객 회의 녹음을 올리면 받아써서 고객 · 이슈 · 영업기회를 알아서 등록합니다.</p></div>'
      Array.prototype.forEach.call(main.querySelectorAll('.chip'), function (b) { b.onclick = function () { $('#q').value = b.textContent; $('#q').focus() } })
      return
    }
    main.innerHTML = chatRows.map(function (r) {
      var mine = r['질문자'] === auth.me.name
      var att = r['첨부'] ? '<a class="att" href="' + esc(r['첨부']) + '" target="_blank" rel="noopener">🎙 회의 녹음</a>' : ''
      var st = status(r)
      var ans = st ? '<div class="bubble a pending"><span class="dot"></span>' + st + '</div>'
        : '<div class="bubble a' + (r['상태'] === '오류' ? ' error' : '') + '">' + fmtAnswer(r['답변']) +
          '<div class="meta">' + esc(String(r['답변 시각'] || '').slice(5)) + voiceButton(r) + '</div></div>'
      return '<div class="pair"><div class="bubble q' + (mine ? ' mine' : '') + '"><div class="meta">' + esc(r['질문자']) + ' · ' + esc(String(r['시각']).slice(5)) + '</div>' +
        esc(r['질문']) + att + '</div>' + ans + '</div>'
    }).join('')
    Array.prototype.forEach.call(main.querySelectorAll('.listen'), function (b) {
      b.onclick = function () {
        unlock()
        var r = chatRows.filter(function (x) { return String(x._row) === b.getAttribute('data-row') })[0]
        if (!r) return
        if (playingRow === r._row && !player.paused) { player.pause(); return }
        playVoice(r, false)
      }
    })
    // 이번에 새로 도착한 내 답 음성은 저절로(🔊 켜 두었을 때)
    chatRows.forEach(function (r) {
      if (r['음성'] && !seenVoice[r._row]) { seenVoice[r._row] = true; if (!firstLoad && speakOn && r['질문자'] === auth.me.name) playVoice(r, true) }
    })
    if (firstLoad || nearBottom) main.scrollTop = main.scrollHeight
    firstLoad = false
  }
  function send() {
    var q = $('#q'), text = q.value.trim()
    if (!text) return
    q.value = ''; q.style.height = 'auto'
    var row = [nowKst(), auth.me.name, text, '', '', '', auth.me.email, '']
    chatRows.push({ _row: 'new', '시각': row[0], '질문자': row[1], '질문': text, '상태': '' })
    renderChat(); $('#main').scrollTop = $('#main').scrollHeight
    append('질문', row).then(function () { refreshChat() }, function (e) { if (e.message !== 'auth') toast('보내지 못했어요 — ' + e.message) })
  }

  // ---------- 회의 녹음 올리기(드라이브 → 질문 탭 한 줄) ----------
  function confirmUpload(file) {
    var mb = (file.size / 1048576).toFixed(1)
    var d = document.createElement('div')
    d.className = 'sheet'
    d.innerHTML = '<div class="card"><h3>회의 녹음 올리기</h3><p class="file">🎙 ' + esc(file.name) + ' · ' + mb + 'MB</p>' +
      '<input id="memo" placeholder="메모(선택) — 예: 미르화학 첫 미팅">' +
      '<p class="hint">드라이브 「영업 회의록」 폴더에 올리면, 영업 비서가 받아써서 고객 · 이슈 · 영업기회 · 활동을 등록하고 회의록 문서를 만듭니다.</p>' +
      '<div class="row"><button id="cancelUp">취소</button><button class="primary" id="doUp">올리기</button></div><div class="bar" hidden><i></i></div></div>'
    document.body.appendChild(d)
    $('#cancelUp', d).onclick = function () { d.remove() }
    $('#doUp', d).onclick = function () {
      $('#doUp', d).disabled = true; $('#cancelUp', d).disabled = true; $('.bar', d).hidden = false
      var memo = $('#memo', d).value.trim()
      folderId().then(function (fid) {
        return upload(file, fid, function (p) { $('.bar i', d).style.width = Math.round(p * 100) + '%' })
      }).then(function (f) {
        return append('질문', [nowKst(), auth.me.name, memo || ('회의 녹음 · ' + file.name), '', '', '', auth.me.email, 'https://drive.google.com/file/d/' + f.id + '/view'])
      }).then(function () { d.remove(); toast('올렸어요 — 받아쓰기가 끝나면 답이 달립니다.'); refreshChat() },
        function (e) { d.remove(); if (e.message !== 'auth') toast('올리지 못했어요 — ' + e.message) })
    }
  }
  function folderId() {
    return readTab('설정').then(function (t) {
      var r = t.rows.filter(function (x) { return x['항목'] === '회의록 폴더' })[0]
      if (!r || !r['값']) throw new Error('설정 탭에 「회의록 폴더」가 없어요 — 관리자에게 알려 주세요.')
      return String(r['값'])
    })
  }
  function upload(file, folder, onProgress) {
    var CH = 8 * 1024 * 1024, size = file.size, type = file.type || 'audio/mp4'
    var name = nowKst().replace(/[: ]/g, '').replace(/-/g, '') + ' ' + file.name
    return fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name', {
      method: 'POST', headers: { Authorization: 'Bearer ' + auth.access_token, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type, 'X-Upload-Content-Length': String(size) },
      body: JSON.stringify({ name: name, parents: [folder] })
    }).then(function (r) {
      if (r.status === 404) throw new Error('「영업 회의록」 폴더에 올릴 권한이 없어요 — 폴더 공유를 부탁해 주세요.')
      if (!r.ok) throw new Error('드라이브가 받지 않았어요(' + r.status + ')')
      var loc = r.headers.get('Location')
      var put = function (from, tries) {
        return new Promise(function (resolve, reject) {
          var to = Math.min(size, from + CH), x = new XMLHttpRequest()
          x.open('PUT', loc)
          x.setRequestHeader('Content-Range', 'bytes ' + from + '-' + (to - 1) + '/' + size)
          x.upload.onprogress = function (e) { onProgress((from + e.loaded) / size) }
          x.onload = function () {
            if (x.status === 200 || x.status === 201) return resolve(JSON.parse(x.responseText))
            if (x.status === 308) { var m = /bytes=\d+-(\d+)/.exec(x.getResponseHeader('Range') || ''); return resolve(put(m ? Number(m[1]) + 1 : 0, 0)) }
            if (x.status >= 500 && tries < 4) return setTimeout(function () { resolve(put(from, tries + 1)) }, 1000 * Math.pow(2, tries))
            reject(new Error('드라이브가 받지 않았어요(' + x.status + ')'))
          }
          x.onerror = function () { if (tries < 4) setTimeout(function () { resolve(put(from, tries + 1)) }, 1000 * Math.pow(2, tries)); else reject(new Error('네트워크가 끊겼어요')) }
          x.send(file.slice(from, to))
        })
      }
      return put(0, 0)
    })
  }

  // ---------- 답 음성(드라이브 「영업 음성」 폴더의 m4a — 이 맥의 Qwen3-TTS 가 만든 것) ----------
  function minutesAgo(t) { var d = Date.parse(String(t || '').replace(' ', 'T') + ':00+09:00'); return isFinite(d) ? (Date.now() - d) / 60000 : 99 }
  function waitingVoice(r) { return r['상태'] === '완료' && !r['음성'] && minutesAgo(r['답변 시각']) < 3 }
  function voiceButton(r) {
    if (r['음성']) return ' · <button class="listen" data-row="' + r._row + '">' + (playingRow === r._row && !player.paused ? '⏸ 멈춤' : '▶ 듣기') + '</button>'
    if (waitingVoice(r) && r['질문자'] === auth.me.name) return ' · <span class="muted">🎧 음성 만드는 중…</span>'
    return ''
  }
  function unlock() {
    // 아이폰은 사람이 누른 순간에 한 번 재생해 둔 소리 요소만 나중에 저절로 틀 수 있다 — 누를 때마다 무음으로 풀어 둔다
    if (unlocked || !player.paused) return
    try { player.src = SILENT; var p = player.play(); if (p) p.then(function () { unlocked = true }, function () {}) } catch (e) {}
  }
  function fileIdOf(link) { var m = /\/d\/([A-Za-z0-9_-]{20,})/.exec(String(link || '')); return m ? m[1] : '' }
  function voiceBlob(id) {
    if (voiceUrl[id]) return Promise.resolve(voiceUrl[id])
    return fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media', { headers: { Authorization: 'Bearer ' + auth.access_token } })
      .then(function (x) {
        if (x.status === 401 || x.status === 403) throw new Error('drive-scope')
        if (!x.ok) throw new Error('음성을 받지 못했어요(' + x.status + ')')
        return x.blob()
      }).then(function (b) { voiceUrl[id] = URL.createObjectURL(b); return voiceUrl[id] })
  }
  function playVoice(r, auto) {
    var id = fileIdOf(r['음성'])
    if (!id) return
    voiceBlob(id).then(function (url) {
      playingRow = r._row
      player.src = url
      var p = player.play()
      if (p) p.catch(function () { if (auto) toast('▶ 듣기를 누르면 답을 들려 드려요') })
      redrawButtons()
    }, function (e) {
      if (e.message === 'drive-scope') { toast('음성을 들으려면 드라이브 읽기 허용이 필요해요 — 로그인 창에서 허용해 주세요'); signIn() }
      else toast(e.message)
    })
  }
  function redrawButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('.listen'), function (b) {
      b.textContent = String(playingRow) === b.getAttribute('data-row') && !player.paused ? '⏸ 멈춤' : '▶ 듣기'
    })
  }
  player.addEventListener('play', function () { window.__played = (window.__played || 0) + (player.src === SILENT ? 0 : 1); redrawButtons() })
  player.addEventListener('pause', redrawButtons)
  player.addEventListener('ended', function () { playingRow = null; redrawButtons() })
  function toggleSpeak() {
    unlock()
    speakOn = !speakOn
    localStorage.setItem(K.speak, speakOn ? '1' : '0')
    $('#speak').textContent = speakOn ? '🔊' : '🔇'
    if (!speakOn && !player.paused) player.pause()
    toast(speakOn ? '새 답 음성을 저절로 틀어 드려요' : '저절로 틀기를 껐어요 — ▶ 듣기로 들을 수 있어요')
  }

  // ---------- 장부 보기(읽기 전용) ----------
  var TITLE = { '영업기회': ['고객명', '건명'], '고객': ['고객명', '업종'], '이슈': ['고객명', '이슈'], '영업활동': ['고객명', '내용'], '회의록': ['고객명', '제목'], '계약': ['고객명', '계약명'], '지원이력': ['고객명', '요청 내용'], '유지보수': ['고객명', '유지보수 계약명'], '수금': ['고객명', '건명'], '일정': ['고객명', '내용'] }
  var DATE = { '이슈': '등록일', '영업활동': '날짜', '회의록': '날짜', '지원이력': '날짜' }
  function money(v) {
    // 한 화면에서 단위가 섞이지 않게: 1억 이상은 「1.2억」, 1만 이상은 「9,500만」, 그 아래는 원
    var n = Number(v); if (!isFinite(n) || v === '') return esc(v)
    if (Math.abs(n) >= 1e8) return (n / 1e8).toFixed(2).replace(/\.?0+$/, '') + '억'
    if (Math.abs(n) >= 1e4) return Math.round(n / 1e4).toLocaleString('ko-KR') + '만'
    return n.toLocaleString('ko-KR') + '원'
  }
  function val(k, v) {
    if (/\((원|원\/년)\)$/.test(k)) return money(v)
    if (/\(%\)$/.test(k) && String(v) !== '') return esc(v) + '%'
    if (/^https?:\/\//.test(String(v))) return '<a href="' + esc(v) + '" target="_blank" rel="noopener">' + (/document/.test(v) ? '📄 문서' : '📁 열기') + '</a>'
    return esc(v)
  }
  function yearAfter(s, dd) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''; return new Date(Date.UTC(+s.slice(0, 4) + 1, +s.slice(5, 7) - 1, +s.slice(8, 10) + dd)).toISOString().slice(0, 10) }
  function bc(x) { return esc(String(x).replace(/[\s()]/g, '')) }
  function today() { return nowKst().slice(0, 10) }
  function thisMonth() { return nowKst().slice(0, 7) }
  function sumOf(xs, k) { return xs.reduce(function (s, r) { return s + (Number(r[k]) || 0) }, 0) }
  function showTab(tab) {
    // 영업기회는 단계표(「단계」 탭)도 함께 읽어 진행 중 합계 · 정렬을 단계표대로(단계 이름을 코드에 박지 않음)
    var load = tab === '영업기회' ? readMany(['영업기회', '단계']).then(function (d) { var t = d['영업기회']; t.stages = d['단계'].rows; return t })
      : tab === '고객' ? readMany(['고객', '유지보수']).then(function (d) {  // (고객마다 유지보수 상태 — 계약 중 > 기간 만료 > 유지보수 전 > 무상 > 미계약 > 해지)
        var t = d['고객'], best = {}
        markM(d['유지보수'].rows).forEach(function (r) { var k = r['고객명'], s = r._s; if (!best[k] || MRANK.indexOf(s) < MRANK.indexOf(best[k])) best[k] = s })
        t.rows.forEach(function (r) { r._m = best[r['고객명']] || '미계약' }); return t })
      : tab === '유지보수' ? readTab(tab).then(function (t) { markM(t.rows); return t })
      : readTab(tab)
    load.then(function (t) {
      var st = (t.stages || []).slice().sort(function (a, b) { return Number(a['순서']) - Number(b['순서']) })
      var OPEN = st.filter(function (x) { return x['구분'] === '영업' }).map(function (x) { return x['단계'] })
      var ORDER = OPEN.slice().reverse().concat(st.filter(function (x) { return x['구분'] !== '영업' }).map(function (x) { return x['단계'] }))
      if (view !== tab) return
      var rows = t.rows.slice()
      if (DATE[tab]) rows.sort(function (a, b) { return String(b[DATE[tab]]).localeCompare(String(a[DATE[tab]])) || b._row - a._row })
      // 영업기회 — 사업계획 표 순서: 계약 → A → B → C → D → 실주
      var PORDER = st.filter(function (x) { return x['구분'] === '수주' }).map(function (x) { return x['단계'] }).concat(OPEN.slice().reverse(), st.filter(function (x) { return x['구분'] === '종료' }).map(function (x) { return x['단계'] }))
      if (tab === '영업기회') rows.sort(function (a, b) { return PORDER.indexOf(a['단계']) - PORDER.indexOf(b['단계']) || Number(b['금액(원)'] || 0) - Number(a['금액(원)'] || 0) })
      if (tab === '일정') rows.sort(function (a, b) { return (String(a['날짜']) + String(a['시작'])).localeCompare(String(b['날짜']) + String(b['시작'])) })
      if (tab === '유지보수') rows.sort(function (a, b) { return LIVE(b) - LIVE(a) || String(a['종료일']).localeCompare(String(b['종료일'])) })
      if (tab === '수금') rows.sort(function (a, b) { return String(a['청구 예정일']).localeCompare(String(b['청구 예정일'])) })
      var main = $('#main')
      var extra = ''
      if (tab === '일정') extra = '<div class="seg" id="cal">' + ['영업', 'CS', '전체'].map(function (k) { return '<button data-k="' + k + '"' + (k === calKind ? ' class="on"' : '') + '>' + (k === '전체' ? '전체' : k + ' 캘린더') + '</button>' }).join('') + '</div>' +
        '<div class="filters"><span class="seg small" id="calMode"><button data-m="list"' + (calMode === 'list' ? ' class="on"' : '') + '>목록</button><button data-m="month"' + (calMode === 'month' ? ' class="on"' : '') + '>달력</button></span>' +
        '<label><input type="checkbox" id="mine" checked> 내 일정만</label><label class="pastOpt"><input type="checkbox" id="past"> 지난 일정도</label></div>'
      if (tab === '수금') {
        var months = {}; rows.forEach(function (r) { var m = String(r['청구 예정일']).slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) months[m] = 1 })
        var ms = Object.keys(months).sort(); var cur = months[thisMonth()] ? thisMonth() : (ms[ms.length - 1] || '')
        extra = '<div class="filters"><span class="seg small" id="billMode"><button data-m="list"' + (billMode === 'list' ? ' class="on"' : '') + '>목록</button><button data-m="cal"' + (billMode === 'cal' ? ' class="on"' : '') + '>발행 달력</button></span><select id="month"><option value="">전체 기간</option>' + ms.map(function (m) { return '<option' + (m === cur ? ' selected' : '') + '>' + m + '</option>' }).join('') + '</select>' +
          '<label><input type="checkbox" id="undone"> 발행 전만</label></div>'
      }
      if (tab === '영업기회') {
        var uniq = function (k) { var o = {}; rows.forEach(function (r) { if (String(r[k] || '').trim()) o[r[k]] = 1 }); return Object.keys(o).sort() }
        var yrs = uniq('사업연도').reverse(), owners = uniq('담당 영업')
        extra = '<select id="oyr"><option value="">사업연도 전체</option>' + yrs.map(function (y, i) { return '<option' + (i === 0 ? ' selected' : '') + '>' + esc(y) + '</option>' }).join('') + '</select>' +
          '<select id="oown"><option value="">담당 전체</option>' + owners.map(function (x) { return '<option>' + esc(x) + '</option>' }).join('') + '</select>' +
          '<select id="ost"><option value="open">영업 중 (A~D)</option><option value="">전체 (계약 · 실주 포함)</option>' + PORDER.map(function (s) { return '<option>' + esc(s) + '</option>' }).join('') + '</select>'
      }
      if (tab === '지원이력') extra = '<select id="cst"><option value="">전체</option><option value="open">안 끝난 것(접수 · 처리 중 · 보류)</option><option>완료</option></select>'
      var IND = function (r) { var x = String(r['업종'] || '').trim(); return !x || x === '미분류' ? '기타' : x }
      var SUB = function (r) { var x = String(r['세부 업종'] || '').trim(); return !x || x === '확인 필요' ? '기타' : x }
      if (tab === '고객') {
        var cnt = {}; rows.forEach(function (r) { cnt[IND(r)] = (cnt[IND(r)] || 0) + 1 })
        var inds = Object.keys(cnt).sort(function (a, b) { return a === '기타' ? 1 : b === '기타' ? -1 : cnt[b] - cnt[a] })
        extra += '<select id="ind"><option value="">업종 전체</option>' + inds.map(function (k) { return '<option value="' + esc(k) + '">' + esc(k) + ' (' + cnt[k] + ')</option>' }).join('') + '</select><select id="sub" disabled><option value="">세부 업종 전체</option></select>'
      }
      if (tab === '유지보수') extra += '<div class="filters"><span class="seg small" id="mMode"><button data-m="list"' + (mMode === 'list' ? ' class="on"' : '') + '>목록</button><button data-m="fc"' + (mMode === 'fc' ? ' class="on"' : '') + '>연도별 예상 금액</button></span></div>'
      if (tab === '유지보수' || tab === '고객') extra += '<div class="filters"><select id="mst"><option value="">' + (tab === '고객' ? '유지보수 · 전체' : '전체') + '</option>' +
        MORDER.filter(function (s) { return tab !== '고객' || s !== '해지(이전 계약)' }).map(function (s) { return '<option value="' + esc(s) + '">' + (tab === '고객' ? '유지보수 · ' : '') + esc(mlabel(s)) + (s === '만료 임박' ? ' (60일 안에 끝남)' : s === '기간 만료' ? ' (끝났는데 갱신 안 됨)' : '') + '</option>' }).join('') + '</select></div>'
      extra = extra.replace(/<select\b[\s\S]*?<\/select>/g, function (s) { return '<span class="selw">' + s + '</span>' })
      var top = tab === '회의록' ? '<p class="hint">회의 녹음을 채팅의 🎙 단추로 올리면 영업 비서가 받아써서 이 탭에 회의록을 남기고, 고객 · 이슈 · 영업기회도 등록합니다. 녹음 없이 적을 때는 「＋ 회의록 등록」.</p>' : ''
      main.innerHTML = top + '<div class="list"><div class="tools"><input id="find" type="search" placeholder="찾기 — 고객명, 담당, 내용…" autocomplete="off">' + extra +
        (tab === '영업기회' || tab === '고객' ? '<button id="bulk" class="addbtn">엑셀 일괄 등록</button>' : '') +
        (FORM[tab] ? '<button class="primary addbtn" id="addRow">＋ ' + esc(ADDLABEL[tab] || '새로 입력') + '</button>' : '') + '</div><div id="sum"></div><div id="cards"></div></div>'
      var draw = function () {
        var f = $('#find').value.replace(/\s+/g, '').toLowerCase()
        var xs = rows.filter(function (r) { return !f || t.head.some(function (h) { return String(r[h] || '').replace(/\s+/g, '').toLowerCase().indexOf(f) >= 0 }) })
        if (tab === '일정') {
          if (calKind !== '전체') xs = xs.filter(function (r) { return (r['캘린더'] === 'CS' ? 'CS' : '영업') === calKind })
          if ($('#mine').checked) xs = xs.filter(function (r) { return !r['담당 영업'] || r['담당 영업'] === auth.me.name })
          $('.pastOpt').style.display = calMode === 'month' ? 'none' : ''
          if (calMode === 'month') { $('#sum').innerHTML = ''; $('#cards').innerHTML = monthGrid(xs); return }
          if (!$('#past').checked) xs = xs.filter(function (r) { return String(r['날짜']) >= today() })
        }
        if (tab === '유지보수' && mMode === 'fc') { $('#sum').innerHTML = ''; $('#cards').innerHTML = fcView(rows); return }
        if (tab === '수금' && billMode === 'cal') { $('#sum').innerHTML = billSum(xs); $('#cards').innerHTML = billGrid(xs); return }
        if (tab === '수금') {
          var m = $('#month').value
          if (m) xs = xs.filter(function (r) { return String(r['청구 예정일']).slice(0, 7) === m })
        }
        if (tab === '고객') {
          var iv = $('#ind').value, sv = $('#sub').value, subEl = $('#sub')
          if (iv) {
            var sc = {}; xs.filter(function (r) { return IND(r) === iv }).forEach(function (r) { sc[SUB(r)] = (sc[SUB(r)] || 0) + 1 })
            var subs = Object.keys(sc).sort(function (a, b) { return a === '기타' ? 1 : b === '기타' ? -1 : sc[b] - sc[a] })
            if (subs.indexOf(sv) < 0) sv = ''
            subEl.innerHTML = '<option value="">세부 업종 전체</option>' + subs.map(function (k) { return '<option value="' + esc(k) + '"' + (k === sv ? ' selected' : '') + '>' + esc(k) + ' (' + sc[k] + ')</option>' }).join('')
            subEl.disabled = false
            xs = xs.filter(function (r) { return IND(r) === iv && (!sv || SUB(r) === sv) })
          } else { subEl.innerHTML = '<option value="">세부 업종 전체</option>'; subEl.disabled = true }
        }
        if (tab === '영업기회') {
          var os = $('#ost').value, oy = $('#oyr').value, ow = $('#oown').value
          // 계약으로 넘어간 건은 기본 목록에서 빠진다(고객 · 계약 탭에서 보임). 등급별 합계는 사업계획 전체(계약 포함)로
          var plan = xs = xs.filter(function (r) { return (!oy || String(r['사업연도']) === oy) && (!ow || r['담당 영업'] === ow) })
          xs = xs.filter(function (r) { return os === 'open' ? OPEN.indexOf(r['단계']) >= 0 : !os || r['단계'] === os })
        }
        if (tab === '지원이력') { var cs = $('#cst').value; xs = xs.filter(function (r) { return cs === 'open' ? r['상태'] !== '완료' : !cs || r['상태'] === cs }) }
        if (tab === '유지보수' || tab === '고객') {
          var ms = $('#mst').value, mstat = function (r) { return tab === '고객' ? r._m : (r._s || r['상태'] || '미계약') }
          if (ms === '해지(이전 계약)') xs = xs.filter(function (r) { return MORDER.slice(0, 5).indexOf(mstat(r)) < 0 })
          else if (ms) xs = xs.filter(function (r) { return mstat(r) === ms })
        }
        var sum = xs.length + '건'
        if (tab === '영업기회') {
          var op = xs.filter(function (r) { return OPEN.indexOf(r['단계']) >= 0 })
          var a = op.reduce(function (s, r) { return s + (Number(r['금액(원)']) || 0) }, 0)
          var w = op.reduce(function (s, r) { return s + (Number(r['금액(원)']) || 0) * (Number(r['확률(%)']) || 0) / 100 }, 0)
          sum = '진행 중 ' + op.length + '건 · ' + money(a) + ' · 확률 반영 ' + money(Math.round(w)) + ' <span class="muted">(보이는 것 ' + xs.length + '건)</span>'
          // 등급별 — 사업계획 표처럼(순매출 기준 기대값 = 순매출 × 수주율)
          var prob = {}; st.forEach(function (x) { prob[x['단계']] = Number(x['확률(%)']) || 0 })
          var acc = 0, tE = 0
          sum += '<div class="tblwrap gsum"><table class="tbl"><tr><th>등급</th><th>건수</th><th>매출</th><th>순매출</th><th>누적 순매출</th><th>수주율</th><th>기대 순매출</th></tr>' + PORDER.filter(function (g) { return g !== '실주' }).map(function (g) {
            var gx = plan.filter(function (r) { return r['단계'] === g }); if (!gx.length) return ''
            var ns = gx.reduce(function (s, r) { return s + (Number(r['순매출(원)'] !== '' ? r['순매출(원)'] : r['금액(원)']) || 0) }, 0); acc += ns; var e = ns * prob[g] / 100; tE += e
            return '<tr><td><span class="badge b-' + bc(g) + '">' + esc(g) + '</span></td><td>' + gx.length + '</td><td>' + money(sumOf(gx, '금액(원)')) + '</td><td>' + money(ns) + '</td><td>' + money(acc) + '</td><td>' + prob[g] + '%</td><td>' + money(Math.round(e)) + '</td></tr>'
          }).join('') + '<tr class="tot"><td>합계</td><td></td><td></td><td></td><td>' + money(acc) + '</td><td></td><td>' + money(Math.round(tE)) + '</td></tr></table></div>'
        }
        if (tab === '지원이력') sum = xs.length + '건 <span class="muted">· 안 끝난 것 ' + xs.filter(function (r) { return r['상태'] !== '완료' }).length + '건</span>'
        if (tab === '이슈') sum = '열림 ' + xs.filter(function (r) { return r['상태'] !== '닫힘' }).length + '건 <span class="muted">(전체 ' + xs.length + '건)</span>'
        if (tab === '유지보수') sum = xs.length + '건 · 연 ' + money(sumOf(xs, '금액(원/년)')) + ' <span class="muted">· 만료 임박 ' + xs.filter(function (r) { return r._s === '만료 임박' }).length + '건 · 기간 만료 ' + xs.filter(function (r) { return r._s === '기간 만료' }).length + '건</span>'
        if (tab === '수금') {
          var done = xs.filter(function (r) { return r['상태'] === '발행 완료' || r['상태'] === '수금 완료' })
          var todo = xs.filter(function (r) { return !(r['상태'] === '발행 완료' || r['상태'] === '수금 완료' || r['상태'] === '계약 시작 전') })
          sum = xs.length + '건 · ' + money(sumOf(xs, '금액(원)')) + ' <span class="muted">· 발행 완료 ' + money(sumOf(done, '금액(원)')) + ' · 발행 전 ' + money(sumOf(todo, '금액(원)')) + '</span>'
          if ($('#undone').checked) xs = todo
        }
        $('#sum').innerHTML = sum
        var tt = TITLE[tab] || [t.head[0], t.head[1]]
        var lastDay = ''
        if (tab === '영업기회' && innerWidth >= 1100) { $('#cards').innerHTML = oppTable(xs); return }
        $('#cards').innerHTML = xs.slice(0, 300).map(function (r) {
          var badge = r._s || r['단계'] || r['상태'] || r['유형'] || r._m || ''
          var day = ''
          if (tab === '일정' && r['날짜'] !== lastDay) { lastDay = r['날짜']; day = '<div class="day">' + esc(dayLabel(r['날짜'])) + '</div>' }
          var head = tab === '일정' ? esc([r['시작'], r['끝']].filter(Boolean).join('–') || '종일') + ' · <b>' + esc(r['고객명'] || r['유형'] || '') + '</b>' : '<b>' + esc(r[tt[0]]) + '</b>'
          var cb = ''; if (tab !== '고객' && tab !== '일정' && r['고객명']) cb = '<button class="cust" data-cust="' + esc(r['고객명']) + '" title="고객 한눈에 보기">고객 보기 ›</button>'
          return day + '<div class="rec' + (FORM[tab] ? ' edit' : '') + '" data-row="' + r._row + '"><div class="h">' + head + (badge ? '<span class="badge b-' + bc(badge) + '">' + esc(tab === '유지보수' || tab === '고객' ? mlabel(badge) : badge) + '</span>' : '') + cb + '</div>' +
            '<div class="t">' + esc(r[tt[1]]) + '</div><dl>' + t.head.filter(function (h) { return h && tt.indexOf(h) < 0 && h !== '단계' && h !== '상태' && h !== '유형' && !(tab === '일정' && /^(날짜|시작|끝|고객명)$/.test(h)) && String(r[h]).trim() !== '' })
            .map(function (h) { return '<dt>' + esc(h.replace(/\(.*\)$/, '')) + '</dt><dd>' + val(h, r[h]) + '</dd>' }).join('') + '</dl></div>'
        }).join('') + (xs.length > 300 ? '<p class="muted">앞 300건만 보여요 — 찾기로 좁혀 주세요.</p>' : '') || '<p class="muted">없어요.</p>'
      }
      Array.prototype.forEach.call(main.querySelectorAll('#find, .filters input, .filters select, .tools select'), function (el) { el.oninput = draw; el.onchange = draw })
      var preset = function (d) { return tab === '일정' ? { '캘린더': calKind === 'CS' ? 'CS' : '영업', '날짜': d || today() } : null }
      if ($('#addRow')) $('#addRow').onclick = function () { openForm(tab, t.head, null, preset()) }
      if ($('#bulk')) $('#bulk').onclick = function () { bulkImport(tab, t.head, t.rows) }
      if (tab === '일정') {
        $('#cal').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; calKind = b.getAttribute('data-k'); localStorage.setItem('sa.calKind', calKind)
          Array.prototype.forEach.call($('#cal').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
        $('#calMode').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; calMode = b.getAttribute('data-m'); localStorage.setItem('sa.calMode', calMode)
          Array.prototype.forEach.call($('#calMode').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
      }
      if (tab === '유지보수') $('#mMode').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; mMode = b.getAttribute('data-m'); localStorage.setItem('sa.mMode', mMode)
        Array.prototype.forEach.call($('#mMode').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
      if (tab === '유지보수') $('#cards').addEventListener('input', function (e) { if (e.target.id === 'fcRate') { fcRate = Number(e.target.value) || 0; localStorage.setItem('sa.fcRate', fcRate); var y = fcYear; $('#cards').innerHTML = fcView(rows); fcYear = y; var r = $('#fcRate'); r.focus(); r.setSelectionRange(r.value.length, r.value.length) } })
      if (tab === '유지보수') $('#cards').addEventListener('click', function (e) { var y = e.target.closest('[data-fy]'); if (y) { fcYear = y.getAttribute('data-fy'); $('#cards').innerHTML = fcView(rows) } })
      if (tab === '수금') $('#billMode').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; billMode = b.getAttribute('data-m'); localStorage.setItem('sa.billMode', billMode)
        Array.prototype.forEach.call($('#billMode').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
      $('#cards').onclick = function (e) {
        var nav = e.target.closest('[data-mon]'); if (nav) { calMonth = nav.getAttribute('data-mon'); draw(); return }
        var bd = e.target.closest('[data-bday]'); if (bd && tab === '수금') { billDay(bd.getAttribute('data-bday'), rows); return }
        var dd = e.target.closest('.cd[data-day]'); if (dd && !e.target.closest('.ev')) { openForm(tab, t.head, null, preset(dd.getAttribute('data-day'))); return }
        var cu = e.target.closest('[data-cust]'); if (cu) { showCustomer(cu.getAttribute('data-cust')); return }
        var c = e.target.closest('.rec.edit, .ev, tr[data-row]'); if (!c || e.target.closest('a')) return
        var r = rows.filter(function (x) { return String(x._row) === c.getAttribute('data-row') })[0]
        if (r) tab === '고객' ? showCustomer(r['고객명']) : openForm(tab, t.head, r)
      }
      draw()
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#main').innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  // 일정 달력 — 한 달 칸(월요일 시작), 칸을 누르면 그날로 새 일정, 일정을 누르면 고치기
  var calKind = localStorage.getItem('sa.calKind') || '영업', calMode = localStorage.getItem('sa.calMode') || 'list', calMonth = ''
  function monthGrid(xs) {
    var ym = calMonth || thisMonth(), y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7))
    var first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate(), lead = (first.getDay() + 6) % 7
    var pad = function (n) { return (n < 10 ? '0' : '') + n }
    var shift = function (k) { var d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) }
    var by = {}; xs.forEach(function (r) { var d = String(r['날짜']); if (d.slice(0, 7) === ym) (by[d] = by[d] || []).push(r) })
    var h = '<div class="calhead"><button data-mon="' + shift(-1) + '">‹</button><b>' + y + '년 ' + m + '월</b><button data-mon="' + shift(1) + '">›</button>' +
      (ym !== thisMonth() ? '<button data-mon="' + thisMonth() + '">이번 달</button>' : '') + '</div><div class="grid">' +
      '월화수목금토일'.split('').map(function (w, i) { return '<div class="wd' + (i > 4 ? ' we' : '') + '">' + w + '</div>' }).join('')
    for (var i = 0; i < lead; i++) h += '<div class="cd blank"></div>'
    for (var d = 1; d <= days; d++) {
      var key = ym + '-' + pad(d), wk = (lead + d - 1) % 7
      h += '<div class="cd' + (key === today() ? ' today' : '') + (wk > 4 ? ' we' : '') + '" data-day="' + key + '"><span class="n">' + d + '</span>' +
        (by[key] || []).map(function (r) {
          return '<div class="ev ' + (r['캘린더'] === 'CS' ? 'cs' : 'sales') + (r['상태'] === '취소' ? ' off' : '') + '" data-row="' + r._row + '">' + esc((r['시작'] ? r['시작'] + ' ' : '') + (r['고객명'] || r['내용'] || r['유형'] || '')) + '</div>'
        }).join('') + '</div>'
    }
    return h + '</div>'
  }
  // ---------- 계산서 발행 달력 — 발행 전 계산서를 날짜마다, 날짜를 누르면 경영팀에 보낼 「발행 요청」 문안 ----------
  var billMode = localStorage.getItem('sa.billMode') || 'list'
  var mMode = localStorage.getItem('sa.mMode') || 'list', fcRate = Number(localStorage.getItem('sa.fcRate')) || 12, fcYear = ''
  function billTodo(r) { return r['상태'] === '발행 전' || r['상태'] === '청구 전' }
  function billSum(xs) {
    var up = xs.filter(function (r) { return billTodo(r) && String(r['청구 예정일']) >= today() }), late = xs.filter(function (r) { return billTodo(r) && String(r['청구 예정일']).length === 10 && String(r['청구 예정일']) < today() })
    return '앞으로 발행 ' + up.length + '건 · ' + money(sumOf(up, '금액(원)')) + (late.length ? ' <span class="late">· 날짜 지났는데 발행 전 ' + late.length + '건 ' + money(sumOf(late, '금액(원)')) + '</span>' : '') + ' <span class="muted">· 날짜를 누르면 발행 요청 문안</span>'
  }
  function billGrid(xs) {
    var ym = calMonth || thisMonth(), y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7))
    var first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate(), lead = (first.getDay() + 6) % 7
    var pad = function (n) { return (n < 10 ? '0' : '') + n }
    var shift = function (k) { var d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) }
    var by = {}; xs.forEach(function (r) { var d = String(r['청구 예정일']); if (billTodo(r) && d.slice(0, 7) === ym) (by[d.length === 10 ? d : ym] = by[d.length === 10 ? d : ym] || []).push(r) })
    var cell = function (key, label) {
      var b = by[key] || []; if (!b.length) return label
      var late = key.length === 10 && key < today()
      return label + '<div class="bev' + (late ? ' late' : '') + '" data-bday="' + key + '"><b>' + b.length + '건</b> ' + money(sumOf(b, '금액(원)')) + '</div>' +
        b.slice(0, 3).map(function (r) { return '<div class="bn">' + esc(r['고객명']) + '</div>' }).join('') + (b.length > 3 ? '<div class="bn muted">외 ' + (b.length - 3) + '곳</div>' : '')
    }
    var h = '<div class="calhead"><button data-mon="' + shift(-1) + '">‹</button><b>' + y + '년 ' + m + '월 계산서 발행</b><button data-mon="' + shift(1) + '">›</button>' +
      (ym !== thisMonth() ? '<button data-mon="' + thisMonth() + '">이번 달</button>' : '') + '</div>' +
      (by[ym] ? '<div class="nodate">' + cell(ym, '<b>날짜 미정</b> <span class="muted">(엑셀에 발행일 없음)</span>') + '</div>' : '') + '<div class="grid bill">' +
      '월화수목금토일'.split('').map(function (w, i) { return '<div class="wd' + (i > 4 ? ' we' : '') + '">' + w + '</div>' }).join('')
    for (var i = 0; i < lead; i++) h += '<div class="cd blank"></div>'
    for (var d = 1; d <= days; d++) {
      var key = ym + '-' + pad(d), wk = (lead + d - 1) % 7
      h += '<div class="cd' + (key === today() ? ' today' : '') + (wk > 4 ? ' we' : '') + (by[key] ? ' has' : '') + '"' + (by[key] ? ' data-bday="' + key + '"' : '') + '>' + cell(key, '<span class="n">' + d + '</span>') + '</div>'
    }
    return h + '</div>'
  }
  // 「발행 방법」 글(엑셀 메모)에서 계약사 · 품명 · 담당자 · 예전 발행 날짜(ref)를 뽑는다. 「1)계약사 … 2)계약사 …」 처럼 계약이 여럿이면 그 계약 번호 것으로
  var BK = { 계약사: /^(계약사|업체명|업체|거래처|공급받는자)$/, 품명: /^(품명|내용|품목|건명|프로젝트명|사업명)$/, 담당자: /^(담당자|담당|세금계산서담당|이메일|e-?mail|발행e-?mail주소|검수자\(연락처\))$/i, 날짜: /^(날짜|발행일|일자)$/ }
  function billInfo(text, key) {
    var blocks = [], cur = null
    String(text || '').split(/\r?\n/).forEach(function (line) {
      var mm = /^\s*(\d)?\s*\)?\s*-?\s*([가-힣A-Za-z\s()\-]{1,16}?)\s*[:：]\s*(.*)$/.exec(line)
      var k = mm ? mm[2].replace(/\s/g, '') : '', v = mm ? mm[3].trim() : ''
      if (!mm || /^https?$/i.test(k)) { if (line.trim()) { if (!cur) { cur = { n: '1', etc: [] }; blocks.push(cur) } cur.etc.push(line.trim()) } return }
      if (BK.계약사.test(k) && (!cur || cur['계약사'] !== undefined)) { cur = { n: mm[1] || String(blocks.length + 1), etc: cur && !cur['계약사'] ? cur.etc : [] }; blocks.push(cur) }
      if (!cur) { cur = { n: mm[1] || '1', etc: [] }; blocks.push(cur) }
      if (BK.계약사.test(k)) cur['계약사'] = k === '공급받는자' ? v.split('/')[0].trim() : v
      else if (BK.품명.test(k)) cur['품명'] = cur['품명'] || v
      else if (BK.담당자.test(k)) cur['담당자'] = cur['담당자'] ? cur['담당자'] + ' / ' + v : v
      else if (BK.날짜.test(k)) { var d = /(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월/.exec(v) || /(\d{4})[.\-](\d{1,2})/.exec(v); if (d) cur.ref = { y: Number(d[1]) || 0, m: Number(d[2]) } }
      else if (!/^(금액|검수금액)$/.test(k)) cur.etc.push(line.trim())
    })
    var b = blocks.filter(function (x) { return x.n === key && (x['계약사'] || x['품명']) })[0] || blocks.filter(function (x) { return x['계약사'] || x['품명'] })[0] || blocks[0] || { etc: [] }
    b.form = !!(b['계약사'] || b['품명'])
    return b
  }
  // 품명의 「N월분」 · 「N분기」 · 「N차분」 · 연도를 이번 계산서에 맞춘다. 회차 칸의 (12월분) · (4분기) · (12) 표기가 먼저,
  // 없으면 메모에 적힌 예전 발행 날짜(ref)와 품명의 차이를 그대로 옮긴다(예: 9월 30일 발행 = 3분기 → 12월 31일 발행 = 4분기)
  function billItem(name, r, ref) {
    var due = String(r['청구 예정일']), q = String(r['회차'] || ''), mo = Number(due.slice(5, 7)) || 0, yr = Number(due.slice(0, 4))
    var mm = /\([^)]*?(\d{1,2})월분/.exec(q), qq = /\([^)]*?(\d)분기/.exec(q), nn = /\((\d{1,2})(?:차)?\)/.exec(q), out = String(name || ''), warn = []
    var wrap = function (x, n) { return ((x - 1) % n + n) % n + 1 }
    var svcMo = mm ? Number(mm[1]) : mo, svcYr = mm && Number(mm[1]) > mo ? yr - 1 : yr
    var mt = /(\d{1,2})(\s*)월분/.exec(out) || /(\d{1,2})월(\s*유지보수)/.exec(out) || /(\d{1,2})월(\s*(?:$|\)))/.exec(out)
    if (mt) {
      if (!mm && ref && ref.m) { svcMo = wrap(mo + Number(mt[1]) - ref.m, 12); if (svcMo > mo) svcYr = yr - 1 }
      out = out.replace(mt[0], svcMo + mt[0].slice(mt[1].length))
    }
    var qt = /(\d)분기/.exec(out)
    if (qt) {
      var nq = qq ? Number(qq[1]) : ref && ref.m ? wrap(Math.ceil(mo / 3) + Number(qt[1]) - Math.ceil(ref.m / 3), 4) : 0
      if (nq) out = out.replace(qt[0], nq + '분기'); else warn.push('분기 표기 확인')
    }
    var ct = /(\d+)(\s*)차분/.exec(out)
    if (ct) { if (nn) out = out.replace(ct[0], nn[1] + ct[2] + '차분'); else warn.push('차수(○차분) 확인') }
    if (/20\d\d년/.test(out) && !/\d\d-\d\d년/.test(out)) out = out.replace(/20\d\d년/, svcYr + '년')
    if (!out) warn.push('품명 없음 — 직접 적어 주세요')
    return { text: out, warn: warn }
  }
  function korDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(0, 4) + '년 ' + s.slice(5, 7) + '월 ' + s.slice(8, 10) + '일' : s.slice(0, 4) + '년 ' + s.slice(5, 7) + '월 (날짜 미정)' }
  function billDay(day, all) {
    var xs = all.filter(function (r) { return billTodo(r) && (String(r['청구 예정일']) === day) }).sort(function (a, b) { return String(a['고객명']).localeCompare(String(b['고객명'])) })
    var d = document.createElement('div'); d.className = 'sheet form'
    d.innerHTML = '<div class="card"><div class="fh"><h3>' + esc(korDate(day)) + ' 발행 요청</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div><p class="muted">불러오는 중…</p></div>'
    document.body.appendChild(d)
    readTab('유지보수').then(function (M) {
      var pick = function (who) {
        var ms = M.rows.filter(function (m) { return m['고객명'] === who })
        return ms.filter(function (m) { return String(m['발행 방법'] || '').trim() && /^(계약 중|기간 만료|무상)$/.test(m['상태']) })[0] || ms.filter(function (m) { return String(m['발행 방법'] || '').trim() })[0] || ms[0] || {}
      }
      var total = 0, warns = []
      var blocks = xs.map(function (r) {
        var m = pick(r['고객명']), k = (/· (\d+)\)/.exec(String(r['건명'])) || [])[1] || '1', inf = billInfo(m['발행 방법'], k), it = billItem(inf['품명'], r, inf.ref)
        if (!inf.form && String(m['발행 방법'] || '').trim()) { it = { text: r['고객명'] + ' Mpower 유지보수 ' + Number(String(r['청구 예정일']).slice(5, 7)) + '월분', warn: ['발행 방법이 양식이 아님(포털 · 역발행 등) — 비고 확인'] } }
        var amt = Number(r['금액(원)']) || 0; total += amt
        var who = inf['계약사'] || m['계약사'] || r['고객명'], tel = inf['담당자'] || m['계산서 메일'] || ''
        if (!String(m['발행 방법'] || '').trim()) warns.push(r['고객명'] + ': 유지보수 탭에 발행 방법이 없어요')
        if (!tel) warns.push(r['고객명'] + ': 담당자 없음')
        it.warn.forEach(function (w) { warns.push(r['고객명'] + ': ' + w) })
        var extra = !inf.form && String(m['발행 방법'] || '').trim() ? '\n비   고 : ' + String(m['발행 방법']).split(/\r?\n/).filter(function (x) { return x.trim() })[0] : (inf.etc || []).join(' ').indexOf('역발행') >= 0 ? '\n비   고 : 역발행' : ''
        return '계약사 : ' + who + '\n날   짜 : ' + korDate(String(r['청구 예정일'])) + '\n금   액 : ' + amt.toLocaleString('ko-KR') + '원(VAT별도)\n품   명 : ' + (it.text || r['고객명'] + ' 유지보수') + '\n담당자 : ' + tel + extra
      })
      var text = 'Mpower 유지보수 세금계산서 발행 요청 드립니다.\n\n' + blocks.join('\n\n')
      d.querySelector('.card').innerHTML = '<div class="fh"><h3>' + esc(korDate(day)) + ' 발행 요청 — ' + xs.length + '건 · ' + esc(money(total)) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
        '<p class="muted">금액은 「수금」 탭 그대로(VAT 별도) · 계약사 · 품명 · 담당자는 유지보수 탭 「발행 방법」에서 · 품명의 월 · 분기는 이번 계산서에 맞춰 바꿨어요. 보내기 전에 한 번 훑어 주세요.</p>' +
        (warns.length ? '<div class="warnbox">' + warns.map(function (w) { return '<div>⚠ ' + esc(w) + '</div>' }).join('') + '</div>' : '') +
        '<textarea id="billTxt" rows="18" class="billtxt">' + esc(text) + '</textarea>' +
        '<table class="tbl">' + xs.map(function (r) { return '<tr><td>' + esc(r['고객명']) + '</td><td class="wrap">' + esc(r['건명']) + '</td><td class="num">' + esc(Number(r['금액(원)'] || 0).toLocaleString('ko-KR')) + '</td></tr>' }).join('') +
        '<tr class="tot"><td>합계</td><td></td><td class="num">' + total.toLocaleString('ko-KR') + '</td></tr></table>' +
        '<div class="row"><button id="bClose">닫기</button><button class="primary" id="bCopy">문안 복사</button></div>'
      $('#bClose', d).onclick = function () { d.remove() }
      $('#bCopy', d).onclick = function () {
        var t = $('#billTxt', d); t.select()
        ;(navigator.clipboard ? navigator.clipboard.writeText(t.value) : Promise.reject()).then(function () { toast('복사했어요 — 메일 · 메신저에 붙여 넣으세요') }, function () { document.execCommand('copy'); toast('복사했어요') })
      }
    }, function (e) { if (e.message !== 'auth') d.querySelector('.card').innerHTML += '<p class="err">' + esc(e.message) + '</p>' })
  }
  // ---------- 유지보수 연도별 예상 금액 ----------
  // 해마다 월 단위로 더한다(금액 ÷ 12 × 그 해에 걸친 달 수).
  //  · 유상(계약 중): 계약 기간 동안, 끝난 뒤에도 같은 고객의 다음 계약이 없으면 같은 금액으로 갱신된다고 본다
  //  · 기간 만료: 재계약 대상 — 전 금액(없으면 구축비 × 요율)로 그 해 전체
  //  · 무상(만료 임박 포함): 무상이 끝난 다음 달부터 구축비 × 요율(기본 12%) — 구축비가 없으면 적힌 금액
  //  · 미계약 · 해지는 넣지 않는다
  function fcCalc(rows, years, rate, t) {
    t = t || today()
    var ym = function (d) { var m = /^(\d{4})-(\d{2})/.exec(String(d || '')); return m ? +m[1] * 12 + (+m[2] - 1) : null }
    var by = {}; rows.forEach(function (r) { (by[r['고객명']] = by[r['고객명']] || []).push(r) })
    var out = years.map(function (y) { return { year: y, paid: 0, exp: 0, free: 0, total: 0, rows: [] } })
    rows.forEach(function (r) {
      var s = r._s || r['상태'] || '미계약', amt = Number(r['금액(원/년)']) || 0, build = Number(r['구축비(원)']) || 0
      var st = ym(r['시작일']), en = ym(r['종료일']), now = ym(t)
      var kind, yearly, from, to = null
      if (s === '계약 중') {
        if (!amt) return
        var next = (by[r['고객명']] || []).some(function (x) { return x !== r && x['상태'] === '계약 중' && String(x['시작일'] || '') > String(r['종료일'] || '9') && String(r['종료일'] || '') })
        kind = 'paid'; yearly = amt; from = st == null ? -1 : st; to = next ? en : null
      } else if (s === '기간 만료') {
        yearly = amt || Math.round(build * rate / 100); if (!yearly) return
        kind = 'exp'; from = Math.max(en == null ? now + 1 : en + 1, now + 1)
      } else if (s === '무상' || s === '만료 임박') {
        yearly = build ? Math.round(build * rate / 100) : amt; if (!yearly) return
        kind = 'free'; from = en == null ? now : en + 1
      } else return
      out.forEach(function (o) {
        var a = o.year * 12, b = a + 11, lo = Math.max(a, from), hi = to == null ? b : Math.min(b, to)
        if (hi < lo) return
        var v = Math.round(yearly * (hi - lo + 1) / 12)
        o[kind] += v; o.total += v
        o.rows.push({ r: r, kind: kind, months: hi - lo + 1, yearly: yearly, v: v })
      })
    })
    out.forEach(function (o) { o.rows.sort(function (a, b) { return b.v - a.v }) })
    return out
  }
  function fcView(rows) {
    var y0 = +today().slice(0, 4), years = [y0, y0 + 1, y0 + 2, y0 + 3], F = fcCalc(rows, years, fcRate)
    if (!fcYear) fcYear = String(y0 + 1)
    var sel = F.filter(function (o) { return String(o.year) === fcYear })[0] || F[1]
    var KN = { paid: '유상 유지보수', exp: '기간 만료 — 재계약 대상', free: '무상 끝남 — 구축비 × ' + fcRate + '%' }
    var h = '<div class="fc"><div class="fchead"><div><h3>연도별 유지보수 예상 금액</h3><p class="muted">유상 계약은 같은 금액으로 갱신, 무상은 끝난 다음 달부터 구축비(순매출) × 요율, 미계약 · 해지는 빼고 계산합니다(VAT 별도).</p></div>' +
      '<label class="rate">요율 <input id="fcRate" type="number" min="0" max="50" step="0.5" value="' + fcRate + '"> %</label></div>' +
      '<div class="fcyears">' + F.map(function (o) {
        return '<button class="fcy' + (o === sel ? ' on' : '') + '" data-fy="' + o.year + '"><span>' + o.year + '년</span><b>' + money(o.total) + '</b>' +
          '<i class="fcbar"><em class="b1" style="width:' + (o.total ? o.paid / o.total * 100 : 0) + '%"></em><em class="b2" style="width:' + (o.total ? o.exp / o.total * 100 : 0) + '%"></em><em class="b3" style="width:' + (o.total ? o.free / o.total * 100 : 0) + '%"></em></i>' +
          '<small><u class="d1"></u>유상 ' + money(o.paid) + '<br><u class="d2"></u>재계약 대상 ' + money(o.exp) + '<br><u class="d3"></u>무상 끝남 ' + money(o.free) + '</small></button>'
      }).join('') + '</div>'
    ;['free', 'exp', 'paid'].forEach(function (k) {
      var xs = sel.rows.filter(function (x) { return x.kind === k }); if (!xs.length) return
      h += '<h4>' + sel.year + '년 · ' + esc(KN[k]) + ' — ' + xs.length + '건 · ' + money(sel[k]) + '</h4><div class="tblwrap"><table class="tbl"><tr><th>고객</th><th>건</th><th>기간</th>' + (k === 'free' ? '<th class="num">구축비</th>' : '') + '<th class="num">연 금액</th><th class="num">' + sel.year + '년 반영</th></tr>' +
        xs.map(function (x) { var r = x.r; return '<tr><td>' + esc(r['고객명']) + '</td><td class="wrap">' + esc(r['유지보수 계약명'] || r['제품'] || '') + '</td><td class="nw">' + esc([r['시작일'], r['종료일']].filter(Boolean).join(' ~ ')) + '</td>' +
          (k === 'free' ? '<td class="num">' + (Number(r['구축비(원)']) ? Number(r['구축비(원)']).toLocaleString('ko-KR') : '—') + '</td>' : '') +
          '<td class="num">' + x.yearly.toLocaleString('ko-KR') + '</td><td class="num">' + x.v.toLocaleString('ko-KR') + (x.months < 12 ? ' <small class="muted">(' + x.months + '개월)</small>' : '') + '</td></tr>' }).join('') + '</table></div>'
    })
    return h + '</div>'
  }
  // ---------- 엑셀 일괄 등록 — 영업기회(사업계획 양식) · 고객 ----------
  // 머리글 이름으로 칸을 찾는다(순서 · 위치는 달라도 됨). 영업기회: 같은 사업연도 · 고객 · 건명이 이미 있으면 고치고, 없으면 새 줄(다른 해는 새로)
  var PLAN_COLS = [['담당 영업', /^(구분|담당|담당영업|영업담당|영업대표)$/], ['고객명', /^(고객명|고객|회사명|업체명|고객사)$/], ['건명', /^(project명|프로젝트명|건명|사업명|프로젝트)$/i],
    ['제품', /^(제품|솔루션)$/], ['신규여부', /^(신규여부|신규\/기존)$/], ['판매형태', /^(판매형태|판매방식)$/], ['예상 계약월', /^(계약시기|예상계약월|계약예정|계약월)$/], ['인식 시기', /^(인식시기|매출인식|인식월)$/],
    ['단계', /^(등급|단계)$/], ['금액(원)', /^(매출|금액|매출액|계약금액)$/], ['매입(원)', /^(매입|매입액|매입금액)$/], ['순매출(원)', /^(순매출|순매출액|이익)$/], ['비고', /^(비고|메모)$/],
    ['다음 할 일', /^(다음할일)$/], ['진행 상황', /^(진행상황|현황)$/], ['고객 담당자', /^(고객담당자)$/], ['연락처', /^(연락처)$/]]
  var CUST_COLS = [['고객명', /^(고객명|고객|회사명|업체명|고객사)$/], ['업종', /^(업종|대분류)$/], ['세부 업종', /^(세부업종|소분류)$/], ['담당 영업', /^(담당영업|영업담당|영업대표|담당)$/],
    ['고객 담당자', /^(고객담당자|담당자)$/], ['연락처', /^(연락처|전화|전화번호|이메일)$/], ['메모', /^(메모|비고)$/], ['검수일', /^(검수일)$/]]
  function hnorm(h) { return String(h == null ? '' : h).replace(/\([^)]*\)/g, '').replace(/[\s\n]/g, '') }
  function cnorm(n) { return String(n || '').replace(/\(주\)|㈜|주식회사|\s/g, '').toLowerCase() }
  // 표(2차원 배열)에서 머리글 줄을 찾아 칸을 맞춘다 → { cols: {칸: 열번호}, start: 첫 자료 줄 }
  function findHead(aoa, spec) {
    for (var i = 0; i < Math.min(aoa.length, 20); i++) {
      var r = aoa[i] || [], cols = {}
      r.forEach(function (h, j) { var k = hnorm(h); spec.forEach(function (c) { if (!(c[0] in cols) && (c[1].test(k) || k === hnorm(c[0]))) cols[c[0]] = j }) })
      if ('고객명' in cols && Object.keys(cols).length >= 2) {
        if (!('비고' in cols) && spec === PLAN_COLS) {  // (사업계획 양식은 비고 칸 머리글이 비어 있음 — 마지막 칸 오른쪽 빈 머리글)
          var last = Math.max.apply(null, Object.keys(cols).map(function (k) { return cols[k] }))
          if (!String(r[last + 1] == null ? '' : r[last + 1]).trim()) cols['비고'] = last + 1
        }
        return { cols: cols, start: i + 1 }
      }
    }
    return null
  }
  function num0(v) { if (v === '' || v == null) return ''; var n = Number(String(v).replace(/[,원\s]/g, '')); return isNaN(n) ? '' : n }
  function ymOf(v, year) {
    if (typeof v === 'number' && v > 20000) { var d = new Date(Math.round((v - 25569) * 864e5)); return d.toISOString().slice(0, 7) }
    var s = String(v == null ? '' : v).trim(), m
    if (!s) return ''
    if ((m = /^(\d{4})[-.\/년\s]+(\d{1,2})/.exec(s))) return m[1] + '-' + ('0' + m[2]).slice(-2)
    if ((m = /^(\d{2})\s*년\s*(\d{1,2})\s*월/.exec(s))) return '20' + m[1] + '-' + ('0' + m[2]).slice(-2)
    if ((m = /^(\d{1,2})\s*월$/.exec(s))) return year + '-' + ('0' + m[1]).slice(-2)
    return s
  }
  // 사업계획 표 → 영업기회 줄. opt: { year, unit(1 또는 1000), stages: [단계…], prob: {단계: %} }
  function planRows(aoa, opt) {
    var h = findHead(aoa, PLAN_COLS); if (!h) return { error: '머리글 줄(고객명 · PROJECT 명 · 등급 · 매출 …)을 찾지 못했어요' }
    var C = h.cols, out = [], skip = [], who = ''
    var get = function (r, k) { return k in C ? (r[C[k]] == null ? '' : r[C[k]]) : '' }
    for (var i = h.start; i < aoa.length; i++) {
      var r = aoa[i] || [], name = String(get(r, '고객명')).trim(), item = String(get(r, '건명')).replace(/\s*\n\s*/g, ' ').trim()
      var owner = String(get(r, '담당 영업')).trim() || who
      if (String(get(r, '담당 영업')).trim()) who = owner
      var line = [owner, name, item].join(' ')
      if (!name || /합계|소계|총계/.test(line)) { if (name || item) skip.push((i + 1) + '행 ' + line.trim()); continue }
      var g0 = String(get(r, '단계')).trim().toUpperCase(), amt = num0(get(r, '금액(원)'))
      var newOld = String(get(r, '신규여부')).trim(), sale = String(get(r, '판매형태')).trim()
      // (사업계획 파일 아래쪽의 범례 · 등급별 요약표 · 5개년 실적표 같은 다른 표는 건너뜀 — 건명이 있고, 금액이나 등급이 있어야 한 건)
      if (/^[\d.,\-\s]+$/.test(name) || /^[\d.,\-]+$/.test(String(get(r, '단계')).trim())) continue  // (숫자뿐인 고객명 · 등급 칸 = 요약표)
      if (!item) { skip.push((i + 1) + '행 ' + line.trim() + ' (PROJECT 명 없음)'); continue }
      if (amt === '' && opt.stages.indexOf(g0) < 0 && g0 !== '계약') { skip.push((i + 1) + '행 ' + line.trim() + ' (매출 · 등급 없음)'); continue }
      var note = String(get(r, '비고')).trim()
      var g = opt.stages.indexOf(g0) >= 0 ? g0 : (g0 === '계약' || String(get(r, '단계')).trim() === '계약') ? '계약' : ''
      if (!g) { g = 'D'; note = (note ? note + ' / ' : '') + (g0 ? '엑셀 등급 「' + g0 + '」 — D로 넣음' : '엑셀에 등급 없음 — D(사업기회)로 넣음') }
      var mul = function (v) { var n = num0(v); return n === '' ? '' : Math.round(n * opt.unit) }
      var o = { '사업연도': String(opt.year), '담당 영업': owner, '고객명': name, '건명': item, '제품': String(get(r, '제품')).trim(),
        '신규여부': newOld === '추가' ? '기존' : newOld, '판매형태': sale === '직접' ? '직판' : sale, '단계': g, '등급': g, '확률(%)': opt.prob[g] != null ? opt.prob[g] : '',
        '금액(원)': mul(get(r, '금액(원)')), '매입(원)': mul(get(r, '매입(원)')), '순매출(원)': mul(get(r, '순매출(원)')),
        '예상 계약월': ymOf(get(r, '예상 계약월'), opt.year), '인식 시기': String(get(r, '인식 시기')).trim(), '비고': note,
        '진행 상황': String(get(r, '진행 상황')).trim(), '다음 할 일': String(get(r, '다음 할 일')).trim(), '고객 담당자': String(get(r, '고객 담당자')).trim(), '연락처': String(get(r, '연락처')).trim() }
      if (o['순매출(원)'] === '' && o['금액(원)'] !== '') o['순매출(원)'] = o['금액(원)'] - (o['매입(원)'] || 0)
      out.push(o)
    }
    return { rows: out, skip: skip, cols: C }
  }
  function custRows(aoa) {
    var h = findHead(aoa, CUST_COLS); if (!h) return { error: '머리글 줄(고객명 · 업종 · 담당 영업 …)을 찾지 못했어요' }
    var out = [], skip = []
    for (var i = h.start; i < aoa.length; i++) {
      var r = aoa[i] || [], o = {}
      Object.keys(h.cols).forEach(function (k) { var v = r[h.cols[k]]; o[k] = v == null ? '' : String(v).trim() })
      if (!o['고객명']) continue
      if (/합계|소계|총계/.test(o['고객명'])) { skip.push((i + 1) + '행 ' + o['고객명']); continue }
      out.push(o)
    }
    return { rows: out, skip: skip, cols: h.cols }
  }
  // 이미 있는 줄과 맞추기 — 고객명은 (주) · 띄어쓰기 무시. 결과: { add: [...], upd: [{row, set}], newCust: [이름] }
  function planMerge(rows, existing, custNames) {
    var cmap = {}; custNames.forEach(function (n) { cmap[cnorm(n)] = n })
    var key = function (r) { return [String(r['사업연도']), cnorm(r['고객명']), cnorm(r['건명'])].join('|') }
    var ex = {}; existing.forEach(function (r) { ex[key(r)] = r })
    var add = [], upd = [], nc = {}
    rows.forEach(function (o) {
      if (cmap[cnorm(o['고객명'])]) o['고객명'] = cmap[cnorm(o['고객명'])]; else nc[o['고객명']] = o['담당 영업']
      var e = ex[key(o)]
      if (!e) { add.push(o); return }
      var set = {}; Object.keys(o).forEach(function (k) { if (o[k] !== '' && String(o[k]) !== String(e[k] == null ? '' : e[k])) set[k] = o[k] })
      if (Object.keys(set).length) upd.push({ row: e, set: set })
    })
    return { add: add, upd: upd, newCust: Object.keys(nc).map(function (n) { return { name: n, owner: nc[n] } }) }
  }
  function custMerge(rows, existing) {
    var ex = {}; existing.forEach(function (r) { ex[cnorm(r['고객명'])] = r })
    var add = [], upd = [], seen = {}
    rows.forEach(function (o) {
      var k = cnorm(o['고객명']); if (seen[k]) return; seen[k] = 1
      var e = ex[k]
      if (!e) { add.push(o); return }
      var set = {}; Object.keys(o).forEach(function (f) { if (f !== '고객명' && o[f] && !String(e[f] || '').trim()) set[f] = o[f] })  // (이미 있는 고객은 빈 칸만 채움)
      if (Object.keys(set).length) upd.push({ row: e, set: set })
    })
    return { add: add, upd: upd }
  }
  var XLSX_URL = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js'
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve(window.XLSX)
    return new Promise(function (ok, no) { var s = document.createElement('script'); s.src = XLSX_URL; s.onload = function () { ok(window.XLSX) }; s.onerror = function () { no(new Error('엑셀 읽기 도구를 불러오지 못했어요(인터넷 확인)')) }; document.head.appendChild(s) })
  }
  function bulkImport(tab, head, existing) {
    var opp = tab === '영업기회', d = document.createElement('div'); d.className = 'sheet form'
    var yNow = Number(today().slice(0, 4)), yDef = yNow + (Number(today().slice(5, 7)) >= 10 ? 1 : 0)
    d.innerHTML = '<div class="card"><div class="fh"><h3>' + (opp ? '영업기회 엑셀 일괄 등록 — 사업계획' : '고객 엑셀 일괄 등록') + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
      '<p class="muted">' + (opp ? '사업계획 엑셀(구분 · 고객명 · PROJECT 명 · 신규여부 · 판매형태 · 계약 시기 · 인식 시기 · 등급 · 매출 · 매입 · 순매출 · 비고)을 그대로 올리세요. 칸 순서는 달라도 머리글 이름으로 찾아요. 같은 사업연도에 같은 고객 · 같은 건이 이미 있으면 새로 만들지 않고 값을 고칩니다(다른 해는 새 줄).'
        : '고객명 · 업종 · 세부 업종 · 담당 영업 · 고객 담당자 · 연락처 · 메모 머리글이 있는 엑셀을 올리세요. 이미 있는 고객은 빈 칸만 채웁니다.') + '</p>' +
      '<div class="fields">' + (opp ? '<div class="fld"><label>사업연도</label><input id="bkYear" type="number" value="' + yDef + '"></div><div class="fld"><label>금액 단위</label><span class="selw"><select id="bkUnit"><option value="1000">천원 (사업계획 양식)</option><option value="1">원</option></select></span></div>' : '') +
      '<div class="fld full"><label>엑셀 파일 (.xlsx · .xls)</label><input id="bkFile" type="file" accept=".xlsx,.xls,.xlsm,.csv"></div></div>' +
      '<div id="bkOut"></div><div class="row"><button id="bkTpl" class="left">빈 양식 내려받기</button><button id="bkCancel">닫기</button><button class="primary" id="bkGo" disabled>등록</button></div></div>'
    document.body.appendChild(d)
    $('#bkCancel', d).onclick = function () { d.remove() }
    var plan = null
    $('#bkTpl', d).onclick = function () {
      loadXlsx().then(function (X) {
        var aoa = opp ? [[$('#bkYear', d).value + '년 사업계획'], ['', '', '', '', '', '', '', '', '', '', '(단위: 천원)'], ['구분', '고객명', 'PROJECT 명', '신규여부', '판매형태', '계약 시기(예정)', '인식 시기(예정)', '등급', '매출', '매입', '순매출', '비고'],
          ['홍길동', '예시고객', '문서중앙화 구축', '신규', '직판', '3월', '27년 6월', 'C', 50000, 20000, 30000, '등급: 계약 · A · B(80%) · C(50%) · D(30%) / 신규여부: 신규 · 기존 / 판매형태: 직판 · 채널']]
          : [['고객명', '업종', '세부 업종', '담당 영업', '고객 담당자', '연락처', '메모'], ['예시고객', '금융', '은행', '홍길동', '김담당 과장', '02-000-0000', '']]
        var wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet(aoa), opp ? '사업계획' : '고객'); X.writeFile(wb, opp ? '영업기회_사업계획_양식.xlsx' : '고객_일괄등록_양식.xlsx')
      }, function (e) { toast(e.message) })
    }
    var show = function () {
      if (!plan) return
      var o = $('#bkOut', d)
      if (plan.error) { o.innerHTML = '<p class="err">' + esc(plan.error) + '</p>'; $('#bkGo', d).disabled = true; return }
      var sample = plan.add.concat(plan.upd.map(function (u) { return Object.assign({ _upd: 1 }, u.row, u.set) })).slice(0, 8)
      var cols = opp ? ['담당 영업', '고객명', '건명', '단계', '금액(원)', '순매출(원)', '예상 계약월'] : ['고객명', '업종', '세부 업종', '담당 영업', '고객 담당자']
      o.innerHTML = '<div class="warnbox" style="background:#eef4ff;border-color:#c5d6fb;color:#1a3d8f">새로 ' + plan.add.length + '건 · 고칠 것 ' + plan.upd.length + '건' + (plan.newCust ? ' · 고객 탭에 새 고객 ' + plan.newCust.length + '곳' : '') + (plan.skip.length ? ' · 건너뜀 ' + plan.skip.length + '줄' : '') +
        (opp ? ' · 매출 합계 ' + money(plan.add.concat(plan.upd.map(function (u) { return Object.assign({}, u.row, u.set) })).reduce(function (s, r) { return s + (Number(r['금액(원)']) || 0) }, 0)) : '') + '</div>' +
        '<div class="tblwrap"><table class="tbl"><tr><th></th>' + cols.map(function (c) { return '<th>' + esc(c) + '</th>' }).join('') + '</tr>' + sample.map(function (r) { return '<tr><td>' + (r._upd ? '고침' : '새로') + '</td>' + cols.map(function (c) { return '<td' + (/\(원\)/.test(c) ? ' class="num"' : '') + '>' + esc(/\(원\)/.test(c) && r[c] !== '' ? Number(r[c]).toLocaleString('ko-KR') : r[c] || '') + '</td>' }).join('') + '</tr>' }).join('') + '</table></div>' +
        (plan.add.length + plan.upd.length > 8 ? '<p class="muted">… 외 ' + (plan.add.length + plan.upd.length - 8) + '건</p>' : '') +
        (plan.newCust && plan.newCust.length ? '<p class="muted">새 고객: ' + esc(plan.newCust.map(function (c) { return c.name }).join(', ')) + '</p>' : '') +
        (plan.skip.length ? '<details><summary class="muted">건너뛴 줄 ' + plan.skip.length + '</summary><p class="muted">' + esc(plan.skip.join(' / ')) + '</p></details>' : '')
      $('#bkGo', d).disabled = !(plan.add.length + plan.upd.length + (plan.newCust ? plan.newCust.length : 0))
    }
    var read = function () {
      var f = $('#bkFile', d).files[0]; if (!f) return
      $('#bkOut', d).innerHTML = '<p class="muted">읽는 중…</p>'
      Promise.all([loadXlsx(), f.arrayBuffer(), loadLists()]).then(function (a) {
        var wb = a[0].read(a[1], { type: 'array' }), best = null
        wb.SheetNames.forEach(function (n) {  // (머리글을 찾는 첫 시트)
          if (best) return
          var aoa = a[0].utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })
          var p = opp ? planRows(aoa, { year: Number($('#bkYear', d).value) || yDef, unit: Number($('#bkUnit', d).value), stages: a[2]['단계'], prob: a[2]._prob }) : custRows(aoa)
          if (!p.error) { p.sheet = n; best = p }
        })
        if (!best) { plan = { error: '머리글 줄을 찾지 못했어요 — ' + (opp ? '「고객명」 · 「PROJECT 명」 · 「매출」' : '「고객명」') + ' 머리글이 있어야 해요' }; show(); return }
        var m = opp ? planMerge(best.rows, existing, a[2]['고객']) : custMerge(best.rows, existing)
        plan = Object.assign(m, { skip: best.skip })
        show()
      }, function (e) { plan = { error: e.message }; show() })
    }
    $('#bkFile', d).onchange = read
    if (opp) { $('#bkYear', d).onchange = read; $('#bkUnit', d).onchange = read }
    $('#bkGo', d).onclick = function () {
      var b = this; b.disabled = true; b.textContent = '등록 중…'
      var who = auth.me.name + '(화면)', now = today()
      var toRow = function (hd, o) { return hd.map(function (h) { var v = h in o ? o[h] : ''; return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v }) }
      var jobs = Promise.resolve()
      if (opp && plan.newCust.length) jobs = jobs.then(function () {
        return loadLists().then(function (L) {
          var rows = plan.newCust.map(function (c) { return toRow(L._custHead, { '고객명': c.name, '담당 영업': c.owner, '메모': '영업 중 — ' + $('#bkYear', d).value + ' 사업계획에서 등록', '등록일': now }) })
          return api('/values/' + rng('고객', 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: rows } })
        })
      })
      if (plan.add.length) jobs = jobs.then(function () {
        var rows = plan.add.map(function (o) { return toRow(head, Object.assign(opp ? { '수정일': now, '단계 변경일': now, '진행 상황': o['진행 상황'] || $('#bkYear', d).value + ' 사업계획 엑셀에서 등록' } : { '등록일': now }, o)) })
        return api('/values/' + rng(tab, 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: rows } })
      })
      if (plan.upd.length) jobs = jobs.then(function () {
        var data = plan.upd.map(function (u) { var o = Object.assign({}, u.row, u.set, opp ? { '수정일': now } : {}); return { range: "'" + tab + "'!A" + u.row._row, values: [toRow(head, o)] } })
        return api('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data: data } })
      })
      jobs.then(function () {
        var msg = '엑셀 일괄 등록: 새로 ' + plan.add.length + '건 · 고침 ' + plan.upd.length + '건' + (opp && plan.newCust.length ? ' · 새 고객 ' + plan.newCust.length + '곳' : '') + (opp ? ' (사업연도 ' + $('#bkYear', d).value + ')' : '')
        append('변경기록', [nowKst(), who, tab, '', msg]).catch(function () {})
        lists = null; d.remove(); toast(msg); showTab(tab)
      }, function (e) { b.disabled = false; b.textContent = '등록'; if (e.message !== 'auth') toast('등록하지 못했어요 — ' + e.message) })
    }
  }
  // 영업기회 — 넓은 화면에서는 표로 한눈에(영업 중인 업체 일괄)
  function oppTable(xs) {
    if (!xs.length) return '<p class="muted">없어요.</p>'
    var C = [['담당 영업', '담당'], ['고객명', '고객명'], ['건명', 'PROJECT 명'], ['신규여부', '신규'], ['판매형태', '판매'], ['예상 계약월', '계약 시기'], ['인식 시기', '인식 시기'], ['단계', '등급'], ['금액(원)', '매출'], ['매입(원)', '매입'], ['순매출(원)', '순매출'], ['비고', '비고'], ['진행 상황', '진행 상황'], ['다음 할 일', '다음 할 일']]
    return '<div class="tblwrap"><table class="tbl opp"><tr>' + C.map(function (c) { return '<th>' + c[1] + '</th>' }).join('') + '</tr>' + xs.map(function (r) {
      return '<tr data-row="' + r._row + '">' + C.map(function (c) {
        var v = r[c[0]]; if (c[0] === '단계' || c[0] === '등급') return '<td><span class="badge b-' + bc(v) + '">' + esc(v) + '</span></td>'
        if (c[0] === '고객명') return '<td><b>' + esc(v) + '</b> <button class="cust" data-cust="' + esc(v) + '">›</button></td>'
        return '<td' + (/진행 상황|이슈|다음 할 일|건명|비고/.test(c[0]) ? ' class="wrap"' : /\(원\)$/.test(c[0]) ? ' class="num"' : '') + '>' + (c[0] === '확률(%)' && v !== '' ? esc(v) + '%' : val(c[0], v)) + '</td>'
      }).join('') + '</tr>'
    }).join('') + '</table></div>'
  }

  // ---------- 고객 한눈에 — 계약 · 유지보수 · 계산서 · 영업기회 · CS · 이슈 · 일정을 한 화면에, 누르면 고치기 ----------
  var CTABS = ['고객', '계약', '유지보수', '수금', '영업기회', '지원이력', '이슈', '일정', '영업활동']
  function showCustomer(name) {
    var d = $('#cview') || document.createElement('div'); d.id = 'cview'; d.className = 'sheet wide'
    if (!d.parentNode) { d.innerHTML = '<div class="card"><p class="muted">불러오는 중…</p></div>'; document.body.appendChild(d) }
    d.onclick = function (e) { if (e.target === d) d.remove() }
    readMany(CTABS).then(function (D) {
      var of = function (t) { return D[t].rows.filter(function (r) { return r['고객명'] === name }) }
      var c = of('고객')[0] || null, K = of('계약'), M = of('유지보수'), B = of('수금'), O = of('영업기회'), S = of('지원이력'), I = of('이슈'), E = of('일정'), A = of('영업활동')
      var by = function (k, desc) { return function (a, b) { var x = String(a[k] || ''), y = String(b[k] || ''); return desc ? y.localeCompare(x) : x.localeCompare(y) } }
      K.sort(by('계약일', true)); M.sort(function (a, b) { return LIVE(b) - LIVE(a) || String(b['종료일']).localeCompare(String(a['종료일'])) })
      markM(M)
      var best = M.map(function (r) { return r._s }).sort(function (a, b) { return MRANK.indexOf(a) - MRANK.indexOf(b) })[0] || '미계약'
      var yr = today().slice(0, 4), BY = B.filter(function (r) { return String(r['청구 예정일']).slice(0, 4) === yr })
      var paid = function (r) { return r['상태'] === '발행 완료' || r['상태'] === '수금 완료' }
      var later = B.filter(function (r) { return String(r['청구 예정일']).slice(0, 4) > yr && !paid(r) })
      var live = M.filter(LIVE)
      var tbl = function (tab, rows, cols, empty) {
        if (!rows.length) return '<p class="muted small">' + (empty || '없어요') + '</p>'
        return '<div class="tblwrap"><table class="tbl click"><tr>' + cols.map(function (c) { return '<th>' + esc(c[1]) + '</th>' }).join('') + '</tr>' + rows.map(function (r) {
          return '<tr data-tab="' + tab + '" data-row="' + r._row + '">' + cols.map(function (c) {
            var v = typeof c[0] === 'function' ? c[0](r) : val(c[0], r[c[0]])
            return '<td' + (c[2] ? ' class="' + c[2] + '"' : '') + '>' + v + '</td>'
          }).join('') + '</tr>'
        }).join('') + '</table></div>'
      }
      var badge = function (k) { return function (r) { return r[k] ? '<span class="badge b-' + bc(r[k]) + '">' + esc(k === '_s' ? mlabel(r[k]) : r[k]) + '</span>' : '' } }
      var sec = function (title, add, body) { return '<section><div class="sh"><h4>' + title + '</h4>' + (add ? '<button class="mini" data-add="' + add[0] + '">＋ ' + add[1] + '</button>' : '') + '</div>' + body + '</section>' }
      var info = c ? [['업종', [c['업종'], c['세부 업종']].filter(Boolean).join(' · ')], ['지역', c['지역']], ['담당 영업', c['담당 영업']], ['고객 담당자', c['고객 담당자']], ['연락처', c['연락처']], ['최근 CS', c['최근 CS']], ['메모', c['메모']]]
        .filter(function (x) { return String(x[1] || '').trim() }).map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd>' }).join('') : ''
      var h = '<div class="card"><div class="ctop"><div><h3>' + esc(name) + ' <span class="badge b-' + bc(best) + '">' + esc(mlabel(best)) + '</span></h3>' +
        '<p class="file">' + (c ? '고객 탭 ' + c._row + '행' : '고객 탭에 없는 이름이에요') + '</p></div><span class="sp"></span>' +
        (c ? '<button data-edit="고객">고객 정보 고치기</button>' : '') + '<button class="icon xbtn" id="cvClose" title="닫기 (Esc)">✕</button></div>' +
        '<div class="kpi c5">' +
        '<div><span>계약</span><b>' + K.length + '건<small>' + money(sumOf(K, '계약금액(원)')) + '</small></b></div>' +
        '<div><span>유지보수(계약 중)</span><b>' + (live.length ? money(sumOf(live, '금액(원/년)')) + '<small>/년</small>' : '—') + '</b></div>' +
        '<div><span>' + yr + '년 계산서</span><b>' + money(sumOf(BY.filter(paid), '금액(원)')) + '<small>발행 / ' + money(sumOf(BY.filter(function (r) { return !paid(r) && r['상태'] !== '계약 시작 전' }), '금액(원)')) + ' 남음</small></b></div>' +
        '<div><span>내년 이후 발행 예정</span><b>' + (later.length ? later.length + '건<small>' + money(sumOf(later, '금액(원)')) + '</small>' : '—') + '</b></div>' +
        '<div><span>영업 · CS</span><b>' + O.length + '<small>기회</small> ' + S.filter(function (r) { return r['상태'] !== '완료' }).length + '<small>CS 진행</small> ' + I.filter(function (r) { return r['상태'] !== '닫힘' }).length + '<small>이슈</small></b></div></div>' +
        (info ? '<dl class="cinfo">' + info + '</dl>' : '') +
        '<div class="cols">' +
        sec('계약 ' + K.length + '건', ['계약', '계약'], tbl('계약', K, [['계약일', '계약일', 'nw'], ['계약명', '계약명', 'wrap'], ['제품', '제품', 'wrap'], ['계약금액(원)', '금액'], ['무상 종료일', '무상 종료', 'nw']])) +
        sec('유지보수 ' + M.length + '건', ['유지보수', '유지보수'], tbl('유지보수', M, [[badge('_s'), '상태'], [function (r) { return esc(r['유지보수 계약명'] || r['제품'] || '') }, '계약명', 'wrap'], [function (r) { return esc([r['시작일'], r['종료일']].filter(Boolean).join(' ~ ')) }, '기간', 'nw'], ['금액(원/년)', '연 금액'], ['청구 주기', '청구']])) +
        sec('계산서 — ' + yr + '년 · 이후', ['수금', '계산서'], tbl('수금', BY.concat(later).sort(by('청구 예정일')), [['청구 예정일', '예정일', 'nw'], ['건명', '건명', 'wrap'], ['금액(원)', '금액'], [badge('상태'), '상태']], '올해 이후 계산서가 없어요')) +
        sec('영업기회 ' + O.length + '건', ['영업기회', '영업기회'], tbl('영업기회', O, [[badge('단계'), '등급'], ['사업연도', '연도'], ['건명', '건명', 'wrap'], ['금액(원)', '매출'], ['예상 계약월', '계약 시기', 'nw'], ['진행 상황', '진행 상황', 'wrap']])) +
        sec('CS 지원 ' + S.length + '건', ['지원이력', 'CS 기록'], tbl('지원이력', S.sort(by('날짜', true)), [['날짜', '날짜', 'nw'], ['유형', '유형'], ['요청 내용', '요청 내용', 'wrap'], ['담당', '담당'], [badge('상태'), '상태']])) +
        sec('이슈 ' + I.length + '건', ['이슈', '이슈'], tbl('이슈', I.sort(by('등록일', true)), [['등록일', '등록일', 'nw'], ['이슈', '이슈', 'wrap'], ['담당', '담당'], [badge('상태'), '상태']])) +
        sec('일정 · 활동', ['일정', '일정'], tbl('일정', E.filter(function (r) { return String(r['날짜']) >= today() }).sort(by('날짜')), [['날짜', '날짜', 'nw'], ['유형', '유형'], ['내용', '내용', 'wrap'], ['담당 영업', '담당']], '다가오는 일정이 없어요') +
          tbl('영업활동', A.sort(by('날짜', true)).slice(0, 5), [['날짜', '날짜', 'nw'], ['유형', '유형'], ['내용', '최근 활동', 'wrap']], '활동 기록이 없어요')) +
        '</div></div>'
      d.innerHTML = h
      var refresh = function () { showCustomer(name); if (CTABS.indexOf(view) >= 0) showTab(view) }
      $('#cvClose', d).onclick = function () { d.remove() }
      d.querySelector('.card').onclick = function (e) {
        var ed = e.target.closest('[data-edit]'); if (ed) { openForm('고객', D['고객'].head, c, null, refresh); return }
        var ad = e.target.closest('[data-add]'); if (ad) { var tb = ad.getAttribute('data-add'); openForm(tb, D[tb].head, null, { '고객명': name, '담당 영업': c && c['담당 영업'] || undefined }, refresh); return }
        var tr = e.target.closest('tr[data-row]'); if (!tr || e.target.closest('a')) return
        var tb2 = tr.getAttribute('data-tab'), r = D[tb2].rows.filter(function (x) { return String(x._row) === tr.getAttribute('data-row') })[0]
        if (r && FORM[tb2]) openForm(tb2, D[tb2].head, r, null, refresh)
      }
    }, function (e) { d.remove(); if (e.message !== 'auth' && e.message !== 'access') toast('불러오지 못했어요 — ' + e.message) })
  }
  var MRANK = ['만료 임박', '계약 중', '기간 만료', '무상', '미계약', '해지(이전 계약)']
  // 화면 이름 — 시트에는 짧은 값(계약 중 · 무상 · 미계약 · 해지(이전 계약))이 그대로 들어 있다
  var MORDER = ['계약 중', '무상', '미계약', '만료 임박', '기간 만료', '해지(이전 계약)']
  var MLABEL = { '계약 중': '유상 유지보수', '무상': '무상 유지보수', '미계약': '유지보수 미계약', '해지(이전 계약)': '기타' }
  function mlabel(s) { return MLABEL[s] || s }
  // 화면에 보이는 유지보수 상태(r._s) — 시트 「상태」는 그대로 두고, 날짜로 판정:
  //  계약 중 · 무상인데 종료일이 지났으면 「기간 만료」, 60일 안에 끝나면 「만료 임박」(같은 고객의 다음 계약이 이어 있으면 빼고)
  function markM(rows) {
    var t = today(), lim = new Date(Date.parse(t) + 60 * 864e5).toISOString().slice(0, 10), by = {}
    rows.forEach(function (r) { (by[r['고객명']] = by[r['고객명']] || []).push(r) })
    rows.forEach(function (r) {
      var s = r['상태'] || '미계약', e = String(r['종료일'] || '').slice(0, 10)
      r._s = s
      if (!/^(계약 중|무상)$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) return
      var next = by[r['고객명']].some(function (x) { return x !== r && /^(계약 중|무상)$/.test(x['상태']) && String(x['시작일'] || '') > e })
      if (next) return
      if (e < t) r._s = '기간 만료'
      else if (e <= lim) r._s = '만료 임박'
    })
    return rows
  }
  function LIVE(r) { return r['상태'] === '계약 중' || r['상태'] === '기간 만료' ? 1 : 0 }
  function dayLabel(d) {
    var x = new Date(String(d) + 'T00:00:00'); if (isNaN(x)) return String(d)
    var diff = Math.round((x - new Date(today() + 'T00:00:00')) / 864e5)
    return String(d) + ' (' + '일월화수목금토'[x.getDay()] + ')' + (diff === 0 ? ' · 오늘' : diff === 1 ? ' · 내일' : diff < 0 ? ' · 지남' : '')
  }

  // ---------- 직접 입력 · 고치기 ----------
  // 탭별 입력 칸(머리글 중 이것만 보이고, 나머지 칸은 있는 값을 그대로 둔다). 고르기 값은 「목록」 탭 · 고객명은 「고객」 탭에서.
  var FORM = {
    '일정': ['캘린더', '날짜', '시작', '끝', '고객명', '담당 영업', '유형', '내용', '장소', '상태', '메모'],
    '고객': ['고객명', '업종', '세부 업종', '지역', '담당 영업', '고객 담당자', '연락처', '검수일', '메모'],
    '계약': ['고객명', '계약명', '제품', '계약금액(원)', '매입금액(원)', '인건비(원)', 'H/W(원)', '계약일', '계약 종료일', '검수일', '무상 종료일', '유지보수 금액(원/년)', '청구 주기', '다음 수금일', '납품사', '계약 규모', '메모'],
    '유지보수': ['고객명', '유지보수 계약명', '제품', '연도', '금액(원/년)', '전년 금액(원)', '매입금액(원)', '계약사', '자동연장', '계약일', '검수일', '시작일', '종료일', '엔지니어', '조건', '청구 주기', '계산서 메일', '발행 방법', '상태', '구축비(원)', '메모'],
    '수금': ['고객명', '건명', '회차', '금액(원)', '청구 예정일', '수금일', '상태'],
    '영업활동': ['날짜', '고객명', '담당 영업', '유형', '내용', '다음 할 일'],
    '이슈': ['등록일', '고객명', '이슈', '구분', '담당', '상태'],
    '지원이력': ['날짜', '고객명', '유형', '제품', '요청자', '요청 내용', '조치', '담당', '상태', '완료일'],
    '영업기회': ['사업연도', '담당 영업', '고객명', '건명', '제품', '신규여부', '판매형태', '단계', '확률(%)', '금액(원)', '매입(원)', '순매출(원)', '예상 계약월', '인식 시기', '최초 컨택일', '고객 담당자', '연락처', '진행 상황', '이슈', '다음 할 일', '비고'],
    '회의록': ['날짜', '고객명', '제목', '참석자', '요약', '후속 조치']
  }
  var ADDLABEL = { '일정': '일정 등록', '고객': '고객 등록', '계약': '계약 입력', '유지보수': '유지보수 입력', '수금': '계산서 · 수금 입력', '영업활동': '활동 남기기', '이슈': '이슈 등록', '지원이력': 'CS 기록 남기기', '영업기회': '영업기회 등록', '회의록': '회의록 등록' }
  var PICK = { '업종': '업종', '세부 업종': '세부 업종', '담당 영업': '담당 영업', '담당': '담당 영업', '청구 주기': '청구 주기', '자동연장': '자동연장' }
  var PICK_BY = { '유지보수': { '상태': '유지보수 상태' }, '수금': { '상태': '수금 상태' }, '영업활동': { '유형': '활동 유형' }, '일정': { '유형': '일정 유형', '상태': '일정 상태', '캘린더': ['영업', 'CS'] }, '이슈': { '상태': ['열림', '닫힘'] }, '영업기회': { '단계': '단계', '신규여부': '신규여부', '판매형태': '판매형태' }, '지원이력': { '유형': 'CS 유형', '상태': 'CS 상태' } }
  var DATES = /^(최초 컨택일|완료일|날짜|등록일|계약일|검수일|무상 종료일|다음 수금일|계약 종료일|시작일|종료일|청구 예정일|수금일)$/
  var WIDE = /^(비고|요약|후속 조치|진행 상황|내용|메모|요청 내용|조치|이슈|조건|발행 방법|다음 할 일|계약 규모)$/
  var lists = null
  function loadLists() {
    if (lists) return Promise.resolve(lists)
    return readMany(['목록', '고객', '단계']).then(function (d) {
      lists = { '고객': d['고객'].rows.map(function (r) { return r['고객명'] }).filter(Boolean), _custHead: d['고객'].head, _custRows: d['고객'].rows }
      var st = d['단계'].rows.slice().sort(function (a, b) { return Number(a['순서']) - Number(b['순서']) })
      lists['단계'] = st.map(function (x) { return x['단계'] }); lists._prob = {}; st.forEach(function (x) { lists._prob[x['단계']] = x['확률(%)'] })
      d['목록'].head.forEach(function (h) { if (h) lists[h] = d['목록'].rows.map(function (r) { return r[h] }).filter(function (x) { return String(x).trim() }) })
      return lists
    }, function () { lists = { '고객': [] }; return lists })
  }
  function openForm(tab, head, r, preset, done, host, extra) {
    extra = extra || {}
    loadLists().then(function (L) {
      var fields = FORM[tab].filter(function (h) { return head.indexOf(h) >= 0 })
      var opts = function (h) {
        if (h === '고객명') return L['고객']
        var p = (PICK_BY[tab] || {})[h] || PICK[h]
        return Array.isArray(p) ? p : (p ? L[p] || [] : null)
      }
      var d = host || document.createElement('div'); d.className = 'sheet form'
      d.innerHTML = '<div class="card"><div class="fh"><h3>' + esc(extra.title || (r ? tab + ' 고치기' : (ADDLABEL[tab] || tab + ' 입력'))) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' + (r ? '<p class="file">' + esc(tab) + ' 탭 ' + r._row + '행</p>' : '') + '<div class="fields">' +
        fields.map(function (h, i) {
          var v = preset && preset[h] != null ? preset[h] : r ? r[h] : (tab === '영업기회' && h === '사업연도' ? String(+today().slice(0, 4) + (+today().slice(5, 7) >= 11 ? 1 : 0)) : tab === '일정' && h === '상태' ? '예정' : tab === '지원이력' && h === '상태' ? '접수' : tab === '영업기회' && h === '단계' ? (L['단계'][0] || '') : tab === '영업기회' && h === '확률(%)' ? (L._prob[L['단계'][0]] || '') : h === '최초 컨택일' ? today() : (/^(담당 영업|담당)$/.test(h) ? auth.me.name : (DATES.test(h) && /^(날짜|등록일)$/.test(h) ? today() : (tab === '유지보수' && h === '연도' ? today().slice(0, 4) : ''))))
          var o = opts(h), id = 'f' + i
          var type = DATES.test(h) ? 'date' : (/^(시작|끝)$/.test(h) ? 'time' : (/\((원|원\/년|%)\)$/.test(h) ? 'number' : 'text'))
          // 정해진 목록(상태 · 단계 · 유형 · 업종 …)은 고르기 상자 — 지금 값과 상관없이 모든 선택지가 보인다. 고객명 · 담당은 새 이름도 칠 수 있게 그대로.
          var sel = o && h !== '고객명' && h !== '담당'
          var input = sel ? '<select id="' + id + '"><option value=""></option>' + (String(v) !== '' && o.indexOf(String(v)) < 0 ? [String(v)] : []).concat(o).map(function (x) { return '<option value="' + esc(x) + '"' + (String(x) === String(v) ? ' selected' : '') + '>' + esc(tab === '유지보수' && h === '상태' && MLABEL[x] ? MLABEL[x] + ' (' + x + ')' : x) + '</option>' }).join('') + '</select>'
            : WIDE.test(h) ? '<textarea id="' + id + '" rows="' + (/^(진행 상황|요청 내용|조치|메모)$/.test(h) ? 3 : 2) + '">' + esc(v) + '</textarea>'
            : '<input id="' + id + '" type="' + type + '"' + (o ? ' list="l' + i + '"' : '') + (type === 'number' ? ' inputmode="numeric" step="1"' : '') + ' value="' + esc(v) + '" autocomplete="off">' +
              (o ? '<datalist id="l' + i + '">' + o.slice(0, 400).map(function (x) { return '<option value="' + esc(x) + '">' }).join('') + '</datalist>' : '')
          return '<div class="fld' + (WIDE.test(h) ? ' full' : '') + '"><label for="' + id + '">' + esc(tab === '영업기회' && h === '단계' ? '등급(단계)' : tab === '영업기회' && h === '금액(원)' ? '매출(원)' : tab === '영업기회' && h === '예상 계약월' ? '계약 시기(예정)' : h) + (tab === '영업기회' && h === '단계' ? ' <small>(D 30% · C 50% · B 80% · A 계약 확실)</small>' : '') + (tab === '계약' && h === '계약 종료일' ? ' <small class="req">*필수</small>' : '') + (tab === '계약' && h === '무상 종료일' ? ' <small>(검수일 → 계약 종료일 → 계약일 순으로 1년 저절로 — 직접 고쳐도 돼요)</small>' : h === '검수일' ? ' <small>(선택 — 있으면 무상 기간은 이 날부터 1년)</small>' : '') + (h === '고객명' && tab !== '고객' ? ' <small>(고객 탭 이름에서 고르기)</small>' : '') + '</label>' + input + '</div>'
        }).join('') + '</div>' +
        (extra.note ? '<p class="hint">' + esc(extra.note) + '</p>' : '') +
        '<div class="row">' + (extra.back ? '<button id="fBack" class="left">← 영업기회로 돌아가기</button>' : '') + (tab === '영업기회' ? '<button id="toK" class="left">계약으로 전환 →</button>' : '') +
        '<button id="fCancel">취소</button><button class="primary" id="fSave">' + (extra.saveLabel || (r ? '고친 내용 저장' : '저장')) + '</button></div></div>'
      if (!host) document.body.appendChild(d)
      d.querySelector('.card').scrollTop = 0
      var collect = function () {
        var got = {}
        fields.forEach(function (h, i) {
          var x = String($('#f' + i, d).value).trim()
          if (x !== '' && /\((원|원\/년|%)\)$/.test(h)) x = Number(x.replace(/[,원\s]/g, ''))
          got[h] = x
        })
        return got
      }
      if (extra.back) $('#fBack', d).onclick = extra.back
      if (tab === '영업기회') {
        // 순매출 = 매출 - 매입(비어 있거나 저절로 넣은 값일 때만)
        var ai = fields.indexOf('금액(원)'), bi = fields.indexOf('매입(원)'), ni = fields.indexOf('순매출(원)'), na = { v: '' }
        var net = function () { if (ni < 0 || ai < 0) return; var N = $('#f' + ni, d); if (N.value !== '' && N.value !== na.v) return; var a = +$('#f' + ai, d).value || 0, b = bi >= 0 ? +$('#f' + bi, d).value || 0 : 0; na.v = a ? String(a - b) : ''; N.value = na.v }
        ;[ai, bi].forEach(function (k) { if (k >= 0) $('#f' + k, d).addEventListener('input', net) })
        // 계약으로 전환 — 같은 창이 계약 입력으로 바뀌고, 「← 영업기회로」로 돌아온다(적은 값 그대로)
        $('#toK', d).onclick = function () {
          var cur = collect()
          if (!cur['고객명']) { toast('고객명을 넣어 주세요'); return }
          api('/values/' + rng('계약', 'A1:Z1')).then(function (j) {
            var kh = ((j.values || [])[0] || []).map(function (x) { return String(x).trim() })
            var kp = { '고객명': cur['고객명'], '계약명': cur['건명'], '제품': cur['제품'], '계약금액(원)': cur['금액(원)'], '매입금액(원)': cur['매입(원)'], '계약일': today(),
              '메모': ['영업기회에서 전환', cur['인식 시기'] && '인식 시기 ' + cur['인식 시기'], cur['비고']].filter(Boolean).join(' · ') }
            openForm('계약', kh, null, kp, done, d, {
              title: '계약 등록 — 영업기회에서 전환', note: '저장하면 계약 탭에 새 줄이 생기고, 이 영업기회는 「계약」 단계로 바뀝니다.', saveLabel: '계약 등록',
              back: function () { openForm('영업기회', head, r, cur, done, d) },
              opp: { head: head, r: r, cur: cur }
            })
          }, function (e) { if (e.message !== 'auth') toast('계약 탭을 읽지 못했어요 — ' + e.message) })
        }
      }
      if (tab === '계약') {  // 무상 종료일 — 계약 종료일이 있으면 그 다음 날부터 1년, 없으면 계약일부터 1년. 비어 있거나 저절로 넣은 값일 때만 바꾼다(손으로 고친 값은 그대로)
        var ci = fields.indexOf('계약일'), ei = fields.indexOf('계약 종료일'), fi = fields.indexOf('무상 종료일'), gi = fields.indexOf('검수일'), auto = ''
        var calc = function () {  // 검수일(그날부터 1년) → 계약 종료일(다음 날부터 1년) → 계약일(그날부터 1년)
          var g = gi >= 0 ? $('#f' + gi, d).value : '', e = ei >= 0 ? $('#f' + ei, d).value : '', c0 = ci >= 0 ? $('#f' + ci, d).value : ''
          return g ? yearAfter(g, -1) : e ? yearAfter(e, 0) : c0 ? yearAfter(c0, -1) : ''
        }
        if (fi >= 0) {
          var fx = $('#f' + fi, d)
          var upd = function () { if (fx.value === '' || fx.value === auto) { auto = calc(); fx.value = auto } }
          ;[ci, ei].forEach(function (k) { if (k >= 0) $('#f' + k, d).addEventListener('change', upd) })
          if (gi >= 0) $('#f' + gi, d).addEventListener('change', function () { if (this.value) { auto = calc(); fx.value = auto } else upd() })  // 검수일을 넣으면 그 기준이 먼저
          if (!r) upd()
        }
      }
      if (tab === '유지보수') {  // 무상 줄 — 검수일을 넣으면 시작일 = 검수일, 종료일 = 검수일부터 1년(비어 있거나 저절로 넣은 값일 때만)
        var g2 = fields.indexOf('검수일'), s2 = fields.indexOf('시작일'), e2 = fields.indexOf('종료일'), st2 = fields.indexOf('상태'), a2 = { s: '', e: '' }
        if (g2 >= 0) $('#f' + g2, d).addEventListener('change', function () {
          var g = this.value; if (!g || (st2 >= 0 && $('#f' + st2, d).value !== '무상')) return
          var S = $('#f' + s2, d), E = $('#f' + e2, d)
          if (S.value === '' || S.value === a2.s) S.value = a2.s = g
          if (E.value === '' || E.value === a2.e || (r && r['상태'] === '무상')) E.value = a2.e = yearAfter(g, -1)
        })
      }
      if (tab === '영업기회') {  // 단계를 바꾸면 확률도 단계표 값으로
        var si = fields.indexOf('단계'), pi = fields.indexOf('확률(%)')
        if (si >= 0 && pi >= 0) $('#f' + si, d).onchange = function () { var p = L._prob[this.value]; if (p !== undefined && p !== '') $('#f' + pi, d).value = p }
      }
      $('#fCancel', d).onclick = function () { d.remove() }
      d.onclick = function (e) { if (e.target === d) d.remove() }
      $('#fSave', d).onclick = function () {
        var got = collect()
        if (tab === '영업기회' && head.indexOf('등급') >= 0) got['등급'] = got['단계']
        var need = tab === '고객' ? '고객명' : (tab === '일정' ? '날짜' : '고객명')
        if (!got[need]) { toast(need + '을(를) 넣어 주세요'); return }
        if (tab === '계약' && !r && fields.indexOf('계약 종료일') >= 0 && !got['계약 종료일']) { toast('계약 종료일을 넣어 주세요(필수)'); $('#f' + fields.indexOf('계약 종료일'), d).focus(); return }
        if (tab === '일정' && !got['내용'] && !got['고객명']) { toast('고객명이나 내용을 넣어 주세요'); return }
        var newCust = got['고객명'] && tab !== '고객' && L['고객'].indexOf(got['고객명']) < 0
        if (newCust && tab === '지원이력') { if (!confirm('「' + got['고객명'] + '」은 고객 탭에 없는 업체예요.\n고객 탭에도 새 고객으로 등록하고 저장할까요?')) return }
        else if (newCust && (tab === '영업기회' || extra.opp)) { if (!confirm('「' + got['고객명'] + '」은 고객 탭에 없는 업체예요.\n고객 탭에도 새 고객(영업 중)으로 등록하고 저장할까요?')) return }
        else if (newCust && !confirm('「' + got['고객명'] + '」은 고객 탭에 없는 이름이에요. 그대로 저장할까요?')) return
        if (tab === '고객' && !r && L['고객'].indexOf(got['고객명']) >= 0) { toast('이미 있는 고객이에요 — 목록에서 눌러 고쳐 주세요'); return }
        var row = head.map(function (h) {
          if (h in got) return got[h]
          if (r) return r[h] == null ? '' : r[h]
          return /^(등록일|수정일)$/.test(h) ? today() : ''
        })
        if (r && head.indexOf('수정일') >= 0) row[head.indexOf('수정일')] = today()
        try { row = row.map(function (v, i) { return DATE_HEAD.test(head[i]) && v !== '' ? toSerial(v) : v }) } catch (err) { toast(err.message); return }
        $('#fSave', d).disabled = true
        var what = fields.filter(function (h) { return !r || String(r[h] == null ? '' : r[h]) !== String(got[h]) }).map(function (h) { return h + '=' + got[h] }).join(' · ')
        if (r && !what) { d.remove(); return }
        var save = r
          ? api('/values/' + rng(tab, 'A' + r._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [row] } }).then(function () { return r._row })
          : append(tab, row).then(function (j) { var m = /![A-Z]+(\d+)/.exec((j.updates || {}).updatedRange || ''); return m ? m[1] : '' })
        // CS 기록은 고객 정보에도 — 「최근 CS」 칸을 바꾸고, 처음 보는 요청자는 고객 담당자에 덧붙인다(없는 고객이면 새로 등록)
        if (tab === '지원이력' && !newCust) save = save.then(function (n) {
          var cr = L._custRows.filter(function (x) { return x['고객명'] === got['고객명'] })[0]; if (!cr) return n
          var upd = { '최근 CS': [got['날짜'], got['유형'], String(got['요청 내용'] || '').slice(0, 60), got['상태'] && '(' + got['상태'] + ')'].filter(Boolean).join(' · ') }
          if (got['요청자'] && String(cr['고객 담당자'] || '').indexOf(got['요청자']) < 0) upd['고객 담당자'] = (cr['고객 담당자'] ? cr['고객 담당자'] + ' / ' : '') + got['요청자'] + '(CS)'
          var newer = !cr['최근 CS'] || String(cr['최근 CS']).slice(0, 10) <= String(got['날짜'])
          if (!newer) delete upd['최근 CS']; if (!Object.keys(upd).length) return n
          var crow = L._custHead.map(function (h) { var v = h in upd ? upd[h] : (cr[h] == null ? '' : cr[h]); return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v })
          return api('/values/' + rng('고객', 'A' + cr._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [crow] } }).then(function () {
            append('변경기록', [nowKst(), auth.me.name + '(화면)', '고객', cr._row, '고침(CS 기록에서): ' + Object.keys(upd).map(function (k) { return k + '=' + upd[k] }).join(' · ').slice(0, 300)]).catch(function () {}); lists = null; return n })
        })
        // 계약의 무상 종료일이 바뀌면 그 고객의 「무상」 유지보수 줄 종료일(과 검수일)도 맞춘다
        if (tab === '계약' && got['무상 종료일'] && (!r || String(r['무상 종료일'] || '') !== String(got['무상 종료일']))) save = save.then(function (n) {
          return readTab('유지보수').then(function (t) {
            var hit = t.rows.filter(function (x) { return x['고객명'] === got['고객명'] && x['상태'] === '무상' })
            return Promise.all(hit.map(function (x) {
              var upd = { '종료일': got['무상 종료일'] }; if (got['검수일'] && t.head.indexOf('검수일') >= 0) { upd['검수일'] = got['검수일']; upd['시작일'] = got['검수일'] }
              var row = t.head.map(function (h) { var v = h in upd ? upd[h] : (x[h] == null ? '' : x[h]); return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v })
              return api('/values/' + rng('유지보수', 'A' + x._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [row] } }).then(function () {
                append('변경기록', [nowKst(), auth.me.name + '(화면)', '유지보수', x._row, '고침(계약 무상 종료일에서): ' + Object.keys(upd).map(function (k) { return k + '=' + upd[k] }).join(' · ')]).catch(function () {})
                toast('유지보수 ' + x._row + '행 무상 기간도 ' + got['무상 종료일'] + '까지로 맞췄어요')
              })
            }))
          }).then(function () { return n }, function () { return n })
        })
        if (extra.opp && got['무상 종료일']) save = save.then(function (n) {  // 새 계약 → 고객 탭에 「무상 유지보수」로 보이게 무상 줄 하나
          var s0 = got['검수일'] || (got['계약 종료일'] ? new Date(Date.parse(got['계약 종료일']) + 864e5).toISOString().slice(0, 10) : got['계약일'])
          var mv = { '고객명': got['고객명'], '유지보수 계약명': (got['계약명'] || '') + ' — 무상', '제품': got['제품'] || '', '연도': String(s0 || '').slice(0, 4), '시작일': s0, '종료일': got['무상 종료일'], '검수일': got['검수일'] || '', '상태': '무상', '메모': '영업기회에서 계약 전환 (계약 ' + n + '행)' }
          return api('/values/' + rng('유지보수', 'A1:Z1')).then(function (j) {
            var mh = ((j.values || [])[0] || []).map(function (x) { return String(x).trim() })
            return append('유지보수', mh.map(function (h) { var v = h in mv ? mv[h] : ''; return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v }))
          }).then(function () { append('변경기록', [nowKst(), auth.me.name + '(화면)', '유지보수', '', '추가: ' + got['고객명'] + ' 무상 ' + s0 + '~' + got['무상 종료일'] + ' (계약 전환)']).catch(function () {}); return n })
        })
        if (extra.opp) save = save.then(function (n) {
          var o = extra.opp, cv = Object.assign({}, o.cur, { '단계': '계약', '등급': '계약', '확률(%)': 100, '단계 변경일': today(), '수정일': today() })
          var orow = o.head.map(function (h) { var v = h in cv ? cv[h] : (o.r && o.r[h] != null ? o.r[h] : ''); return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v })
          var w = o.r ? api('/values/' + rng('영업기회', 'A' + o.r._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [orow] } }).then(function () { return o.r._row })
            : append('영업기회', orow).then(function (j) { var m = /![A-Z]+(\d+)/.exec((j.updates || {}).updatedRange || ''); return m ? m[1] : '' })
          return w.then(function (on) {
            append('변경기록', [nowKst(), auth.me.name + '(화면)', '영업기회', on, (o.r ? '고침' : '추가') + ': 단계=계약 (계약 ' + n + '행으로 전환) · ' + (cv['고객명'] || '') + ' · ' + (cv['건명'] || '')]).catch(function () {})
            return n
          })
        })
        if (newCust && (tab === '영업기회' || tab === '지원이력' || extra.opp)) save = save.then(function (n) {
          var got0 = got; got = extra.opp ? extra.opp.cur : got
          var cv = tab === '지원이력' ? { '고객명': got['고객명'], '고객 담당자': got['요청자'] ? got['요청자'] + '(CS)' : '', '최근 CS': [got['날짜'], got['유형'], String(got['요청 내용'] || '').slice(0, 60)].filter(Boolean).join(' · '), '메모': 'CS 기록에서 등록', '등록일': toSerial(today()) }
            : { '고객명': got['고객명'], '담당 영업': got['담당 영업'] || '', '고객 담당자': got['고객 담당자'] || '', '연락처': got['연락처'] || '', '메모': '영업 중 — 영업기회에서 등록(' + (got['건명'] || '') + ')', '등록일': toSerial(today()) }
          return append('고객', L._custHead.map(function (h) { return h in cv ? cv[h] : '' })).then(function () {
            append('변경기록', [nowKst(), auth.me.name + '(화면)', '고객', '', '추가: 고객명=' + got['고객명'] + ' (' + tab + '에서)']).catch(function () {}); lists = null; got = got0; return n })
        })
        save.then(function (n) {
          append('변경기록', [nowKst(), auth.me.name + '(화면)', tab, n, (r ? '고침: ' : '추가: ') + what.slice(0, 400)]).catch(function () {})
          if (tab === '고객') lists = null
          d.remove(); toast(extra.opp ? '계약 ' + n + '행에 등록하고 영업기회를 「계약」으로 바꿨어요' : tab + ' ' + n + '행에 ' + (r ? '고쳤어요' : '저장했어요'))
          if (done) done(); else showTab(extra.opp ? '영업기회' : tab)
        }, function (e) { $('#fSave', d).disabled = false; if (e.message !== 'auth') toast('저장하지 못했어요 — ' + e.message) })
      }
    })
  }

  // ---------- 현황(시트 「대시보드」 탭의 계산 결과를 그대로 보여 줌) ----------
  function showDash() {
    var R = ['A3:B3', 'A6:C14', 'E5:H12', 'A17:D30', 'E17:G24', 'E26:G40', 'J5:O80']
    api('/values:batchGet?' + R.map(function (a) { return 'ranges=' + rng('대시보드', a) }).join('&') + '&valueRenderOption=FORMATTED_VALUE').then(function (j) {
      if (view !== 'dash') return
      var V = (j.valueRanges || []).map(function (x) { return (x.values || []).filter(function (r) { return r.some(function (c) { return String(c).trim() }) }) })
      var table = function (rows, title, foot) {
        if (!rows.length) return ''
        return '<h4>' + esc(title) + '</h4><table class="tbl"><tr>' + rows[0].map(function (c) { return '<th>' + esc(c) + '</th>' }).join('') + '</tr>' +
          rows.slice(1).map(function (r, i) { return '<tr' + (foot && i === rows.length - 2 ? ' class="tot"' : '') + '>' + rows[0].map(function (_, k) { return '<td>' + esc(r[k] == null ? '' : r[k]) + '</td>' }).join('') + '</tr>' }).join('') + '</table>'
      }
      var year = (V[0][0] || [])[1] || ''
      var html = '<div class="dash"><div class="kpi">' + V[1].map(function (r) { return '<div><span>' + esc(r[0]) + '</span><b>' + esc(r[1]) + '<small>' + esc(r[2] || '') + '</small></b></div>' }).join('') + '</div>'
      html += table(V[2], '등급별 유지보수(유지보수 중)', true)
      html += table(V[3].map(function (r, i) { return i === 0 ? ['월', '발행 완료', '발행 전', '합계'] : r }), year + '년 월별 세금계산서', true)
      html += table(V[4], '담당 영업별')
      html += table(V[5], '업종별')
      var renew = V[6].slice(1)
      html += renew.length ? table(renew, '갱신 챙길 유지보수(종료 90일 안 · 지난 것)') : ''
      html += '<p class="hint">시트 「대시보드」 탭의 계산 결과예요. 장부를 고치면 저절로 바뀝니다.</p></div>'
      $('#main').innerHTML = html
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#main').innerHTML = '<p class="err">「대시보드」 탭을 읽지 못했어요 — ' + esc(e.message) + '</p>' })
  }

  // ---------- 보드(영업 단계 칸반) ----------
  function showBoard() {
    readMany(['단계', '영업기회', '질문']).then(function (d) {
      if (view !== 'board') return
      var st = d['단계'].rows.slice().sort(function (a, b) { return Number(a['순서']) - Number(b['순서']) })
      if (!st.length) { $('#main').innerHTML = '<p class="muted">시트에 「단계」 탭(단계표)이 없어요 — 에이전트 창에서 「영업 에이전트 열어 줘」로 시트 형식을 맞춰 주세요.</p>'; return }
      var flow = st.filter(function (x) { return x['구분'] !== '종료' }).map(function (x) { return x['단계'] })
      var ops = d['영업기회'].rows
      var pend = {}
      d['질문'].rows.forEach(function (q) {
        var m = /\(영업기회 (\d+)행\)/.exec(String(q['질문'] || ''))
        if (m && q['상태'] !== '완료' && q['상태'] !== '오류') pend[m[1]] = q['상태'] || '접수 대기'
      })
      var sum = function (xs) { return xs.reduce(function (s, r) { return s + (Number(r['금액(원)']) || 0) }, 0) }
      var sales = ops.filter(function (r) { return st.some(function (x) { return x['단계'] === r['단계'] && x['구분'] === '영업' }) })
      var won = ops.filter(function (r) { return st.some(function (x) { return x['단계'] === r['단계'] && x['구분'] === '수주' }) })
      var wsum = sales.reduce(function (s, r) { return s + (Number(r['금액(원)']) || 0) * (Number(r['확률(%)']) || 0) / 100 }, 0)
      var html = '<div class="bsum"><div><b>' + sales.length + '건 · ' + money(sum(sales)) + '</b><span>영업 진행 중 · 확률 반영 ' + money(Math.round(wsum)) + '</span></div>' +
        '<div><b>' + won.length + '건 · ' + money(sum(won)) + '</b><span>수주(계약 이후)</span></div></div><div class="board">'
      st.forEach(function (col) {
        var cards = ops.filter(function (r) { return r['단계'] === col['단계'] })
        var next = flow.indexOf(col['단계']) >= 0 ? flow[flow.indexOf(col['단계']) + 1] : null
        var nextRow = next ? st.filter(function (x) { return x['단계'] === next })[0] : null
        html += '<div class="col' + (col['구분'] === '종료' ? ' end' : '') + '"><div class="ch"><b>' + esc(col['단계']) + '</b><span class="n">' + cards.length + '</span>' +
          '<span class="sum">' + (cards.length ? money(sum(cards)) : '') + '</span></div>' +
          '<div class="cd">' + esc(col['설명'] || '') + '</div>' +
          cards.map(function (r) {
            var docs = String(r['문서'] || '').split('\n').filter(Boolean)
            var p = pend[String(r._row)]
            return '<div class="kc' + (p ? ' busy' : '') + '"><div class="h"><b>' + esc(r['고객명']) + '</b><span class="amt">' + money(r['금액(원)']) + '</span></div>' +
              '<div class="t">' + esc(r['건명']) + '</div>' +
              '<div class="m">' + esc(r['담당 영업'] || '') + (r['다음 할 일'] ? ' · ' + esc(r['다음 할 일']) : '') + '</div>' +
              (docs.length ? '<div class="docs">' + docs.map(function (x) {
                var u = /(https?:\/\/\S+)/.exec(x); var name = x.replace(/:\s*https?:\/\/\S+/, '')
                return u ? '<a href="' + esc(u[1]) + '" target="_blank" rel="noopener">📄 ' + esc(name) + '</a>' : '<span>📄 ' + esc(name) + '</span>'
              }).join('') + '</div>' : '') +
              (p ? '<div class="busytag"><span class="dot"></span>' + esc(p === '처리 중' ? '단계 넘기는 중…' : '접수 대기 중…') + '</div>'
                : next ? '<button class="nx" data-row="' + r._row + '" data-to="' + esc(next) + '" data-doc="' + esc(nextRow['넘어갈 때 만들 문서'] || '') + '">▸ ' + esc(next) +
                  (nextRow['넘어갈 때 만들 문서'] ? ' <small>(' + esc(nextRow['넘어갈 때 만들 문서']) + ')</small>' : '') + '</button>' : '') + '</div>'
          }).join('') + '</div>'
      })
      $('#main').innerHTML = html + '</div>'
      Array.prototype.forEach.call(document.querySelectorAll('.kc .nx'), function (b) {
        b.onclick = function () {
          var r = ops.filter(function (x) { return String(x._row) === b.getAttribute('data-row') })[0]
          if (r) confirmMove(r, b.getAttribute('data-to'), b.getAttribute('data-doc'))
        }
      })
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#main').innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  function confirmMove(r, to, doc) {
    var d = document.createElement('div')
    d.className = 'sheet'
    d.innerHTML = '<div class="card"><div class="fh"><h3>' + esc(r['고객명']) + ' · ' + esc(r['건명']) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
      '<p class="file">' + esc(r['단계']) + ' → <b>' + esc(to) + '</b>' + (doc ? ' — 「' + esc(doc) + '」을(를) 만듭니다' : '') + '</p>' +
      '<input id="memo" placeholder="덧붙일 말(선택) — 예: 날인은 12/20 예정">' +
      '<p class="hint">영업 비서(에이전트 창)가 문서를 만들고 단계와 단계기록을 남깁니다. 결과는 채팅에 답으로 옵니다.</p>' +
      '<div class="row"><button id="cancelUp">취소</button><button class="primary" id="doUp">넘기기</button></div></div>'
    document.body.appendChild(d)
    $('#cancelUp', d).onclick = function () { d.remove() }
    $('#doUp', d).onclick = function () {
      unlock()
      var memo = $('#memo', d).value.trim()
      var text = '[단계] ' + r['고객명'] + ' · ' + r['건명'] + '(영업기회 ' + r._row + '행): ' + r['단계'] + ' → ' + to + (doc ? ' — 「' + doc + '」을(를) 만들어 줘' : '') + (memo ? ' / ' + memo : '')
      $('#doUp', d).disabled = true
      append('질문', [nowKst(), auth.me.name, text, '', '', '', auth.me.email, '']).then(function () {
        d.remove(); toast('넘겼어요 — 채팅에서 결과를 볼 수 있어요'); go('chat')
      }, function (e) { d.remove(); if (e.message !== 'auth') toast('보내지 못했어요 — ' + e.message) })
    }
  }

  // ---------- 알림 한 줄 ----------
  function toast(m) {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = m
    document.body.appendChild(t); setTimeout(function () { t.remove() }, 3500)
  }

  // 떠 있는 창 닫기 — Esc 또는 오른쪽 위 ✕(맨 위 창부터 하나씩)
  document.addEventListener('keydown', function (e) { if (e.key !== 'Escape') return; var s = document.querySelectorAll('.sheet'); if (s.length) { s[s.length - 1].remove(); e.preventDefault() } })
  document.addEventListener('click', function (e) { var x = e.target.closest('.xbtn'); if (x) { var s = x.closest('.sheet'); if (s) s.remove() } })
  document.addEventListener('visibilitychange', function () { if (!document.hidden && view === 'chat' && auth) refreshChat() })
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {})
  // 기능 점검(tools/check.py)용 — 시험 페이지가 window.SA_TEST 를 두면 로그인 · 화면 시작 없이 함수만 내준다
  if (window.SA_TEST) { window.SA_TEST.api = { markM: markM, mlabel: mlabel, MORDER: MORDER, MRANK: MRANK, billInfo: billInfo, billItem: billItem, billGrid: billGrid, billSum: billSum, korDate: korDate, planRows: planRows, fcCalc: fcCalc, custRows: custRows, planMerge: planMerge, custMerge: custMerge, ymOf: ymOf, yearAfter: yearAfter, bc: bc, FORM: FORM, PICK_BY: PICK_BY, oppTable: oppTable, today: today }; return }
  if (!takeRedirect()) start()
})()
