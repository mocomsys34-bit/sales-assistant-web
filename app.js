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
  var CFG = Object.assign({ clientId: '', domain: '', title: 'AI Agent' }, window.SALES_CONFIG || {})
  var SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.readonly openid email profile'
  var SILENT = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA=='
  var API = 'https://sheets.googleapis.com/v4/spreadsheets/'
  var K = { auth: 'ss-auth', sheet: 'ss-sheet', speak: 'ss-speak', state: 'ss-oauth-state' }
  var VIEWS = [['chat', '채팅'], ['dash', '현황'], ['일정', '일정'], ['고객', '고객'], ['계약', '구축 계약'], ['유지보수', '유지보수'], ['수금', '계산서'], ['영업기회', '영업기회'], ['영업활동', '활동'], ['board', '보드'], ['이슈', '이슈'], ['회의록', '회의록'], ['지원이력', 'CS 지원'], ['입찰공고', '입찰공고'], ['set', '설정']]
  // 이 기기 화면 설정(설정 탭) — 보이는 메뉴 · 시작 화면 · 현황에 보일 것
  var PREF = (function () { try { return JSON.parse(localStorage.getItem('sa.prefs') || '{}') } catch (e) { return {} } })()
  function savePref() { localStorage.setItem('sa.prefs', JSON.stringify(PREF)) }
  var DTABS = [['sum', '요약'], ['pl', '연도별 손익'], ['cat', '제품 · 서비스 · 유지보수'], ['cust', '고객 · 유지보수 추이'], ['partner', '협력사'], ['mail', '메일 주소록'], ['check', '확인 필요']]
  var DPARTS = [['kpi', '숫자 카드'], ['chart', '그래프'], ['table', '표']]
  function dOn(k) { return !(PREF.dHide || {})[k] }
  function pOn(k) { return !(PREF.pHide || {})[k] }
  var $ = function (s, el) { return (el || document).querySelector(s) }
  var app = $('#app')
  var auth = load(K.auth)
  var view = 'chat', chatRows = [], seenVoice = {}, firstLoad = true, timer = null, busy = false
  var speakOn = localStorage.getItem(K.speak) !== '0' // (기본은 켬 — 이동 중에 듣는 앱)
  var player = new Audio(), unlocked = false, voiceUrl = {}, playingRow = null

  function load(k) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v && v.exp > Date.now() + 60000 ? v : null } catch (e) { return null } }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] }) }
  function nowKst() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') }
  // 개발 PC(localhost · 127.0.0.1)에서 실제 영업 시트를 열었는지 — 그때는 쓰기를 막는다(읽기만). 실제 주소(GitHub Pages)는 그대로.
  var REAL_SHEET = '1KDKhTUTWUWiDM8To99c5X16aF9NwfHLkuvvP8X5VSEs'
  function devReal(host, id) { host = host == null ? location.hostname : host; id = id == null ? sheetId() : id; return /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host) && id === REAL_SHEET }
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
      include_granted_scopes: true, callback: onToken, error_callback: function (e) { if (e && e.type === 'popup_failed_to_open') return redirectSignIn(); gate('로그인하지 못했어요 — ' + ((e && (e.message || e.type)) || '창이 닫혔어요')) } })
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
    if (opt.method && opt.method !== 'GET' && devReal()) { toast('개발용 주소(localhost)에서는 실제 영업 시트에 쓰지 않아요 — 시험 사본으로 여세요(주소 뒤 ?sheet=사본 주소)'); return Promise.reject(new Error('real')) }
    if (opt.method && opt.method !== 'GET') RC = {}  // 시트에 쓰면 읽어 둔 것은 버린다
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
  var DATE_HEAD = /^(계약 시작일|날짜|등록일|수정일|계약일|검수일|무상 종료일|다음 수금일|계약 종료일|시작일|종료일|청구 예정일|수금일|발행일|단계 변경일|최초 컨택일|완료일|회신일|게시일|마감일|해지일)$/
  var EPOCH = Date.UTC(1899, 11, 30)
  function fromSerial(h, v) { return DATE_HEAD.test(h) && typeof v === 'number' && v > 0 && v < 80000 ? new Date(EPOCH + Math.round(v) * 864e5).toISOString().slice(0, 10) : v }
  function toSerial(v) {
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(String(v).trim()); if (!m) return v
    var t = Date.UTC(+m[1], +m[2] - 1, +m[3]), d = new Date(t)
    if (d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) throw new Error('없는 날짜예요: ' + v)
    return Math.round((t - EPOCH) / 864e5)
  }
  function rng(tab, a1) { return encodeURIComponent("'" + tab + "'" + (a1 ? '!' + a1 : '')) }
  function readTab(tab) { return readMany([tab]).then(function (d) { return d[tab] }) }
  function readTab0(tab) {
    return api('/values/' + rng(tab, 'A1:AZ') + '?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=FORMATTED_STRING').then(function (j) {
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
  // 읽어 둔 탭(45초) — 고객 창 · 현황을 열 때마다 시트 9개 탭을 다시 읽지 않게. 쓰기를 하면 모두 버린다. 질문 · 설정은 늘 새로.
  var RC = {}, RC_MS = 45000, RC_SKIP = { '질문': 1, '설정': 1 }
  function readMany(tabs) {
    var now = Date.now(), have = {}, need = tabs.filter(function (t) { var c = RC[t]; if (c && !RC_SKIP[t] && now - c.t < RC_MS) { have[t] = c.d; return false } return true })
    var copy = function (d) { return { head: d.head, rows: d.rows.slice() } }
    if (!need.length) return Promise.resolve(tabs.reduce(function (o, t) { o[t] = copy(have[t]); return o }, {}))
    return readFresh(need).then(function (got) {
      var t0 = Date.now(); Object.keys(got).forEach(function (t) { RC[t] = { t: t0, d: got[t] } })
      return tabs.reduce(function (o, t) { o[t] = copy(got[t] || have[t]); return o }, {})
    })
  }
  function readFresh(tabs) {
    // 여러 탭을 한 번에(분당 읽기 한도를 아끼려고)
    var q = tabs.map(function (t) { return 'ranges=' + rng(t, 'A1:AZ') }).join('&')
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
    app.innerHTML = '<div class="gate"><img class="glogo" src="icon-192.png" alt="" width="72" height="72"><h1>' + esc(CFG.title) + '</h1>' +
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
    '영업활동': 'M3 12h4l3-8 4 16 3-8h4', '이슈': 'M12 3l10 18H2zM12 10v5M12 18v.5', '회의록': 'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4', '지원이력': 'M4 13a8 8 0 0 1 16 0M4 13v4h3v-4zM20 13v4h-3v-4z', '입찰공고': 'M4 10v4h3l8 5V5l-8 5zM18 9a4 4 0 0 1 0 6', set: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'
  }
  function navIcon(k) { return '<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' + (NAVI[k] || 'M4 4h16v16H4z') + '"/></svg>' }
  function shell() {
    app.innerHTML =
      '<header><div class="top"><span class="brand"><img class="blogo" src="logo.png" alt="Innotena"><b>' + esc(CFG.title) + '</b></span><span class="sp"></span>' +
      '<button class="icon" id="speak" hidden title="새 답 음성을 저절로 틀기">' + (speakOn ? '🔊' : '🔇') + '</button>' +
      '<button class="icon av" id="menuBtn" title="메뉴">' + esc(String(auth.me.name || '?').charAt(0)) + '</button></div>' +
      '<nav id="tabs">' + VIEWS.filter(function (v) { return v[0] === 'set' || v[0] === view || !(PREF.navHide || {})[v[0]] }).map(function (v) { return '<button data-v="' + v[0] + '"' + (v[0] === view ? ' class="on"' : '') + '>' + navIcon(v[0]) + '<span>' + v[1] + '</span></button>' }).join('') + '</nav>' +
      '<div id="menu" hidden><div class="who">' + esc(auth.me.name) + '</div>' +
      '<a href="https://docs.google.com/spreadsheets/d/' + esc(sheetId()) + '/edit" target="_blank" rel="noopener">시트 열기</a>' +
      '<button id="changeSheet">다른 시트 쓰기</button><button id="logout">로그아웃</button></div></header>' +
      '<main id="main"></main>' +
      '<footer id="composer"' + (view === 'chat' ? '' : ' hidden') + '><div id="att" hidden></div>' +
      '<button class="icon" id="mic" title="파일 올리기 — 회의 녹음 · 회의록 · 견적서 · 발주서 · 계약서(pdf · 사진) · 엑셀">📎</button>' +
      '<button class="icon" id="talk" title="말로 묻기 — 누르고 말한 뒤 다시 누르면 글자로 들어가요" hidden><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>' +
      '<textarea id="q" rows="1" placeholder="무엇이든 물어보세요"></textarea>' +
      '<button class="primary" id="send">보내기</button>' +
      '<input type="file" id="file" accept="audio/*,video/*,.m4a,.mp3,.wav,.aac,.ogg,.webm,.xlsx,.xls,.xlsm,.csv,.txt,.md,.html,.htm,.docx,.hwpx,.pdf,image/*,.jpg,.jpeg,.png,.webp" multiple hidden></footer>'
    $('#tabs').onclick = function (e) { var b = e.target.closest('button'); if (b) { freshView(b.getAttribute('data-v')); go(b.getAttribute('data-v')) } }
    $('#menuBtn').onclick = function () { $('#menu').hidden = !$('#menu').hidden }
    $('#logout').onclick = signOut
    $('#changeSheet').onclick = function () { localStorage.removeItem(K.sheet); askSheet() }
    $('#speak').onclick = toggleSpeak
    $('#send').onclick = function () { unlock(); send() }
    $('#mic').onclick = function () { $('#file').click() }
    talkSetup()
    $('#file').onchange = function () { var fs = Array.prototype.slice.call(this.files || []); this.value = ''; if (fs.length) confirmUpload(fs) }
    // 입력창에 붙여 넣기(Ctrl+V) — 캡처 이미지 · 복사한 파일도 올리기 창으로
    $('#q').addEventListener('paste', function (e) { var fs = Array.prototype.slice.call((e.clipboardData && e.clipboardData.files) || []); if (fs.length) { e.preventDefault(); confirmUpload(fs) } })
    dropSetup()
    var q = $('#q')
    q.oninput = function () { q.style.height = 'auto'; q.style.height = Math.min(q.scrollHeight, 140) + 'px' }
    q.onkeydown = function (e) { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !/Mobi/.test(navigator.userAgent)) { e.preventDefault(); send() } }
  }
  // 위 탭을 누르면 그 화면을 처음 모습으로 — 필터 · 찾기 · 스크롤 · 달 · 보기(달력/목록 · 연도별 · 현황 첫 칸)를 지운다.
  // (고치기 · 고객 보기 같은 팝업은 위에 떠서 닫으면 보던 화면이 그대로 — 그 경우는 이 함수를 거치지 않는다)
  function freshView(v) {
    delete FST[v]; if (curTab === v) curTab = ''
    if (v === '수금') { billMode = 'cal'; localStorage.setItem('sa.billMode2', 'cal'); calMonth = '' }
    if (v === '일정') { calMode = 'month'; localStorage.setItem('sa.calMode2', 'month'); calMonth = '' }
    if (v === '유지보수') { mMode = 'list'; localStorage.setItem('sa.mMode', 'list'); fcYear = ''; lpYear = '' }
    if (v === 'dash') { dMode = 'sum'; localStorage.setItem('sa.dMode', 'sum') }
    window.scrollTo(0, 0); var m = $('#main'); if (m) m.scrollTop = 0
  }
  function go(v) {
    if (curTab && curTab !== v) { keepState(curTab); curTab = '' }
    view = v
    Array.prototype.forEach.call(document.querySelectorAll('#tabs button'), function (b) { b.classList.toggle('on', b.getAttribute('data-v') === v) })
    $('#composer').hidden = v !== 'chat'
    $('#menu').hidden = true
    $('#main').innerHTML = '<div class="loading">불러오는 중…</div>'
    if (v === 'chat') { firstLoad = true; refreshChat() } else if (v === 'board') { stopTimer(); showBoard() } else if (v === 'dash') { stopTimer(); showDash() } else if (v === 'set') { stopTimer(); showSettings() } else { stopTimer(); showTab(v) }
  }
  function start() {
    if (!auth) return gate()
    if (!sheetId()) return askSheet()
    if (!start.once && PREF.home && VIEWS.some(function (x) { return x[0] === PREF.home })) view = PREF.home
    start.once = true
    linkMe().then(function () { shell(); go(view) })
  }
  // 계정 ↔ 영업 · CS 인력 연결 — 「설정」 탭 「계정:<메일>」 = 목록의 이름. 연결돼 있으면 앱 안 이름(질문자 · 내 일정 · 기록)을 그 이름으로
  function linkKey(email) { return '계정:' + String(email || '').trim().toLowerCase() }
  function linkedName(setRows, email) {
    var k = linkKey(email), r = (setRows || []).filter(function (x) { return String(x['항목'] || '').trim().toLowerCase() === k })[0]
    return r ? String(r['값'] || '').trim() : ''
  }
  function linkMe() {
    if (!auth || !auth.me) return Promise.resolve()
    if (!auth.me.gname) auth.me.gname = auth.me.name
    return readTab('설정').then(function (t) {
      var n = linkedName(t.rows, auth.me.email)
      auth.me.name = n || auth.me.gname; auth.me.linked = !!n
    }, function () {})
  }
  function setLink(email, name) {
    var k = linkKey(email)
    return readTab('설정').then(function (t) {
      var r = t.rows.filter(function (x) { return String(x['항목'] || '').trim().toLowerCase() === k })[0]
      var w = r ? api('/values/' + rng('설정', 'A' + r._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [[k, name]] } }) : (name ? append('설정', [k, name]) : Promise.resolve())
      return w.then(function () { append('변경기록', [nowKst(), auth.me.name + '(화면)', '설정', '', '계정 연결: ' + email + ' → ' + (name || '(풀기)')]).catch(function () {}) })
    })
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
      chatRows = (CHAT_SPLIT ? t.rows.filter(function (r) { return chatMine(r, auth.me) }) : t.rows).slice(-80)
      renderChat()
      schedule()
    }, function (e) { busy = false; if (e.message !== 'auth' && e.message !== 'access') { toast(e.message); schedule() } })
  }
  // 채팅은 사람마다 따로 — 내가 보낸 질문(메일, 없으면 이름)과 모두에게 가는 알림(「AI Agent」 — 실적 엑셀 바뀜 등)만 보인다.
  // (화면만 나눈 것 — 시트 「질문」 탭에는 모두의 질문이 그대로 있다)
  var CHAT_SPLIT = false  // 사람마다 나누기 — 아직 끔(사용자 2026-12-18 「아직 나누지 말고」). true 로 바꾸면 켜짐
  function chatMine(r, me) {
    if (String(r['질문자'] || '') === 'AI Agent') return true
    var em = String(r['메일'] || '').trim().toLowerCase()
    return em ? em === String(me.email || '').trim().toLowerCase() : String(r['질문자'] || '') === me.name
  }
  function status(r) {
    var s = String(r['상태'] || '')
    if (s === '완료' || s === '오류') return ''
    if (s === '받아쓰는 중') return fileKind(r['질문']) === 'audio' ? '녹음을 받아쓰는 중…' : '파일을 읽는 중…'
    if (s === '처리 중') return '답을 만드는 중…'
    return '접수 대기 중…'
  }
  // ---------- 답변에서 앱 화면으로 바로 가기 — 영업팀은 시트를 안 보고 앱만 본다(행 번호는 찾을 수 없음) ----------
  //  [[영업기회|한국농어촌공사]] → 「영업기회 · 한국농어촌공사 ↗」 단추. 예전 답의 「영업기회」 89행도 단추로(누를 때 그 줄의 고객명이 답에 있는지 확인)
  var MENU = (function () { var o = {}; VIEWS.forEach(function (x) { o[x[0]] = x[0]; o[x[1]] = x[0] }); return o })(), JUMP = null
  function menuName(tab) { return (VIEWS.filter(function (x) { return x[0] === tab })[0] || [])[1] || tab }
  function jumpBtn(tab, label, attr) { return '<button type="button" class="jump" data-jump="' + tab + '"' + attr + '>' + label + ' ↗</button>' }
  function jumpLinks(h) {  // h = 이미 esc 한 글
    h = h.replace(/\[\[([^|\]\n]+)(?:\|([^\]\n]*))?\]\]/g, function (m, t, q) { var tab = MENU[t.trim()]; q = (q || '').trim(); return tab ? jumpBtn(tab, menuName(tab) + (q ? ' · ' + q : ''), ' data-q="' + q + '"') : t + (q ? ' · ' + q : '') })
    var last = ''
    return h.replace(/「([^」\n]{1,8})」(?:\s*탭)?(?:\s*(\d+)행)?|(영업기회|영업활동|유지보수|계약|수금|고객|이슈|일정)(?:\s*탭)?\s+(\d+)행|(\d+)행(?!\s*(?:추가|모두|씩|을 추가|이 추가|\d))/g, function (m, t, n, t2, n2, n3) {
      var name = t || t2, tab = name ? MENU[name] : last, row = n || n2 || n3
      if (name) last = tab && tab !== 'chat' && tab !== 'dash' && tab !== 'board' && tab !== 'set' ? tab : (row ? '' : last)
      if (!row || !last) return m
      return jumpBtn(last, name ? menuName(last) : '보기', ' data-r="' + row + '"')
    })
  }
  function coreName(s) { return String(s || '').replace(/\(.*?\)|㈜|주식회사|\s+/g, '').toLowerCase() }
  function jumpTo(tab, q, row, text) {
    if (tab === 'board' || tab === 'dash' || tab === 'chat' || tab === 'set') { go(tab); return }
    delete FST[tab]; if (tab === '수금') billMode = 'list'; if (tab === '유지보수') mMode = 'list'; if (tab === '일정') { calMode = 'list'; calKind = '전체' }
    JUMP = { tab: tab, q: q || '', row: row ? Number(row) : 0, text: text || '' }; go(tab)
  }
  // 화면을 그린 뒤 — 필터를 모두 「전체」로 풀고 찾기에 고객명을 넣어 그 줄만 남긴다
  function jumpDraw(main, rows, draw) {
    var J = JUMP; JUMP = null; if (!J) return
    Array.prototype.forEach.call(main.querySelectorAll('.fbar select'), function (el) { if (Array.prototype.some.call(el.options, function (o) { return o.value === '' })) el.value = '' })
    ;[['mine', false], ['undone', false], ['bours', false], ['past', true]].forEach(function (x) { var el = document.getElementById(x[0]); if (el) el.checked = x[1] })
    var f = $('#find'), r = J.row && rows.filter(function (x) { return x._row === J.row })[0], nm = r && coreName(r['고객명'])
    if (J.row && !(nm && coreName(J.text).indexOf(nm) >= 0)) { draw(); toast('그 뒤에 줄이 바뀌어 바로 열 수 없어요 — 고객명으로 찾아 주세요'); return }
    var terms = r ? [String(r['고객명'])] : [J.q, J.q.replace(/\(.*?\)/g, '').trim(), J.q.split(/\s+/)[0]].filter(Boolean), ok = !terms.length
    for (var i = 0; i < terms.length && !ok; i++) { f.value = terms[i]; draw(); ok = !!$('#cards [data-row]') }
    if (!ok) { f.value = ''; toast('「' + J.q + '」를 찾지 못했어요 — 전체를 보여 드려요') }
    if (!ok || !terms.length) draw()
    var hit = r && $('#cards [data-row="' + r._row + '"]'); if (hit) { hit.classList.add('hit'); setTimeout(function () { hit.scrollIntoView({ block: 'center' }) }, 50) }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-jump]'); if (!b) return
    var p = b.closest('.pair'); jumpTo(b.getAttribute('data-jump'), b.getAttribute('data-q'), b.getAttribute('data-r'), p ? p.textContent : '')
  })
  function fmtAnswer(s) {
    var h = esc(s)
    h = h.replace(/(https?:\/\/[^\s<)]+)/g, function (u) { var label = /docs\.google\.com\/document/.test(u) ? '📄 문서 열기' : /drive\.google\.com/.test(u) ? '📁 파일 열기' : u; return '<a href="' + u + '" target="_blank" rel="noopener">' + label + '</a>' })
    h = jumpLinks(h).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    return h.split('\n').map(function (l) { return /^\s*[-•]\s+/.test(l) ? '<div class="li">' + l.replace(/^\s*[-•]\s+/, '') + '</div>' : l ? '<div>' + l + '</div>' : '<div class="gap"></div>' }).join('')
  }
  function renderChat() {
    var main = $('#main'), nearBottom = main.scrollHeight - main.scrollTop - main.clientHeight < 120
    if (!chatRows.length) {
      main.innerHTML = '<div class="empty"><p>질문을 적으면 시트의 「질문」 탭에 올라가고, 몇 초 뒤 영업 비서가 답을 답니다.</p>' +
        ['이번 달 챙길 일 알려줘', '한결정밀 어떻게 돼 가?', '담당자별 영업 현황', '오늘 새빛에너지 방문했어 — 견적 요청 받음'].map(function (x) { return '<button class="chip">' + esc(x) + '</button>' }).join('') +
        '<p class="hint">마이크 단추를 누르고 말하면 질문이 글자로 들어가요. 📎 단추로 회의 녹음 · 회의록을 올리면 고객 · 이슈 · 영업기회 · 일정을, 견적서 · 발주서 · 계약서(pdf · 사진)를 올리면 고객 · 계약을 알아서 등록하고, 실적 엑셀을 올리면 시트와 비교해 넣어 드려요.</p></div>'
      Array.prototype.forEach.call(main.querySelectorAll('.chip'), function (b) { b.onclick = function () { $('#q').value = b.textContent; $('#q').focus() } })
      return
    }
    main.innerHTML = chatRows.map(function (r) {
      var mine = r['질문자'] === auth.me.name
      var att = fileChips(r)
      var st = status(r)
      var ans = st ? '<div class="bubble a pending"><span class="dot"></span>' + st + '</div>'
        : '<div class="bubble a' + (r['상태'] === '오류' ? ' error' : '') + '">' + fmtAnswer(r['답변']) +
          '<div class="meta">' + esc(String(r['답변 시각'] || '').slice(5)) + voiceButton(r) + '</div></div>'
      return '<div class="pair"><div class="bubble q' + (mine ? ' mine' : '') + '"><div class="meta">' + esc(r['질문자']) + ' · ' + esc(String(r['시각']).slice(5)) + '</div>' +
        esc(String(r['질문'] || '').replace(/\s*\(영업기회 \d+행\)/, '')) + att + '</div>' + ans + '</div>'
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
  // 말로 묻기 — 브라우저 음성 인식(Web Speech API, 한국어). 누르면 듣기 시작, 다시 누르거나 말을 멈추면 끝. 받아쓴 글은 입력칸에(고쳐서 보내기)
  function talkSetup() {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition, b = $('#talk'), q = $('#q')
    if (!SR || !b) return
    b.hidden = false
    var rec = null, before = ''
    var stop = function () { if (rec) { try { rec.stop() } catch (e) {} } }
    b.onclick = function () {
      unlock()
      if (rec) { stop(); return }
      rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = true; rec.maxAlternatives = 1
      before = q.value ? q.value.replace(/\s*$/, ' ') : ''
      rec.onresult = function (e) {
        var fin = '', mid = ''
        for (var i = 0; i < e.results.length; i++) { if (e.results[i].isFinal) fin += e.results[i][0].transcript; else mid += e.results[i][0].transcript }
        q.value = before + fin + mid; q.dispatchEvent(new Event('input'))
      }
      rec.onerror = function (e) { toast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? '마이크를 쓸 수 없어요 — 브라우저 주소창의 마이크 권한을 허용해 주세요' : e.error === 'no-speech' ? '말소리가 들리지 않았어요' : '음성 인식 오류 — ' + e.error) }
      rec.onend = function () { rec = null; b.classList.remove('on'); q.placeholder = '무엇이든 물어보세요'; if (q.value.trim()) q.focus() }
      try { rec.start(); b.classList.add('on'); q.placeholder = '듣고 있어요… 말을 마치면 마이크를 다시 누르세요' } catch (e) { rec = null; toast('음성 인식을 시작하지 못했어요') }
    }
  }
  function send() {
    var q = $('#q'), text = q.value.trim()
    if (pending.length) return sendFiles(text)
    if (!text) return
    q.value = ''; q.style.height = 'auto'
    var row = [nowKst(), auth.me.name, text, '', '', '', auth.me.email, '']
    chatRows.push({ _row: 'new', '시각': row[0], '질문자': row[1], '질문': text, '상태': '' })
    renderChat(); $('#main').scrollTop = $('#main').scrollHeight
    append('질문', row).then(function () { refreshChat() }, function (e) { if (e.message !== 'auth') toast('보내지 못했어요 — ' + e.message) })
  }

  // ---------- 파일 올리기(드라이브 → 질문 탭 한 줄) — 회의 녹음 · 회의록 문서 · 실적 엑셀 ----------
  // 질문 칸 맨 앞 「[엑셀]」 · 「[문서]」 로 종류를 남긴다(채팅 표시용 — 에이전트는 파일 확장자로 다시 가린다).
  var KIND = {
    audio: { icon: '🎙', label: '회의 녹음', tag: '', title: '회의 녹음 올리기', ph: '메모(선택) — 예: 미르화학 첫 미팅',
      hint: '드라이브 「영업 회의록」 폴더에 올리면, 영업 비서가 받아써서 고객 · 이슈 · 영업기회 · 활동 · 일정을 등록하고 회의록을 만듭니다. 고객 보기에서 모두 볼 수 있어요.' },
    doc: { icon: '📄', label: '문서', tag: '[문서] ', title: '문서 · 사진 올리기', ph: '메모(선택) — 예: 미르화학 발주서, 고객 등록해 줘',
      hint: '회의록이면 「회의록」 탭에 남기고 이슈 · 영업기회 · 활동 · 일정을 등록해요. 견적서 · 발주서 · 계약서 · 사업자등록증 · 명함(pdf · 사진 · docx · hwpx)이면 읽어서 고객 · 영업기회 · 계약 · 유지보수에 등록해요 — 없는 고객은 새로 만들고, 이미 있으면 빈 칸만 채워요.' },
    excel: { icon: '📊', label: '엑셀', tag: '[엑셀] ', title: '엑셀 올리기', ph: '메모(선택) — 예: 12월 실적 / 미르화학 견적서',
      hint: '회사 「YYYY년 실적(예정포함)」 엑셀이면 「실적」 · 「손익」 탭과 비교해 먼저 보여 드리고 「넣어줘」 하면 넣어요. 엑셀 견적서 · 발주서면 읽어서 고객 · 영업기회 · 계약에 등록해요.' }
  }
  // 파일 올린 질문 글 — 하나면 예전처럼(「[문서] 메모 · 이름」), 여럿이면 「[파일 N개] 메모 · 이름, 이름」
  function fileQuestion(names, text) {
    if (names.length === 1) { var Kf = KIND[fileKind(names[0])]; return Kf.tag + (text ? text + ' · ' : '') + (Kf.tag ? names[0] : (text ? '' : '회의 녹음 · ') + names[0]) }
    return '[파일 ' + names.length + '개] ' + (text ? text + ' · ' : '') + names.join(', ')
  }
  // 첨부 칸 읽기 — 「이름 | 링크」 줄들(새 방식) 또는 링크만(예전 한 파일)
  function attList(v) {
    return String(v || '').split(/\n+/).map(function (l) { l = l.trim(); var m = /^(.*?)\s*\|\s*(https?:\/\/\S+)$/.exec(l); return m ? { name: m[1], url: m[2] } : /^https?:\/\//.test(l) ? { name: '', url: l } : null }).filter(Boolean)
  }
  function fileChips(r) {
    var al = attList(r['첨부']); if (!al.length) return ''
    return '<div class="files">' + al.map(function (a) {
      var k = KIND[fileKind(a.name || r['질문'])]
      // 이름 = 열기(드라이브 미리보기 — 휴대폰은 드라이브 앱) · ⬇ = 원래 이름으로 내려받기(설치된 프로그램으로 열림)
      var m = /\/d\/([\w-]{10,})|[?&]id=([\w-]{10,})/.exec(a.url), id = m && (m[1] || m[2])
      var dl = id ? 'https://drive.google.com/uc?export=download&id=' + id : a.url
      return '<span class="fchip"><a class="fo" href="' + esc(a.url) + '" target="_blank" rel="noopener" title="열기 — ' + esc(a.name || k.label) + '"><span class="fi">' + k.icon + '</span><span class="fn">' + esc(a.name || k.label) + '</span></a>' +
        '<a class="fdl" href="' + esc(dl) + '" download="' + esc(a.name || '') + '" target="_blank" rel="noopener" title="내려받기 — 설치된 프로그램으로 열기" aria-label="내려받기">⬇</a></span>'
    }).join('') + '</div>'
  }
  function fileKind(name) {
    var t = String(name || '')
    if (/^\[엑셀\]/.test(t)) return 'excel'
    if (/^\[문서\]/.test(t)) return 'doc'
    var m = /\.(\w+)$/.exec(t.toLowerCase().trim())
    if (m && /^(xlsx|xls|xlsm|csv)$/.test(m[1])) return 'excel'
    if (m && /^(txt|md|html|htm|docx|hwpx|pdf|jpg|jpeg|png|webp|gif|heic)$/.test(m[1])) return 'doc'
    return 'audio'
  }
  // 끌어다 놓기 — 채팅 화면에서 파일을 창 어디든 놓으면 📎 와 같이 올리기 창. (다른 화면 · 올리기 창이 떠 있을 땐 무시)
  var dropBound = false
  function dropOk(e) { var t = e.dataTransfer && e.dataTransfer.types; return view === 'chat' && !document.querySelector('.sheet') && !!t && (t.contains ? t.contains('Files') : Array.prototype.indexOf.call(t, 'Files') >= 0) }
  function dropSetup() {
    if (dropBound) return; dropBound = true
    var depth = 0, ov = function (on) {
      var o = document.getElementById('dropov')
      if (on && !o) { o = document.createElement('div'); o.id = 'dropov'; o.innerHTML = '<div>📎 여기에 놓으면 올라가요<small>회의 녹음 · 회의록 · 견적서 · 발주서 · 계약서(pdf · 사진) · 엑셀</small></div>'; document.body.appendChild(o) }
      if (!on && o) o.remove()
    }
    document.addEventListener('dragenter', function (e) { if (!dropOk(e)) return; e.preventDefault(); depth++; ov(true) })
    document.addEventListener('dragover', function (e) { if (!dropOk(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy' })
    document.addEventListener('dragleave', function (e) { if (!dropOk(e)) return; depth = Math.max(0, depth - 1); if (!depth) ov(false) })
    document.addEventListener('drop', function (e) {
      if (!dropOk(e)) { ov(false); depth = 0; return }
      e.preventDefault(); depth = 0; ov(false)
      var fs = e.dataTransfer.files
      if (!fs || !fs.length) return
      confirmUpload(fs)
    })
  }
  // 첨부 — 📎 · 끌어다 놓기 · 붙여 넣기로 고른 파일은 바로 올리지 않고 입력창 위에 기다린다.
  // 「보내기」를 누르면 그때 입력한 글(요청)과 함께 올라간다 — 파일마다 「질문」 탭 한 줄(글은 모든 파일에 붙음).
  var pending = []
  function confirmUpload(files) {
    files = Array.prototype.slice.call(files.length != null ? files : [files])
    var hwp = files.filter(function (f) { return /\.hwp$/i.test(f.name) })
    if (hwp.length) toast('한글 .hwp 는 읽지 못해요 — 한글에서 hwpx 나 PDF 로 저장해 올려 주세요 (' + hwp.map(function (f) { return f.name }).join(', ') + ' 뺌)')
    files.filter(function (f) { return !/\.hwp$/i.test(f.name) && f.size > 0 }).forEach(function (f) {
      if (!pending.some(function (x) { return x.name === f.name && x.size === f.size })) pending.push(f)
    })
    renderAtt()
    var q = document.getElementById('q'); if (q) { if (pending.length && !q.value) q.placeholder = '이 파일로 무엇을 할까요? — 예: 고객 등록해 줘 · 실적 비교해 줘'; q.focus() }
  }
  function renderAtt(busyMsg) {
    var a = document.getElementById('att'); if (!a) return
    a.hidden = !pending.length
    var mb = function (f) { return (f.size / 1048576).toFixed(1) + 'MB' }
    a.innerHTML = pending.map(function (f, k) { var Kf = KIND[fileKind(f.name)]; return '<span class="attf" data-k="' + k + '">' + Kf.icon + ' ' + esc(f.name) + ' <small>' + mb(f) + '</small>' + (busyMsg ? '' : '<button class="attx" data-k="' + k + '" title="빼기">✕</button>') + '</span>' }).join('') +
      (busyMsg ? '<div class="attbar"><i></i></div><small class="muted">' + esc(busyMsg) + '</small>' : '')
    Array.prototype.forEach.call(a.querySelectorAll('.attx'), function (b) { b.onclick = function () { pending.splice(Number(b.getAttribute('data-k')), 1); renderAtt(); if (!pending.length) { var q = document.getElementById('q'); if (q) q.placeholder = '무엇이든 물어보세요' } } })
  }
  function sendFiles(text) {
    if (sendFiles.busy) return
    sendFiles.busy = true
    var files = pending.slice(), q = $('#q'), sendB = $('#send'), total = files.reduce(function (a, f) { return a + f.size }, 0) || 1, sent = 0, done = 0
    if (sendB) sendB.disabled = true
    renderAtt('올리는 중…')
    var bar = function (x) { var i = document.querySelector('#att .attbar i'); if (i) i.style.width = Math.round(x * 100) + '%' }
    var links = []
    folderId().then(function (fid) {
      // 파일을 모두 올린 뒤 질문 한 줄로 — 첨부 칸에 링크를 줄바꿈으로(여러 파일 = 같은 건 하나)
      return files.reduce(function (p, f) {
        return p.then(function () {
          return upload(f, fid, function (x) { bar((sent + x * f.size) / total) }).then(function (u) {
            sent += f.size; done++
            links.push('https://drive.google.com/file/d/' + u.id + '/view')
          })
        })
      }, Promise.resolve())
    }).then(function () {
      // 질문 칸 = 쓴 글 그대로, 첨부 칸 = 「파일 이름 | 링크」 한 줄씩 — 채팅에선 글 아래에 파일 이름 칩으로
      return append('질문', [nowKst(), auth.me.name, text, '', '', '', auth.me.email, files.map(function (f, k) { return f.name.replace(/\|/g, '/') + ' | ' + links[k] }).join('\n')])
    }).then(function () {
      files.forEach(function (f) { var k = pending.indexOf(f); if (k >= 0) pending.splice(k, 1) })
      sendFiles.busy = false; if (sendB) sendB.disabled = false
      q.value = ''; q.style.height = 'auto'; q.placeholder = '무엇이든 물어보세요'; renderAtt(); refreshChat()
    }, function (e) {
      sendFiles.busy = false; if (sendB) sendB.disabled = false; renderAtt(); if (done) refreshChat()
      if (e.message !== 'auth') toast('올리지 못했어요 — ' + e.message + ' (파일은 그대로 있어요 — 다시 보내 주세요)')
    })
  }
  function folderId() {
    return readTab('설정').then(function (t) {
      var r = t.rows.filter(function (x) { return x['항목'] === '회의록 폴더' })[0]
      if (!r || !r['값']) throw new Error('설정 탭에 「회의록 폴더」가 없어요 — 관리자에게 알려 주세요.')
      return String(r['값'])
    })
  }
  function upload(file, folder, onProgress) {
    var CH = 8 * 1024 * 1024, size = file.size, type = file.type || (fileKind(file.name) === 'excel' ? 'application/vnd.ms-excel' : fileKind(file.name) === 'doc' ? 'application/octet-stream' : 'audio/mp4')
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
  function waitingVoice(r) { return false }  // (답 음성은 꺼 둠 — 2026-12-18. 다시 켜면: r['상태'] === '완료' && !r['음성'] && minutesAgo(r['답변 시각']) < 3)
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
  var TITLE = { '영업기회': ['고객명', '건명'], '고객': ['고객명', '업종'], '이슈': ['고객명', '이슈'], '영업활동': ['고객명', '내용'], '회의록': ['고객명', '제목'], '계약': ['고객명', '계약명'], '지원이력': ['고객명', '요청 내용'], '유지보수': ['고객명', '유지보수 계약명'], '수금': ['고객명', '건명'], '일정': ['고객명', '내용'], '입찰공고': ['공고명', '수요기관'] }
  var DATE = { '이슈': '등록일', '영업활동': '날짜', '회의록': '날짜', '지원이력': '날짜', '입찰공고': '게시일' }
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
    if (/\(년\)$/.test(k) && String(v) !== '') return esc(v) + '년'
    if (/^https?:\/\//.test(String(v))) return '<a href="' + esc(v) + '" target="_blank" rel="noopener">' + (/document/.test(v) ? '📄 문서' : '📁 열기') + '</a>'
    return esc(v)
  }
  function yearAfter(s, dd) { return yearsAfter(s, 1, dd) }
  function yearsAfter(s, n, dd) { if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return ''; return new Date(Date.UTC(+s.slice(0, 4) + n, +s.slice(5, 7) - 1, +s.slice(8, 10) + dd)).toISOString().slice(0, 10) }
  function bc(x) { return esc(String(x).replace(/[\s()]/g, '')) }
  function today() { return nowKst().slice(0, 10) }
  function thisMonth() { return nowKst().slice(0, 7) }
  function sumOf(xs, k) { return xs.reduce(function (s, r) { return s + (Number(r[k]) || 0) }, 0) }
  // 탭마다 고른 필터 · 찾기 · 스크롤을 기억한다(고치기 · 지우기 뒤 다시 그려도, 다른 탭에 갔다 와도 그대로)
  var FST = {}, curTab = ''
  var KEEP = '#find, .fbar select, .fbar input[type=checkbox], .fbar input[type=date]'
  function keepState(tab) {
    var m = $('#main'); if (!m || curTab !== tab) return
    var v = {}; Array.prototype.forEach.call(m.querySelectorAll(KEEP), function (el) { if (el.id) v[el.id] = el.type === 'checkbox' ? el.checked : el.value })
    FST[tab] = { v: v, doc: (document.scrollingElement || document.body).scrollTop, main: m.scrollTop, cards: ($('#cards') || {}).scrollTop || 0 }
  }
  // 유지보수 줄의 담당 영업 — 유지보수 탭엔 칸이 없어 「고객」 탭 담당 영업을 고객명(공백 · (주) 무시)으로 붙인다
  function maintOwners(ms, cs) {
    var nk = function (x) { return String(x || '').replace(/\(주\)|㈜|주식회사|\s+/g, '') }, own = {}
    ;(cs || []).forEach(function (c) { var o = String(c['담당 영업'] || '').trim(); if (o && c['고객명']) own[nk(c['고객명'])] = o })
    ms.forEach(function (r) { r._own = own[nk(r['고객명'])] || '' })
    return ms
  }
  // 필터 한 칸 — 「이름표 | 값」. 이름표가 늘 보여 무엇을 고르는 칸인지 알 수 있다. 새 필터도 꼭 이걸로 만든다
  function fitem(label, html, id) {
    return '<span class="fitem"' + (id ? ' id="' + id + '"' : '') + ' role="group" aria-label="' + esc(label) + '"><b class="fk">' + esc(label) + '</b><span class="fv">' + html.replace(/<select\b/g, '<select aria-label="' + esc(label) + '"') + '</span></span>'
  }
  // 필터의 처음 값(화면을 처음 열었을 때) — 지금 값이 다르면 그 칸을 파랗게, 「필터 초기화」 를 보인다
  function fdef(el) {
    if (el.type === 'checkbox') return el.defaultChecked
    if (el.tagName !== 'SELECT') return el.defaultValue
    if (el.id === 'sub') return ''
    var o = Array.prototype.filter.call(el.options, function (x) { return x.defaultSelected })[0] || el.options[0]; return o ? o.value : ''
  }
  function fchanged(el) { return !el.disabled && (el.type === 'checkbox' ? el.checked : el.value) !== fdef(el) }
  function fsegOff(f) { var b = f.querySelector('.seg button'); return !!b && !b.classList.contains('on') }
  function fmark(bar) {
    var any = 0
    Array.prototype.forEach.call(bar.querySelectorAll('.fitem'), function (f) {
      var on = f.style.display !== 'none' && (fsegOff(f) || Array.prototype.some.call(f.querySelectorAll('select, input'), fchanged))
      f.classList.toggle('on', on); if (on) any++
    })
    var b = bar.querySelector('#fclr'); if (b) b.style.display = any ? '' : 'none'
    // 휴대폰에서는 필터가 접혀 있다 — 단추에 고른 개수를 보여 걸러져 있는 줄 알게
    var t = bar.parentNode && bar.parentNode.querySelector('#ftog'); if (t) { t.textContent = '필터' + (any ? ' ' + any : ''); t.classList.toggle('on', !!any) }
    return !!any
  }
  var fOpen = {}  // 탭별 — 휴대폰에서 필터를 펼쳐 두었는지
  function freset(bar) { Array.prototype.forEach.call(bar.querySelectorAll('.fitem'), function (f) { if (fsegOff(f)) f.querySelector('.seg button').click() }); Array.prototype.forEach.call(bar.querySelectorAll('.fitem select, .fitem input'), function (el) { if (el.type === 'checkbox') el.checked = fdef(el); else el.value = fdef(el) }) }
  function showTab(tab) {
    keepState(tab)
    var same = curTab === tab
    // 영업기회는 단계표(「단계」 탭)도 함께 읽어 진행 중 합계 · 정렬을 단계표대로(단계 이름을 코드에 박지 않음)
    var load = tab === '영업기회' ? readMany(['영업기회', '단계']).then(function (d) { var t = d['영업기회']; t.stages = d['단계'].rows; return t })
      : tab === '고객' ? readMany(['고객', '유지보수', '계약']).then(function (d) {  // (고객마다 유지보수 상태 — 계약 중 > 기간 만료 > 유지보수 전 > 무상 > 미계약 > 해지)
        var t = d['고객'], best = {}
        markM(d['유지보수'].rows).forEach(function (r) { var k = r['고객명'], s = r._s; if (!best[k] || MRANK.indexOf(s) < MRANK.indexOf(best[k])) best[k] = s })
        var buy = buyers(d['계약'].rows, d['유지보수'].rows)
        t.rows.forEach(function (r) { r._m = best[r['고객명']] || (buy[r['고객명']] ? '납품 중' : '구매 전') }); return t })
      : tab === '유지보수' ? readMany(['유지보수', '고객']).then(function (d) { var t = d['유지보수']; markM(t.rows); maintOwners(t.rows, d['고객'].rows); return t }, function () { return readTab(tab).then(function (t) { markM(t.rows); return t }) })
      : tab === '계약' ? readMany(['계약', '유지보수', '수금']).then(function (d) { var t = d['계약']; markDlv(t.rows, markM(d['유지보수'].rows), d['수금'].rows); return t })
      : tab === '일정' ? readMany([tab, '공휴일', '계약', '유지보수', '고객']).then(function (d) { setHols(d['공휴일'].rows); var t = d[tab]; t.autos = autoDeadlines(d['계약'].rows, d['유지보수'].rows, d['고객'].rows); return t }, function () { return readMany([tab, '공휴일']).then(function (d) { setHols(d['공휴일'].rows); return d[tab] }) })
      : (tab === '일정' || tab === '수금') ? readMany([tab, '공휴일']).then(function (d) { setHols(d['공휴일'].rows); return d[tab] }, function () { return readTab(tab) })
      : readTab(tab)
    load.then(function (t) {
      var st = (t.stages || []).slice().sort(function (a, b) { return Number(a['순서']) - Number(b['순서']) })
      var OPEN = st.filter(function (x) { return x['구분'] === '영업' }).map(function (x) { return x['단계'] })
      var ORDER = OPEN.slice().reverse().concat(st.filter(function (x) { return x['구분'] !== '영업' }).map(function (x) { return x['단계'] }))
      if (view !== tab) return
      var rows = t.rows.slice()
      if (tab === '일정' && t.autos) rows = rows.concat(t.autos)
      if (DATE[tab]) rows.sort(function (a, b) { return String(b[DATE[tab]]).localeCompare(String(a[DATE[tab]])) || b._row - a._row })
      // 영업기회 — 사업계획 표 순서: 계약 → A → B → C → D → 실주
      var PORDER = st.filter(function (x) { return x['구분'] === '수주' }).map(function (x) { return x['단계'] }).concat(OPEN.slice().reverse(), st.filter(function (x) { return x['구분'] === '종료' }).map(function (x) { return x['단계'] }))
      if (tab === '영업기회') rows.sort(function (a, b) { return PORDER.indexOf(a['단계']) - PORDER.indexOf(b['단계']) || Number(b['금액(원)'] || 0) - Number(a['금액(원)'] || 0) })
      if (tab === '일정') rows.sort(function (a, b) { return (String(a['날짜']) + String(a['시작'])).localeCompare(String(b['날짜']) + String(b['시작'])) })
      if (tab === '유지보수') rows.sort(function (a, b) { return LIVE(b) - LIVE(a) || String(a['종료일']).localeCompare(String(b['종료일'])) })
      if (tab === '수금') rows.sort(function (a, b) { return String(a['청구 예정일']).localeCompare(String(b['청구 예정일'])) })
      var main = $('#main')
      // seg = 화면 바꾸기(달력 · 목록), fil = 필터 칸들
      var seg = '', fil = '', opts = function (xs) { return xs.map(function (x) { return '<option value="' + esc(x[0]) + '"' + (x[2] ? ' selected' : '') + '>' + esc(x[1]) + '</option>' }).join('') }
      var sel = function (id, xs, dis) { return '<select id="' + id + '"' + (dis ? ' disabled' : '') + '>' + opts(xs) + '</select>' }
      var modes = function (id, cur, xs) { return '<span class="seg small" id="' + id + '">' + xs.map(function (x) { return '<button data-m="' + x[0] + '"' + (cur === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>' }).join('') + '</span>' }
      var same1 = function (xs) { return xs.map(function (x) { return [x, x] }) }, ALL = [['', '전체']]
      if (tab === '일정') {
        seg = modes('calMode', calMode, [['month', '달력'], ['list', '목록']])
        fil = fitem('캘린더', '<span class="seg small" id="cal">' + ['영업', 'CS', '전체'].map(function (k) { return '<button data-k="' + k + '"' + (k === calKind ? ' class="on"' : '') + '>' + k + '</button>' }).join('') + '</span>') +
          fitem('담당', '<label><input type="checkbox" id="mine" checked> 내 일정만</label>') +
          fitem('함께 보기', '<label title="유지보수 만료일 · 구축 중 계약의 종료일(검수 전)도 달력에"><input type="checkbox" id="autoEv" checked> 만료 · 구축 마감</label><label class="pastOpt"><input type="checkbox" id="past"> 지난 일정</label>')
      }
      if (tab === '수금') {
        var months = {}; rows.forEach(function (r) { var m = String(r['청구 예정일']).slice(0, 7); if (/^\d{4}-\d{2}$/.test(m)) months[m] = 1 })
        var ms = Object.keys(months).sort(); var cur = months[thisMonth()] ? thisMonth() : (ms[ms.length - 1] || '')
        seg = modes('billMode', billMode, [['cal', '발행 달력'], ['list', '목록']])
        fil = fitem('발행 월', sel('month', ALL.concat(ms.map(function (m) { return [m, m, m === cur] }))), 'fMonth') + fitem('계산서 구분', sel('bkind', ALL.concat([['m', '유지보수'], ['b', '구축 전체']].concat(CBN.map(function (c) { return [c, '구축 · ' + c] }))))) + fitem('발행 상태', '<label><input type="checkbox" id="undone"> 발행 전만</label>')
      }
      if (tab === '영업기회') {
        var uniq = function (k) { var o = {}; rows.forEach(function (r) { if (String(r[k] || '').trim()) o[r[k]] = 1 }); return Object.keys(o).sort() }
        fil = fitem('사업연도', sel('oyr', ALL.concat(uniq('사업연도').reverse().map(function (y, i) { return [y, y, i === 0] })))) + fitem('담당 영업', sel('oown', ALL.concat(same1(uniq('담당 영업'))))) +
          fitem('영업 단계', sel('ost', [['open', '영업 중 (A~D)'], ['', '전체 (계약 · 실주 포함)']].concat(same1(PORDER))))
      }
      if (tab === '지원이력') fil = fitem('처리 상태', sel('cst', ALL.concat([['open', '안 끝난 것(접수 · 처리 중 · 보류)'], ['완료', '완료']]))) + fitem('담당 부서', sel('cdep', ALL.concat(same1(CSDEP)))) + fitem('개발 요청', sel('cdev', ALL.concat([['open', '개발 안 끝난 것'], ['done', '개발 끝남 · 회신 전']])))
      if (tab === '입찰공고') fil = fitem('공고 상태', sel('bst', [['open', '볼 공고(마감 전 · 제외 빼고)'], ['', '전체']].concat(same1(BIDST)))) + fitem('분류', sel('bgr', ALL.concat(same1(bidGroups(rows))))) + fitem('고객', '<label><input type="checkbox" id="bours"> 우리 고객만</label>')
      var IND = function (r) { var x = String(r['업종'] || '').trim(); return !x || x === '미분류' ? '기타' : x }
      var SUB = function (r) { var x = String(r['세부 업종'] || '').trim(); return !x || x === '확인 필요' ? '기타' : x }
      if (tab === '유지보수') {
        var oc = {}; rows.forEach(function (r) { var k = r._own || '담당 없음'; oc[k] = (oc[k] || 0) + 1 })
        seg = modes('mMode', mMode, [['list', '목록'], ['fc', '연도별 예상 금액'], ['end', '해지 현황']])
        fil += fitem('담당 영업', sel('mown', ALL.concat(Object.keys(oc).sort(function (a, b) { return a === '담당 없음' ? 1 : b === '담당 없음' ? -1 : a < b ? -1 : 1 }).map(function (k) { return [k, k + ' (' + oc[k] + ')'] }))))
      }
      if (tab === '유지보수' || tab === '고객') fil += fitem('유지보수 형태', sel('mst', ALL.concat(MORDER.filter(function (s) { return tab !== '고객' || s !== '해지(이전 계약)' }).map(function (s) { return [s, mlabel(s)] }), tab === '고객' ? [['구매 전', '구매 전 — 영업기회만']] : [])), 'fMst')
      if (tab === '고객') {
        var cnt = {}; rows.forEach(function (r) { cnt[IND(r)] = (cnt[IND(r)] || 0) + 1 })
        var inds = Object.keys(cnt).sort(function (a, b) { return a === '기타' ? 1 : b === '기타' ? -1 : cnt[b] - cnt[a] })
        fil += fitem('업종', sel('ind', ALL.concat(inds.map(function (k) { return [k, k + ' (' + cnt[k] + ')'] })))) + fitem('세부 업종', sel('sub', [['', '업종 먼저 고르기']], true))
      }
      if (tab === '계약') fil += fitem('계약 종류', sel('kkind', ALL.concat(KINDS.map(function (k) { return [k, (k === '유지보수' ? '유지보수 포함' : k) + ' (' + rows.filter(function (r) { return hasKind(r, k) }).length + ')'] }).filter(function (x) { return !/\(0\)$/.test(x[1]) })))) + fitem('구축 상태', sel('kst', ALL.concat([['dlv', '구축 중'], ['late', '검수 지연'], ['bill', '계산서 대기']])))
      if (tab === '계약' || tab === '유지보수') {
        var pc0 = {}; rows.forEach(function (r) { prodGroups(r, tab).forEach(function (g) { pc0[g] = (pc0[g] || 0) + 1 }) })
        fil += fitem('제품군', sel('pgrp', ALL.concat(PGROUPS.map(function (x) { return x[0] }).concat(['제품 미분류']).filter(function (g) { return pc0[g] }).map(function (g) { return [g, g + ' (' + pc0[g] + ')'] }))), 'fPgrp') +
          fitem(tab === '계약' ? '계약일' : '계약 기간', '<input type="date" id="pfrom" aria-label="시작" min="1900-01-01" max="2099-12-31"><i>~</i><input type="date" id="pto" aria-label="끝" min="1900-01-01" max="2099-12-31">', 'fPer')
      }
      fil = fil.replace(/<select\b[\s\S]*?<\/select>/g, function (s) { return '<span class="selw">' + s + '</span>' })
      var top = tab === '회의록' ? '<p class="hint">회의 녹음을 채팅의 📎 단추로 올리면 영업 비서가 받아써서 이 탭에 회의록을 남기고, 고객 · 이슈 · 영업기회도 등록합니다. 녹음 없이 적을 때는 「＋ 회의록 등록」.</p>' : ''
      main.innerHTML = top + '<div class="list' + (fOpen[tab] ? ' fopen' : '') + '"><div class="tools' + (seg ? ' hasseg' : '') + '">' + seg + '<input id="find" type="search" placeholder="찾기 — 고객명, 담당, 내용…" autocomplete="off">' +
        (tab === '영업기회' || tab === '고객' ? '<button id="bulk" class="addbtn xtra">엑셀 일괄 등록</button>' : '') +
        (XOUT[tab] ? '<button id="xlsOut" class="addbtn xtra" title="지금 필터로 보이는 줄을 엑셀 파일로">⬇ 엑셀 받기</button>' : '') +
        (fil || XOUT[tab] || tab === '고객' || tab === '영업기회' ? '<button id="ftog" class="ftog" aria-expanded="' + !!fOpen[tab] + '">' + (fil ? '필터' : '더보기') + '</button>' : '') +
        (FORM[tab] ? '<button class="primary addbtn" id="addRow" aria-label="' + esc(ADDLABEL[tab] || '새로 입력') + '">＋ <span class="lw">' + esc(ADDLABEL[tab] || '새로 입력') + '</span><span class="ls">입력</span></button>' : '') + '</div>' + (fil ? '<div class="fbar">' + fil + '<button id="fclr" class="fclr" style="display:none" title="모든 필터를 처음 값으로">✕ 필터 초기화</button></div>' : '') + '<div id="sum"></div><div id="cards"></div></div>'
      var saved = FST[tab] && FST[tab].v, pendSub = saved && saved.sub
      if (saved) Array.prototype.forEach.call(main.querySelectorAll(KEEP), function (el) {
        if (!el.id || !(el.id in saved) || el.id === 'sub') return
        if (el.type === 'checkbox') el.checked = saved[el.id]
        else if (el.tagName !== 'SELECT' || Array.prototype.some.call(el.options, function (o) { return o.value === saved[el.id] })) el.value = saved[el.id]
      })
      curTab = tab
      var shown = rows
      var draw = function () {
        // 지금 화면에서 안 쓰는 필터는 숨긴다(예상 금액 화면은 담당 영업만 · 발행 달력은 위쪽 ‹ › 로 달을 옮김)
        var hide = { fMst: tab === '유지보수' && mMode !== 'list', fPgrp: tab === '유지보수' && mMode === 'fc', fPer: tab === '유지보수' && mMode !== 'list', fMonth: billMode === 'cal' }
        Object.keys(hide).forEach(function (k) { var el = document.getElementById(k); if (el) el.style.display = hide[k] ? 'none' : '' })
        draw0(); var bar = main.querySelector('.fbar'); if (bar) fmark(bar)
      }
      var draw0 = function () {
        var f = $('#find').value.replace(/\s+/g, '').toLowerCase()
        var xs = rows.filter(function (r) { return !f || t.head.some(function (h) { return String(r[h] || '').replace(/\s+/g, '').toLowerCase().indexOf(f) >= 0 }) })
        if (tab === '일정') {
          if (!$('#autoEv').checked) xs = xs.filter(function (r) { return !r._auto })
          if (calKind !== '전체') xs = xs.filter(function (r) { return (r['캘린더'] === 'CS' ? 'CS' : '영업') === calKind })
          if ($('#mine').checked) xs = xs.filter(function (r) { return !r['담당 영업'] || r['담당 영업'] === auth.me.name })
          $('.pastOpt').style.display = calMode === 'month' ? 'none' : ''
          if (calMode === 'month') { $('#sum').innerHTML = ''; $('#cards').innerHTML = monthGrid(xs, rows.filter(function (r) { return calKind === '전체' || (r['캘린더'] === 'CS' ? 'CS' : '영업') === calKind })); return }
          if (!$('#past').checked) xs = xs.filter(function (r) { return String(r['날짜']) >= today() })
        }
        if (tab === '유지보수' && mMode === 'end') { $('#sum').innerHTML = ''; $('#cards').innerHTML = lapseView(lapsePick(rows, f, $('#mown').value, $('#pgrp').value)); return }
        if (tab === '유지보수' && mMode === 'fc') { $('#sum').innerHTML = ''; if (fcB === undefined) { $('#cards').innerHTML = '<p class="muted">불러오는 중…</p>'; readTab('손익').then(function (p) { fcB = fcBase(p.rows); draw() }, function () { fcB = null; draw() }); return } var ow0 = $('#mown') && $('#mown').value; $('#cards').innerHTML = fcView(ow0 ? rows.filter(function (r) { return (r._own || '담당 없음') === ow0 }) : rows, fcB); return }
        if (tab === '수금') { var bk = $('#bkind').value; if (bk) xs = xs.filter(function (r) { return bk === 'm' ? !isBuild(r) : isBuild(r) && (bk === 'b' || String(r['회차'] || '일시불') === bk) }) }
        if (tab === '수금' && billMode === 'cal') { if ($('#undone').checked) xs = xs.filter(billOpen); $('#sum').innerHTML = billSum(xs); $('#cards').innerHTML = billGrid(xs); return }  // (「발행 전만」 은 달력 · 목록 똑같이)
        if (tab === '수금') {
          var m = $('#month').value
          if (m) xs = xs.filter(function (r) { return String(r['청구 예정일']).slice(0, 7) === m })
        }
        if (tab === '고객') {
          var iv = $('#ind').value, sv = $('#sub').value, subEl = $('#sub')
          if (iv) {
            var sc = {}; xs.filter(function (r) { return IND(r) === iv }).forEach(function (r) { sc[SUB(r)] = (sc[SUB(r)] || 0) + 1 })
            var subs = Object.keys(sc).sort(function (a, b) { return a === '기타' ? 1 : b === '기타' ? -1 : sc[b] - sc[a] })
            if (pendSub) { sv = pendSub; pendSub = '' }
            if (subs.indexOf(sv) < 0) sv = ''
            subEl.innerHTML = '<option value="">전체</option>' + subs.map(function (k) { return '<option value="' + esc(k) + '"' + (k === sv ? ' selected' : '') + '>' + esc(k) + ' (' + sc[k] + ')</option>' }).join('')
            subEl.disabled = false
            xs = xs.filter(function (r) { return IND(r) === iv && (!sv || SUB(r) === sv) })
          } else { subEl.innerHTML = '<option value="">업종 먼저 고르기</option>'; subEl.disabled = true }
        }
        if (tab === '영업기회') {
          var os = $('#ost').value, oy = $('#oyr').value, ow = $('#oown').value
          // 계약으로 넘어간 건은 기본 목록에서 빠진다(고객 · 계약 탭에서 보임). 등급별 합계는 사업계획 전체(계약 포함)로
          var plan = xs = xs.filter(function (r) { return (!oy || String(r['사업연도']) === oy) && (!ow || r['담당 영업'] === ow) })
          xs = xs.filter(function (r) { return os === 'open' ? OPEN.indexOf(r['단계']) >= 0 : !os || r['단계'] === os })
        }
        if (tab === '계약') { var kk = $('#kkind').value; if (kk) xs = xs.filter(function (r) { return hasKind(r, kk) }); var ks = $('#kst').value; if (ks === 'bill') xs = xs.filter(function (r) { return r._s === '발행 대기' }); else if (ks) xs = xs.filter(function (r) { return r._s === '납품 중' && (ks === 'late' ? r._late : !r._late) }) }
        if (tab === '지원이력') { var cs = $('#cst').value; xs = xs.filter(function (r) { return (cs === 'open' ? r['상태'] !== '완료' : !cs || r['상태'] === cs) && csMatch(r, $('#cdep').value, $('#cdev').value) }) }
        if (tab === '입찰공고') xs = xs.filter(function (r) { return bidMatch(r, $('#bst').value, $('#bgr').value, $('#bours').checked, today()) })
        if (tab === '유지보수' || tab === '고객') {
          var ms = $('#mst').value, mstat = function (r) { return tab === '고객' ? r._m : (r._s || r['상태'] || '미계약') }
          if (ms === '해지(이전 계약)') xs = xs.filter(function (r) { return MORDER.slice(0, 5).indexOf(mstat(r)) < 0 })
          else if (ms && ms !== '_all') xs = xs.filter(function (r) { return mstat(r) === ms })
          if (tab === '유지보수' && $('#mown') && $('#mown').value) { var ow = $('#mown').value; xs = xs.filter(function (r) { return (r._own || '담당 없음') === ow }) }
        }
        if ((tab === '계약' || tab === '유지보수') && $('#pgrp')) xs = xs.filter(function (r) { return inPeriod(r, tab, $('#pfrom').value, $('#pto').value) && (!$('#pgrp').value || prodGroups(r, tab).indexOf($('#pgrp').value) >= 0) })
        shown = xs
        var sum = xs.length + '건'
        if (tab === '계약') sum += ' <span class="muted">· ' + KINDS.map(function (k) { var n = xs.filter(function (r) { return hasKind(r, k) }).length; return n ? (k === '유지보수' ? '유지보수 포함' : k) + ' ' + n + '건' : '' }).filter(Boolean).join(' · ') + '</span>'
        if (tab === '영업기회') {
          var op = xs.filter(function (r) { return OPEN.indexOf(r['단계']) >= 0 })
          var a = op.reduce(function (s, r) { return s + (Number(r['금액(원)']) || 0) }, 0)
          var w = op.reduce(function (s, r) { return s + (Number(r['금액(원)']) || 0) * (Number(r['확률(%)']) || 0) / 100 }, 0)
          var an = op.reduce(function (s, r) { return s + (Number(r['순매출(원)'] !== '' && r['순매출(원)'] != null ? r['순매출(원)'] : r['금액(원)']) || 0) }, 0)
          sum = '진행 중 ' + op.length + '건 · 매출 ' + money(a) + ' · 순매출 ' + money(an) + ' · 확률 반영 ' + money(Math.round(w)) + ' <span class="muted">(보이는 것 ' + xs.length + '건)</span>'
          // 등급별 — 사업계획 표처럼(순매출 기준 기대값 = 순매출 × 수주율)
          var prob = {}; st.forEach(function (x) { prob[x['단계']] = Number(x['확률(%)']) || 0 })
          var acc = 0, tE = 0
          sum += '<div class="tblwrap gsum"><table class="tbl"><tr><th>등급</th><th>건수</th><th>매출</th><th>순매출</th><th>누적 순매출</th><th>수주율</th><th>기대 순매출</th></tr>' + PORDER.filter(function (g) { return g !== '실주' }).map(function (g) {
            var gx = plan.filter(function (r) { return r['단계'] === g }); if (!gx.length) return ''
            var ns = gx.reduce(function (s, r) { return s + (Number(r['순매출(원)'] !== '' ? r['순매출(원)'] : r['금액(원)']) || 0) }, 0); acc += ns; var e = ns * prob[g] / 100; tE += e
            return '<tr><td><span class="badge b-' + bc(g) + '">' + esc(g) + '</span></td><td>' + gx.length + '</td><td>' + money(sumOf(gx, '금액(원)')) + '</td><td>' + money(ns) + '</td><td>' + money(acc) + '</td><td>' + prob[g] + '%</td><td>' + money(Math.round(e)) + '</td></tr>'
          }).join('') + '<tr class="tot"><td>합계</td><td></td><td></td><td></td><td>' + money(acc) + '</td><td></td><td>' + money(Math.round(tE)) + '</td></tr></table></div>'
          // 수주 · 실주 — 끝난 건(계약 · 실주) 중 계약 비율. 담당별(담당을 골랐으면 사업연도별)
          var wl = winLoss(plan, st, ow ? '사업연도' : '담당 영업')
          sum += '<h4 class="wlh">계약 전환 · 실주 <small class="muted">(' + (oy ? oy + '년 · ' : '') + (ow ? ow : '담당별') + ')</small></h4><div class="tblwrap gsum"><table class="tbl"><tr><th>' + (ow ? '사업연도' : '담당') + '</th><th>전체</th><th>계약</th><th>실주</th><th>진행 중</th><th>계약 전환율</th><th>계약 금액</th><th>실주 금액</th></tr>' +
            wl.map(function (x) { return '<tr' + (x.tot ? ' class="tot"' : '') + '><td>' + esc(x.k) + '</td><td>' + x.all + '</td><td>' + x.won + '</td><td>' + x.lost + '</td><td>' + x.open + '</td><td>' + (x.rate == null ? '–' : x.rate + '%') + '</td><td>' + money(x.wonAmt) + '</td><td>' + money(x.lostAmt) + '</td></tr>' }).join('') +
            '</table></div><p class="hint">계약 전환율 = 끝난 건(계약 + 실주) 중 계약. 진행 중인 건은 빼고 셉니다. 실주로 넘길 때 「다음 할 일」이나 「비고」에 이유를 적어 두면 나중에 실주 이유도 볼 수 있어요.</p>'
        }
        if (tab === '지원이력') sum = xs.length + '건 <span class="muted">· 안 끝난 것 ' + xs.filter(function (r) { return r['상태'] !== '완료' }).length + '건</span>'
        if (tab === '입찰공고') sum = xs.length + '건 <span class="muted">· 참여 ' + xs.filter(function (r) { return r['상태'] === '참여' }).length + '건 · 우리 고객 ' + xs.filter(function (r) { return r['우리 고객'] }).length + '건' + (rows.length ? '' : ' — 나라장터 인증키를 넣으면 날마다 저절로 채워져요') + '</span>'
        if (tab === '이슈') sum = '열림 ' + xs.filter(function (r) { return r['상태'] !== '닫힘' }).length + '건 <span class="muted">(전체 ' + xs.length + '건)</span>'
        if (tab === '유지보수') sum = xs.length + '건 · 연 ' + money(sumOf(xs, '금액(원/년)')) + ' <span class="muted">· 만료 임박 ' + xs.filter(function (r) { return r._s === '만료 임박' }).length + '건 · 기간 만료 ' + xs.filter(function (r) { return r._s === '기간 만료' }).length + '건</span>'
        if (tab === '수금') {
          var done = xs.filter(function (r) { return r['상태'] === '발행 완료' || r['상태'] === '수금 완료' })
          var todo = xs.filter(billOpen)
          sum = xs.length + '건 · ' + money(sumOf(xs, '금액(원)')) + ' <span class="muted">· 발행 완료 ' + money(sumOf(done, '금액(원)')) + ' · 발행 전 ' + money(sumOf(todo, '금액(원)')) + billSplit(xs) + '</span>'
          if ($('#undone').checked) xs = todo
        }
        $('#sum').innerHTML = sum
        var tt = TITLE[tab] || [t.head[0], t.head[1]]
        var lastDay = ''
        if (tab === '영업기회' && innerWidth >= 1100) { $('#cards').innerHTML = oppTable(xs); return }
        $('#cards').innerHTML = xs.slice(0, 300).map(function (r) {
          var badge = r._s || r['단계'] || r['상태'] || r['유형'] || r._m || ''
          if (tab === '계약' && r._s === '납품 중') badge = r._late ? '검수 지연' : '구축 중'
          if (tab === '계약' && r._s === '발행 대기') badge = '계산서 대기'
          if (tab === '수금') badge = r['상태']
          var day = ''
          if (tab === '일정' && r['날짜'] !== lastDay) { lastDay = r['날짜']; day = '<div class="day">' + esc(dayLabel(r['날짜'])) + '</div>' }
          var head = tab === '일정' ? '<i class="pdot" style="background:' + personColor(r['담당 영업'])[1] + '" title="' + esc(r['담당 영업'] || '') + '"></i>' + esc([r['시작'], r['끝']].filter(Boolean).join('–') || '종일') + ' · <b>' + esc(r['고객명'] || r['유형'] || '') + '</b>' : '<b>' + esc(r[tt[0]]) + '</b>'
          var cb = ''; if (tab !== '고객' && r['고객명']) cb = '<button class="cust" data-cust="' + esc(r['고객명']) + '" title="고객 한눈에 보기">고객 보기 ›</button>'
          if (tab === '계약' && (r._s === '납품 중' || r._s === '발행 대기' || r._cb)) cb = '<button class="cust" data-cbill="' + r._row + '" title="구축 계산서 — 선금 · 중도금 · 잔금 등록, 발행 완료">계산서' + (r._cb ? ' ' + r._cb.filter(billDone).length + '/' + r._cb.length : '') + '</button>' + cb
          if (tab === '계약' && r._s === '납품 중') cb = '<button class="cust insp" data-insp="' + r._row + '" title="구축이 끝나 검수를 받았으면 검수일을 넣어 주세요 — 남은 계산서를 등록하고, 모두 발행하면 검수일부터 무상 유지보수(계약에 유지보수가 있으면 TCO 기간)가 시작돼요">구축 완료</button>' + cb
          return day + '<div class="rec' + (FORM[tab] ? ' edit' : '') + '" data-row="' + r._row + '"><div class="h">' + head + (badge ? '<span class="badge b-' + bc(badge) + '">' + esc(tab === '유지보수' || tab === '고객' ? mlabel(badge) : badge) + '</span>' : '') + (tab === '유지보수' ? mtags(r) : tab === '수금' ? '<span class="tag ' + (isBuild(r) ? 'bld' : 'fwd') + '">' + esc(billKindName(r)) + '</span>' : '') + cb + '</div>' +
            '<div class="t">' + esc(r[tt[1]]) + '</div><dl>' + (tab === '유지보수' && r._own ? '<dt>담당 영업</dt><dd>' + esc(r._own) + '</dd>' : '') + t.head.filter(function (h) { return h && tt.indexOf(h) < 0 && h !== '단계' && h !== '상태' && h !== '유형' && !(tab === '일정' && /^(날짜|시작|끝|고객명)$/.test(h)) && String(r[h]).trim() !== '' })
            .map(function (h) { return '<dt>' + esc(h.replace(/\(.*\)$/, '')) + '</dt><dd>' + val(h, r[h]) + '</dd>' }).join('') + '</dl></div>'
        }).join('') + (xs.length > 300 ? '<p class="muted">앞 300건만 보여요 — 찾기로 좁혀 주세요.</p>' : '') || '<p class="muted">없어요.</p>'
      }
      var redraw = function () { draw(); keepState(tab) }
      Array.prototype.forEach.call(main.querySelectorAll('#find, .fbar input, .fbar select'), function (el) {
        // 글 칸은 입력할 때만 다시 그린다 — 칸을 벗어날 때(change) 또 그리면 누르던 카드가 새로 바뀌어 첫 클릭이 사라졌다
        if (el.tagName === 'INPUT' && el.type !== 'checkbox' && el.type !== 'radio') el.oninput = redraw; else el.onchange = redraw
      })
      if ($('#ftog')) $('#ftog').onclick = function () { fOpen[tab] = !fOpen[tab]; main.querySelector('.list').classList.toggle('fopen', fOpen[tab]); this.setAttribute('aria-expanded', !!fOpen[tab]) }
      if ($('#fclr')) $('#fclr').onclick = function () { freset(main.querySelector('.fbar')); redraw() }
      var preset = function (d) { return tab === '일정' ? { '캘린더': calKind === 'CS' ? 'CS' : '영업', '날짜': d || today() } : null }
      if ($('#addRow')) $('#addRow').onclick = function () { openForm(tab, t.head, null, preset()) }
      if ($('#bulk')) $('#bulk').onclick = function () { bulkImport(tab, t.head, t.rows) }
      if ($('#xlsOut')) $('#xlsOut').onclick = function () {
        var lab = Array.prototype.map.call(main.querySelectorAll('.fbar select'), function (el) { return el.value && !el.disabled ? el.options[el.selectedIndex].text.replace(/\s*\(.*\)$/, '') : '' }).filter(Boolean)
        var q = $('#find').value.trim(); if (q) lab.push('찾기 ' + q)
        if (tab === '유지보수' && mMode === 'end' && lpLast) { var el = Array.prototype.map.call(main.querySelectorAll('#mown, #pgrp'), function (x) { return x.value }).concat([q]).filter(Boolean); xlsBook(lapseAoa(lpLast), '유지보수 해지 현황' + (el.length ? ' - ' + el.join(' · ') : '')).then(function () { toast('해지 현황을 엑셀로 받았어요.') }); return }
        var b = $('#xlsOut'); b.disabled = true
        loadXlsx().then(function (X) {
          var aoa = exportAoa(tab, t.head, shown), ws = X.utils.aoa_to_sheet(aoa), wb = X.utils.book_new()
          ws['!cols'] = aoa[0].map(function (h, j) { var w = Math.max.apply(null, aoa.slice(0, 200).map(function (r) { return String(r[j] == null ? '' : r[j]).length })); return { wch: Math.min(40, Math.max(6, w + 2)) } })
          ws['!autofilter'] = { ref: ws['!ref'] }
          X.utils.book_append_sheet(wb, ws, XOUT[tab])
          X.writeFile(wb, (XOUT[tab] + (lab.length ? ' - ' + lab.join(' · ') : ' - 전체') + ' ' + today() + '.xlsx').replace(/[\\/:*?"<>|]/g, '_'))
          toast(shown.length + '줄을 엑셀로 받았어요.')
        }, function (e) { toast(e.message) }).then(function () { b.disabled = false })
      }
      if (tab === '일정') {
        $('#cal').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; calKind = b.getAttribute('data-k'); localStorage.setItem('sa.calKind2', calKind)
          Array.prototype.forEach.call($('#cal').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
        $('#calMode').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; calMode = b.getAttribute('data-m'); localStorage.setItem('sa.calMode2', calMode)
          Array.prototype.forEach.call($('#calMode').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
      }
      if (tab === '유지보수') $('#mMode').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; mMode = b.getAttribute('data-m'); localStorage.setItem('sa.mMode', mMode)
        Array.prototype.forEach.call($('#mMode').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
      if (tab === '유지보수') $('#cards').addEventListener('input', function (e) { if (e.target.id === 'fcRate') { fcRate = Number(e.target.value) || 0; localStorage.setItem('sa.fcRate', fcRate); var y = fcYear; $('#cards').innerHTML = fcView(rows, fcB); fcYear = y; var r = $('#fcRate'); r.focus(); r.setSelectionRange(r.value.length, r.value.length) } })
      if (tab === '유지보수') $('#cards').addEventListener('click', function (e) { if (e.target.closest('#fcXls') && fcLast) { var ow = $('#mown') && $('#mown').value; xlsBook(fcAoa(fcLast), '연도별 유지보수 예상 금액' + (ow ? ' - ' + ow : '')).then(function () { toast('연도별 예상 금액을 엑셀로 받았어요') }); return } })
      if (tab === '유지보수') $('#cards').addEventListener('click', function (e) { var y = e.target.closest('[data-fy]'); if (y) { fcYear = y.getAttribute('data-fy'); $('#cards').innerHTML = fcView(rows, fcB) } })
      if (tab === '수금') $('#billMode').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; billMode = b.getAttribute('data-m'); localStorage.setItem('sa.billMode2', billMode)
        Array.prototype.forEach.call($('#billMode').children, function (x) { x.classList.toggle('on', x === b) }); draw() }
      $('#cards').onclick = function (e) {
        var nav = e.target.closest('[data-mon]'); if (nav) { calMonth = nav.getAttribute('data-mon'); draw(); return }
        var b1 = e.target.closest('[data-bone]'); if (b1 && tab === '수금') { var r1 = rows.filter(function (x) { return String(x._row) === b1.getAttribute('data-bone') })[0]; if (r1) billEdit(r1, function () { showTab('수금') }); return }
        var bo = e.target.closest('[data-bdone]'); if (bo && tab === '수금') { billDoneList(bo.getAttribute('data-bdone'), rows, t.head); return }
        var bd = e.target.closest('[data-bday]'); if (bd && tab === '수금') { billDay(bd.getAttribute('data-bday'), rows); return }
        var dd = e.target.closest('.cd[data-day]'); if (dd && !e.target.closest('.ev')) { openForm(tab, t.head, null, preset(dd.getAttribute('data-day'))); return }
        var cq = e.target.closest('[data-cbill]'); if (cq) { var r2 = rows.filter(function (x) { return String(x._row) === cq.getAttribute('data-cbill') })[0]; if (r2) cbDialog(r2, t.head, function () { showTab(tab) }); return }
        var ip = e.target.closest('[data-insp]'); if (ip) { var r0 = rows.filter(function (x) { return String(x._row) === ip.getAttribute('data-insp') })[0]; if (r0) inspDialog(r0, t.head, function () { showTab(tab) }); return }
        var ly = e.target.closest('[data-ly]'); if (ly) { var y1 = ly.getAttribute('data-ly'); lpYear = y1 === lpYear ? '' : y1; draw(); if (lpYear && $('#lpList')) $('#lpList').scrollIntoView({ block: 'start', behavior: 'smooth' }); return }
        var cu = e.target.closest('[data-cust]'); if (cu) { showCustomer(cu.getAttribute('data-cust')); return }
        var c = e.target.closest('.rec.edit, .ev, tr[data-row]'); if (!c || e.target.closest('a')) return
        var r = rows.filter(function (x) { return String(x._row) === c.getAttribute('data-row') })[0]
        if (r && r._auto) { showCustomer(r['고객명']); return }  // (저절로 보이는 만료 · 구축 마감 — 고칠 건 계약 · 유지보수 탭에서)
        if (r) tab === '고객' ? showCustomer(r['고객명']) : openForm(tab, t.head, r)
      }
      draw(); jumpDraw(main, rows, draw)
      if (same && FST[tab]) { var f0 = FST[tab]; setTimeout(function () { (document.scrollingElement || document.body).scrollTop = f0.doc; main.scrollTop = f0.main; if ($('#cards')) $('#cards').scrollTop = f0.cards }, 0) }
      keepState(tab)
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#main').innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  // 일정 달력 — 한 달 칸(월요일 시작), 칸을 누르면 그날로 새 일정, 일정을 누르면 고치기
  var calKind = localStorage.getItem('sa.calKind2') || '영업', calMode = localStorage.getItem('sa.calMode2') || 'month', calMonth = ''  // 달력 먼저(v23)
  // 공휴일(시트 「공휴일」 탭 — tools/holidays.py 가 하루 한 번 구글 「대한민국의 휴일」에서 더함). 이름이 「취소」로 시작하면 뺀다
  var HOLS = {}
  function setHols(rows) { HOLS = {}; (rows || []).forEach(function (h) { var k = String(h['날짜'] || '').slice(0, 10); if (k.length === 10 && !/^취소/.test(String(h['이름'] || ''))) HOLS[k] = String(h['이름'] || '공휴일') }) }
  // 달 넘기기 — 「‹ 2026년 12월 ›」 처럼 화살표를 제목 바로 양옆에, 「이번 달」은 오른쪽 끝
  function calHead(ym, title) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)), pad = function (n) { return (n < 10 ? '0' : '') + n }
    var shift = function (k) { var d = new Date(y, m - 1 + k, 1); return d.getFullYear() + '-' + pad(d.getMonth() + 1) }
    return '<div class="calhead"><button data-mon="' + shift(-1) + '" aria-label="이전 달">‹</button><b>' + y + '년 ' + m + '월' + (title || '') + '</b><button data-mon="' + shift(1) + '" aria-label="다음 달">›</button>' +
      (ym !== thisMonth() ? '<button class="now" data-mon="' + thisMonth() + '">이번 달</button>' : '') + '</div>'
  }
  // 일정 색 — 담당자마다 다른 색(이름으로 정해져 누가 봐도 같다). CS 캘린더 일정은 왼쪽 굵은 선
  var PCOL = [['#e8f0fe', '#1a4fc4'], ['#e6f6ec', '#17803d'], ['#fff1e0', '#b45309'], ['#f3e8ff', '#7e22ce'], ['#fde7f1', '#be185d'], ['#e0f7f6', '#0f766e'], ['#f5ede6', '#7c4a1e'], ['#fff9db', '#8a6d00'], ['#ffe4e1', '#b42318'], ['#eef0f3', '#374151']]
  function personColor(name) {
    name = String(name || '').trim(); if (!name) return PCOL[9]
    var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 9973
    return PCOL[h % 9]
  }
  // 일정 → 영업활동 한 줄(영업 캘린더 · 고객 탭에 있는 고객만). 없으면 null
  function scheduleActivity(got, custNames) {
    var c = String(got['고객명'] || '').trim()
    if (!c || (custNames || []).indexOf(c) < 0 || got['캘린더'] === 'CS' || got['상태'] === '취소') return null
    return { '날짜': got['날짜'], '고객명': c, '담당 영업': got['담당 영업'] || '', '유형': got['유형'] || '일정',
      '내용': ['[일정]', [got['시작'], got['끝']].filter(Boolean).join('–'), got['내용'] || got['유형'] || '', got['장소'] ? '(' + got['장소'] + ')' : ''].filter(Boolean).join(' '), '다음 할 일': '' }
  }
  // 색 안내 — 이 캘린더에 일정이 있는 사람 모두(「내 일정만」 · 이번 달과 상관없이). all 을 안 주면 xs 만
  function personLegend(xs, all) {
    var seen = {}; xs.concat(all || []).forEach(function (r) { seen[String(r['담당 영업'] || '').trim() || '담당 없음'] = 1 })
    var ns = Object.keys(seen).sort(); if (!ns.length) return ''
    return '<div class="plegend">' + ns.map(function (n) { var c = personColor(n === '담당 없음' ? '' : n); return '<span><i style="background:' + c[1] + '"></i>' + esc(n) + '</span>' }).join('') + '</div>'
  }
  // 일정 달력에 저절로 보이는 마감 — 구축 중(검수 전) 계약의 계약 종료일, 유지보수(계약 중 · 무상)의 종료일(다음 계약이 이어지면 뺌). 시트에는 안 쓴다
  function autoDeadlines(contracts, maints, customers) {
    var nk = function (x) { return String(x || '').replace(/\(주\)|㈜|주식회사|\s+/g, '') }, own = {}, out = [], n = 0
    ;(customers || []).forEach(function (c) { var o = String(c['담당 영업'] || '').trim(); if (o && c['고객명']) own[nk(c['고객명'])] = o })
    var ms = markM((maints || []).slice()), by = {}
    ms.forEach(function (r) { (by[r['고객명']] = by[r['고객명']] || []).push(r) })
    markDlv((contracts || []).slice(), ms).forEach(function (k) {
      if (k._s !== '납품 중') return
      out.push({ '날짜': String(k['계약 종료일']).slice(0, 10), '고객명': k['고객명'], '담당 영업': own[nk(k['고객명'])] || '', '유형': k._late ? '검수 지연' : '구축 마감', '내용': k['계약명'] || '', '캘린더': '영업', '상태': '예정', _auto: '구축', _late: !!k._late, _row: 'auto' + (n++) })
    })
    ms.forEach(function (r) {
      var e = String(r['종료일'] || '').slice(0, 10); if (!/^(계약 중|무상)$/.test(r['상태']) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) return
      if (by[r['고객명']].some(function (x) { return x !== r && /^(계약 중|무상)$/.test(x['상태']) && String(x['시작일'] || '') > e })) return
      out.push({ '날짜': e, '고객명': r['고객명'], '담당 영업': own[nk(r['고객명'])] || '', '유형': r['상태'] === '무상' ? '무상 유지보수 만료' : '유지보수 만료', '내용': r['유지보수 계약명'] || r['제품'] || '', '캘린더': '영업', '상태': '예정', _auto: '만료', _row: 'auto' + (n++) })
    })
    return out
  }
  function monthGrid(xs, all) {
    var ym = calMonth || thisMonth(), y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7))
    var first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate(), lead = (first.getDay() + 6) % 7
    var pad = function (n) { return (n < 10 ? '0' : '') + n }
    var by = {}; xs.forEach(function (r) { var d = String(r['날짜']); if (d.slice(0, 7) === ym) (by[d] = by[d] || []).push(r) })
    var h = calHead(ym) + personLegend(xs.filter(function (r) { return String(r['날짜']).slice(0, 7) === ym }), all) + '<div class="grid">' +
      '월화수목금토일'.split('').map(function (w, i) { return '<div class="wd' + (i > 4 ? ' we' : '') + '">' + w + '</div>' }).join('')
    for (var i = 0; i < lead; i++) h += '<div class="cd blank"></div>'
    for (var d = 1; d <= days; d++) {
      var key = ym + '-' + pad(d), wk = (lead + d - 1) % 7
      h += '<div class="cd' + (key === today() ? ' today' : '') + (wk > 4 ? ' we' : '') + (HOLS[key] ? ' hol' : '') + '" data-day="' + key + '"><span class="n">' + d + '</span>' + (HOLS[key] ? '<span class="hn">' + esc(HOLS[key]) + '</span>' : '') +
        (by[key] || []).map(function (r) {
          var c = personColor(r['담당 영업'])
          if (r._auto) return '<div class="ev auto' + (r._late ? ' late' : '') + '" data-row="' + r._row + '" title="' + esc(r['유형'] + ' — ' + r['내용'] + (r['담당 영업'] ? ' · ' + r['담당 영업'] : '')) + '">' + (r._auto === '구축' ? '🛠 ' : '⏳ ') + esc(r['고객명']) + '</div>'
          return '<div class="ev ' + (r['캘린더'] === 'CS' ? 'cs' : 'sales') + (r['상태'] === '취소' ? ' off' : '') + '" style="background:' + c[0] + ';color:' + c[1] + '" title="' + esc(r['담당 영업'] || '') + '" data-row="' + r._row + '">' + esc((r['시작'] ? r['시작'] + ' ' : '') + (r['고객명'] || r['내용'] || r['유형'] || '')) + '</div>'
        }).join('') + '</div>'
    }
    return h + '</div>'
  }
  // ---------- 계산서 발행 달력 — 발행 전 계산서를 날짜마다, 날짜를 누르면 경영팀에 보낼 「발행 요청」 문안 ----------
  var billMode = localStorage.getItem('sa.billMode2') || 'cal'  // 달력 먼저(v25)
  var mMode = localStorage.getItem('sa.mMode') || 'list', fcRate = Number(localStorage.getItem('sa.fcRate')) || 12, fcYear = '', fcB
  // 「발행 전만」 — 발행 · 수금 끝난 것과 계약 시작 전인 것을 뺀 나머지(달력 · 목록 같은 기준)
  function billOpen(r) { return !(r['상태'] === '발행 완료' || r['상태'] === '수금 완료' || r['상태'] === '계약 시작 전') }
  function billTodo(r) { return r['상태'] === '발행 전' || r['상태'] === '청구 전' }
  function billDone(r) { return r['상태'] === '발행 완료' || r['상태'] === '수금 완료' }
  function billDoneDay(r) { var p = String(r['발행일'] || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(p) ? p : String(r['청구 예정일'] || '') }
  // 건 하나 고치기 — 발행 완료(발행일 고르기) · 발행 예정일 바꾸기 · 발행 전으로 되돌리기
  //  예정일을 직접 바꾸면 「발행일 기준」을 비워 공휴일 자동 이동(tools/holidays.py)이 다시 옮기지 않게 한다.
  //  변경기록 글 「발행 예정일 직접 변경: A → B」 는 tools/check_bills.py 가 읽는다(엑셀과 날짜가 달라도 의도한 차이로) — 글을 바꾸면 거기도 같이
  function billPlan(r, mode, day) {
    var due = String(r['청구 예정일'] || ''), iss = String(r['발행일'] || '').slice(0, 10), who = ' (' + r['고객명'] + ' ' + (r['회차'] || due) + ')'
    if (mode !== 'undo' && !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return { err: '날짜를 골라 주세요' }
    if (mode === 'done') {
      if (billDone(r)) return day === iss ? { err: '발행일이 그대로예요' } : { set: { '발행일': day }, log: '고침: 발행일 ' + (iss || '(빈칸)') + ' → ' + day + who }
      return { set: { '상태': '발행 완료', '발행일': day }, log: '고침: 상태 ' + r['상태'] + ' → 발행 완료 · 발행일=' + day + who }
    }
    if (mode === 'due') return day === due ? { err: '예정일이 그대로예요' } : { set: { '청구 예정일': day, '발행일 기준': '' }, log: '발행 예정일 직접 변경: ' + (due || '(빈칸)') + ' → ' + day + who }
    if (mode === 'undo') return r['상태'] === '발행 완료' ? { set: { '상태': '발행 전', '발행일': '' }, log: '고침: 상태 발행 완료 → 발행 전 · 발행일 ' + (iss || '(빈칸)') + ' 지움' + who } : { err: '발행 완료인 건만 되돌릴 수 있어요' }
    return { err: '무엇을 할지 골라 주세요' }
  }
  function sameBill(a, b) { return !!(a && b) && ['고객명', '건명', '회차', '금액(원)', '청구 예정일', '상태', '발행일'].every(function (k) { return String(a[k] == null ? '' : a[k]) === String(b[k] == null ? '' : b[k]) }) }
  // 저장 직전에 시트를 다시 읽어 같은 줄인지 본다(그사이 줄이 밀리거나 남이 고쳤으면 쓰지 않는다)
  function billFresh(rs) {
    return readFresh(['수금']).then(function (d) {  // (읽어 둔 것 45초 말고 늘 새로)
      var t = d['수금'], bad = rs.filter(function (r) { return !sameBill(r, t.rows.filter(function (x) { return x._row === r._row })[0]) })
      if (bad.length) throw new Error('그사이 시트가 바뀌었어요(' + bad[0]['고객명'] + ') — 새로고침한 뒤 다시 해 주세요')
      return t.head
    })
  }
  function billEdit(r, done) {
    var isDone = billDone(r), due = String(r['청구 예정일'] || ''), iss = String(r['발행일'] || '').slice(0, 10), full = due.length === 10
    var d = document.createElement('div'); d.className = 'sheet form'
    var opt = function (v, t, on) { return '<label class="bopt"><input type="radio" name="bmode" value="' + v + '"' + (on ? ' checked' : '') + '> ' + t + '</label>' }
    d.innerHTML = '<div class="card" style="max-width:440px"><div class="fh"><h3>' + esc(r['고객명']) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
      '<p class="muted">' + esc(isBuild(r) ? billKindName(r) + ' · ' + r['건명'] : r['회차'] || r['건명'] || '') + ' · ' + esc(Number(r['금액(원)'] || 0).toLocaleString('ko-KR')) + '원 · <b>' + esc(r['상태']) + '</b><br>발행 예정일 ' + esc(due || '없음') + (isDone ? ' · 발행일 ' + esc(iss || '없음') : '') + ' · 수금 탭 ' + r._row + '행</p>' +
      '<div class="bopts">' + (isDone ? opt('done', '발행일 바꾸기', true) + (r['상태'] === '발행 완료' ? opt('undo', '발행 전으로 되돌리기') : '') : opt('done', '발행 완료 — 실제 발행한 날', true) + opt('due', '아직 발행 전 — 발행 예정일 바꾸기')) + '</div>' +
      '<div class="fld" id="beBox"><label for="beDay">발행일</label><input id="beDay" type="date" min="2000-01-01" max="2099-12-31"></div><div class="row left" id="beQuick"></div><p class="hint" id="beHint"></p>' +
      '<div class="row"><button id="beCancel">취소</button><button class="primary" id="beSave">저장</button></div></div>'
    document.body.appendChild(d)
    var mode = function () { return d.querySelector('[name=bmode]:checked').value }, inp = $('#beDay', d)
    var hint = function () {
      var m = mode(), v = inp.value, x = [], w = v ? new Date(v + 'T00:00:00').getDay() : 1
      if (m === 'undo') x.push(isBuild(r) ? '상태가 「발행 전」이 되고 발행일이 지워져요. 이미 무상으로 넘어간 유지보수 줄은 그대로예요 — 필요하면 유지보수 탭에서 고쳐 주세요.' : '상태가 「발행 전」이 되고 발행일이 지워져요. 엑셀에 색이 칠해져 있으면 한 시간 안에 다시 발행 완료로 바뀌니 색도 지워 주세요.')
      else if (v && (w === 0 || w === 6 || HOLS[v])) x.push('⚠ 고른 날은 ' + (HOLS[v] || '주말') + '이에요.')
      if (m === 'done' && v > today()) x.push('⚠ 오늘보다 뒤 날짜예요.')
      if (m === 'due') { x.push('직접 정한 날짜라 공휴일이 바뀌어도 저절로 옮기지 않아요.'); if (!isBuild(r) && full && v && v.slice(0, 7) !== due.slice(0, 7)) x.push('⚠ 달이 바뀌어요 — 발행 요청 문안의 품명(몇 월분)을 꼭 확인해 주세요.') }
      $('#beHint', d).textContent = x.join(' ')
    }
    var sync = function () {
      var m = mode(), qs = m === 'done' ? [['오늘', today()]].concat(full ? [['예정일 ' + due.slice(5).replace('-', '/'), due]] : []) : []
      $('#beBox', d).style.display = m === 'undo' ? 'none' : ''
      $('#beBox label', d).textContent = m === 'due' ? '새 발행 예정일' : '발행일'
      inp.value = m === 'due' ? (full ? due : today()) : isDone && iss ? iss : today()
      $('#beQuick', d).innerHTML = qs.map(function (q) { return '<button type="button" data-q="' + q[1] + '">' + esc(q[0]) + '</button>' }).join('')
      hint()
    }
    d.querySelector('.bopts').onchange = sync; inp.oninput = hint
    $('#beQuick', d).onclick = function (e) { var b = e.target.closest('[data-q]'); if (b) { inp.value = b.getAttribute('data-q'); hint() } }
    $('#beCancel', d).onclick = function () { d.remove() }
    $('#beSave', d).onclick = function () {
      var m = mode(), v = inp.value, p = billPlan(r, m, v), btn = this; if (p.err) { toast(p.err); return }
      if (m === 'done' && v > today() && !confirm('발행일이 오늘보다 뒤예요(' + v + '). 그대로 저장할까요?')) return
      btn.disabled = true
      billFresh([r]).then(function (head) {
        if (head.indexOf('발행일') < 0) throw new Error('「수금」 탭에 「발행일」 칸이 없어요')
        return store.update('수금', head, [{ row: r._row, set: p.set, log: p.log }])
      }).then(function () {
        Object.keys(p.set).forEach(function (k) { r[k] = p.set[k] }); lists = null
        return m === 'done' ? cbAfter([r]).then(null, function (e) { return '무상 유지보수는 맞추지 못했어요(' + e.message + ')' }) : ''
      }).then(function (cm) { d.remove()
        toast(r['고객명'] + (m === 'due' ? ' 발행 예정일 ' + v : m === 'undo' ? ' 발행 전으로 되돌렸어요' : ' 발행 완료 · 발행일 ' + v) + (cm ? ' — ' + cm : '')); if (done) done()
      }, function (e) { btn.disabled = false; if (e.message !== 'auth') toast('저장하지 못했어요 — ' + e.message) })
    }
    sync(); return d
  }
  // 그날 발행 완료 목록 — 줄을 누르면 고치기(발행일 바꾸기 등)
  function billDoneList(day, all, head) {
    var xs = all.filter(function (r) { return billDone(r) && billDoneDay(r) === day }).sort(function (a, b) { return String(a['고객명']).localeCompare(String(b['고객명'])) })
    var d = document.createElement('div'); d.className = 'sheet form'
    d.innerHTML = '<div class="card wide"><div class="fh"><h3>' + esc(day.length === 10 ? korDate(day) : day + ' (날짜 미정)') + ' 발행 완료 — ' + xs.length + '건 · ' + esc(wonx(sumOf(xs, '금액(원)'))) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
      '<p class="hint">줄을 누르면 발행일을 바꾸거나 발행 전으로 되돌릴 수 있어요.</p><div class="tblwrap"><table class="tbl fit"><tr><th>고객명</th><th>회차</th><th class="num">금액</th><th>예정일</th><th>발행일</th><th>상태</th></tr>' +
      xs.map(function (r) { var due = String(r['청구 예정일'] || ''), iss = String(r['발행일'] || '').slice(0, 10)
        return '<tr data-row="' + r._row + '" style="cursor:pointer"><td>' + esc(r['고객명']) + '</td><td>' + esc(isBuild(r) ? billKindName(r) : r['회차'] || '') + '</td><td class="num">' + wonx(r['금액(원)']) + '</td><td>' + esc(due) + '</td><td>' + (iss ? esc(iss) + (due.length === 10 && iss > due ? ' <span class="late">(늦게)</span>' : '') : '<span class="muted">없음</span>') + '</td><td>' + esc(r['상태']) + '</td></tr>' }).join('') +
      '</table></div></div>'
    document.body.appendChild(d)
    d.querySelector('table').onclick = function (e) { var tr = e.target.closest('tr[data-row]'); if (!tr) return; var r = xs.filter(function (x) { return String(x._row) === tr.getAttribute('data-row') })[0]; if (r) { d.remove(); billEdit(r, function () { showTab('수금') }) } }
    return d
  }
  // 날짜가 지났는데 발행 완료가 안 된 계산서는 오늘(주말 · 공휴일이면 다음 평일) 칸에 같이 보인다 — 시트의 청구 예정일은 그대로 둔다(화면에서만 미룸)
  function bizDay(k) { var d = new Date(k + 'T00:00:00'); while (d.getDay() === 0 || d.getDay() === 6 || HOLS[ymd(d)]) d.setDate(d.getDate() + 1); return ymd(d) }
  function ymd(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) }
  function billShow(r, now) { var d = String(r['청구 예정일'] || ''), t = bizDay(now || today()); return billTodo(r) && /^\d{4}-\d{2}-\d{2}$/.test(d) && d < t ? t : d }
  function billLate(r, now) { var d = String(r['청구 예정일'] || ''); return billTodo(r) && d.length === 10 && billShow(r, now) !== d }
  // 구축 계산서가 섞여 있으면 따로 센 합계도
  function billSplit(xs) { var b = xs.filter(isBuild), m = xs.length - b.length; return b.length && m ? ' · 유지보수 ' + m + '건 ' + money(sumOf(xs, '금액(원)') - sumOf(b, '금액(원)')) + ' / 구축 ' + b.length + '건 ' + money(sumOf(b, '금액(원)')) : '' }
  function billSum(xs) {
    var up = xs.filter(function (r) { return billTodo(r) && !billLate(r) && String(r['청구 예정일']) >= today() }), late = xs.filter(function (r) { return billLate(r) })
    return '앞으로 발행 ' + up.length + '건 · ' + money(sumOf(up, '금액(원)')) + '<span class="muted">' + billSplit(up) + '</span>' + (late.length ? ' <span class="late">· 날짜 지났는데 발행 전 ' + late.length + '건 ' + money(sumOf(late, '금액(원)')) + ' → ' + esc(korDate(bizDay(today()))) + ' 칸에 같이 보여요</span>' : '') + ' <span class="muted tip">· 날짜를 누르면 발행 요청 문안, 고객 이름을 누르면 발행 완료 · 날짜 바꾸기</span>'
  }
  function billGrid(xs) {
    var ym = calMonth || thisMonth(), y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7))
    var first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate(), lead = (first.getDay() + 6) % 7
    var pad = function (n) { return (n < 10 ? '0' : '') + n }
    var by = {}; xs.forEach(function (r) { var d = billShow(r); if (billTodo(r) && d.slice(0, 7) === ym) (by[d.length === 10 ? d : ym] = by[d.length === 10 ? d : ym] || []).push(r) })
    // 발행 완료도 달력에 — 발행일 칸(없으면 청구 예정일 칸)에 「✓ 완료 N건」. 「발행 전만」 을 켜면 안 보인다
    var dn = {}; xs.forEach(function (r) { if (!billDone(r)) return; var d = billDoneDay(r); if (d.slice(0, 7) === ym) (dn[d.length === 10 ? d : ym] = dn[d.length === 10 ? d : ym] || []).push(r) })
    // 고객 이름을 누르면 그 건 하나 고치기(billEdit), 「외 N곳」 · 건수를 누르면 그날 전체
    var names = function (b, key, dn1) {
      return b.slice(0, 3).map(function (r) { var lt = !dn1 && billLate(r); return '<div class="bn one' + (lt ? ' late' : '') + (dn1 ? ' ok' : '') + '" data-bone="' + r._row + '" title="' + esc(r['고객명']) + ' — 눌러서 ' + (dn1 ? '발행일 바꾸기' : '발행 완료 · 날짜 바꾸기') + '">' + (isBuild(r) ? '<i class="bk">' + esc(r['회차'] || '구축') + '</i>' : '') + esc(r['고객명']) + (lt ? ' (' + Number(String(r['청구 예정일']).slice(5, 7)) + '/' + Number(String(r['청구 예정일']).slice(8, 10)) + '~)' : '') + '</div>' }).join('') +
        (b.length > 3 ? '<div class="bn muted"' + (dn1 ? ' data-bdone="' + key + '"' : '') + '>외 ' + (b.length - 3) + '곳</div>' : '')
    }
    var doneTag = function (key) { var b = dn[key] || []; return b.length ? '<div class="bdone" data-bdone="' + key + '" title="' + esc(b.map(function (r) { return r['고객명'] }).join(', ')) + '">✓ 완료 ' + b.length + '건 ' + money(sumOf(b, '금액(원)')) + '</div>' + names(b, key, true) : '' }
    var cell = function (key, label) {
      var b = by[key] || []; if (!b.length) return label + doneTag(key)
      var lt = b.filter(function (r) { return billLate(r) })
      return label + '<div class="bev' + (lt.length ? ' late' : '') + '" data-bday="' + key + '"' + (lt.length ? ' title="날짜가 지났는데 발행 완료가 안 된 ' + lt.length + '건이 이 날로 미뤄져 있어요"' : '') + '><b>' + b.length + '건</b> ' + money(sumOf(b, '금액(원)')) + '</div>' +
        (lt.length ? '<div class="bn late">밀린 ' + lt.length + '건 포함</div>' : '') +
        names(b, key) + doneTag(key)
    }
    var h = calHead(ym, ' 계산서 발행') +
      (by[ym] || dn[ym] ? '<div class="nodate">' + cell(ym, '<b>날짜 미정</b> <span class="muted">(엑셀에 발행일 없음)</span>') + '</div>' : '') + '<div class="grid bill">' +
      '월화수목금토일'.split('').map(function (w, i) { return '<div class="wd' + (i > 4 ? ' we' : '') + '">' + w + '</div>' }).join('')
    for (var i = 0; i < lead; i++) h += '<div class="cd blank"></div>'
    for (var d = 1; d <= days; d++) {
      var key = ym + '-' + pad(d), wk = (lead + d - 1) % 7
      h += '<div class="cd' + (key === today() ? ' today' : '') + (wk > 4 ? ' we' : '') + (HOLS[key] ? ' hol' : '') + (by[key] ? ' has' : '') + '"' + (by[key] ? ' data-bday="' + key + '"' : '') + '>' + cell(key, '<span class="n">' + d + '</span>' + (HOLS[key] ? '<span class="hn">' + esc(HOLS[key]) + '</span>' : '')) + '</div>'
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
      else if (BK.날짜.test(k)) { var d = /(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월/.exec(v) || /(\d{4})[.\-](\d{1,2})/.exec(v); if (d) cur.ref = { y: Number(d[1]) || 0, m: Number(d[2]), lag: /전월분|익월\s*발행/.test(v) ? 1 : 0 } }
      else if (!/^(금액|검수금액)$/.test(k)) cur.etc.push(line.trim())
    })
    var b = blocks.filter(function (x) { return x.n === key && (x['계약사'] || x['품명']) })[0] || blocks.filter(function (x) { return x['계약사'] || x['품명'] })[0] || blocks[0] || { etc: [] }
    b.form = !!(b['계약사'] || b['품명'])
    return b
  }
  // 품명의 「N월분」 · 「N분기」 · 「N차분」 · 연도를 이번 계산서에 맞춘다. 회차 칸의 (12월분) · (4분기) · (12) 표기가 먼저,
  // 없으면 메모에 적힌 예전 발행 날짜(ref)와 품명의 차이를 그대로 옮긴다(예: 9월 30일 발행 = 3분기 → 12월 31일 발행 = 4분기)
  // 회차 번호 — 회차 칸의 (12) · (12회차), 또는 메모 속 「11회차 발행 필요」
  function seqOf(q) { var x = /\((\d{1,2})\s*(?:회?차)?\)/.exec(q) || /(\d{1,2})\s*회?차\s*발행\s*필요/.exec(q); return x ? Number(x[1]) : 0 }
  // 회차 칸에 번호가 없으면 같은 고객 · 건명의 앞 계산서 번호 + 1
  function seqNext(r, all) {
    var n = seqOf(String(r['회차'] || '')); if (n) return n
    var d = String(r['청구 예정일']), mx = 0
    ;(all || []).forEach(function (x) { if (x !== r && x['고객명'] === r['고객명'] && x['건명'] === r['건명'] && String(x['청구 예정일']) < d) mx = Math.max(mx, seqOf(String(x['회차'] || ''))) })
    return mx ? mx + 1 : 0
  }
  function billItem(name, r, ref, seq) {
    var due = String(r['청구 예정일']), q = String(r['회차'] || ''), mo = Number(due.slice(5, 7)) || 0, yr = Number(due.slice(0, 4))
    var mm = /\([^)]*?(\d{1,2})월분/.exec(q), qq = /\([^)]*?(\d)분기/.exec(q), n0 = seqOf(q) || seq || 0, out = String(name || ''), warn = []
    var wrap = function (x, n) { return ((x - 1) % n + n) % n + 1 }
    // 몇 월분인지(2026-12-21 바꿈 — 메모 속 예전 발행 견본으로 달을 옮기면 틀리는 곳이 많아서):
    //   ① 회차 칸 괄호의 달(「(12월분)」 · 「(11월, 12월 분)」, 날짜 「12월 15일」 은 빼고) ② 메모 날짜 줄에 「전월분」 · 「익월 발행」 이면 앞달
    //   ③ 그 밖엔 청구 달(엑셀 「세금계산서 발행 계획」 의 그 달 칸). 예전 견본대로면 다른 달이 나오는 곳은 바꾸지 않고 「확인」 경고만
    var paren = (/\(([^)]*)\)/.exec(q) || [])[1] || ''
    var mlist = (paren.replace(/(\d{1,2})\s*월\s*\d{1,2}\s*일/g, '').replace(/20\d\d\s*년/g, '').match(/(\d{1,2})\s*월/g) || []).map(function (x) { return Number(x.replace(/\D/g, '')) })
      .filter(function (x, i, xs) { return x >= 1 && x <= 12 && xs.indexOf(x) === i })
    //   (②-1 발행일이 그달 1~5일이면 앞달분 — 「익월 초 발행」. 발행일 기준 칸, 없으면 청구 예정일의 날)
    var bday = /^\d{1,2}$/.test(String(r['발행일 기준'] || '').trim()) ? Number(r['발행일 기준']) : Number(due.slice(8, 10)) || 0
    var early = bday >= 1 && bday <= 5
    var svcMo = mlist.length ? mlist[mlist.length - 1] : mm ? Number(mm[1]) : (ref && ref.lag) || early ? wrap(mo - 1, 12) : mo, svcYr = svcMo > mo ? yr - 1 : yr
    var qt = /(\d)분기/.exec(out)
    var grp = /(\d{1,2})(\s*월?\s*)([,~\-·]\s*)(\d{1,2})(\s*월)/.exec(out)
    var mt = /(\d{1,2})(\s*)월분/.exec(out) || /(\d{1,2})월(\s*유지보수)/.exec(out) || /(\d{1,2})월(\s*(?:$|\)))/.exec(out)
    if (qt && (grp || mt)) warn.push('분기 품명 속 달 표기 확인')
    else if (grp) {  // 여러 달 묶음(「1,2월」 · 「1~3월」) — 묶음 전체를 이번 달들로
      var span = wrap(Number(grp[4]) - Number(grp[1]) + 1, 12), last = svcMo, first = mlist.length >= 2 ? mlist[0] : wrap(last - span + 1, 12)
      out = out.replace(grp[0], first + grp[2].replace(/\s+$/, '') + grp[3] + last + grp[5])
    } else if (mt) {
      if (!mlist.length && !mm && ref && ref.m && !ref.lag && !early) {
        var guess = wrap(mo + Number(mt[1]) - ref.m, 12)
        if (guess !== svcMo) warn.push('달 확인 — 청구 달 기준 ' + svcMo + '월분으로 적음(메모의 예전 발행 견본대로면 ' + guess + '월분)')
      }
      out = out.replace(mt[0], svcMo + mt[0].slice(mt[1].length))
    } else if (mlist.length || mm) out = out.replace(/\s*$/, ' ' + (mlist.length >= 2 ? mlist.join(',') + '월분' : svcMo + '월분'))  // (품명에 달이 없는데 회차에 달이 적힌 경우)
    var nq = qq ? Number(qq[1]) : qt && ref && ref.m ? wrap(Math.ceil(mo / 3) + Number(qt[1]) - Math.ceil(ref.m / 3), 4) : qt ? Math.ceil(mo / 3) : 0
    if (qt) out = out.replace(qt[0], nq + '분기')
    else if (qq) out = out.replace(/\s*$/, ' ' + nq + '분기')  // (품명에 분기가 없는데 회차가 「(4분기)」 — 분기를 붙인다)
    var ct = /(\d+)(\s*)(차분|회차)/.exec(out)
    if (ct) { if (n0) out = out.replace(ct[0], n0 + ct[2] + ct[3]); else warn.push('차수(○' + ct[3] + ') 확인') }
    // 연도 — 「2025년」 · 「25년」 · 「22년도」 모두 이번 계산서의 해로. 사업 기간(「25-26년」 · 「2025~2026년」 · 「26년 ~27년」)은 그대로
    var ys = out.match(/(?:20)?2\d년/g) || [], range = /\d\d\s*년?\s*[~\-]\s*(?:20)?\d\d\s*년/.test(out) || ys.length > 1
    var itYr = !mt && !grp && nq === 4 && mo <= 3 ? yr - 1 : svcYr  // (4분기분을 다음 해 1~3월에 발행하면 앞 해)
    if (ys.length && !range) out = out.replace(/(20)?2\d년/, function (x, c) { return (c ? itYr : String(itYr).slice(2)) + '년' })
    // 유지보수 기간이 이미 지난 날짜면(「(25.05.01 ~ 26.04.30)」) 고치지 않고 알린다 — 선납 · 후납에 따라 기간이 달라서
    var pe = /~\s*(?:20)?(\d\d)\s*\.\s*(\d{1,2})/.exec(out)
    if (pe && 2000 + Number(pe[1]) + '-' + ('0' + pe[2]).slice(-2) < due.slice(0, 7)) warn.push('품명의 유지보수 기간이 지난 날짜예요 — 새 기간으로 고쳐 주세요')
    if (!out) warn.push('품명 없음 — 직접 적어 주세요')
    return { text: out, warn: warn }
  }
  // VAT 포함 · 별도 — 「수금」 금액은 엑셀 발행 계획 그대로라 고객마다 포함 · 별도가 섞여 있다.
  // 메모(발행 방법)의 금액 줄 중 이 금액과 같은 줄의 표기를 따른다(「6,424,000원(VAT포함)」). 같은 금액이 없으면: 메모가 모두 포함이면 포함 + 확인 경고, 아니면 별도
  //   메모에 같은 금액이 없으면 유지보수 탭의 연 금액 ÷ 청구 횟수(월 12 · 분기 4 · 반기 2 · 연 N회)와 견줘 1.1배면 포함, 같으면 별도
  function billVat(memo, amt, m) {
    var ls = String(memo || '').split(/\r?\n/).map(function (l) {
      var v = /(?:VAT|부가세)\s*(포함|별도)|(포함|별도)\s*(?:VAT|부가세)/i.exec(l)
      if (!/금\s*액/.test(l) || !v) return null
      var as = (l.replace(/^[^:：]*[:：]/, '').match(/\d{1,3}(?:,\d{3})+|\d{4,}/g) || []).map(function (x) { return Number(x.replace(/,/g, '')) })
      return { as: as, inc: (v[1] || v[2]) === '포함' }
    }).filter(Boolean)
    var same = ls.filter(function (x) { return x.as.indexOf(amt) >= 0 })[0]
    if (same) return { label: same.inc ? 'VAT포함' : 'VAT별도' }
    var yr = Number(m && m['금액(원/년)']) || 0, cy = String((m && m['청구 주기']) || ''), n = /^월/.test(cy) ? 12 : /분기/.test(cy) ? 4 : /반기/.test(cy) ? 2 : Number((/(\d+)\s*회/.exec(cy) || [])[1]) || 0
    var ra = yr && n && amt ? amt / (yr / n) : 0
    if (ra > 1.07 && ra < 1.13) return { label: 'VAT포함' }
    if (ra > 0.97 && ra < 1.03) return ls.some(function (x) { return x.inc }) ? { label: 'VAT별도', warn: 'VAT 별도로 적음 — 연 금액 ÷ ' + n + '회와 같은 금액이라서(메모 예전 견본은 포함) 확인 필요' } : { label: 'VAT별도' }
    if (ls.length && ls.every(function (x) { return x.inc })) return { label: 'VAT포함', warn: 'VAT 포함으로 적음 — 메모 금액과 이번 금액이 달라 확인 필요' }
    return { label: 'VAT별도' }
  }
  // 발행 구분 — 유지보수 줄의 「발행 구분」 칸(없으면 「발행 방법」 글에서): 역발행(업체가 발행 → 우리는 확인만) · 사이트 검수
  function billKind(m) {
    var k = String((m && m['발행 구분']) || ''), t = String((m && m['발행 방법']) || '')
    var rev = /역발행/.test(k) || (!k && /역발행/.test(t)), site = /사이트/.test(k) || (!k && /https?:\/\//.test(t))
    return { rev: rev, site: site, label: (rev ? '역발행' : '정발행') + (site ? ' · 사이트' : '') }
  }
  function mtags(r) {
    var k = billKind(r), h = ''
    if (r['상태'] === '납품 중' && String(r['검수일'] || '').trim()) h += '<span class="tag bld" title="검수 ' + esc(r['검수일']) + ' — 구축 계산서를 모두 발행하면 검수일부터 무상으로 넘어가요">계산서 대기</span>'
    else if (r['상태'] === '납품 중' && /^\d{4}-\d{2}-\d{2}/.test(String(r['종료일'] || '')) && String(r['종료일']).slice(0, 10) < today()) h += '<span class="tag rev" title="계약 종료일(' + esc(String(r['종료일']).slice(0, 10)) + ')이 지났는데 검수일이 없어요 — 계약에 검수일을 넣어 주세요">검수 지연</span>'
    if (String(r['발행 구분'] || r['발행 방법'] || '').trim()) h += '<span class="tag ' + (k.rev ? 'rev' : 'fwd') + '" title="' + (k.rev ? '역발행' + (r['계약사'] ? ' — ' + esc(r['계약사']) : '') : '정발행') + '">' + (k.rev ? (r['계약사'] && cn(r['계약사']) !== cn(r['고객명']) ? esc(r['계약사']) + ' · ' : '') + '역발행' : '정발행') + '</span>'
    if (k.site) h += '<span class="tag site" title="' + esc(r['검수 · 발행 사이트'] || '') + '">사이트 검수</span>'
    return h
  }
  // 발행 완료 표시 — 「수금」 탭 상태 = 발행 완료, 발행일 = 오늘. 엑셀(투트랙)은 사람이 색을 칠한다(거꾸로 엑셀 색은 1시간마다 시트로 — tools/xls_paid.py)
  // 원 단위까지 그대로(만 · 억으로 줄이지 않음) — 발행 완료를 누르는 곳은 금액이 정확해야 한다
  function wonx(v) { return (Number(v) || 0).toLocaleString('ko-KR') + '원' }
  function doneBox(rs) {
    if (!rs.length) return ''
    return '<div class="donebox"><b>발행했으면 눌러 주세요</b> <span class="muted">— 시트 「수금」 상태가 「발행 완료」가 되고 발행일이 남아요</span><div class="drow"><label for="bIss">발행일</label><input type="date" id="bIss" min="2000-01-01" max="2099-12-31" value="' + today() + '"></div>' +
      rs.map(function (r) { return '<div class="drow"><span>' + esc(r['고객명']) + (isBuild(r) ? ' · ' + esc(billKindName(r)) : '') + ' · ' + esc(wonx(r['금액(원)'])) + '</span><span><button data-bedit="' + r._row + '" title="발행일 · 발행 예정일 바꾸기">날짜 바꾸기</button> <button data-done="' + r._row + '">발행 완료</button></span></div>' }).join('') +
      (rs.length > 1 ? '<div class="drow"><span></span><button class="primary" data-done="' + rs.map(function (r) { return r._row }).join(',') + '">모두 발행 완료(' + rs.length + '건)</button></div>' : '') + '</div>'
  }
  function markIssued(rs, day) {
    return billFresh(rs).then(function (head) { return store.update('수금', head, rs.map(function (r) {
      var p = billPlan(r, 'done', day); return { row: r._row, set: p.set, log: p.log }
    })) })
  }
  // ---------- 데이터 저장 창구(store) ----------
  // 새 기능은 시트를 직접 부르지 않고 이 창구로 쓴다 — 나중에 별도 DB(서버 API)로 옮길 때 이 안만 바꾸면 되게.
  //   store.update(탭, 머리글, [{ row: 행 번호(나중엔 id), set: {칸: 값}, log: 변경기록 글 }])
  var store = {
    update: function (tab, head, items) {
      var data = [], bad = []
      items.forEach(function (it) {
        Object.keys(it.set).forEach(function (k) {
          var c = head.indexOf(k); if (c < 0) { bad.push(k); return }
          var v = it.set[k]; data.push({ range: "'" + tab + "'!" + colA(c) + it.row, values: [[DATE_HEAD.test(k) && v !== '' ? toSerial(v) : v]] })
        })
      })
      if (bad.indexOf('상태') >= 0) return Promise.reject(new Error('「' + tab + '」 탭에 「상태」 칸이 없어요'))
      return api('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data: data } }).then(function () {
        var who = auth.me.name + '(화면)', now = nowKst()
        return api('/values/' + rng('변경기록', 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: items.map(function (it) { return [now, who, tab, it.row, it.log] }) } }).catch(function () {})
      })
    }
  }
  // 문안의 날짜 = 원래 발행 예정일(「발행일 기준」 — 「20」 · 「말일」). 발행(요청)은 주말 · 공휴일이면 다음 평일(청구 예정일)이지만,
  // 계산서에 적는 날짜는 원래 날. 기준이 없는 줄(사람이 날짜를 정한 줄)은 청구 예정일 그대로
  function billOrigDate(r) {
    var d = String(r['청구 예정일'] || '').slice(0, 10), b = String(r['발행일 기준'] || '').trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !b) return d
    var y = +d.slice(0, 4), m = +d.slice(5, 7)
    var at = function (y2, m2) {
      var last = new Date(y2, m2, 0).getDate(), n = /말일|월말/.test(b) ? last : /^\d{1,2}$/.test(b) ? Math.min(+b, last) : 0
      return n ? y2 + '-' + ('0' + m2).slice(-2) + '-' + ('0' + n).slice(-2) : ''
    }
    var c = at(y, m)
    if (!c) return d
    // 말일(또는 그달에 없는 날 → 말일)은 그달 마지막 평일로 「앞당겨」 발행 — 원래 날이 뒤에 있어도 같은 달.
    // 그 밖의 날은 다음 평일로 「미뤄」 발행 — 원래 날이 청구 예정일보다 뒤면 앞달 날이 넘어온 것
    var endOf = /말일|월말/.test(b) || +b >= new Date(y, m, 0).getDate()
    if (c > d && !endOf) c = m === 1 ? at(y - 1, 12) : at(y, m - 1)
    return c || d
  }
  function korDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.slice(0, 4) + '년 ' + s.slice(5, 7) + '월 ' + s.slice(8, 10) + '일' : s.slice(0, 4) + '년 ' + s.slice(5, 7) + '월 (날짜 미정)' }
  // 구축 계산서 한 건의 발행 요청 문안 — 계약사 · 담당자는 계약에서, 품명 = 계약명 + 회차(일시불이면 회차 없이)
  function cbText(r, contracts) {
    var k = (contracts || []).filter(function (x) { return String(x['고객명']).trim() === String(r['고객명']).trim() && cbName(x) === String(r['건명']).trim() })[0], w = [], who = cbContact(k), rn = String(r['회차'] || '')
    if (!k) w.push('「계약」 탭에서 같은 이름의 구축 계약을 찾지 못했어요'); if (!who) w.push('계산서 담당자 없음 — 구축 계약 카드의 「계산서」에서 적어 주세요')
    return { text: '계약사 : ' + ((k && k['계약사']) || r['고객명']) + '\n날   짜 : ' + korDate(billOrigDate(r)) + '\n금   액 : ' + (Number(r['금액(원)']) || 0).toLocaleString('ko-KR') + '원(VAT별도)\n품   명 : ' + r['건명'] + (rn && rn !== '일시불' ? ' ' + rn : '') + '\n담당자 : ' + who, warn: w }
  }
  function billDay(day, all) {
    var xs = all.filter(function (r) { return billTodo(r) && billShow(r) === day }).sort(function (a, b) { return String(a['고객명']).localeCompare(String(b['고객명'])) })
    var d = document.createElement('div'); d.className = 'sheet form'
    d.innerHTML = '<div class="card"><div class="fh"><h3>' + esc(korDate(day)) + ' 발행 요청</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div><p class="muted">불러오는 중…</p></div>'
    document.body.appendChild(d)
    readMany(['유지보수', '수금', '계약']).then(function (D) {
      var M = D['유지보수'], BH = D['수금'].head
      var pick = function (who, due) {
        var ms = M.rows.filter(function (m) { return m['고객명'] === who })
        // (계약이 여러 줄이면 이 계산서 날짜가 기간 안에 드는 계약의 발행 방법 — 첫 줄은 이미 끝난 옛 계약일 수 있다. 2026-12-30 메리츠화재)
        var ok = ms.filter(function (m) { return String(m['발행 방법'] || '').trim() && /^(계약 중|기간 만료|무상)$/.test(m['상태']) })
        var on = function (m) { return String(m['시작일'] || '').slice(0, 10) <= due && String(m['종료일'] || '9999').slice(0, 10) >= due }
        return ok.filter(on)[0] || ok[0] || ms.filter(function (m) { return String(m['발행 방법'] || '').trim() })[0] || ms[0] || {}
      }
      var total = 0, warns = [], rev = [], site = []
      xs = xs.filter(function (r) { if (isBuild(r)) return true; var m = pick(r['고객명'], String(r['청구 예정일'] || '').slice(0, 10)), k = billKind(m); if (k.site) site.push([r, m]); if (k.rev) { rev.push([r, m]); return false } return true })
      xs = xs.filter(function (r) { return !isBuild(r) }).concat(xs.filter(isBuild)); var nb = xs.filter(isBuild).length, nm = xs.length - nb
      var blocks = xs.map(function (r) {
        if (isBuild(r)) { var bt = cbText(r, D['계약'].rows); total += Number(r['금액(원)']) || 0; bt.warn.forEach(function (w) { warns.push(r['고객명'] + ': ' + w) }); return bt.text }
        var m = pick(r['고객명'], String(r['청구 예정일'] || '').slice(0, 10)), k = (/· (\d+)\)/.exec(String(r['건명'])) || [])[1] || '1', inf = billInfo(m['발행 방법'], k), it = billItem(inf['품명'], r, inf.ref, seqNext(r, all))
        if (!inf.form && String(m['발행 방법'] || '').trim()) { it = { text: r['고객명'] + ' Mpower 유지보수 ' + Number(String(r['청구 예정일']).slice(5, 7)) + '월분', warn: ['발행 방법이 양식이 아님(포털 · 역발행 등) — 비고 확인'] } }
        var amt = Number(r['금액(원)']) || 0; total += amt
        var who = inf['계약사'] || m['계약사'] || r['고객명'], tel = inf['담당자'] || m['계산서 메일'] || ''
        if (!String(m['발행 방법'] || '').trim()) warns.push(r['고객명'] + ': 유지보수 탭에 발행 방법이 없어요')
        if (!tel) warns.push(r['고객명'] + ': 담당자 없음')
        it.warn.forEach(function (w) { warns.push(r['고객명'] + ': ' + w) })
        var extra = billKind(m).site ? '\n비   고 : 사이트 검수 먼저 — ' + String(m['검수 · 발행 사이트'] || '').split(' — ')[0] : !inf.form && String(m['발행 방법'] || '').trim() ? '\n비   고 : ' + String(m['발행 방법']).split(/\r?\n/).filter(function (x) { return x.trim() })[0] : (inf.etc || []).join(' ').indexOf('역발행') >= 0 ? '\n비   고 : 역발행' : ''
        var vat = billVat(m['발행 방법'], amt, m); if (vat.warn) warns.push(r['고객명'] + ': ' + vat.warn)
        return '계약사 : ' + who + '\n날   짜 : ' + korDate(billOrigDate(r)) + '\n금   액 : ' + amt.toLocaleString('ko-KR') + '원(' + vat.label + ')\n품   명 : ' + (it.text || r['고객명'] + ' 유지보수') + '\n담당자 : ' + tel + extra
      })
      var text = nb && nm ? 'Mpower 세금계산서 발행 요청 드립니다.\n\n[유지보수]\n\n' + blocks.slice(0, nm).join('\n\n') + '\n\n[구축]\n\n' + blocks.slice(nm).join('\n\n') : 'Mpower ' + (nb ? '구축' : '유지보수') + ' 세금계산서 발행 요청 드립니다.\n\n' + blocks.join('\n\n')
      d.querySelector('.card').innerHTML = '<div class="fh"><h3>' + esc(korDate(day)) + ' 발행 요청 — ' + xs.length + '건 · ' + esc(wonx(total)) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
        '<p class="muted">금액은 「수금」 탭 그대로(VAT 포함 · 별도는 메모의 같은 금액 표기대로) · 계약사 · 품명 · 담당자는 유지보수 탭 「발행 방법」에서 · 품명의 월 · 분기는 이번 계산서에 맞춰 바꿨어요. 보내기 전에 한 번 훑어 주세요.</p>' +
        (function () { var lt = all.filter(function (r) { return billShow(r) === day && billLate(r) }); return lt.length ? '<div class="warnbox late">⏰ 날짜가 지났는데 발행 완료가 안 된 ' + lt.length + '건이 이 날로 미뤄져 있어요(문안 날짜는 원래 발행일): ' + lt.map(function (r) { return esc(r['고객명']) + ' ' + esc(String(r['청구 예정일']).slice(5).replace('-', '/')) }).join(' · ') + '</div>' : '' })() +
        (warns.length ? '<div class="warnbox">' + warns.map(function (w) { return '<div>⚠ ' + esc(w) + '</div>' }).join('') + '</div>' : '') +
        (site.length ? '<div class="infobox site"><b>🌐 사이트에서 검수 먼저</b>' + site.map(function (p) { return '<div><b>' + esc(p[0]['고객명']) + '</b>' + (billKind(p[1]).rev ? ' <span class="tag rev">역발행</span>' : '') + ' — ' + esc(p[1]['검수 · 발행 사이트'] || '') + '</div>' }).join('') + '</div>' : '') +
        (rev.length ? '<div class="infobox rev"><b>↩ 역발행 ' + rev.length + '건</b>' + rev.map(function (p) { return '<div>' + esc(p[0]['고객명']) + ' · ' + esc(p[1]['계약사'] || '협력업체 미기재') + ' · <span class="tag rev">역발행</span> ' + esc(wonx(p[0]['금액(원)'])) + '</div>' }).join('') + '<div class="muted">역발행 건은 발행 요청 문안에서 뺐어요.</div></div>' : '') +
        '<textarea id="billTxt" rows="18" class="billtxt">' + esc(text) + '</textarea>' +
        '<table class="tbl fit">' + xs.map(function (r) { return '<tr><td>' + esc(r['고객명']) + '</td><td class="wrap">' + esc(r['건명']) + '</td><td class="num">' + esc(Number(r['금액(원)'] || 0).toLocaleString('ko-KR')) + '</td></tr>' }).join('') +
        '<tr class="tot"><td>합계</td><td></td><td class="num">' + total.toLocaleString('ko-KR') + '</td></tr></table>' +
        doneBox(xs.concat(rev.map(function (p) { return p[0] }))) +
        '<div class="row"><button id="bClose">닫기</button><button class="primary" id="bCopy">문안 복사</button></div>'
      var changed = false, close0 = function () { d.remove(); if (changed) showTab('수금') }
      $('#bClose', d).onclick = close0; d.querySelectorAll('.xbtn').forEach(function (x) { x.onclick = close0 })
      d.querySelectorAll('[data-done]').forEach(function (b) {
        b.onclick = function () {
          var ids = b.getAttribute('data-done').split(',').map(Number), pick2 = all.filter(function (r) { return ids.indexOf(r._row) >= 0 && billTodo(r) })
          if (!pick2.length) return
          var iday = $('#bIss', d).value; if (!/^\d{4}-\d{2}-\d{2}$/.test(iday)) { toast('발행일을 골라 주세요'); return }
          if (iday > today() && !confirm('발행일이 오늘보다 뒤예요(' + iday + '). 그대로 할까요?')) return
          if (ids.length > 1 && !confirm(pick2.length + '건을 「발행 완료」(발행일 ' + iday + ')로 바꿀까요?\n(엑셀에도 색을 칠해 주세요 — 엑셀은 자동으로 바뀌지 않아요)')) return
          b.disabled = true
          markIssued(pick2, iday).then(function () {
            pick2.forEach(function (r) { r['상태'] = '발행 완료'; r['발행일'] = iday })
            return cbAfter(pick2).then(null, function (e) { return '무상 유지보수는 맞추지 못했어요(' + e.message + ')' })
          }).then(function (cm) { var xl = pick2.some(function (r) { return !isBuild(r) }) ? ' — 엑셀에도 색을 칠해 주세요' : ''
            d.querySelectorAll('[data-done]').forEach(function (x) { var ok = x.getAttribute('data-done').split(',').map(Number).every(function (n) { return ids.indexOf(n) >= 0 }); if (ok) { x.disabled = true; x.textContent = '✓ 발행 완료' } })
            changed = true; toast(pick2.length + '건 발행 완료로 바꿨어요' + (cm ? ' — ' + cm : xl)); lists = null
          }, function (e) { b.disabled = false; if (e.message !== 'auth') toast('바꾸지 못했어요 — ' + e.message) })
        }
      })
      d.querySelectorAll('[data-bedit]').forEach(function (b) {
        b.onclick = function () { var r = all.filter(function (x) { return String(x._row) === b.getAttribute('data-bedit') })[0]; if (r) billEdit(r, function () { d.remove(); showTab('수금') }) }
      })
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
  // 연도별 유지보수 예상 — 회사 「27년 유지보수 예상 금액」 엑셀과 같은 방식(그 해에 인식 · 발행하는 금액만):
  //   기준 = 실적 엑셀의 올해 유지보수 인식 금액(「손익」 탭 — 매출 · 순매출). 이어지는 계약은 같은 수준으로 이어진다고 본다.
  //   + 무상이 끝나는 건(구축비 × 요율, 요율 칸이 비면 화면의 요율) — 무상 끝난 다음 달부터, 그 해 몫(개월 수)만.
  //   base: {year, s, n} — 없으면 0(손익 탭이 아직 없을 때)
  function fcBase(plRows) {
    var xs = (plRows || []).filter(function (r) { return r['구분'] === '유지보수' && (r['기준'] || '실적') === '실적' && nz(r['매출액(원)']) })
      .sort(function (a, b) { return Number(b['연도']) - Number(a['연도']) })
    if (!xs[0]) return null
    var b = { year: Number(xs[0]['연도']), s: nz(xs[0]['매출액(원)']), n: nz(xs[0]['순매출액(원)']) }
    // 같은 해 「추정」 줄(연말까지 남은 발행 포함)도 같이 보여 준다 — 다음 해 계산 기준은 실적 그대로
    var e = (plRows || []).filter(function (r) { return r['구분'] === '유지보수' && r['기준'] === '추정' && Number(r['연도']) === b.year && nz(r['매출액(원)']) })[0]
    if (e) { b.es = nz(e['매출액(원)']); b.en = nz(e['순매출액(원)']) }
    return b
  }
  function fcCalc(rows, years, rate, t, base) {
    t = t || today()
    var ym = function (d) { var m = /^(\d{4})-(\d{2})/.exec(String(d || '')); return m ? +m[1] * 12 + (+m[2] - 1) : null }
    var B = base || { year: +t.slice(0, 4), s: 0, n: 0 }
    var out = years.map(function (y) { return { year: y, actual: y === B.year, base: y >= B.year ? B.s : 0, baseN: y >= B.year ? B.n : 0, conv: 0, total: 0, totalN: 0, rows: [] } })
    rows.forEach(function (r) {
      var s = r._s || r['상태'] || '', build = nz(r['구축비(원)'])
      if (!build || !/^(무상|만료 임박|기간 만료)$/.test(s)) return
      var en = ym(r['종료일']); if (en == null || en < B.year * 12) return  // (기준 해 전에 끝난 무상은 이미 끊긴 건 — 넣지 않음)
      var rt = r['요율(%)'] !== '' && r['요율(%)'] != null && isFinite(Number(r['요율(%)'])) ? Number(r['요율(%)']) : rate
      var yearly = Math.round(build * rt / 100); if (!yearly) return
      var paid = rows.some(function (x) { return x !== r && x['고객명'] === r['고객명'] && (x._s || x['상태']) === '계약 중' && String(x['종료일'] || '') > String(r['종료일'] || '') })
      out.forEach(function (o) {
        if (o.year <= B.year) return
        var a = o.year * 12, b = a + 11, lo = Math.max(a, en + 1)
        if (b < lo) return
        var v = Math.round(yearly * (b - lo + 1) / 12)
        o.conv += v
        o.rows.push({ r: r, months: b - lo + 1, yearly: yearly, rate: rt, v: v, paid: paid })
      })
    })
    out.forEach(function (o) { o.total = o.base + o.conv; o.totalN = o.baseN + o.conv; o.rows.sort(function (a, b) { return b.v - a.v }) })
    return out
  }
  var fcLast = null
  // 연도별 예상 금액 → 엑셀: 「요약」(해마다 순매출 · 매출 · 기준 · 전환) + 해마다 전환 목록 한 장씩
  function fcAoa(L) {
    var F = L.F, base = L.base, out = {}
    out['요약'] = [['연도', '구분', '순매출(원)', '매출(원)', '기준 순매출(원)', '기준 매출(원)', '무상 끝남 → 유상(원)', '전환 건수']].concat(F.map(function (o) { return [o.year, o.actual ? '실적' : '예상', o.totalN, o.total, o.baseN, o.base, o.conv, o.rows.length] }))
    if (base && base.en != null) out['요약'].push([], [base.year, '추정 기준', base.en, base.es, '', '', '', ''])
    F.forEach(function (o) { if (!o.rows.length) return
      out[o.year + '년 전환'] = [['고객', '건', '무상 시작', '무상 종료', '구축비(원)', '요율(%)', '연 금액(원)', o.year + '년 반영(원)', '반영 개월', '유상 계약 있음']].concat(o.rows.map(function (x) { var r = x.r
        return [r['고객명'], r['유지보수 계약명'] || '', String(r['시작일'] || '').slice(0, 10), String(r['종료일'] || '').slice(0, 10), nz(r['구축비(원)']), x.rate, x.yearly, x.v, x.months, x.paid ? '예' : ''] })) })
    return out
  }
  function xlsBook(sheets, name) {
    return loadXlsx().then(function (X) {
      var wb = X.utils.book_new()
      Object.keys(sheets).forEach(function (k) { var aoa = sheets[k], ws = X.utils.aoa_to_sheet(aoa)
        ws['!cols'] = (aoa[0] || []).map(function (h, j) { var w = Math.max.apply(null, aoa.slice(0, 200).map(function (r) { return String(r[j] == null ? '' : r[j]).length })); return { wch: Math.min(40, Math.max(6, w + 2)) } })
        X.utils.book_append_sheet(wb, ws, String(k).replace(/[\\/?*\[\]:]/g, ' ').slice(0, 31)) })
      X.writeFile(wb, (name + ' ' + today() + '.xlsx').replace(/[\\/:*?"<>|]/g, '_'))
    }, function (e) { toast(e.message) })
  }
  // 화면의 요약 숫자(.kpi · 카드)와 표를 그대로 엑셀로 — 표마다 한 장(바로 위 제목이 시트 이름)
  function domSheets(el) {
    var out = {}, used = {}, nm = function (t) { t = String(t || '표').replace(/\s+/g, ' ').trim().slice(0, 28) || '표'; var k = t, i = 2; while (used[k]) k = t + ' ' + (i++); used[k] = 1; return k }
    var num = function (t) { t = String(t).trim(); return /^-?[\d,]+(\.\d+)?$/.test(t) ? Number(t.replace(/,/g, '')) : t }
    var kp = []; Array.prototype.forEach.call(el.querySelectorAll('.kpi > div'), function (d) { var a = d.querySelector('span'), b = d.querySelector('b'); if (a && b) kp.push([a.textContent.trim(), b.textContent.trim()]) })
    if (kp.length) out[nm('요약')] = [['항목', '값']].concat(kp)
    Array.prototype.forEach.call(el.querySelectorAll('table'), function (tb) {
      var h = null, n = tb; while (n && n !== el && !h) { var p = n.previousElementSibling; while (p && !/^H[2-5]$/.test(p.tagName)) p = p.previousElementSibling; if (p) h = p; else n = n.parentElement }
      out[nm(h ? h.textContent : '표')] = Array.prototype.map.call(tb.rows, function (tr) { return Array.prototype.map.call(tr.cells, function (c) { return num(c.textContent) }) })
    })
    return out
  }
  function domXlsx(el, name) {
    var S = el ? domSheets(el) : {}; if (!Object.keys(S).length) { toast('받을 표가 아직 없어요 — 불러온 뒤 다시 눌러 주세요'); return }
    xlsBook(S, name).then(function () { toast('엑셀로 받았어요(' + Object.keys(S).length + '장)') })
  }
  function fcView(rows, base) {
    var y0 = base ? base.year : +today().slice(0, 4), years = [y0, y0 + 1, y0 + 2, y0 + 3], F = fcCalc(rows, years, fcRate, null, base)
    if (!fcYear || !F.some(function (o) { return String(o.year) === fcYear })) fcYear = String(y0 + 1)
    var sel = F.filter(function (o) { return String(o.year) === fcYear })[0] || F[1]; fcLast = { F: F, base: base }
    var h = '<div class="fc"><div class="fchead"><div><h3>연도별 유지보수 예상 금액</h3><p class="muted">그 해에 인식(발행)하는 금액만 셉니다 — 여러 해 계약도 그 해 몫만. ' + y0 + '년은 실적 엑셀의 실제 인식 금액, 그 뒤 해는 <b>' + y0 + '년 인식 금액이 그대로 이어진다</b>고 보고 무상이 끝나는 건(구축비 × 요율)을 끝난 다음 달부터 더합니다. 요율은 엑셀에 적힌 값, 비어 있으면 오른쪽 값(VAT 별도).</p></div>' +
      '<button class="addbtn" id="fcXls" title="연도별 예상 금액과 해마다 무상 → 유상 전환 목록을 엑셀로">⬇ 엑셀 받기</button><label class="rate">빈 요율 <input id="fcRate" type="number" min="0" max="50" step="0.5" value="' + fcRate + '"> %</label></div>' +
      (base ? '' : '<p class="warnbox">시트에 「손익」 탭(실적 엑셀)이 없어 기준 금액을 0으로 계산했어요.</p>') +
      '<div class="fcyears">' + F.map(function (o) {
        return '<button class="fcy' + (o === sel ? ' on' : '') + '" data-fy="' + o.year + '"><span>' + o.year + '년' + (o.actual ? ' 실적' : ' 예상') + ' · 순매출</span><b>' + money(o.totalN) + '</b>' +
          '<i class="fcbar"><em class="b1" style="width:' + (o.totalN ? o.baseN / o.totalN * 100 : 0) + '%"></em><em class="b3" style="width:' + (o.totalN ? o.conv / o.totalN * 100 : 0) + '%"></em></i>' +
          '<small>매출 ' + money(o.total) + (o.actual && base && base.en != null ? '<br><span class="est">추정 기준 순매출 ' + money(base.en) + ' · 매출 ' + money(base.es) + '</span>' : '') + '<br><u class="d1"></u>' + (o.actual ? '인식 순매출' : y0 + '년 수준 유지') + ' ' + money(o.baseN) + '<br><u class="d3"></u>무상 끝남 → 유상 ' + money(o.conv) + '</small></button>'
      }).join('') + '</div>'
    if (sel.actual) h += '<p class="muted">' + sel.year + '년은 실제 인식 금액이에요(실적 엑셀 「계약(월별손익)」 유지보수)' + (base && base.en != null ? ' · 추정 기준은 「추정(월별손익)」 — 연말까지 남은 발행을 넣은 금액' : '') + '. 다음 해 예상은 실적 기준으로 계산해요. 다음 해를 눌러 보세요.</p>'
    else if (sel.rows.length) {
      h += '<h4>' + sel.year + '년 · 무상 끝남 → 유상 전환 예상 — ' + sel.rows.length + '건 · ' + money(sel.conv) + '</h4><div class="tblwrap"><table class="tbl"><tr><th>고객</th><th>건</th><th>무상 기간</th><th class="num">구축비</th><th class="num">요율</th><th class="num">연 금액</th><th class="num">' + sel.year + '년 반영</th></tr>' +
        sel.rows.map(function (x) { var r = x.r; return '<tr><td>' + esc(r['고객명']) + (x.paid ? ' <span class="tag plan" title="이 고객은 다른 유상 유지보수 계약이 있어요 — 하나로 합쳐질 수 있음">유상 계약 있음</span>' : '') + '</td><td class="wrap">' + esc(r['유지보수 계약명'] || r['제품'] || '') + '</td><td class="nw">' + esc([r['시작일'], r['종료일']].filter(Boolean).join(' ~ ')) + '</td>' +
          '<td class="num">' + nz(r['구축비(원)']).toLocaleString('ko-KR') + '</td><td class="num">' + x.rate + '%' + (String(r['요율(%)'] || '') === '' ? '<small class="muted">(기본)</small>' : '') + '</td>' +
          '<td class="num">' + x.yearly.toLocaleString('ko-KR') + '</td><td class="num">' + x.v.toLocaleString('ko-KR') + (x.months < 12 ? ' <small class="muted">(' + x.months + '개월)</small>' : '') + '</td></tr>' }).join('') + '</table></div>'
    }
    return h + '</div>'
  }
  // ---------- 해지 현황 — 유상 유지보수를 하다 끝난 고객을 해마다. 기준은 tools/lapse.py 와 똑같이(하나를 바꾸면 둘 다) ----------
  //  해지일 = 「해지일」 칸 › 금액 있는 줄의 가장 늦은 계약 종료일 · 금액 = 「해지 금액(원)」 › 「금액(원/년)」 · 사유가 「집계 제외」 로 시작하면 뺌
  function lapseCalc(rows, t) {
    t = t || today()
    var day = function (v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : '' }, by = {}, out = { end: [], due: [], none: [], skip: [] }
    rows.forEach(function (r) { var w = String(r['고객명'] || '').trim(); if (w) (by[w] = by[w] || []).push(r) })
    Object.keys(by).forEach(function (w) {
      var last = null
      by[w].forEach(function (r) {
        var d = day(r['해지일']), e = d || day(r['종료일']), a = nz(r['해지 금액(원)']) || nz(r['금액(원/년)']); if (!e || !(a > 0)) return
        var o = { r: r, who: w, day: e, own: !!d, amt: a, why: String(r['해지 사유'] || '') }
        if (!last || (o.own !== last.own ? o.own : o.day > last.day)) last = o
      })
      var live = by[w].filter(function (r) { return ['미계약', '해지(이전 계약)'].indexOf(r['상태'] || '미계약') < 0 })
      if (live.length) {
        if (last && live.every(function (r) { var e = day(r['종료일']); return r['상태'] === '기간 만료' || (/^(계약 중|무상)$/.test(r['상태']) && e && e < t) })) out.due.push(last)
        return
      }
      var ex = by[w].filter(function (r) { return /^집계 제외/.test(String(r['해지 사유'] || '')) })[0]
      if (ex) out.skip.push({ r: ex, who: w, why: String(ex['해지 사유']) }); else if (last) out.end.push(last); else out.none.push({ r: by[w][0], who: w })
    })
    var srt = function (a, b) { return a.day < b.day ? 1 : a.day > b.day ? -1 : a.who < b.who ? -1 : 1 }
    out.end.sort(srt); out.due.sort(srt); return out
  }
  function lapseYear(o) { return o.day.slice(5) === '12-31' ? String(+o.day.slice(0, 4) + 1) : o.day.slice(0, 4) }  // 계약을 안 하기 시작한 해 = 끝난 날 다음 날의 연도
  function lapseYears(xs) {
    var y = {}; xs.forEach(function (o) { var k = lapseYear(o), v = y[k] = y[k] || { year: k, n: 0, amt: 0 }; v.n++; v.amt += o.amt })
    return Object.keys(y).sort().reverse().map(function (k) { return y[k] })
  }
  var lpYear = '', lpLast = null
  function lapsePick(rows, f, own, pg) {  // 찾기 · 담당 영업 · 제품군 — 고객마다 계산한 뒤에 거른다(줄을 먼저 거르면 마지막 계약이 달라진다)
    var R = lapseCalc(rows), hit = function (o) {
      var r = o.r; if (own && (r._own || '담당 없음') !== own) return false
      if (pg && prodGroups(r, '유지보수').indexOf(pg) < 0) return false
      return !f || [o.who, r['유지보수 계약명'], r['제품'], r['계약사'], r._own, o.why, o.day].some(function (v) { return String(v || '').replace(/\s+/g, '').toLowerCase().indexOf(f) >= 0 })
    }
    return { end: R.end.filter(hit), due: R.due.filter(hit), none: R.none.filter(hit), skip: R.skip.filter(hit) }
  }
  function lapseView(R) {
    var t = today(), Y = lapseYears(R.end), max = Math.max.apply(null, Y.map(function (y) { return y.amt }).concat([1])), tot = sumLp(R.end)
    if (lpYear && !Y.some(function (y) { return y.year === lpYear })) lpYear = ''
    lpLast = R
    var xs = R.end.filter(function (o) { return !lpYear || lapseYear(o) === lpYear }), ty = t.slice(0, 4)
    var card = function (lab, l) { return '<div class="fcy"><span>' + lab + '</span><b>' + l.length + '곳</b><small>연 ' + money(sumLp(l)) + '</small></div>' }, yr = function (k) { return R.end.filter(function (o) { return lapseYear(o) === k }) }
    var h = '<div class="fc lp"><div class="fchead"><div><h3>유지보수 해지 현황</h3><p class="muted">유상 유지보수를 하다가 끝난 고객이에요. <b>해지 연도</b> = 계약을 안 하기 시작한 해(2025-12-31에 끝났으면 2026년), <b>금액</b> = 그 계약의 1년 금액(VAT 별도). 연도를 누르면 그 해 고객만 보여요.</p></div></div>' +
      '<div class="fcyears">' + card('전체 해지 고객', R.end) + card(ty + '년 해지', yr(ty)) + card((ty - 1) + '년 해지', yr(String(ty - 1))) + card('기간 만료 · 갱신 미정 (해지에 안 셈)', R.due) + '</div>'
    if (!R.end.length) return h + '<p class="muted">해지 고객이 없어요.</p></div>'
    h += '<div class="tblwrap"><table class="tbl lpy"><tr><th>해지 연도</th><th class="num">건수</th><th class="num">해지 금액(연)</th><th></th></tr>' + Y.map(function (y) {
      return '<tr class="pick' + (y.year === lpYear ? ' on' : '') + '" data-ly="' + y.year + '"><td><button class="lnk" data-ly="' + y.year + '">' + y.year + '년</button></td><td class="num nw">' + y.n + '건</td><td class="num nw">' + wonx(y.amt) + '</td><td class="barc"><i style="width:' + Math.max(1, Math.round(y.amt / max * 100)) + '%"></i></td></tr>' }).join('') +
      '<tr class="tot"><td>합계</td><td class="num nw">' + R.end.length + '건</td><td class="num nw">' + wonx(tot) + '</td><td></td></tr></table></div>'
    h += '<h4 id="lpList">' + (lpYear ? lpYear + '년에 해지한 고객' : '해지 고객 전체') + ' — ' + xs.length + '건 · 연 ' + money(sumLp(xs)) + (lpYear ? ' <button class="lnk" data-ly="">전체 보기</button>' : '') + '</h4>' +
      '<div class="tblwrap"><table class="tbl click lpl"><tr><th>고객</th><th>계약 끝난 날</th><th class="num">해지 금액(연)</th><th>담당</th><th>제품</th><th>해지 사유</th></tr>' + xs.map(function (o) {
        return '<tr data-row="' + o.r._row + '" title="눌러서 해지일 · 금액 · 사유 고치기"><td><b>' + esc(o.who) + '</b></td><td class="nw">' + o.day + (o.day > t ? ' <small class="muted">예정</small>' : '') + '</td><td class="num nw">' + wonx(o.amt) + '</td><td class="nw">' + esc(o.r._own || '') + '</td><td class="wrap">' + esc(o.r['제품'] || '') + '</td><td class="wrap">' + esc(o.why) + '</td></tr>' }).join('') + '</table></div>'
    var more = function (lab, l, f) { return l.length ? '<details class="lpm"><summary>' + lab + ' — ' + l.length + '곳</summary><ul>' + l.map(function (o) { return '<li><button class="lnk" data-cust="' + esc(o.who) + '">' + esc(o.who) + '</button>' + f(o) + '</li>' }).join('') + '</ul></details>' : '' }
    return h + '<h4>해지로 세지 않은 고객</h4>' +
      more('기간이 끝났지만 갱신 · 해지가 정해지지 않음', R.due, function (o) { return ' <span class="muted">' + o.day + ' 종료 · 연 ' + money(o.amt) + '</span>' }) +
      more('유상 유지보수 계약 기록이 없음(구축 · 무상만)', R.none, function () { return '' }) +
      more('계약이 다른 이름으로 이어지거나 두 번 등록됨', R.skip, function (o) { return ' <span class="muted">' + esc(o.why.replace(/^집계 제외\s*[—-]?\s*/, '')) + '</span>' }) +
      '<p class="hint">갱신하지 않기로 한 고객은 그 유지보수 줄의 상태를 「' + mlabel('미계약') + '」로 바꾸면 여기에 들어와요. 계약 기간 중간에 해지했으면 「해지일」을 적어 주세요(비우면 계약 종료일을 씁니다).</p></div>'
  }
  function sumLp(l) { return l.reduce(function (s, o) { return s + o.amt }, 0) }
  function lapseAoa(R) {
    var line = function (o) { var r = o.r; return [lapseYear(o), o.who, o.day, o.amt, r._own || '', r['계약사'] || '', r['제품'] || '', r['유지보수 계약명'] || '', o.why] }, H = ['해지 연도', '고객명', '계약 끝난 날', '해지 금액(연, 원)', '담당 영업', '계약사', '제품', '유지보수 계약명', '해지 사유']
    return { '연도별': [['해지 연도', '건수', '해지 금액(연, 원)']].concat(lapseYears(R.end).map(function (y) { return [y.year, y.n, y.amt] }), [['합계', R.end.length, sumLp(R.end)]]),
      '해지 고객': [H].concat(R.end.map(line)), '기간 만료(갱신 미정)': [['종료 연도', '고객명', '종료일', '연 금액(원)'].concat(H.slice(4))].concat(R.due.map(function (o) { return [o.day.slice(0, 4)].concat(line(o).slice(1)) })) }
  }
  // ---------- 엑셀 일괄 등록 — 영업기회(사업계획 양식) · 고객 ----------
  // 머리글 이름으로 칸을 찾는다(순서 · 위치는 달라도 됨). 영업기회: 같은 사업연도 · 고객 · 건명이 이미 있으면 고치고, 없으면 새 줄(다른 해는 새로)
  var PLAN_COLS = [['담당 영업', /^(구분|담당|담당영업|영업담당|영업대표)$/], ['고객명', /^(고객명|고객|회사명|업체명|고객사)$/], ['건명', /^(project명|프로젝트명|건명|사업명|프로젝트)$/i],
    ['제품', /^(제품|솔루션)$/], ['신규여부', /^(신규여부|신규\/기존)$/], ['판매형태', /^(판매형태|판매방식)$/], ['예상 계약월', /^(계약시기|예상계약월|계약예정|계약월)$/], ['인식 시기', /^(인식시기|매출인식|인식월)$/],
    ['단계', /^(등급|단계)$/], ['금액(원)', /^(매출|금액|매출액|계약금액)$/], ['매입(원)', /^(매입|매입액|매입금액)$/], ['순매출(원)', /^(순매출|순매출액|이익)$/], ['비고', /^(비고|메모)$/],
    ['다음 할 일', /^(다음할일)$/], ['진행 상황', /^(진행상황|현황)$/], ['고객 담당자', /^(고객담당자)$/], ['연락처', /^(연락처)$/]]
  var CUST_COLS = [['고객명', /^(고객명|고객|회사명|업체명|고객사)$/], ['업종', /^(업종|대분류)$/], ['세부 업종', /^(세부업종|소분류)$/], ['담당 영업', /^(담당영업|영업담당|영업대표|담당)$/],
    ['고객 담당자', /^(고객담당자|담당자)$/], ['연락처', /^(연락처|전화|전화번호|이메일)$/], ['메모', /^(메모|비고)$/]]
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
  // ---------- 엑셀 받기 — 지금 필터로 보이는 줄(고객 · 유지보수 · 계약 · 영업기회 · 계산서 목록) ----------
  var XOUT = { '고객': '고객', '유지보수': '유지보수', '계약': '구축 계약', '영업기회': '영업기회', '수금': '계산서', '지원이력': 'CS 지원', '입찰공고': '입찰공고' }
  function exportAoa(tab, head, xs) {
    var hs = head.slice(), extra = tab === '고객' ? '유지보수 상태' : tab === '유지보수' ? '상태(앱 계산)' : ''
    var out = [extra ? hs.concat([extra]) : hs]
    xs.forEach(function (r) {
      var line = hs.map(function (h) { var v = r[h]; return v == null ? '' : v })
      if (tab === '고객') line.push(r._m ? mlabel(r._m) : '')
      else if (tab === '유지보수') line.push(r._s ? mlabel(r._s) : String(r['상태'] || ''))
      out.push(line)
    })
    return out
  }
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
  var CTABS = ['고객', '계약', '유지보수', '수금', '영업기회', '지원이력', '이슈', '일정', '영업활동', '회의록']
  function showCustomer(name) {
    var d = $('#cview') || document.createElement('div'); d.id = 'cview'; d.className = 'sheet wide'
    if (!d.parentNode) { d.innerHTML = '<div class="card"><p class="muted">불러오는 중…</p></div>'; document.body.appendChild(d) }
    d.onclick = function (e) { if (e.target === d) d.remove() }
    readMany(CTABS).then(function (D) {
      var of = function (t) { return D[t].rows.filter(function (r) { return r['고객명'] === name }) }
      var c = of('고객')[0] || null, K = of('계약'), M = of('유지보수'), B = of('수금'), O = of('영업기회'), S = of('지원이력'), I = of('이슈'), E = of('일정'), A = of('영업활동'), N = of('회의록')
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
      var shownC = { '고객명': 1, '업종': 1, '세부 업종': 1 }
      var info = c ? [['업종', [c['업종'], c['세부 업종']].filter(Boolean).join(' · ')]].concat(D['고객'].head.filter(function (h) { return h && !shownC[h] }).map(function (h) { return [h, c[h]] }))
        .filter(function (x) { return String(x[1] || '').trim() }).map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd>' }).join('') : ''
      var h = '<div class="card"><div class="ctop"><div><h3>' + esc(name) + ' <span class="badge b-' + bc(best) + '">' + esc(mlabel(best)) + '</span></h3>' +
        '<p class="file">' + (c ? '고객 탭 ' + c._row + '행' : '고객 탭에 없는 이름이에요') + '</p></div><span class="sp"></span>' +
        (c ? '<button id="cvSim" title="업종 · 제품이 비슷한 구축 사례를 채팅으로 물어봐요">비슷한 사례</button><button data-edit="고객">고객 정보 고치기</button>' : '') + '<button class="icon xbtn" id="cvClose" title="닫기 (Esc)">✕</button></div>' +
        '<div class="kpi c5">' +
        '<div><span>계약</span><b>' + K.length + '건<small>' + money(sumOf(K, '계약금액(원)')) + '</small></b></div>' +
        '<div><span>유지보수(계약 중)</span><b>' + (live.length ? money(sumOf(live, '금액(원/년)')) + '<small>/년</small>' : '—') + '</b></div>' +
        '<div><span>' + yr + '년 계산서</span><b>' + money(sumOf(BY.filter(paid), '금액(원)')) + '<small>발행 / ' + money(sumOf(BY.filter(function (r) { return !paid(r) && r['상태'] !== '계약 시작 전' }), '금액(원)')) + ' 남음</small></b></div>' +
        '<div><span>내년 이후 발행 예정</span><b>' + (later.length ? later.length + '건<small>' + money(sumOf(later, '금액(원)')) + '</small>' : '—') + '</b></div>' +
        '<div><span>영업 · CS</span><b>' + O.length + '<small>기회</small> ' + S.filter(function (r) { return r['상태'] !== '완료' }).length + '<small>CS 진행</small> ' + I.filter(function (r) { return r['상태'] !== '닫힘' }).length + '<small>이슈</small></b></div></div>' +
        (info ? '<dl class="cinfo">' + info + '</dl>' : '') +
        '<div class="cols">' +
        sec('구축 계약 ' + K.length + '건', ['계약', '계약'], tbl('계약', K, [['계약일', '계약일', 'nw'], ['계약명', '계약명', 'wrap'], ['구분', '구분'], ['계약금액(원)', '금액'], ['계약사', '계약사', 'wrap'], ['무상 종료일', '무상 종료', 'nw']])) +
        sec('유지보수 ' + M.length + '건', ['유지보수', '유지보수'], tbl('유지보수', M, [[badge('_s'), '상태'], [function (r) { return esc(r['유지보수 계약명'] || r['제품'] || '') }, '계약명', 'wrap'], [function (r) { return esc([r['시작일'], r['종료일']].filter(Boolean).join(' ~ ')) }, '기간', 'nw'], ['금액(원/년)', '연 금액'], ['계약사', '계약사', 'wrap'], [function (r) { var k = billKind(r); return String(r['발행 구분'] || r['발행 방법'] || '').trim() ? (k.rev ? '<span class="tag rev">역발행</span>' : '정발행') + (k.site ? ' · 사이트' : '') : '' }, '발행']])) +
        sec('계산서 — ' + yr + '년 · 이후', ['수금', '계산서'], tbl('수금', BY.concat(later).sort(by('청구 예정일')), [['청구 예정일', '예정일', 'nw'], [function (r) { return esc(billKindName(r)) }, '구분', 'nw'], ['건명', '건명', 'wrap'], ['금액(원)', '금액'], [badge('상태'), '상태']], '올해 이후 계산서가 없어요')) +
        sec('영업기회 ' + O.length + '건', ['영업기회', '영업기회'], tbl('영업기회', O, [[badge('단계'), '등급'], ['사업연도', '연도'], ['건명', '건명', 'wrap'], ['금액(원)', '매출'], ['예상 계약월', '계약 시기', 'nw'], ['진행 상황', '진행 상황', 'wrap']])) +
        sec('CS 지원 ' + S.length + '건', ['지원이력', 'CS 기록'], tbl('지원이력', S.sort(by('날짜', true)), [['날짜', '날짜', 'nw'], ['유형', '유형'], ['요청 내용', '요청 내용', 'wrap'], ['담당', '담당'], [badge('상태'), '상태']])) +
        sec('이슈 ' + I.length + '건', ['이슈', '이슈'], tbl('이슈', I.sort(by('등록일', true)), [['등록일', '등록일', 'nw'], ['이슈', '이슈', 'wrap'], ['담당', '담당'], [badge('상태'), '상태']])) +
        sec('일정 ' + E.length + '건', ['일정', '일정'], tbl('일정', E.filter(function (r) { return String(r['날짜']) >= today() }).sort(by('날짜')), [['날짜', '다가오는 날', 'nw'], [function (r) { return esc([r['시작'], r['끝']].filter(Boolean).join('–')) }, '시간', 'nw'], ['유형', '유형'], ['내용', '내용', 'wrap'], ['담당 영업', '담당']], '다가오는 일정이 없어요') +
          (E.some(function (r) { return String(r['날짜']) < today() }) ? '<p class="muted small" style="margin:8px 0 2px">지난 일정</p>' + tbl('일정', E.filter(function (r) { return String(r['날짜']) < today() }).sort(by('날짜', true)).slice(0, 20), [['날짜', '날짜', 'nw'], ['유형', '유형'], ['내용', '내용', 'wrap'], ['담당 영업', '담당'], [badge('상태'), '상태']]) : '')) +
        sec('영업활동 ' + A.length + '건', ['영업활동', '활동'], tbl('영업활동', A.sort(by('날짜', true)).slice(0, 30), [['날짜', '날짜', 'nw'], ['유형', '유형'], ['내용', '내용', 'wrap'], ['다음 할 일', '다음 할 일', 'wrap'], ['담당 영업', '담당']], '활동 기록이 없어요')) +
        sec('회의록 ' + N.length + '건', ['회의록', '회의록'], tbl('회의록', N.sort(by('날짜', true)), [['날짜', '날짜', 'nw'], ['제목', '제목', 'wrap'], ['참석자', '참석자', 'wrap'], ['후속 조치', '후속 조치', 'wrap']], '회의록이 없어요')) +
        '</div></div>'
      d.innerHTML = h
      var refresh = function () { showCustomer(name); if (CTABS.indexOf(view) >= 0) showTab(view) }
      $('#cvClose', d).onclick = function () { d.remove() }
      if ($('#cvSim', d)) $('#cvSim', d).onclick = function () { d.remove(); go('chat'); var q = $('#q'); q.value = name + '와(과) 비슷한 구축 사례 찾아줘'; q.focus(); toast('보내기를 누르면 찾아 드려요') }
      d.querySelector('.card').onclick = function (e) {
        var ed = e.target.closest('[data-edit]'); if (ed) { openForm('고객', D['고객'].head, c, null, refresh); return }
        var ad = e.target.closest('[data-add]'); if (ad) { var tb = ad.getAttribute('data-add'); openForm(tb, D[tb].head, null, { '고객명': name, '담당 영업': c && c['담당 영업'] || undefined }, refresh); return }
        var tr = e.target.closest('tr[data-row]'); if (!tr || e.target.closest('a')) return
        var tb2 = tr.getAttribute('data-tab'), r = D[tb2].rows.filter(function (x) { return String(x._row) === tr.getAttribute('data-row') })[0]
        if (r && FORM[tb2]) openForm(tb2, D[tb2].head, r, null, refresh)
      }
    }, function (e) { d.remove(); if (e.message !== 'auth' && e.message !== 'access') toast('불러오지 못했어요 — ' + e.message) })
  }
  var MRANK = ['만료 임박', '계약 중', '기간 만료', '무상', '납품 중', '미계약', '해지(이전 계약)']
  // 화면 이름 — 시트에는 짧은 값(계약 중 · 무상 · 미계약 · 해지(이전 계약))이 그대로 들어 있다
  var MORDER = ['계약 중', '무상', '미계약', '만료 임박', '기간 만료', '해지(이전 계약)', '납품 중']
  var MLABEL = { '납품 중': '구축 중', '계약 중': '유상 유지보수', '무상': '무상 유지보수', '미계약': '유지보수 미계약 (종료)', '해지(이전 계약)': '기타' }
  function mlabel(s) { return MLABEL[s] || s }
  // 입력 창 「상태」 목록 — 유상 · 무상은 시트 값도 괄호로, 미계약 · 기타는 화면 이름만
  function mopt(s) { return MLABEL[s] ? MLABEL[s] + (s === '미계약' || s === '해지(이전 계약)' ? '' : ' (' + s + ')') : s }
  // 화면에 보이는 유지보수 상태(r._s) — 시트 「상태」는 그대로 두고, 날짜로 판정:
  //  계약 중 · 무상인데 종료일이 지났으면 「기간 만료」, 60일 안에 끝나면 「만료 임박」(같은 고객의 다음 계약이 이어 있으면 빼고)
  function markM(rows) {
    var t = today(), lim = new Date(Date.parse(t) + 60 * 864e5).toISOString().slice(0, 10), by = {}
    rows.forEach(function (r) { (by[r['고객명']] = by[r['고객명']] || []).push(r) })
    rows.forEach(function (r) {
      var s = r['상태'] || '미계약', e = String(r['종료일'] || '').slice(0, 10)
      r._s = s
      // 다시 산 고객(미계약 → 새 계약) — 무상 줄 시작일(검수일 · 계약 종료일 다음 날)이 아직 안 왔으면 「납품 중」, 그날부터 무상
      if (s === '무상' && /^\d{4}-\d{2}-\d{2}/.test(String(r['시작일'] || '')) && String(r['시작일']).slice(0, 10) > t) { r._s = '납품 중'; return }
      if (!/^(계약 중|무상)$/.test(s) || !/^\d{4}-\d{2}-\d{2}$/.test(e)) return
      var next = by[r['고객명']].some(function (x) { return x !== r && /^(계약 중|무상)$/.test(x['상태']) && String(x['시작일'] || '') > e })
      if (next) return
      if (e < t) r._s = '기간 만료'
      else if (e <= lim) r._s = '만료 임박'
    })
    return rows
  }
  // 고객 = 계약(납품) 또는 유지보수 기록이 한 줄이라도 있는 곳. 영업기회만 있는 곳은 「구매 전」 — 고객 수 · 통계에 넣지 않는다
  function buyers(contracts, maints) {
    var o = {}; (contracts || []).concat(maints || []).forEach(function (r) { var n = String(r['고객명'] || '').trim(); if (n) o[n] = 1 }); return o
  }
  // 합산할 수 있는 기존 유지보수 계약 — 같은 고객, 지금 줄 빼고, 이전 계약(해지) 빼고, 종료일 늦은 순
  function mergeTargets(rows, name, skipRow) {
    return (rows || []).filter(function (x) { return x['고객명'] === name && x._row !== skipRow && x['상태'] !== '해지(이전 계약)' && x['상태'] !== '미계약' })
      .sort(function (a, b) { return String(b['종료일'] || '').localeCompare(String(a['종료일'] || '')) })
  }
  // 합산 값 — 금액 · 매입은 더하고, 종료일은 늦은 쪽, 상태는 계약 중, 메모에 합산 기록
  function mergePreset(x, cur, day) {
    var n = function (v) { return Number(v) || 0 }, add = n(cur['금액(원/년)']), e0 = String(x['종료일'] || '').slice(0, 10), e1 = String(cur['종료일'] || '').slice(0, 10)
    var o = { '금액(원/년)': n(x['금액(원/년)']) + add, '종료일': e1 > e0 ? e1 : e0, '상태': '계약 중',
      '메모': (x['메모'] ? x['메모'] + '\n' : '') + '합산 ' + day + ': ' + (cur['유지보수 계약명'] || cur['제품'] || '추가분') + (add ? ' +' + add.toLocaleString() + '원' : '') + (cur['시작일'] || e1 ? ' (' + (cur['시작일'] || '') + '~' + e1 + ')' : '') }
    if (n(cur['매입금액(원)'])) o['매입금액(원)'] = n(x['매입금액(원)']) + n(cur['매입금액(원)'])
    return o
  }
  // 영업기회 수주 · 실주 집계 — 단계표 「구분」: 수주 = 계약, 종료 = 실주(단계 이름을 코드에 박지 않음)
  function winLoss(rows, stages, key) {
    var kind = {}; (stages || []).forEach(function (x) { kind[x['단계']] = x['구분'] })
    var by = {}, tot = { k: '합계', tot: 1, all: 0, won: 0, lost: 0, open: 0, wonAmt: 0, lostAmt: 0 }
    ;(rows || []).forEach(function (r) {
      var k = String(r[key] || '').trim() || '(없음)', o = by[k] = by[k] || { k: k, all: 0, won: 0, lost: 0, open: 0, wonAmt: 0, lostAmt: 0 }
      var c = kind[r['단계']], a = Number(r['금액(원)']) || 0
      ;[o, tot].forEach(function (x) { x.all++; if (c === '수주') { x.won++; x.wonAmt += a } else if (c === '종료') { x.lost++; x.lostAmt += a } else x.open++ })
    })
    return Object.keys(by).sort().map(function (k) { return by[k] }).concat([tot]).map(function (x) { x.rate = x.won + x.lost ? Math.round(x.won * 1000 / (x.won + x.lost)) / 10 : null; return x })
  }
  // 새 계약의 유지보수 줄 — 검수일이 있으면 무상(검수일부터), 없으면 「납품 중」(검수일을 넣을 때까지, 계약 종료일이 지나도 그대로)
  function newMaint(k, row) {
    var g = k['검수일'], name = (k['계약명'] || '') + ' — 무상'
    if (g) return { '고객명': k['고객명'], '유지보수 계약명': name, '제품': k['제품'] || '', '연도': String(g).slice(0, 4), '시작일': g, '종료일': k['무상 종료일'] || yearAfter(g, -1), '검수일': g, '상태': '무상', '메모': '새 계약(계약 ' + row + '행) — 검수일부터 무상' }
    var s0 = k['계약 시작일'] || k['계약일'] || ''
    return { '고객명': k['고객명'], '유지보수 계약명': name, '제품': k['제품'] || '', '연도': String(s0 || today()).slice(0, 4), '시작일': s0, '종료일': k['계약 종료일'] || '', '상태': '납품 중', '메모': '납품 · 구축 중 — 계약 ' + row + '행. 계약에 검수일을 넣으면 무상으로 넘어가요' }
  }
  // 검수일을 넣은 계약의 「납품 중」 줄 — 같은 계약명(— 무상)이 있으면 그것, 없으면 그 고객의 납품 중 줄 모두
  // 검수일을 넣을 계약의 무상 유지보수 줄 — 같은 고객의 「납품 중」 또는 아직 시작 전인 「무상」 줄.
  // 이름이 「계약명 — 무상」 인 줄이 먼저, 없으면 시작일이 계약 종료일 다음 날에 가장 가까운 줄(두 달 안). 못 찾으면 null
  function freeRowFor(ms, k, t) {
    t = t || today()
    var c = (ms || []).filter(function (x) { return x['고객명'] === k['고객명'] && (x['상태'] === '납품 중' || (x['상태'] === '무상' && String(x['시작일'] || '').slice(0, 10) > t)) })
    var same = c.filter(function (x) { return String(x['유지보수 계약명'] || '') === (k['계약명'] || '') + ' — 무상' })[0]; if (same) return same
    if (kindsOf(k).every(function (x) { return x === '서비스' || x === '하드웨어' })) return null  // (서비스 계약이 같은 고객의 다른 구축 계약 무상 줄을 끌어가지 않게)
    var e = String(k['계약 종료일'] || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(e)) return c.length === 1 ? c[0] : null
    var gap = function (x) { return Math.abs(Date.parse(String(x['시작일']).slice(0, 10)) - Date.parse(e)) / 864e5 }
    c = c.filter(function (x) { return /^\d{4}-\d{2}-\d{2}/.test(String(x['시작일'] || '')) && gap(x) <= 62 }).sort(function (a, b) { return gap(a) - gap(b) })
    return c[0] || null
  }
  // 「납품 중」 줄의 기간은 구축 기간이라 길이로 쓰지 않는다 — 1년
  // 무상 기간은 원래 길이 그대로 검수일부터(1년이면 1년, 2년이면 2년) — 길이를 모르면 1년
  function freeEnd(x, d) {
    var s0 = Date.parse(String((x && x['시작일']) || '').slice(0, 10)), e0 = Date.parse(String((x && x['종료일']) || '').slice(0, 10))
    if (!(s0 && e0 && e0 > s0) || x['상태'] === '납품 중') return yearAfter(d, -1)
    var y = Math.round((e0 - s0) / (365.25 * 864e5)) || 1, m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d)
    return new Date(Date.UTC(+m[1] + y, +m[2] - 1, +m[3] - 1)).toISOString().slice(0, 10)
  }
  // 「검수일 입력」 — 검수일만 받는 작은 창. 저장하면 계약 검수일 + 무상 유지보수 줄(검수일부터)을 함께 고친다
  function inspDialog(k, head, done) {
    var d = document.createElement('div'); d.className = 'sheet form'
    d.innerHTML = '<div class="card" style="max-width:600px"><div class="fh"><h3>구축 완료</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
      '<p><b>' + esc(k['고객명']) + '</b><br><span class="muted">' + esc(k['계약명'] || '') + '</span><br><small class="muted">계약금액 ' + esc(wonx(k['계약금액(원)'])) + ' · 계약 종료일 ' + esc(String(k['계약 종료일'] || '').slice(0, 10) || '없음') + '</small></p>' +
      '<div class="fld"><label for="iDate">검수일(구축 완료일)</label><input id="iDate" type="date" min="1900-01-01" max="2099-12-31" value="' + today() + '"></div>' +
      '<div id="iBill"></div><p class="hint" id="iFree">불러오는 중…</p><div class="row"><button id="iCancel">취소</button><button class="primary" id="iSave" disabled>구축 완료로</button></div></div>'
    document.body.appendChild(d)
    var M = null, fr = null, S = null, ed = null, plan = function (v) { return tcoPlan(k, v) }
    var skip = function () { var c = $('#iSkip', d); return !!(c && c.checked) }
    // 바로 무상으로 넘어가나 — 계산서가 모두 발행됐거나(지금 넣는 것까지), 금액이 없거나, 계산서 없이 넘기기를 고름
    var go = function (items) { return skip() || S.amt <= 0 || (!S.todo.length && items.every(function (x) { return x.done }) && items.reduce(function (a, x) { return a + x.amt }, 0) >= S.left) }
    var show = function () {
      var v = $('#iDate', d).value, p = plan(v), its = ed && !skip() ? ed.read() : [], now = go(its)
      var free = p ? '유지보수(TCO ' + k['TCO 기간(년)'] + '년): ' + tcoText(p) : fr ? '유지보수가 ' + v + ' ~ ' + freeEnd(fr, v) + ' 무상으로 바뀌어요' : '이 계약의 무상 유지보수 줄이 없어 검수일만 적어요(서비스 건이거나, 필요하면 유지보수 탭에서 직접)'
      $('#iFree', d).textContent = !v ? '검수일을 넣어 주세요' : now ? '저장하면 바로 — ' + free + '.' : '저장하면 「계산서 대기」가 되고, 계산서를 모두 발행 완료하면 — ' + free + '.'
      var bx = $('#cbEdI', d); if (bx) bx.style.display = skip() ? 'none' : ''
    }
    readFresh(['유지보수', '수금']).then(function (D) {
      M = D['유지보수']; fr = freeRowFor(M.rows, k); S = cbOf(k, D['수금'].rows)
      var can = D['수금'].head.indexOf('구분') >= 0; if (!can) S.amt = 0
      $('#iBill', d).innerHTML = cbList(S) + (S.amt > 0 && !S.done ? '<div id="cbEdI"></div><label class="bopt"><input type="checkbox" id="iSkip"> 계산서 등록 없이 바로 무상 유지보수로 넘기기 <small class="muted">(이미 다른 곳에서 정리한 건)</small></label>' : '')
      if (S.amt > 0 && S.left > 0) ed = cbEditor($('#cbEdI', d), k, S)
      $('#iBill', d).addEventListener('input', show); $('#iBill', d).addEventListener('click', function () { setTimeout(function () { if (d.isConnected) show() }) }); $('#iDate', d).oninput = show
      $('#iSave', d).disabled = false; show()
    }, function (e) { $('#iFree', d).textContent = e.message === 'auth' ? '' : e.message })
    $('#iCancel', d).onclick = function () { d.remove() }
    $('#iSave', d).onclick = function () {
      var v = $('#iDate', d).value, btn = this; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { toast('검수일을 넣어 주세요'); return }
      var items = ed && !skip() ? ed.read() : [], err = items.length ? cbCheck(items, S.left) : ''; if (err) { toast(err); return }
      btn.disabled = true
      var tp = plan(v), now = go(items), fe = tp ? (tp.free ? tp.free.e : '') : fr ? freeEnd(fr, v) : '', kset = { '검수일': v }; if ((tp || fr) && head.indexOf('무상 종료일') >= 0) kset['무상 종료일'] = fe
      var k2 = Object.assign({}, k, kset), step = ''
      store.update('계약', head, [{ row: k._row, set: kset, log: '구축 완료: ' + k['고객명'] + ' ' + (k['계약명'] || '') + ' 검수일=' + v + (fe ? ' · 무상 종료일=' + fe : '') + (now ? '' : ' · 계산서 대기') }]).then(function () {
        step = '검수일은 저장했지만 계산서를 등록하지 못했어요(계약 카드의 「계산서」에서 다시) — '
        return cbAdd(k2, items, ed ? ed.who() : '', head)
      }).then(function () {
        step = '검수일은 저장했지만 유지보수 줄을 맞추지 못했어요 — '
        if (!now) return cbHold(fr, M.head, k2).then(function () { return '계산서 대기 — 모두 발행하면 무상 유지보수로 넘어가요' })
        if (tp) return tcoSave(k2, k._row, '')
        if (!fr) return ''
        var mset = { '상태': '무상', '시작일': v, '종료일': fe }; if (M.head.indexOf('검수일') >= 0) mset['검수일'] = v
        return store.update('유지보수', M.head, [{ row: fr._row, set: mset, log: '검수일에서: 무상 ' + String(fr['시작일']).slice(0, 10) + '~' + String(fr['종료일']).slice(0, 10) + ' → ' + v + '~' + fe + ' (계약 ' + k._row + '행)' }]).then(function () { return '유지보수 무상 ' + v + '~' + fe })
      }).then(function (m) { d.remove(); toast(k['고객명'] + ' 구축 완료 ' + v + (m ? ' · ' + m : '')); if (done) done() }, function (e2) { if (step) { d.remove(); if (done) done() } else btn.disabled = false; if (e2.message !== 'auth') toast((step || '저장하지 못했어요 — ') + e2.message) })
    }
  }
  // ---------- 구축 계산서 — 「수금」 탭에 구분 「구축」 · 건명 = 계약명 · 회차 = 일시불/선금/중도금/잔금 ----------
  //  구축 완료(검수) → 남은 금액의 계산서를 발행 전으로 등록 → 계산서 대기 → 모두 발행 완료면 검수일부터 무상 유지보수. 선금은 검수 전에도 등록할 수 있다
  var CBN = ['일시불', '선금', '중도금', '잔금']
  function isBuild(r) { return String((r && r['구분']) || '').trim() === '구축' }
  function billKindName(r) { return isBuild(r) ? '구축 · ' + (r['회차'] || '일시불') : '유지보수' }
  function cbName(k) { return String(k['계약명'] || '').trim() || '구축' }
  function cbOf(k, bills) {
    var xs = (bills || []).filter(function (r) { return isBuild(r) && String(r['고객명']).trim() === String(k['고객명']).trim() && String(r['건명']).trim() === cbName(k) })
    var sum = sumOf(xs, '금액(원)'), amt = Number(k['계약금액(원)']) || 0, todo = xs.filter(function (r) { return !billDone(r) })
    return { xs: xs, sum: sum, amt: amt, left: amt - sum, todo: todo, done: xs.length > 0 && !todo.length && amt - sum <= 0 }
  }
  function cbWait(k, bills) { var s = cbOf(k, bills); return !!String(k['검수일'] || '').trim() && s.xs.length > 0 && !s.done }
  // 계약 메모의 「계산서 담당 …」 — 발행 요청 문안의 담당자
  function cbContact(k) { var m = /계산서 담당자?\s*:?\s*(.+?)(?=\s+[·\/]\s+(?:영업|출처|서비스)|\s*\n|$)/.exec(String((k && k['메모']) || '')); return m ? m[1].trim() : '' }
  // 남은 금액을 비율대로 — 원 단위, 나머지는 마지막 회차에
  function cbSplit(left, pcts) { var s = 0; return pcts.map(function (p, i) { var v = i === pcts.length - 1 ? left - s : Math.floor(left * p / 100); s += v; return v }) }
  function cbCheck(items, left) {
    if (!items.length) return '계산서를 한 줄 이상 넣어 주세요'
    for (var i = 0; i < items.length; i++) {
      var x = items[i]; if (!(x.amt > 0) || x.amt % 1) return (i + 1) + '번째 줄 금액을 원 단위로 넣어 주세요'
      if (!/^\d{4}-\d{2}-\d{2}$/.test(x.day || '')) return (i + 1) + '번째 줄 날짜를 골라 주세요'
      if (x.done && x.day > today()) return x.name + ' — 이미 발행했다면 발행일이 오늘보다 뒤일 수 없어요'
    }
    var s = items.reduce(function (a, x) { return a + x.amt }, 0)
    return s > left ? '합계 ' + wonx(s) + '이 남은 금액 ' + wonx(left) + '보다 많아요' : ''
  }
  function cbRow(k, x) { return { '고객명': k['고객명'], '건명': cbName(k), '회차': x.name, '금액(원)': x.amt, '청구 예정일': x.day, '상태': x.done ? '발행 완료' : '발행 전', '발행일': x.done ? x.day : '', '구분': '구축' } }
  // 회차 입력 상자 — 한 번에 / 선금 · 잔금 / 선금 · 중도금 · 잔금. 마지막 줄 금액은 남은 금액으로 저절로 맞춘다
  function cbEditor(box, k, s) {
    var day = bizDay(today()), n = 0
    box.innerHTML = '<div class="cbox"><div class="row left"><b>발행할 계산서</b> <span class="muted">남은 금액 ' + esc(wonx(s.left)) + ' (VAT 별도)</span></div><div class="row left cbpre"><button type="button" data-p="1">한 번에</button><button type="button" data-p="2">선금 · 잔금</button><button type="button" data-p="3">선금 · 중도금 · 잔금</button><button type="button" data-p="+">＋ 회차</button></div><div class="cbrows"></div><p class="hint cbsum"></p>' +
      '<div class="fld"><label for="cbWho">계산서 담당자 <small>(이름 / 메일 / 전화 — 발행 요청 문안에 들어가요)</small></label><input id="cbWho" value="' + esc(cbContact(k)) + '"></div></div>'
    var R = box.querySelector('.cbrows'), amts = function () { return Array.prototype.slice.call(R.querySelectorAll('.cba')) }
    var add = function (name, amt) {
      n++; var e = document.createElement('div'); e.className = 'cbrow'
      e.innerHTML = '<select class="cbn" aria-label="회차">' + CBN.map(function (c) { return '<option' + (c === name ? ' selected' : '') + '>' + c + '</option>' }).join('') + '</select><input class="cba" type="number" min="1" step="1" inputmode="numeric" aria-label="금액" value="' + (amt || '') + '"><span>원</span><input class="cbd" type="date" min="2000-01-01" max="2099-12-31" aria-label="발행 예정일" value="' + day + '"><label class="cbk"><input type="checkbox"> 이미 발행</label><button type="button" class="kdel" title="이 회차 빼기">✕</button>'
      R.appendChild(e)
    }
    var read = function () { return Array.prototype.map.call(R.children, function (e) { return { name: e.querySelector('.cbn').value, amt: Number(e.querySelector('.cba').value) || 0, day: e.querySelector('.cbd').value, done: e.querySelector('.cbk input').checked } }) }
    var sum = function () { var t = read().reduce(function (a, x) { return a + x.amt }, 0); box.querySelector('.cbsum').textContent = '합계 ' + wonx(t) + (t === s.left ? ' — 남은 금액과 같아요' : t > s.left ? ' — ⚠ 남은 금액보다 ' + wonx(t - s.left) + ' 많아요' : ' — ' + wonx(s.left - t) + '은 나중에 등록') }
    var set = function (p) {
      R.innerHTML = ''
      if (p === '1') add(s.xs.length ? '잔금' : '일시불', s.left)
      if (p === '2') cbSplit(s.left, [30, 70]).forEach(function (a, i) { add(['선금', '잔금'][i], a) })
      if (p === '3') cbSplit(s.left, [30, 40, 30]).forEach(function (a, i) { add(['선금', '중도금', '잔금'][i], a) })
    }
    box.querySelector('.cbpre').onclick = function (e) { var b = e.target.closest('[data-p]'); if (!b) return; var p = b.getAttribute('data-p'); if (p === '+') add('잔금', ''); else set(p); sum() }
    R.addEventListener('input', function (e) {
      var a = amts(), i = a.indexOf(e.target)
      if (i >= 0 && i < a.length - 1) a[a.length - 1].value = Math.max(0, s.left - a.slice(0, -1).reduce(function (t, x) { return t + (Number(x.value) || 0) }, 0)) || ''
      sum()
    })
    R.addEventListener('click', function (e) { if (e.target.closest('.kdel') && R.children.length > 1) { e.target.closest('.cbrow').remove(); sum() } })
    set('1'); sum()
    return { read: read, who: function () { return box.querySelector('#cbWho').value.trim() } }
  }
  // 계산서 줄 더하기 — 저장 직전에 다시 읽어 남은 금액을 넘으면(그새 누가 등록) 쓰지 않는다. 담당자가 바뀌었으면 계약 메모에 남긴다
  function cbAdd(k, items, who, chead) {
    if (!items.length) return Promise.resolve([])
    return readFresh(['수금']).then(function (d) {
      var t = d['수금']; if (t.head.indexOf('구분') < 0) throw new Error('「수금」 탭에 「구분」 칸이 없어요')
      var err = cbCheck(items, cbOf(k, t.rows).left); if (err) throw new Error(err)
      var rows = items.map(function (x) { return cbRow(k, x) })
      return api('/values/' + rng('수금', 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: rows.map(function (o) { return t.head.map(function (h) { var v = h in o ? o[h] : ''; return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v }) }) } }).then(function () {
        var now = nowKst(), nm = auth.me.name + '(화면)'
        api('/values/' + rng('변경기록', 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: rows.map(function (o) { return [now, nm, '수금', '', '추가(구축 계산서): ' + o['고객명'] + ' · ' + o['건명'] + ' · ' + o['회차'] + ' ' + wonx(o['금액(원)']) + ' · ' + o['상태'] + ' ' + o['청구 예정일'] + ' (계약 ' + k._row + '행)'] }) } }).catch(function () {})
        if (who && chead && who !== cbContact(k)) { var memo = (k['메모'] ? k['메모'] + '\n' : '') + '계산서 담당 ' + who; return store.update('계약', chead, [{ row: k._row, set: { '메모': memo }, log: '계산서 담당자: ' + who }]).then(function () { k['메모'] = memo; return rows }) }
        return rows
      })
    })
  }
  // 이 계약의 「납품 중」 유지보수 줄 — 이름(계약명 — 무상)이 같거나 구축 완료 때 같은 검수일을 적어 둔 줄만(다른 계약 줄은 건드리지 않음)
  function cbHeld(ms, k) {
    var c = (ms || []).filter(function (x) { return x['고객명'] === k['고객명'] && x['상태'] === '납품 중' })
    var nm = c.filter(function (x) { return String(x['유지보수 계약명'] || '').trim() === cbName(k) + ' — 무상' }); if (nm.length) return nm[0]
    var g = String(k['검수일'] || '').slice(0, 10), dd = c.filter(function (x) { return g && String(x['검수일'] || '').slice(0, 10) === g }); return dd.length === 1 ? dd[0] : null
  }
  // 검수했지만 계산서가 남음 — 유지보수 줄은 「납품 중」 으로 두고 검수일만 적어 둔다
  function cbHold(fr, mhead, k) {
    if (!fr) return Promise.resolve('')
    var set = { '상태': '납품 중' }; if (mhead.indexOf('검수일') >= 0) set['검수일'] = k['검수일']
    return store.update('유지보수', mhead, [{ row: fr._row, set: set, log: '구축 완료 · 계산서 발행 대기(계약 ' + k._row + '행) — 모두 발행하면 ' + k['검수일'] + '부터 무상' }])
  }
  // 검수도 끝나고 계산서도 모두 발행 → 검수일부터 무상(TCO 면 무상 · 유상)
  function cbFinish(k) {
    var g = String(k['검수일'] || '').slice(0, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(g)) return Promise.resolve('')
    if (tcoPlan(k, g, k['무상 종료일'])) return tcoSave(k, k._row, '')
    return readFresh(['유지보수']).then(function (d) {
      var t = d['유지보수'], x = cbHeld(t.rows, k); if (!x) return ''
      var e = String(k['무상 종료일'] || '').slice(0, 10) || yearAfter(g, -1), set = { '상태': '무상', '시작일': g, '종료일': e }; if (t.head.indexOf('검수일') >= 0) set['검수일'] = g
      return store.update('유지보수', t.head, [{ row: x._row, set: set, log: '구축 계산서 모두 발행: 납품 중 → 무상 ' + g + '~' + e + ' (계약 ' + k._row + '행)' }]).then(function () { return '무상 ' + g + ' ~ ' + e })
    })
  }
  // 계산서를 발행 완료로 바꾼 뒤 — 구축 건이면 그 계약의 계산서가 모두 끝났는지 보고 무상으로 넘긴다. 돌려주는 것: 알림 글
  function cbAfter(rs) {
    var seen = {}, ks = rs.filter(isBuild).filter(function (r) { var id = r['고객명'] + '|' + r['건명']; return seen[id] ? false : (seen[id] = 1) }); if (!ks.length) return Promise.resolve('')
    return readFresh(['계약', '수금']).then(function (d) {
      var out = []
      return ks.reduce(function (p, r) { return p.then(function () {
        var c = d['계약'].rows.filter(function (k) { return String(k['고객명']).trim() === String(r['고객명']).trim() && cbName(k) === String(r['건명']).trim() })
        if (c.length !== 1) { out.push(r['고객명'] + ': 이름이 같은 구축 계약이 ' + c.length + '건이라 무상 유지보수는 직접 확인해 주세요'); return }
        var s = cbOf(c[0], d['수금'].rows)
        if (!s.done) { out.push(r['고객명'] + ': 남은 구축 계산서 ' + (s.todo.length ? s.todo.length + '건' : wonx(s.left))); return }
        if (!c[0]['검수일']) { out.push(r['고객명'] + ': 계산서는 모두 발행 — 검수가 끝나면 「구축 완료」를 눌러 주세요'); return }
        return cbFinish(c[0]).then(function (m) { out.push(r['고객명'] + ': 구축 계산서 모두 발행' + (m ? ' → ' + m : '')) })
      }) }, Promise.resolve()).then(function () { return out.join(' / ') })
    })
  }
  function cbList(s) {
    return s.xs.length ? '<table class="tbl fit cbt"><tr><th>회차</th><th class="num">금액</th><th>예정일</th><th>발행일</th><th>상태</th></tr>' + s.xs.map(function (r) { return '<tr data-cb="' + r._row + '" style="cursor:pointer"><td>' + esc(r['회차'] || '일시불') + '</td><td class="num">' + esc(wonx(r['금액(원)'])) + '</td><td>' + esc(r['청구 예정일'] || '') + '</td><td>' + esc(r['발행일'] || '') + '</td><td><span class="badge b-' + bc(r['상태']) + '">' + esc(r['상태']) + '</span></td></tr>' }).join('') + '</table>' : ''
  }
  // 계약 카드의 「계산서」 — 등록한 구축 계산서 보기 · 발행 완료 · 회차 더하기
  function cbDialog(k, chead, done) {
    var d = document.createElement('div'); d.className = 'sheet form'
    d.innerHTML = '<div class="card" style="max-width:600px"><div class="fh"><h3>구축 계산서</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div><p><b>' + esc(k['고객명']) + '</b><br><span class="muted">' + esc(k['계약명'] || '') + '</span><br><small class="muted">계약금액 ' + esc(wonx(k['계약금액(원)'])) + ' · 검수일 ' + esc(k['검수일'] || '아직') + '</small></p><div id="cbBody"><p class="muted">불러오는 중…</p></div></div>'
    document.body.appendChild(d)
    var changed = false, close = function () { d.remove(); if (changed && done) done() }
    d.querySelector('.xbtn').onclick = close
    var draw = function () {
      return readFresh(['수금']).then(function (D) {
        var s = cbOf(k, D['수금'].rows), b = $('#cbBody', d), can = D['수금'].head.indexOf('구분') >= 0
        b.innerHTML = cbList(s) + (s.xs.length ? '<p class="hint">줄을 누르면 발행 완료 · 날짜 바꾸기. ' + (s.done ? '✓ 모두 발행했어요.' : '모두 발행하면' + (k['검수일'] ? '' : '(검수도 끝나면)') + ' 검수일부터 무상 유지보수로 넘어가요.') + '</p>' : '') +
          (!s.amt ? '<p class="warnbox">계약금액이 비어 있어 계산서를 만들 수 없어요 — 계약에 금액을 먼저 넣어 주세요.</p>' : '') + '<div id="cbEd"></div><div class="row"><button id="cbClose">닫기</button>' + (s.left > 0 && can ? '<button class="primary" id="cbSave">계산서 등록</button>' : '') + '</div>'
        $('#cbClose', d).onclick = close
        if (b.querySelector('.cbt')) b.querySelector('.cbt').onclick = function (e) { var tr = e.target.closest('[data-cb]'); if (!tr) return; var r = s.xs.filter(function (x) { return String(x._row) === tr.getAttribute('data-cb') })[0]; if (r) billEdit(r, function () { changed = true; draw() }) }
        if (!$('#cbSave', d)) return
        var ed = cbEditor($('#cbEd', d), k, s)
        $('#cbSave', d).onclick = function () {
          var items = ed.read(), err = cbCheck(items, s.left), btn = this; if (err) { toast(err); return }
          btn.disabled = true
          cbAdd(k, items, ed.who(), chead).then(function (rs) { changed = true; return items.some(function (x) { return x.done }) ? cbAfter(rs) : '' }).then(function (m) { toast('계산서 ' + items.length + '건을 등록했어요' + (m ? ' — ' + m : '')); return draw() })
            .then(null, function (e) { btn.disabled = false; if (e.message !== 'auth') toast('저장하지 못했어요 — ' + e.message) })
        }
      })
    }
    draw().then(null, function (e) { if (e.message !== 'auth') $('#cbBody', d).innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
    return d
  }
  function freeSync(rows, k) {
    var all = (rows || []).filter(function (x) { return x['고객명'] === k['고객명'] && x['상태'] === '무상' }), same = all.filter(function (x) { return String(x['유지보수 계약명'] || '') === (k['계약명'] || '') + ' — 무상' })
    return same.length ? same : all.length === 1 ? all : []
  }
  function deliveredRows(rows, k) {
    var mine = (rows || []).filter(function (x) { return x['고객명'] === k['고객명'] && x['상태'] === '납품 중' })
    var same = mine.filter(function (x) { return String(x['유지보수 계약명'] || '') === (k['계약명'] || '') + ' — 무상' })
    return same.length ? same : mine
  }
  // 계약(수주)이 된 영업기회 → 계약 탭에 넣을 값. 같은 고객 · 같은 계약명이 이미 있으면 null
  function wonContract(o, row, contracts) {
    var name = String(o['고객명'] || '').trim(), title = String(o['건명'] || '').trim() || name; if (!name) return null
    var mine = (contracts || []).filter(function (k) { return String(k['고객명'] || '').trim() === name })
    if (mine.some(function (k) { return String(k['계약명'] || '').trim() === title })) return null
    return { '고객명': name, '계약명': title, '제품': o['제품'] || '', '계약금액(원)': o['금액(원)'] || '', '매입금액(원)': o['매입(원)'] || '', '순매출(원)': o['순매출(원)'] || '',
      '신규여부': mine.length ? '기존' : '신규', '메모': '영업기회 ' + row + '행에서 계약으로' + (o['사업연도'] ? ' · 사업연도 ' + o['사업연도'] : '') + ' — 계약일 · 검수일 · 무상 종료일은 날인 · 검수 뒤 채움' }
  }
  // 계약 줄에 납품 · 구축 중 표시 — 그 계약의 유지보수 줄이 「납품 중」(검수 전)이거나 무상이 아직 시작 전이면
  function markDlv(contracts, maints, bills) {
    var bb = {}; (bills || []).filter(isBuild).forEach(function (r) { (bb[r['고객명']] = bb[r['고객명']] || []).push(r) })
    var by = {}; (maints || []).forEach(function (x) { if (x._s === '납품 중') (by[x['고객명']] = by[x['고객명']] || []).push(x) })
    ;(contracts || []).forEach(function (k) {
      var ms = by[k['고객명']] || [], hit = ms.filter(function (x) { return String(x['유지보수 계약명'] || '') === (k['계약명'] || '') + ' — 무상' })[0]
      var mb = bb[k['고객명']] ? cbOf(k, bb[k['고객명']]) : null; k._cb = mb && mb.xs.length ? mb.xs : null
      // 검수는 끝났는데 계산서가 남음 = 계산서 대기
      if (String(k['검수일'] || '').trim() && ((k._cb && !mb.done) || (hit && hit['상태'] === '납품 중'))) { k._s = '발행 대기'; k._late = false; return }
      // 검수일이 비어 있으면: 계약 종료일 전(계약 기간 · 시작 전 포함) = 구축 중, 종료일이 지났으면 = 검수 지연. 「검수일 입력」 을 해야 빠진다.

      var e = String(k['계약 종료일'] || '').slice(0, 10)
      if (!hit && !(!String(k['검수일'] || '').trim() && /^\d{4}-\d{2}-\d{2}$/.test(e) )) return
      k._s = '납품 중'; k._late = !k['검수일'] && /^\d{4}-\d{2}-\d{2}/.test(String(k['계약 종료일'] || '')) && String(k['계약 종료일']).slice(0, 10) < today()
    })
    return contracts
  }
  function LIVE(r) { return r['상태'] === '계약 중' || r['상태'] === '기간 만료' ? 1 : 0 }
  function dayLabel(d) {
    var x = new Date(String(d) + 'T00:00:00'); if (isNaN(x)) return String(d)
    var diff = Math.round((x - new Date(today() + 'T00:00:00')) / 864e5)
    return String(d) + ' (' + '일월화수목금토'[x.getDay()] + ')' + (diff === 0 ? ' · 오늘' : diff === 1 ? ' · 내일' : diff < 0 ? ' · 지남' : '')
  }

  // ---------- 지우기 · 이름을 모든 탭에서 바꾸기 ----------
  var SHID = null
  function sheetIds() {
    if (SHID) return Promise.resolve(SHID)
    return api('?fields=sheets.properties(title,sheetId)').then(function (j) { SHID = {}; (j.sheets || []).forEach(function (x) { SHID[x.properties.title] = x.properties.sheetId }); return SHID })
  }
  function colA(n) { var s = ''; n++; while (n) { var m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26) } return s }
  // 지울 줄들 {tab: [row 객체…]} — 지우기 전에 그 줄이 아직 같은 내용인지 다시 읽어 확인(그새 시트가 바뀌었으면 멈춤), 아래 줄부터 지운다, 변경기록에 내용을 남긴다
  function deleteRows(sets) {
    var tabs = Object.keys(sets).filter(function (t) { return sets[t].length })
    return Promise.all([sheetIds(), readFresh(tabs)]).then(function (x) {
      var ids = x[0], cur = x[1], reqs = [], logs = []
      tabs.forEach(function (t) {
        var now = {}; cur[t].rows.forEach(function (r) { now[r._row] = r })
        sets[t].slice().sort(function (a, b) { return b._row - a._row }).forEach(function (r) {
          var n = now[r._row], key = cur[t].head.slice(0, 4)
          if (!n || key.some(function (h) { return String(n[h] == null ? '' : n[h]) !== String(r[h] == null ? '' : r[h]) })) throw new Error(menuName(t) + ' — 이 줄이 그새 바뀌었어요 — 화면을 새로 불러온 뒤 다시 지워 주세요')
          reqs.push({ deleteDimension: { range: { sheetId: ids[t], dimension: 'ROWS', startIndex: r._row - 1, endIndex: r._row } } })
          logs.push([nowKst(), auth.me.name + '(화면)', t, r._row, ('삭제: ' + cur[t].head.filter(function (h) { return h && String(r[h] == null ? '' : r[h]).trim() }).map(function (h) { return h + '=' + r[h] }).join(' · ')).slice(0, 900)])
        })
      })
      if (!reqs.length) return 0
      return api(':batchUpdate', { method: 'POST', body: { requests: reqs } }).then(function () {
        api('/values/' + rng('변경기록', 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: logs } }).catch(function () {})
        lists = null; return reqs.length
      })
    })
  }
  function askDelete(tab, head, r, after) {
    var label = r['고객명'] ? r['고객명'] + (r[(TITLE[tab] || [])[1]] ? ' · ' + r[(TITLE[tab] || [])[1]] : '') : tab + ' ' + r._row + '행'
    var go2 = function (sets, msg) {
      deleteRows(sets).then(function (k) { toast(k + '줄을 지웠어요' + (msg || '')); after() }, function (e) { if (e.message !== 'auth') toast('지우지 못했어요 — ' + e.message) })
    }
    if (tab !== '고객') {
      if (confirm('「' + label + '」 (' + menuName(tab) + ')을 지울까요?\n이 줄이 없어지고, 지운 내용은 「변경기록」 탭에 남아요.')) { var o = {}; o[tab] = [r]; go2(o) }
      return
    }
    readMany(CTABS).then(function (D) {
      var rel = {}, cnt = []
      CTABS.forEach(function (t) { if (t === '고객') return; rel[t] = D[t].rows.filter(function (x) { return x['고객명'] === r['고객명'] }); if (rel[t].length) cnt.push(t + ' ' + rel[t].length) })
      var d = document.createElement('div'); d.className = 'sheet form'
      d.innerHTML = '<div class="card"><div class="fh"><h3>고객 지우기 — ' + esc(r['고객명']) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' +
        '<p>고객 탭 ' + r._row + '행을 지웁니다. 지운 내용은 「변경기록」 탭에 남아요.</p>' +
        (cnt.length ? '<label class="chk"><input type="checkbox" id="delAll"> 다른 탭의 이 고객 줄도 함께 지우기 — ' + esc(cnt.join(' · ')) + '줄</label><p class="hint">체크하지 않으면 다른 탭의 줄은 그대로 남아요(고객 탭에 없는 이름으로 보임).</p>' : '<p class="hint">다른 탭에 이 고객의 줄은 없어요.</p>') +
        '<div class="row"><button id="dCancel">취소</button><button class="primary danger" id="dGo">지우기</button></div></div>'
      document.body.appendChild(d)
      $('#dCancel', d).onclick = function () { d.remove() }
      $('#dGo', d).onclick = function () {
        var sets = { '고객': [r] }, all = $('#delAll', d) && $('#delAll', d).checked
        if (all) Object.keys(rel).forEach(function (t) { sets[t] = rel[t] })
        d.remove(); go2(sets, all ? '(다른 탭 포함)' : '')
      }
    }, function (e) { if (e.message !== 'auth') toast(e.message) })
  }
  // 한 칸 값(고객명 · 담당 영업 등)을 여러 탭에서 한꺼번에 바꾼다 → 바꾼 칸 수
  function renameEverywhere(col, from, to, tabs, cols) {
    return readFresh(tabs).then(function (D) {
      var data = [], logs = []
      tabs.forEach(function (t) {
        ;(cols || [col]).forEach(function (c) {
          var j = D[t].head.indexOf(c); if (j < 0) return
          D[t].rows.forEach(function (x) { if (String(x[c] || '').trim() === from) { data.push({ range: "'" + t + "'!" + colA(j) + x._row, values: [[to]] }); logs.push([nowKst(), auth.me.name + '(화면)', t, x._row, '고침: ' + c + ' ' + from + ' → ' + to]) } })
        })
      })
      if (!data.length) return 0
      return api('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data: data } }).then(function () {
        api('/values/' + rng('변경기록', 'A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS', { method: 'POST', body: { values: logs } }).catch(function () {})
        lists = null; return data.length
      })
    })
  }

  // ---------- 직접 입력 · 고치기 ----------
  // 탭별 입력 칸(머리글 중 이것만 보이고, 나머지 칸은 있는 값을 그대로 둔다). 고르기 값은 「목록」 탭 · 고객명은 「고객」 탭에서.
  var CSDEP = ['CS', '개발', '영업'], DEVST = ['요청', '검토 중', '개발 중', '개발 완료', '배포 완료', '반영 안 함'], BIDST = ['새 공고', '검토 중', '참여', '제외']
  // CS 지원 거르기 — 부서 · 개발 진행(개발 끝남 · 회신 전 = 개발은 끝났는데 회신일이 빈 것)
  function csMatch(r, dep, dev) {
    var done = /^(개발 완료|배포 완료)$/.test(r['개발 상태'] || ''), mine = r['담당 부서'] === '개발' || !!r['개발 상태']
    return (!dep || (r['담당 부서'] || 'CS') === dep) && (!dev || (dev === 'done' ? done && !r['회신일'] : mine && !done && r['개발 상태'] !== '반영 안 함' && r['상태'] !== '완료'))
  }
  function bidGroups(rows) { var o = {}; rows.forEach(function (r) { String(r['분류'] || '').split(' · ').forEach(function (g) { if (g) o[g] = 1 }) }); return Object.keys(o).sort() }
  function bidMatch(r, st, grp, ours, t) {
    var e = String(r['마감일'] || '').slice(0, 10)
    return (st === 'open' ? r['상태'] !== '제외' && (!e || e >= t) : !st || r['상태'] === st) && (!grp || String(r['분류'] || '').split(' · ').indexOf(grp) >= 0) && (!ours || !!r['우리 고객'])
  }
  var FORM = {
    '일정': ['캘린더', '날짜', '시작', '끝', '고객명', '담당 영업', '유형', '내용', '장소', '상태', '메모'],
    '고객': ['고객명', '업종', '세부 업종', '지역', '담당 영업', '고객 담당자', '연락처', '메모'],  // (검수일은 계약 탭에서 — 고객명으로 저절로 이어진다)
    '계약': ['고객명', '계약사', '계약명', '구분', '제품 금액(원)', '서비스 금액(원)', '하드웨어 금액(원)', '포함 유지보수(원)', '제품 매입(원)', '서비스 매입(원)', '하드웨어 매입(원)', '유지보수 매입(원)', 'TCO 기간(년)', 'TCO 무상(년)', '제품', '계약 규모', '계약금액(원)', '매입금액(원)', '유지보수 금액(원/년)', '유지보수 요율(%)', '계약일', '계약 시작일', '계약 종료일', '검수일', '무상 종료일', '다음 수금일', '메모'],
    '유지보수': ['고객명', '계약사', '유지보수 계약명', '제품', '금액(원/년)', '전년 금액(원)', '구축비(원)', '요율(%)', '매입금액(원)', '계약일', '시작일', '종료일', '상태', '해지일', '해지 금액(원)', '해지 사유', '자동연장', '조건', '청구 주기', '엔지니어', '계산서 메일', '발행 방법', '발행 구분', '검수 · 발행 사이트', '메모'],
    '수금': ['구분', '고객명', '건명', '회차', '금액(원)', '청구 예정일', '수금일', '상태'],
    '영업활동': ['날짜', '고객명', '담당 영업', '유형', '내용', '다음 할 일'],
    '이슈': ['등록일', '고객명', '이슈', '구분', '담당', '상태'],
    '지원이력': ['날짜', '고객명', '유형', '제품', '요청자', '요청 내용', '담당 부서', '담당', '상태', '조치', '회신 내용', '회신일', '개발 상태', '반영 버전', '완료일'],
    '입찰공고': ['공고명', '수요기관', '공고기관', '게시일', '마감일', '추정가격(원)', '구분', '분류', '우리 고객', '상태', '담당 영업', '메모', '공고번호', '링크'],
    '영업기회': ['사업연도', '담당 영업', '고객명', '건명', '제품', '신규여부', '판매형태', '단계', '확률(%)', '금액(원)', '매입(원)', '순매출(원)', '예상 계약월', '인식 시기', '최초 컨택일', '고객 담당자', '연락처', '진행 상황', '이슈', '다음 할 일', '비고'],
    '회의록': ['날짜', '고객명', '제목', '참석자', '요약', '후속 조치']
  }
  var ADDLABEL = { '일정': '일정 등록', '고객': '고객 등록', '계약': '구축 계약 입력', '유지보수': '유지보수 입력', '수금': '계산서 · 수금 입력', '영업활동': '활동 남기기', '이슈': '이슈 등록', '지원이력': 'CS 기록 남기기', '영업기회': '영업기회 등록', '회의록': '회의록 등록', '입찰공고': '공고 직접 넣기' }
  var PICK = { '업종': '업종', '세부 업종': '세부 업종', '담당 영업': '담당 영업', '담당': '담당 영업', '청구 주기': '청구 주기', '자동연장': '자동연장' }
  var PICK_BY = { '계약': { '구분': ['제품', '서비스'] }, '유지보수': { '상태': '유지보수 상태', '조건': COND }, '수금': { '상태': '수금 상태', '구분': ['유지보수', '구축'] }, '영업활동': { '유형': '활동 유형' }, '일정': { '유형': '일정 유형', '상태': '일정 상태', '캘린더': ['영업', 'CS'] }, '이슈': { '상태': ['열림', '닫힘'] }, '영업기회': { '단계': '단계', '신규여부': '신규여부', '판매형태': '판매형태' }, '지원이력': { '유형': 'CS 유형', '상태': 'CS 상태', '담당 부서': CSDEP, '개발 상태': DEVST }, '입찰공고': { '상태': BIDST, '구분': ['용역', '물품'] } }
  // 입력 창에 보일 칸 이름 — 시트 칸 이름은 그대로 둔다
  var FLABEL = {
    '계약': { '고객명': '고객사', '구분': '계약 항목', '계약금액(원)': '계약금액 합계(원)', '계약 규모': '유저수', '다음 수금일': '수금 예정일', '유지보수 요율(%)': '유지보수 요율(예상, %)' },
    '유지보수': { '고객명': '고객사', '금액(원/년)': '유지보수 금액(원/년)', '전년 금액(원)': '전년 유지보수 금액(원/년)', '시작일': '계약 시작일', '종료일': '계약 종료일', '해지일': '해지일(해지한 고객만)', '해지 금액(원)': '해지 금액(1년, 비우면 유지보수 금액)' }
  }
  var REQ = { '계약': ['구분', '계약일', '계약 시작일', '계약 종료일'] }
  var COND = ['장애시 점검', '반기점검(원격)', '반기점검(방문)', '분기점검(원격)', '분기점검(방문)', '격월점검(원격)', '격월점검(방문)', '매월점검(원격)', '매월점검(방문)', '기타']
  var DATES = /^(해지일|계약 시작일|최초 컨택일|완료일|회신일|게시일|마감일|날짜|등록일|계약일|검수일|무상 종료일|다음 수금일|계약 종료일|시작일|종료일|청구 예정일|수금일)$/
  var WIDE = /^(공고명|회신 내용|비고|요약|후속 조치|진행 상황|내용|메모|요청 내용|조치|이슈|발행 방법|다음 할 일)$/
  // 담당 고르기 — 이슈 · CS 지원 · 일정은 영업 인력 + CS 인력(CS 지원은 CS 먼저)
  var STAFF_TABS = { '이슈': '담당', '지원이력': '담당', '일정': '담당 영업' }
  function staff(L, tab) {
    var a = L['담당 영업'] || [], c = L['CS 인력'] || [], seen = {}
    return (tab === '지원이력' ? c.concat(a) : a.concat(c)).filter(function (x) { x = String(x).trim(); if (!x || seen[x]) return false; seen[x] = 1; return true })
  }
  var lists = null
  function loadLists() {
    if (lists) return Promise.resolve(lists)
    return readMany(['목록', '고객', '단계']).then(function (d) {
      lists = { '고객': d['고객'].rows.map(function (r) { return r['고객명'] }).filter(Boolean), _custHead: d['고객'].head, _custRows: d['고객'].rows }
      var st = d['단계'].rows.slice().sort(function (a, b) { return Number(a['순서']) - Number(b['순서']) })
      lists['단계'] = st.map(function (x) { return x['단계'] }); lists._won = st.filter(function (x) { return x['구분'] === '수주' }).map(function (x) { return x['단계'] }); lists._prob = {}; st.forEach(function (x) { lists._prob[x['단계']] = x['확률(%)'] })
      d['목록'].head.forEach(function (h) { if (h) lists[h] = d['목록'].rows.map(function (r) { return r[h] }).filter(function (x) { return String(x).trim() }) })
      return lists
    }, function () { lists = { '고객': [] }; return lists })
  }
  // 제품 분류 — 「목록」 탭 「제품」 칸의 분류와 같은 이름. 예전에 손으로 적은 값(「보안파일서버V10」 · 「문서중앙화」)도 이름으로 맞춘다.
  // 제품 칸이 비었거나 숫자(옛 엑셀의 버전 번호 「8」)뿐이면 계약명에서 찾는다
  // (2026-12-21 사용자 설명: 문서중앙화 = EZis-C, 클라우드 = Mpower Cloud(보안파일서버와 비슷한 클라우드), 논리적 망분리 = EZis-V · EZis-I — 지금은 EOS)
  var PGROUPS = [['보안파일서버', /SFS|보안파일서버|웹하드|파일서버/i], ['문서중앙화', /EZis-?C|문서중앙화/i], ['클라우드', /Cloud|클라우드/i], ['논리적 망분리(EOS)', /EZis[-\s]?[VI]\b|EZisV|이지스브이|망분리/i],
    ['부가 모듈', /S-?Filter|Capsule|Search|\bTC\b|대용량첨부|검출|통합결재/i], ['백업', /백업/], ['외부 전송 · 연계', /SFT|망간|자료전송|B2B|P2P|외부발송|발송시스템|파일전송|게이트/i], ['타사 · 기타', /SECUGIO|EDR|개발|용역|^기타$/i]]
  // 구축 계약 종류 — 시트 「계약」 탭 「구분」 칸: 제품(사용권 · 구축 · 업그레이드) · 서비스(재설치 · 기술지원 · 추가 개발처럼 사람이 하는 일). 비었으면 미분류
  // 하드웨어(서버 · 스토리지 · OS · 타사 장비를 사서 함께 납품) — 매출과 매입을 따로 적는다. 실적 · 매출 계산에서는 엑셀처럼 제품에 넣어 센다
  // 한 계약에 여러 개면 「제품 / 서비스 / 하드웨어 / 유지보수」 — 필터는 들어 있기만 하면 걸린다
  var KINDS = ['제품', '서비스', '하드웨어', '유지보수', '미분류'], PARTS = KINDS.slice(0, 4)
  var PARTAMT = { '제품': '제품 금액(원)', '서비스': '서비스 금액(원)', '하드웨어': '하드웨어 금액(원)', '유지보수': '포함 유지보수(원)' }
  var PARTBUY = { '제품': '제품 매입(원)', '서비스': '서비스 매입(원)', '하드웨어': '하드웨어 매입(원)', '유지보수': '유지보수 매입(원)' }
  var PARTCOL = PARTS.map(function (k) { return PARTAMT[k] }).concat(PARTS.map(function (k) { return PARTBUY[k] }), ['TCO 기간(년)', 'TCO 무상(년)'])
  function kindsOf(r) { var a = prodSplit(r['구분']).filter(function (k) { return PARTS.indexOf(k) >= 0 }); return a.length ? a : ['미분류'] }
  function hasKind(r, k) { return kindsOf(r).indexOf(k) >= 0 }
  // 계약에 포함된 유지보수(TCO) 기간 — 검수일(구축 완료일)부터 총 T년 = 무상 F년 + 유상 (T-F)년. 무상 종료일을 손으로 정했으면(fe) 유상은 그 다음 날부터. 없으면 null
  function tcoPlan(k, insp, fe) {
    var T = Number(k['TCO 기간(년)']) || 0, F = Math.min(Number(k['TCO 무상(년)']) || 0, T)
    if (!hasKind(k, '유지보수') || !T || !/^\d{4}-\d{2}-\d{2}$/.test(insp || '')) return null
    var end = yearsAfter(insp, T, -1), free = F ? { s: insp, e: /^\d{4}-\d{2}-\d{2}$/.test(fe || '') && fe >= insp ? fe : yearsAfter(insp, F, -1) } : null
    var ps = free ? new Date(Date.parse(free.e) + 864e5).toISOString().slice(0, 10) : insp, amt = Number(k['포함 유지보수(원)']) || 0
    return { free: free, paid: T > F && ps <= end ? { s: ps, e: end, years: T - F, yearly: amt ? Math.round(amt / (T - F)) : '' } : null }
  }
  function tcoText(p) { return p ? [p.free && '무상 ' + p.free.s + ' ~ ' + p.free.e, p.paid && '유상 ' + p.paid.s + ' ~ ' + p.paid.e + (p.paid.yearly ? ' (연 ' + p.paid.yearly.toLocaleString() + '원)' : '')].filter(Boolean).join(' → ') : '' }
  // 유지보수 탭에서 고칠 줄 · 더할 줄 — 무상 줄(계약명 — 무상)은 검수일부터로, 유상 줄(계약명 — TCO 유지보수)은 있으면 고치고 없으면 더한다
  function tcoRows(k, row, ms, oldInsp) {
    var g = k['검수일'], p = tcoPlan(k, g, k['무상 종료일']); if (!p) return { ups: [], adds: [] }
    var nm = k['계약명'] || '', mine = (ms || []).filter(function (x) { return x['고객명'] === k['고객명'] }), named = function (s) { return mine.filter(function (x) { return String(x['유지보수 계약명'] || '').trim() === nm + s })[0] }
    // 유지보수 탭에 이 계약의 유상 줄이 이미 있으면(같은 계약일 · 연 금액, 이름만 다름 — 예전에 등록한 줄) 그대로 둔다: 또 만들지도, 날짜를 바꾸지도 않는다
    var kd = String(k['계약일'] || '').slice(0, 10), own = p.paid && p.paid.yearly && kd && !named(' — TCO 유지보수') && mine.filter(function (x) {
      return !/^(무상|납품 중)$/.test(x['상태']) && String(x['계약일'] || '').slice(0, 10) === kd && Math.abs((Number(x['금액(원/년)']) || 0) - p.paid.yearly) <= p.paid.yearly * 0.01 })[0]
    if (own || (p.paid && p.paid.e < today())) return { ups: [], adds: [], plan: p } // (이미 끝난 TCO — 예전 계약을 항목으로 나눠 적은 것, 지난 유지보수 줄을 새로 만들지 않는다)
    var pr = named(' — TCO 유지보수'), fr = named(' — 무상') || mine.filter(function (x) { return x['상태'] === '무상' && oldInsp && String(x['시작일'] || '').slice(0, 10) === oldInsp })[0] || freeRowFor(ms, k)
    var ups = [], adds = [], note = '계약 ' + row + '행에 포함된 유지보수(TCO)' + (k['포함 유지보수(원)'] ? ' ' + Number(k['포함 유지보수(원)']).toLocaleString() + '원' : '') + ' — 돈은 계약금액에 들어 있음'
    if (p.free) {
      if (fr) ups.push({ row: fr._row, set: { '상태': '무상', '시작일': p.free.s, '종료일': p.free.e, '검수일': g } })
      else adds.push(Object.assign(newMaint(k, row), { '시작일': p.free.s, '종료일': p.free.e, '상태': '무상' }))
    } else if (fr && !pr) pr = fr
    if (p.paid) {
      var set = { '유지보수 계약명': nm + ' — TCO 유지보수', '연도': p.paid.s.slice(0, 4), '금액(원/년)': p.paid.yearly, '시작일': p.paid.s, '종료일': p.paid.e, '검수일': g, '상태': '계약 중' }
      if (pr) ups.push({ row: pr._row, set: set })
      else adds.push(Object.assign({ '고객명': k['고객명'], '제품': k['제품'] || '', '계약사': k['계약사'] || '', '계약일': k['계약일'] || '', '메모': note }, set))
    }
    return { ups: ups, adds: adds, plan: p }
  }
  function tcoSave(k, row, oldInsp) {
    return readTab('유지보수').then(function (t) {
      var w = tcoRows(k, row, t.rows, oldInsp), has = function (o) { var s = {}; Object.keys(o).forEach(function (h) { if (t.head.indexOf(h) >= 0) s[h] = o[h] }); return s }
      if (!w.plan) return ''
      var p = w.ups.length ? store.update('유지보수', t.head, w.ups.map(function (u) { var s = has(u.set); return { row: u.row, set: s, log: '구축 완료(계약 ' + row + '행 TCO): ' + s['상태'] + ' ' + s['시작일'] + '~' + s['종료일'] } })) : Promise.resolve()
      w.adds.forEach(function (o) { p = p.then(function () {
        return append('유지보수', t.head.map(function (h) { var v = h in o ? o[h] : h === '등록일' ? today() : ''; return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v })) }).then(function () {
        append('변경기록', [nowKst(), auth.me.name + '(화면)', '유지보수', '', '추가(계약 ' + row + '행 TCO): ' + k['고객명'] + ' ' + o['상태'] + ' ' + o['시작일'] + '~' + o['종료일']]).catch(function () {}) }) })
      return p.then(function () { return tcoText(w.plan) })
    })
  }
  // 계약 항목 — ＋ 제품 · ＋ 서비스 · ＋ 하드웨어 · ＋ 유지보수. 매출 · 매입은 항목마다, 계약금액 · 매입금액은 합계로 저절로. ids: 칸 이름 → 입력 칸 id, v: 지금 값
  function partsBox(ids, v) {
    var on = kindsOf(v), num = function (h, ph, w) { return '<input id="' + ids[h] + '" type="number" inputmode="numeric" min="0" step="1" value="' + esc(v[h] == null ? '' : v[h]) + '" placeholder="' + ph + '" aria-label="' + esc(h) + '"' + (w ? ' class="yr"' : '') + '>' }
    return '<div class="fld full kparts"><label>계약 항목 <small class="req">*필수</small> <small>(＋ 로 필요한 것만 — 금액은 VAT 별도)</small></label><input type="hidden" id="' + ids['구분'] + '" value="' + esc(on[0] === '미분류' ? '' : on.join(' / ')) + '">' +
      PARTS.map(function (k) { return '<div class="kpart" data-k="' + k + '"' + (on.indexOf(k) < 0 ? ' hidden' : '') + '><b>' + (k === '유지보수' ? '유지보수(TCO)' : k) + '</b><span class="kin">' + '매출 ' + num(PARTAMT[k], k + ' 금액') + '원</span><span class="kin">매입 ' + num(PARTBUY[k], '없으면 비움') + '원</span>' +
        (k === '유지보수' ? '<span class="kin">총 ' + num('TCO 기간(년)', '5', 1) + '년</span><span class="kin">그중 무상 ' + num('TCO 무상(년)', '1', 1) + '년</span>' : '') + '<button type="button" class="kdel" title="' + k + ' 빼기">✕</button>' + (k === '유지보수' ? '<small class="kinfo muted"></small>' : '') + '</div>' }).join('') +
      '<p class="ksum muted"></p><div class="kadd">' + PARTS.map(function (k) { return '<button type="button" data-add="' + k + '"' + (on.indexOf(k) >= 0 ? ' hidden' : '') + '>＋ ' + k + '</button>' }).join('') + '</div></div>'
  }
  function partsWire(d, ids, tot, changed, btot) {
    var box = d.querySelector('.kparts'); if (!box) return
    var E = function (h) { return $('#' + ids[h], d) }, on = function (k) { return !box.querySelector('.kpart[data-k="' + k + '"]').hidden }
    var sync = function (user) {
      E('구분').value = PARTS.filter(on).join(' / ')
      var any = PARTS.some(function (k) { return on(k) && E(PARTAMT[k]).value !== '' })
      if (tot) { tot.readOnly = true; if (user && (any || !PARTS.some(on))) tot.value = any ? PARTS.reduce(function (s, k) { return s + (on(k) ? +E(PARTAMT[k]).value || 0 : 0) }, 0) : '' }
      // 매입 — 항목마다 적었으면 합계로(잠금), 하나도 안 적었으면 「매입금액」 칸에 직접(예전 계약 — 나눌 근거가 없는 것)
      var bs = PARTS.filter(function (k) { return on(k) && E(PARTBUY[k]).value !== '' }), had = btot && btot.readOnly
      if (btot) { btot.readOnly = !!bs.length; if (user && bs.length) btot.value = bs.reduce(function (s, k) { return s + (+E(PARTBUY[k]).value || 0) }, 0); else if (user && had) btot.value = '' }
      if (tot && btot) { var S = +tot.value || 0, B = +btot.value || 0; box.querySelector('.ksum').textContent = S || B ? '합계 — 매출 ' + S.toLocaleString() + '원 · 매입 ' + B.toLocaleString() + '원 · 순매출 ' + (S - B).toLocaleString() + '원' : '' }
      if (on('유지보수')) { var T = +E('TCO 기간(년)').value || 0, F = Math.min(+E('TCO 무상(년)').value || 0, T), a = +E('포함 유지보수(원)').value || 0
        box.querySelector('.kinfo').textContent = !T ? '총 기간을 넣어 주세요 — 5년 TCO 면 5(무상 포함).' : '총 ' + T + '년 = 무상 ' + F + '년 + 유상 ' + (T - F) + '년' + (a && T > F ? ' · 유상 연 ' + Math.round(a / (T - F)).toLocaleString() + '원' : '') + ' — 「구축 완료」로 넘기면 그날부터 시작돼요.' }
      if (user) { if (tot) tot.dispatchEvent(new Event('input')); if (changed) changed() }
    }
    box.addEventListener('input', function (e) { if (e.target.type === 'number') sync(true) })
    box.addEventListener('click', function (e) {
      var a = e.target.closest('[data-add]'), x = e.target.closest('.kdel'), k = a ? a.getAttribute('data-add') : x ? x.parentNode.getAttribute('data-k') : ''; if (!k) return
      box.querySelector('.kpart[data-k="' + k + '"]').hidden = !a; box.querySelector('[data-add="' + k + '"]').hidden = !!a
      if (x) { E(PARTAMT[k]).value = ''; E(PARTBUY[k]).value = ''; if (k === '유지보수') { E('TCO 기간(년)').value = ''; E('TCO 무상(년)').value = '' } }
      else { if (k === '유지보수') E('TCO 무상(년)').value = on('제품') ? 1 : 0; E(PARTAMT[k]).focus() }
      sync(true)
    })
    if (btot) btot.addEventListener('input', function () { sync(false) })
    sync(false)
  }
  function prodGroups(r, tab) {
    var p = String(r['제품'] || '').trim(), name = String(r[tab === '유지보수' ? '유지보수 계약명' : '계약명'] || '')
    var hit = function (t) { return PGROUPS.filter(function (g) { return prodSplit(t).some(function (x) { return g[1].test(x) }) }).map(function (g) { return g[0] }) }
    var gs = /[^\d\s]/.test(p) ? hit(p) : []
    if (!gs.length) gs = hit(name)
    return gs.length ? gs : ['제품 미분류']
  }
  // 기간 — 계약: 계약일 · 유지보수: 시작일 ~ 종료일이 고른 기간과 겹치면
  function inPeriod(r, tab, from, to) {
    if (!from && !to) return true
    var d = function (x) { x = String(x || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '' }
    if (tab === '계약') { var k = d(r['계약일']) || d(r['계약 시작일']); return !!k && (!from || k >= from) && (!to || k <= to) }
    var s0 = d(r['시작일']), e0 = d(r['종료일']); if (!s0 && !e0) return false
    return (!to || !s0 || s0 <= to) && (!from || !e0 || e0 >= from)
  }
  // 제품 고르기 — 시트 「목록」 탭 「제품」 칸(「분류 > 제품」), 여러 개는 「 / 」로 이어 한 칸에 저장(예전 값 꼴 그대로)
  function prodCatalog(list) {
    var gs = [], by = {}
    ;(list || []).forEach(function (x) { x = String(x).trim(); if (!x) return; var m = /^(.*?)\s*>\s*(.+)$/.exec(x), g = m ? m[1] : '기타', n = m ? m[2] : x
      if (!by[g]) { by[g] = []; gs.push({ g: g, items: by[g] }) } if (by[g].indexOf(n) < 0) by[g].push(n) })
    return gs
  }
  function prodSplit(v) { return String(v || '').split(/\s*\/\s*/).map(function (x) { return x.trim() }).filter(Boolean) }
  function prodPicker(id, v, list) {
    var cat = prodCatalog(list)
    return '<div class="ppick"><input type="hidden" id="' + id + '" value="' + esc(prodSplit(v).join(' / ')) + '"><span class="pchips"></span>' +
      '<select class="padd"><option value="">+ 제품 고르기</option>' + cat.map(function (c) { return '<optgroup label="' + esc(c.g) + '">' + c.items.map(function (n) { return '<option>' + esc(n) + '</option>' }).join('') + '</optgroup>' }).join('') +
      '<option value="__etc">직접 입력…</option></select>' + (cat.length ? '' : '<small class="muted"> 시트 「목록」 탭 「제품」 칸이 비어 있어요 — 앱 → 설정 → 고르기 목록에서 넣어 주세요</small>') + '</div>'
  }
  function prodWire(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.ppick'), function (p) {
      var inp = p.querySelector('input'), chips = p.querySelector('.pchips'), sel = p.querySelector('.padd')
      var draw = function () { chips.innerHTML = prodSplit(inp.value).map(function (x, i) { return '<span class="pchip">' + esc(x) + ' <button type="button" data-i="' + i + '" title="빼기">✕</button></span>' }).join('') }
      var add = function (x) { x = String(x || '').trim(); if (!x) return; var a = prodSplit(inp.value); if (a.indexOf(x) < 0) a.push(x); inp.value = a.join(' / '); draw() }
      sel.onchange = function () { var x = sel.value; sel.value = ''; if (x === '__etc') x = prompt('제품 이름을 적어 주세요(자주 쓰면 설정 → 고르기 목록 「제품」에 넣어 두세요)') || ''; add(x) }
      chips.onclick = function (e) { var b = e.target.closest('button[data-i]'); if (!b) return; var a = prodSplit(inp.value); a.splice(+b.getAttribute('data-i'), 1); inp.value = a.join(' / '); draw() }
      draw()
    })
  }
  function openForm(tab, head, r, preset, done, host, extra) {
    extra = extra || {}
    loadLists().then(function (L) {
      var fields = FORM[tab].filter(function (h) { return head.indexOf(h) >= 0 })
      var pid = {}; fields.forEach(function (h, i) { pid[h] = 'f' + i })
      var parts = tab === '계약' && fields.indexOf('구분') >= 0 && PARTCOL.every(function (h) { return fields.indexOf(h) >= 0 })
      var opts = function (h) {
        if (h === '고객명') return L['고객']
        if (STAFF_TABS[tab] === h) return staff(L, tab)
        if (tab === '유지보수' && h === '상태') return MORDER.filter(function (x) { return x !== '납품 중' })  // 목록 필터와 같은 이름 · 순서(만료 임박 포함)
        var p = (PICK_BY[tab] || {})[h] || PICK[h]
        return Array.isArray(p) ? p : (p ? L[p] || [] : null)
      }
      var d = host || document.createElement('div'); d.className = 'sheet form'
      d.innerHTML = '<div class="card"><div class="fh"><h3>' + esc(extra.title || (r ? tab + ' 고치기' : (ADDLABEL[tab] || tab + ' 입력'))) + '</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div>' + '<div class="fields">' +
        fields.map(function (h, i) {
          var v = preset && preset[h] != null ? preset[h] : r ? r[h] : (tab === '영업기회' && h === '사업연도' ? String(+today().slice(0, 4) + (+today().slice(5, 7) >= 11 ? 1 : 0)) : tab === '일정' && h === '상태' ? '예정' : tab === '지원이력' && h === '상태' ? '접수' : tab === '지원이력' && h === '담당 부서' ? 'CS' : tab === '입찰공고' && h === '상태' ? '검토 중' : tab === '영업기회' && h === '단계' ? (L['단계'][0] || '') : tab === '영업기회' && h === '확률(%)' ? (L._prob[L['단계'][0]] || '') : h === '최초 컨택일' ? today() : (/^(담당 영업|담당)$/.test(h) ? auth.me.name : (DATES.test(h) && /^(날짜|등록일)$/.test(h) ? today() : (tab === '유지보수' && h === '연도' ? today().slice(0, 4) : ''))))
          if (tab === '유지보수' && h === '상태' && r && r._s && !(preset && preset[h] != null)) v = r._s  // 화면에 보이는 상태(만료 임박 · 기간 만료) 그대로
          var o = opts(h), id = 'f' + i
          if (parts && PARTCOL.indexOf(h) >= 0) return ''
          if (parts && h === '구분') {  // (항목 금액이 비어 있는 예전 계약 — 한 가지뿐이면 계약금액이 그 항목 금액)
            var pv = { '구분': v }, src = Object.assign({}, r || {}, preset || {}); PARTCOL.forEach(function (c) { pv[c] = src[c] == null ? '' : src[c] })
            if (kindsOf(pv).length === 1 && kindsOf(pv)[0] !== '미분류' && pv[PARTAMT[kindsOf(pv)[0]]] === '') pv[PARTAMT[kindsOf(pv)[0]]] = src['계약금액(원)'] == null ? '' : src['계약금액(원)']
            if (kindsOf(pv).length === 1 && kindsOf(pv)[0] !== '미분류' && pv[PARTBUY[kindsOf(pv)[0]]] === '' && Number(src['매입금액(원)'])) pv[PARTBUY[kindsOf(pv)[0]]] = src['매입금액(원)']
            return partsBox(pid, pv)
          }
          if (h === '제품' && /^(계약|유지보수|영업기회)$/.test(tab)) return '<div class="fld full"><label>제품 <small class="muted">(여러 개 고를 수 있어요)</small></label>' + prodPicker(id, v, L['제품']) + '</div>'
          var type = DATES.test(h) ? 'date' : (/^(시작|끝)$/.test(h) ? 'time' : (/\((원|원\/년|%)\)$/.test(h) ? 'number' : 'text'))
          // 정해진 목록(상태 · 단계 · 유형 · 업종 …)은 고르기 상자 — 지금 값과 상관없이 모든 선택지가 보인다. 고객명 · 담당은 새 이름도 칠 수 있게 그대로.
          var sel = o && h !== '고객명' && h !== '담당'
          var input = sel ? '<select id="' + id + '"><option value=""></option>' + (String(v) !== '' && o.indexOf(String(v)) < 0 ? [String(v)] : []).concat(o).map(function (x) { return '<option value="' + esc(x) + '"' + (String(x) === String(v) ? ' selected' : '') + '>' + esc(tab === '유지보수' && h === '상태' ? mopt(x) : x) + '</option>' }).join('') + '</select>'
            : WIDE.test(h) ? '<textarea id="' + id + '" rows="' + (/^(진행 상황|요청 내용|조치|메모)$/.test(h) ? 3 : 2) + '">' + esc(v) + '</textarea>'
            : '<input id="' + id + '" type="' + type + '"' + (o ? ' list="l' + i + '"' : '') + (type === 'number' ? ' inputmode="numeric" step="1"' : '') + (type === 'date' ? ' min="1900-01-01" max="2099-12-31"' : '') + ' value="' + esc(v) + '" autocomplete="off">' +
              (o ? '<datalist id="l' + i + '">' + o.slice(0, 400).map(function (x) { return '<option value="' + esc(x) + '">' }).join('') + '</datalist>' : '')
          return '<div class="fld' + (WIDE.test(h) ? ' full' : '') + '"><label for="' + id + '">' + esc(tab === '영업기회' && h === '단계' ? '등급(단계)' : tab === '영업기회' && h === '금액(원)' ? '매출(원)' : tab === '영업기회' && h === '예상 계약월' ? '계약 시기(예정)' : (FLABEL[tab] || {})[h] || h) + (tab === '영업기회' && h === '단계' ? ' <small>(D 30% · C 50% · B 80% · A 계약 확실)</small>' : '') + ((REQ[tab] || []).indexOf(h) >= 0 ? ' <small class="req">*필수</small>' : '') + (tab === '계약' && h === '무상 종료일' ? ' <small>(검수일 → 계약 종료일 → 계약일 순으로 1년 저절로 — 직접 고쳐도 돼요)</small>' : h === '검수일' ? ' <small>(선택 — 있으면 무상 기간은 이 날부터 1년)</small>' : '') + (h === '고객명' && tab !== '고객' ? ' <small>(고객 탭 이름에서 고르기)</small>' : '') + '</label>' + input + '</div>'
        }).join('') + '</div>' +
        (extra.note ? '<p class="hint">' + esc(extra.note) + '</p>' : '') +
        '<div class="row">' + (extra.back ? '<button id="fBack" class="left">' + (extra.backLabel || '← 영업기회로 돌아가기') + '</button>' : '') + (tab === '유지보수' && !extra.merge ? '<button id="toMerge" class="left" title="기존 유지보수 계약에 금액 · 기간을 더함(따로 계약이면 그냥 저장)">합산 →</button>' : '') + (tab === '영업기회' ? '<button id="toK" class="left">계약으로 전환 →</button>' : '') +
        (r && !extra.opp ? '<button id="fDel" class="left danger">삭제</button>' : '') +
        '<button id="fCancel">취소</button><button class="primary" id="fSave">' + (extra.saveLabel || (r ? '고친 내용 저장' : '저장')) + '</button></div></div>'
      if (!host) document.body.appendChild(d)
      prodWire(d)
      d.querySelector('.card').scrollTop = 0
      var collect = function () {
        var got = {}
        fields.forEach(function (h, i) {
          var x = String($('#f' + i, d).value).trim()
          if (x !== '' && /\((원|원\/년|%|년)\)$/.test(h)) x = Number(x.replace(/[,원\s]/g, ''))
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
          api('/values/' + rng('계약', 'A1:AZ1')).then(function (j) {
            var kh = ((j.values || [])[0] || []).map(function (x) { return String(x).trim() })
            var kp = { '고객명': cur['고객명'], '계약명': cur['건명'], '제품': cur['제품'], '구분': '제품', '계약금액(원)': cur['금액(원)'], '매입금액(원)': cur['매입(원)'], '계약일': today(),
              '메모': ['영업기회에서 전환', cur['인식 시기'] && '인식 시기 ' + cur['인식 시기'], cur['비고']].filter(Boolean).join(' · ') }
            openForm('계약', kh, null, kp, done, d, {
              title: '구축 계약 등록 — 영업기회에서 전환', note: '저장하면 구축 계약 탭에 새 줄이 생기고, 이 영업기회는 「계약」 단계로 바뀝니다.', saveLabel: '계약 등록',
              back: function () { openForm('영업기회', head, r, cur, done, d) },
              opp: { head: head, r: r, cur: cur }
            })
          }, function (e) { if (e.message !== 'auth') toast('계약 탭을 읽지 못했어요 — ' + e.message) })
        }
      }
      if (tab === '계약') {  // 무상 종료일 — 계약 종료일이 있으면 그 다음 날부터 1년, 없으면 계약일부터 1년. 비어 있거나 저절로 넣은 값일 때만 바꾼다(손으로 고친 값은 그대로)
        var ci = fields.indexOf('계약일'), ei = fields.indexOf('계약 종료일'), fi = fields.indexOf('무상 종료일'), gi = fields.indexOf('검수일'), auto = ''
        var freeY = function () { if (!parts) return 1; var ks = prodSplit($('#' + pid['구분'], d).value); return ks.indexOf('유지보수') >= 0 ? +$('#' + pid['TCO 무상(년)'], d).value || 0 : ks.length && ks.indexOf('제품') < 0 ? 0 : 1 }  // (서비스만이면 무상 없음 · 유지보수 포함이면 적은 무상 햇수)
        var calc = function () { var y = freeY(); if (!y) return ''  // 검수일(그날부터 1년) → 계약 종료일(다음 날부터 1년) → 계약일(그날부터 1년)
          var g = gi >= 0 ? $('#f' + gi, d).value : '', e = ei >= 0 ? $('#f' + ei, d).value : '', c0 = ci >= 0 ? $('#f' + ci, d).value : ''
          return g ? yearsAfter(g, y, -1) : e ? yearsAfter(e, y, 0) : c0 ? yearsAfter(c0, y, -1) : ''
        }
        if (fi >= 0) {
          var fx = $('#f' + fi, d)
          var upd = function () { if (fx.value === '' || fx.value === auto) { auto = calc(); fx.value = auto } }
          ;[ci, ei].forEach(function (k) { if (k >= 0) $('#f' + k, d).addEventListener('change', upd) })
          if (gi >= 0) $('#f' + gi, d).addEventListener('change', function () { if (this.value) { auto = calc(); fx.value = auto } else upd() })  // 검수일을 넣으면 그 기준이 먼저
          if (!r) upd()
          var last = calc()
          if (parts) partsWire(d, pid, $('#' + pid['계약금액(원)'], d), function () {  // 항목 · 무상 햇수를 바꾸면 무상 종료일도(손으로 고친 날은 그대로)
            var now = calc(); if (fx.value === last || fx.value === auto) { auto = now; fx.value = now } last = now }, $('#' + pid['매입금액(원)'], d))
          ;[ci, ei, gi].forEach(function (k) { if (k >= 0) $('#f' + k, d).addEventListener('change', function () { last = calc() }) })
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
      // 합산 — 이 고객의 기존 유지보수 계약 중 하나를 골라, 그 줄에 금액 · 기간을 더해 고친다(별도 계약이면 그냥 저장)
      if ($('#toMerge', d)) $('#toMerge', d).onclick = function () {
        var cur = collect(); if (!cur['고객명']) { toast('고객명을 넣어 주세요'); return }
        readTab('유지보수').then(function (t) {
          var mine = mergeTargets(markM(t.rows), cur['고객명'], r && r._row)
          if (!mine.length) { toast(cur['고객명'] + '의 기존 유지보수 계약이 없어요 — 별도로 저장하세요'); return }
          var p = document.createElement('div'); p.className = 'sheet'
          p.innerHTML = '<div class="card"><div class="fh"><h3>어느 계약에 합산할까요?</h3><button class="icon xbtn" title="닫기 (Esc)">✕</button></div><p class="hint">' + esc(cur['고객명']) + '의 유지보수 계약이에요. 누르면 그 계약을 고치는 창으로 바뀌어요.</p><div class="mlist">' +
            mine.map(function (x, k) { return '<button class="mpick" data-k="' + k + '"><b>' + esc(x['유지보수 계약명'] || x['제품'] || '(이름 없음)') + '</b> <span class="badge">' + esc(mlabel(x._s || x['상태'])) + '</span><br><small>' + esc(String(x['시작일'] || '').slice(0, 10)) + ' ~ ' + esc(String(x['종료일'] || '').slice(0, 10)) + ' · ' + money(Number(x['금액(원/년)']) || 0) + '</small></button>' }).join('') + '</div></div>'
          document.body.appendChild(p)
          p.onclick = function (e) {
            var b = e.target.closest('.mpick'); if (!b) { if (e.target === p) p.remove(); return }
            var x = mine[+b.getAttribute('data-k')]; p.remove()
            openForm('유지보수', head, x, mergePreset(x, cur, today()), done, d, {
              title: '합산 — ' + (x['유지보수 계약명'] || '기존 계약') + '에 더하기', saveLabel: '합산 저장', merge: { src: r },
              note: '금액은 기존 + 새 금액, 종료일은 더 늦은 날, 상태는 계약 중으로 채워 두었어요. 맞게 고친 뒤 저장하세요.' + (r ? ' 저장하면 원래 줄은 「기타」로 바꾸고 메모에 합산했다고 남겨요.' : ''),
              backLabel: '← 돌아가기', back: function () { openForm('유지보수', head, r, cur, done, d) }
            })
          }
        }, function (e) { if (e.message !== 'auth') toast('유지보수 탭을 읽지 못했어요 — ' + e.message) })
      }
      if (tab === '계약') {  // 유지보수 요율(예상)을 넣으면 유지보수 금액 = 계약금액 × 요율(비어 있거나 저절로 넣은 값일 때만)
        var ka = fields.indexOf('계약금액(원)'), kr = fields.indexOf('유지보수 요율(%)'), km = fields.indexOf('유지보수 금액(원/년)'), kauto = { v: '' }
        var kcalc = function () { if (ka < 0 || kr < 0 || km < 0) return; var M = $('#f' + km, d); if (M.value !== '' && M.value !== kauto.v) return; var a = +(parts && $('#' + pid['제품 금액(원)'], d).value || $('#f' + ka, d).value) || 0, rt = +$('#f' + kr, d).value || 0; kauto.v = a && rt ? String(Math.round(a * rt / 100)) : ''; M.value = kauto.v }
        ;[ka, kr].forEach(function (k) { if (k >= 0) $('#f' + k, d).addEventListener('input', kcalc) })
      }
      if (tab === '영업기회') {  // 단계를 바꾸면 확률도 단계표 값으로
        var si = fields.indexOf('단계'), pi = fields.indexOf('확률(%)')
        if (si >= 0 && pi >= 0) $('#f' + si, d).onchange = function () { var p = L._prob[this.value]; if (p !== undefined && p !== '') $('#f' + pi, d).value = p }
      }
      $('#fCancel', d).onclick = function () { d.remove() }
      if ($('#fDel', d)) $('#fDel', d).onclick = function () { askDelete(tab, head, r, function () { d.remove(); if (done) done(); else showTab(tab) }) }
      d.onclick = function (e) { if (e.target === d) d.remove() }
      $('#fSave', d).onclick = function () {
        var got = collect()
        // 영업기회를 계약(수주) 단계로 바꿔 저장하면 — 바로 저장하지 않고 「계약 등록」 창으로(거기서 등록해야 고객이 된다)
        if (tab === '영업기회' && !extra.opp && (L._won || []).indexOf(got['단계']) >= 0 && (!r || r['단계'] !== got['단계'])) { toast('계약 등록 창으로 넘어가요 — 여기서 등록하면 고객이 돼요'); $('#toK', d).click(); return }
        // 만료 임박은 종료일로 정해지는 표시 — 시트에는 원래 상태(계약 중 · 무상)로 둔다
        if (tab === '유지보수' && got['상태'] === '만료 임박') got['상태'] = r && /^(계약 중|무상)$/.test(r['상태']) ? r['상태'] : '계약 중'
        if (tab === '영업기회' && head.indexOf('등급') >= 0) got['등급'] = got['단계']
        if (tab === '지원이력' && got['상태'] === '완료' && !got['완료일']) got['완료일'] = today()
        if (tab === '지원이력' && got['회신 내용'] && !got['회신일']) got['회신일'] = today()
        var need = tab === '고객' ? '고객명' : (tab === '일정' ? '날짜' : tab === '입찰공고' ? '공고명' : '고객명')
        if (!got[need]) { toast(need + '을(를) 넣어 주세요'); return }
        var miss = !r ? (REQ[tab] || []).filter(function (h) { return fields.indexOf(h) >= 0 && !got[h] })[0] : null
        if (miss) { toast(((FLABEL[tab] || {})[miss] || miss) + '을(를) 넣어 주세요(필수)'); $('#f' + fields.indexOf(miss), d).focus(); return }
        if (parts) {
          if (!got['구분']) { toast('계약 항목을 넣어 주세요 — ＋ 제품 · ＋ 서비스 · ＋ 하드웨어 · ＋ 유지보수'); return }
          if (hasKind(got, '유지보수') && !(got['TCO 기간(년)'] >= 1 && got['TCO 기간(년)'] <= 20 && got['TCO 기간(년)'] % 1 === 0 && got['TCO 무상(년)'] % 1 === 0 && got['TCO 무상(년)'] >= 0 && got['TCO 무상(년)'] <= got['TCO 기간(년)'])) { toast('유지보수 총 기간(1~20년)과 무상 햇수를 맞게 넣어 주세요 — 무상은 총 기간 안에서'); $('#' + pid['TCO 기간(년)'], d).focus(); return }
        }
        // 유지보수 「연도」는 입력 창에서 뺐다 — 새 줄은 계약 시작일의 해로
        if (tab === '유지보수' && !r && head.indexOf('연도') >= 0) got['연도'] = String(got['시작일'] || got['계약일'] || today()).slice(0, 4)
        if (tab === '일정' && !got['내용'] && !got['고객명']) { toast('고객명이나 내용을 넣어 주세요'); return }
        var newCust = got['고객명'] && tab !== '고객' && L['고객'].indexOf(got['고객명']) < 0
        if (newCust && tab === '지원이력') { if (!confirm('「' + got['고객명'] + '」은 고객 탭에 없는 업체예요.\n고객 탭에도 새 고객으로 등록하고 저장할까요?')) return }
        else if (newCust && (tab === '영업기회' || extra.opp)) { if (!confirm('「' + got['고객명'] + '」은 고객 탭에 없는 업체예요.\n고객 탭에도 새 고객(영업 중)으로 등록하고 저장할까요?')) return }
        else if (newCust && tab === '일정') { if (!confirm('「' + got['고객명'] + '」은 고객 탭에 없는 업체예요.\n고객으로 등록하지 않고 일정만 저장할까요?\n(고객 활동 내역에는 남지 않아요)')) return }
        else if (newCust && !confirm('「' + got['고객명'] + '」은 고객 탭에 없는 이름이에요. 그대로 저장할까요?')) return
        if (tab === '고객' && !r && L['고객'].indexOf(got['고객명']) >= 0) { toast('이미 있는 고객이에요 — 목록에서 눌러 고쳐 주세요'); return }
        // 계산서 날짜를 손으로 바꾸면 「발행일 기준」을 비운다 — 그 뒤엔 공휴일이 바뀌어도 자동으로 옮기지 않는다(요청 · 수동 날짜)
        if (tab === '수금' && r && head.indexOf('발행일 기준') >= 0 && got['청구 예정일'] && String(got['청구 예정일']) !== String(r['청구 예정일'] || '')) got['발행일 기준'] = ''
        // 순매출 = 계약금액 − 매입 — 금액이나 매입을 바꿨을 때(새 계약 포함)
        if (tab === '계약' && head.indexOf('순매출(원)') >= 0 && got['계약금액(원)'] !== '' && (!r || ['계약금액(원)', '매입금액(원)'].some(function (h) { return String(r[h] == null ? '' : r[h]) !== String(got[h]) }))) got['순매출(원)'] = (Number(got['계약금액(원)']) || 0) - (Number(got['매입금액(원)']) || 0)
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
        // 구축 계산서 — 검수일을 새로 넣었는데 계산서가 다 끝나지 않았으면(석 달 안 검수) 무상으로 넘기지 않고 「계산서 대기」
        var hold = false, newInsp = tab === '계약' && got['검수일'] && !(r && r['검수일'])
        var pre = tab === '계약' && got['검수일'] && Number(got['계약금액(원)']) > 0 ? readFresh(['수금']).then(function (D) { var b = D['수금']; if (b.head.indexOf('구분') < 0) return
          hold = newInsp ? !cbOf(got, b.rows).done && got['검수일'] >= new Date(Date.parse(today()) - 90 * 864e5).toISOString().slice(0, 10) : cbWait(got, b.rows) }) : Promise.resolve()
        var save = pre.then(function () { return r
          ? api('/values/' + rng(tab, 'A' + r._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [row] } }).then(function () { return r._row })
          : append(tab, row).then(function (j) { var m = /![A-Z]+(\d+)/.exec((j.updates || {}).updatedRange || ''); return m ? m[1] : '' }) })
        // 계약명을 바꾸면 그 계약의 구축 계산서 건명도 — 이름으로 잇는다
        if (tab === '계약' && r && cbName(r) !== cbName(got)) save = save.then(function (n) { return readFresh(['수금']).then(function (D) { var xs = cbOf(Object.assign({}, got, { '계약명': r['계약명'] }), D['수금'].rows).xs
          return xs.length ? store.update('수금', D['수금'].head, xs.map(function (x) { return { row: x._row, set: { '건명': cbName(got) }, log: '계약명에 맞춤: 건명 ' + x['건명'] + ' → ' + cbName(got) } })) : '' }).then(function () { return n }, function (e) { toast('계약은 저장했지만 계산서 건명을 바꾸지 못했어요 — ' + e.message); return n }) })
        if (tab === '수금' && got['구분'] === '구축' && billDone(got) && !(r && billDone(r))) save = save.then(function (n) { return cbAfter([got]).then(function (m) { if (m) toast(m); return n }, function () { return n }) })
        // 새 영업 일정 — 고객 탭에 있는 고객이면 「영업활동」에도 한 줄(고객 화면 활동 내역에 보이게). 없는 업체는 일정만(고객으로 만들지 않음)
        if (tab === '일정' && !r) { var act = scheduleActivity(got, L['고객']); if (act) save = save.then(function (n) {
          return readTab('영업활동').then(function (t) {
            return append('영업활동', t.head.map(function (h) { var v = act[h] == null ? '' : act[h]; return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v })).then(function () {
              append('변경기록', [nowKst(), auth.me.name + '(화면)', '영업활동', '', '추가(일정에서): ' + act['고객명'] + ' · ' + act['내용']]).catch(function () {}); return n })
          }).then(null, function () { return n })
        }) }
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
        // 유지보수(TCO) 포함 계약 — 검수일이 있으면 무상 · 유상 줄을 TCO 기간대로(검수일 · 기간 · 금액이 바뀌어도 다시 맞춤)
        var tco = tab === '계약' && got['검수일'] && !!tcoPlan(got, got['검수일'])
        if (tco && (!r || PARTCOL.concat(['구분', '검수일', '무상 종료일', '계약명']).some(function (h) { return String(r[h] == null ? '' : r[h]) !== String(got[h]) }))) save = save.then(function (n) { if (hold) return n
          return tcoSave(got, n, r && r['검수일'] ? String(r['검수일']).slice(0, 10) : '').then(function (m) { if (m) toast('유지보수 기간: ' + m); return n }, function (e) { toast('계약은 저장했지만 유지보수 줄을 맞추지 못했어요 — ' + e.message); return n })
        })
        // 검수일을 넣으면(납품 완료) 그 계약의 「납품 중」 유지보수 줄 → 무상(검수일부터 1년, 무상 종료일이 있으면 그날까지)
        if (tab === '계약' && r && got['검수일'] && !r['검수일']) save = save.then(function (n) {
          if (hold) return readFresh(['유지보수']).then(function (D) { return cbHold(freeRowFor(D['유지보수'].rows, got), D['유지보수'].head, Object.assign({}, got, { _row: n })) }).then(function () { return n }, function () { return n })
          if (tco) return n
          return readTab('유지보수').then(function (t) {
            var hit = deliveredRows(t.rows, got)
            return Promise.all(hit.map(function (x) {
              var upd = { '상태': '무상', '시작일': got['검수일'], '종료일': got['무상 종료일'] || yearAfter(got['검수일'], -1), '메모': (x['메모'] ? x['메모'] + '\n' : '') + '검수 ' + got['검수일'] + ' — 납품 완료, 무상으로' }
              if (t.head.indexOf('검수일') >= 0) upd['검수일'] = got['검수일']
              var row = t.head.map(function (h) { var v = h in upd ? upd[h] : (x[h] == null ? '' : x[h]); return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v })
              return api('/values/' + rng('유지보수', 'A' + x._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [row] } }).then(function () {
                append('변경기록', [nowKst(), auth.me.name + '(화면)', '유지보수', x._row, '고침(검수일에서): 납품 중 → 무상 ' + upd['시작일'] + '~' + upd['종료일']]).catch(function () {})
                toast('검수 완료 — 유지보수 ' + x._row + '행을 무상(' + upd['시작일'] + '~' + upd['종료일'] + ')으로 바꿨어요')
              })
            }))
          }).then(function () { return n }, function () { return n })
        })
        // 계약의 무상 종료일이 바뀌면 그 계약의 「무상」 유지보수 줄 종료일(과 검수일)도 맞춘다 — 이름(계약명 — 무상)이 같은 줄, 없으면 무상 줄이 하나뿐일 때만(다른 계약의 무상 기간은 건드리지 않음)
        if (tab === '계약' && !tco && r && got['무상 종료일'] && (String(r['무상 종료일'] || '') !== String(got['무상 종료일']))) save = save.then(function (n) {
          return readTab('유지보수').then(function (t) {
            var hit = freeSync(t.rows, got)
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
        // 새 계약(영업기회 전환이든 계약 탭에서 바로든) → 무상 줄 하나: 시작 전엔 「납품 중」, 검수일 · 계약 종료일 다음 날부터 「무상」 — 미계약이던 고객도 이렇게 다시 계약 고객이 된다
        if ((extra.opp || (tab === '계약' && !r)) && kindsOf(got).some(function (k) { return k !== '서비스' && k !== '하드웨어' })) save = save.then(function (n) {
          if (tco && !hold) return n
          var mv = newMaint(hold ? Object.assign({}, got, { '검수일': '' }) : got, n); if (hold) { mv['검수일'] = got['검수일']; mv['메모'] = '검수 ' + got['검수일'] + ' — 구축 계산서를 모두 발행하면 무상으로 넘어가요(계약 ' + n + '행)' }
          var s0 = mv['시작일']
          return api('/values/' + rng('유지보수', 'A1:AZ1')).then(function (j) {
            var mh = ((j.values || [])[0] || []).map(function (x) { return String(x).trim() })
            return append('유지보수', mh.map(function (h) { var v = h in mv ? mv[h] : h === '등록일' ? today() : ''; return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v }))
          }).then(function () { append('변경기록', [nowKst(), auth.me.name + '(화면)', '유지보수', '', '추가: ' + got['고객명'] + ' ' + mv['상태'] + ' ' + (s0 || '') + '~' + (mv['종료일'] || '') + ' (새 계약 ' + n + '행)']).catch(function () {}); return n })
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
        // 합산으로 저장 — 원래 줄(무상 등)은 「해지(이전 계약)」로 바꾸고 메모에 남긴다
        if (extra.merge && extra.merge.src) save = save.then(function (n) {
          var src = extra.merge.src, upd = { '상태': '해지(이전 계약)', '메모': (src['메모'] ? src['메모'] + '\n' : '') + '→ ' + n + '행 계약에 합산 (' + today() + ')' }
          var row = head.map(function (h) { var v = h in upd ? upd[h] : (src[h] == null ? '' : src[h]); return DATE_HEAD.test(h) && v !== '' ? toSerial(v) : v })
          return api('/values/' + rng('유지보수', 'A' + src._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [row] } }).then(function () {
            append('변경기록', [nowKst(), auth.me.name + '(화면)', '유지보수', src._row, '고침: 상태=해지(이전 계약) (' + n + '행에 합산)']).catch(function () {}); return n })
        })
        if (newCust && (tab === '영업기회' || tab === '지원이력' || extra.opp)) save = save.then(function (n) {
          var got0 = got; got = extra.opp ? extra.opp.cur : got
          var cv = tab === '지원이력' ? { '고객명': got['고객명'], '고객 담당자': got['요청자'] ? got['요청자'] + '(CS)' : '', '최근 CS': [got['날짜'], got['유형'], String(got['요청 내용'] || '').slice(0, 60)].filter(Boolean).join(' · '), '메모': 'CS 기록에서 등록', '등록일': toSerial(today()) }
            : { '고객명': got['고객명'], '담당 영업': got['담당 영업'] || '', '고객 담당자': got['고객 담당자'] || '', '연락처': got['연락처'] || '', '메모': '영업 중 — 영업기회에서 등록(' + (got['건명'] || '') + ')', '등록일': toSerial(today()) }
          return append('고객', L._custHead.map(function (h) { return h in cv ? cv[h] : '' })).then(function () {
            append('변경기록', [nowKst(), auth.me.name + '(화면)', '고객', '', '추가: 고객명=' + got['고객명'] + ' (' + tab + '에서)']).catch(function () {}); lists = null; got = got0; return n })
        })
        var renamed = tab === '고객' && r && got['고객명'] && got['고객명'] !== r['고객명'] ? [r['고객명'], got['고객명']] : null
        if (renamed && !confirm('고객명을 「' + renamed[0] + '」 → 「' + renamed[1] + '」로 바꿉니다.\n계약 · 유지보수 · 계산서 · 영업기회 등 다른 탭의 이 고객 이름도 함께 바꿀까요?\n(취소를 누르면 고객 탭만 바꿉니다)')) renamed = null
        if (renamed) save = save.then(function (n) { return renameEverywhere('고객명', renamed[0], renamed[1], CTABS.filter(function (x) { return x !== '고객' })).then(function (k) { if (k) toast('다른 탭 ' + k + '곳의 고객명도 바꿨어요'); return n }) })
        save.then(function (n) {
          append('변경기록', [nowKst(), auth.me.name + '(화면)', tab, n, (r ? '고침: ' : '추가: ') + what.slice(0, 400)]).catch(function () {})
          if (tab === '고객') lists = null
          d.remove(); toast(extra.opp ? '구축 계약에 등록하고 영업기회를 「계약」으로 바꿨어요' : menuName(tab) + '에 ' + (r ? '고쳤어요' : '저장했어요'))
          if (done) done(); else showTab(extra.opp ? '영업기회' : tab)
          if (hold) cbDialog(Object.assign({}, got, { _row: Number(n) }), head, function () { if (view === '계약') showTab('계약') })
        }, function (e) { $('#fSave', d).disabled = false; if (e.message !== 'auth') toast('저장하지 못했어요 — ' + e.message) })
      }
    })
  }

  // ---------- 현황 — 하위 탭: 요약(시트 「대시보드」) · 연도별 손익 · 제품/서비스/유지보수 추이 · 고객 · 유지보수 추이 ----------
  var dMode = localStorage.getItem('sa.dMode') || 'sum', dEst = localStorage.getItem('sa.dEst') === '1'
  var DCAT = ['제품', '서비스', '유지보수'], DCOL = { '제품': '#3b6cf6', '서비스': '#f59f2a', '유지보수': '#17a673', '영업이익': '#7a5af8', '비용': '#e5484d' }
  function nz(v) { var n = Number(String(v == null ? '' : v).replace(/,/g, '')); return isFinite(n) ? n : 0 }
  function blank(v) { return v === '' || v == null }
  // 「손익」 탭 → 연도별 {y, 전체:{s,b,n,c,o,p}, 제품:{s,b,n}, …}. est: 그 해에 「추정」(계약+예정) 줄이 있으면 그것을 쓴다
  function statPL(rows, est) {
    var by = {}
    rows.forEach(function (r) {
      var y = Number(r['연도']); if (!y) return
      var b = r['기준'] || '실적'
      ;(by[y] = by[y] || {})[b] = by[y][b] || {}
      by[y][b][r['구분']] = { s: nz(r['매출액(원)']), b: nz(r['매입액(원)']), n: nz(r['순매출액(원)']),
        c: blank(r['비용(원)']) ? null : nz(r['비용(원)']), o: blank(r['영업이익(원)']) ? null : nz(r['영업이익(원)']), p: blank(r['계획 매출(원)']) ? null : nz(r['계획 매출(원)']), po: blank(r['계획 영업이익(원)']) ? null : nz(r['계획 영업이익(원)']) }
    })
    return Object.keys(by).map(Number).sort().map(function (y) {
      var src = est && by[y]['추정'] ? by[y]['추정'] : (by[y]['실적'] || by[y]['추정'])
      var o = { y: y, est: !!(est && by[y]['추정'] && by[y]['실적']), hasEst: !!(by[y]['추정'] && by[y]['실적'] && by[y]['추정']['전체'] && by[y]['실적']['전체'] && by[y]['추정']['전체'].s !== by[y]['실적']['전체'].s) }
      DCAT.forEach(function (k) { o[k] = src[k] || { s: 0, b: 0, n: 0 } })
      o['전체'] = src['전체'] || { s: DCAT.reduce(function (a, k) { return a + o[k].s }, 0), b: DCAT.reduce(function (a, k) { return a + o[k].b }, 0), n: DCAT.reduce(function (a, k) { return a + o[k].n }, 0), c: null, o: null, p: null, part: true }
      return o
    })
  }
  // 「실적」 탭(계약 한 건 한 줄) → 연도별 고객 · 건수 · 유지보수 유지율
  function statCust(rows) {
    var first = {}, by = {}, mMin = {}, mMax = {}
    rows.forEach(function (r) {
      if (r['상태'] !== '계약') return
      var y = Number(r['연도']), c = r['고객명'] || r['엑셀 고객명']; if (!y || !c) return
      var o = by[y] = by[y] || { n: { '제품': 0, '서비스': 0, '유지보수': 0 }, cust: {}, amt: {}, prod: {}, m: {}, mamt: 0 }
      var k = DCAT.indexOf(r['구분']) >= 0 ? r['구분'] : '제품'
      if (k !== '유지보수' && nz(r['매출액(원)'])) { o.n[k]++; o.cust[c] = 1; o.amt[c] = (o.amt[c] || 0) + nz(r['매출액(원)']); if (k === '제품') o.prod[c] = 1; if (!(c in first) || first[c] > y) first[c] = y }
      if (k === '유지보수' && nz(r['인식 매출(원)'])) { o.m[c] = (o.m[c] || 0) + nz(r['인식 매출(원)']); o.mamt += nz(r['인식 매출(원)']); if (!(c in mMin) || mMin[c] > y) mMin[c] = y; if (!(c in mMax) || mMax[c] < y) mMax[c] = y }
      if (k === '유지보수' && nz(r['매출액(원)']) && r['계약일'] && String(r['계약일']).slice(0, 4) === String(y)) o.n['유지보수']++
    })
    return Object.keys(by).map(Number).sort().map(function (y) {
      var o = by[y], prev = by[y - 1], mc = Object.keys(o.m), bk = Object.keys(o.cust)
      var keep = prev ? Object.keys(prev.m).filter(function (c) { return c in o.m }).length : null
      // 추가 구매 = 그 해 산 고객 중 전에도 산 적 있는 곳(재구매) · 그 금액
      var again = bk.filter(function (c) { return first[c] < y }), allAmt = bk.reduce(function (a, c) { return a + o.amt[c] }, 0), againAmt = again.reduce(function (a, c) { return a + o.amt[c] }, 0)
      // 무상 → 유상 전환 = 그 해 처음 제품을 산 고객(유지보수 기록도 그 전엔 없던 곳) 중 그 뒤 유상 유지보수 매출이 생긴 곳
      var coh = Object.keys(o.prod).filter(function (c) { return first[c] === y && !(mMin[c] < y) }), conv = coh.filter(function (c) { return mMax[c] >= y })
      return { y: y, n: o.n, buyers: bk.length, fresh: bk.filter(function (c) { return first[c] === y }).length,
        again: again.length, againAmt: againAmt, againShare: allAmt ? Math.round(againAmt * 1000 / allAmt) / 10 : null,
        coh: coh.length, conv: conv.length, convRate: coh.length ? Math.round(conv.length * 1000 / coh.length) / 10 : null,
        mcust: mc.length, mamt: o.mamt, mavg: mc.length ? Math.round(o.mamt / mc.length) : 0,
        keep: keep, keepRate: prev && Object.keys(prev.m).length ? Math.round(keep * 1000 / Object.keys(prev.m).length) / 10 : null,
        lost: prev ? Object.keys(prev.m).filter(function (c) { return !(c in o.m) }).length : null,
        gain: prev ? mc.filter(function (c) { return !(c in prev.m) }).length : null }
    })
  }
  function eok(v) { if (v == null) return '–'; var a = Math.abs(v); return (v < 0 ? '-' : '') + (a >= 1e8 ? (a / 1e8).toFixed(a >= 1e10 ? 0 : 1) + '억' : a >= 1e4 ? Math.round(a / 1e4).toLocaleString() + '만' : Math.round(a).toLocaleString()) }
  function pct(a, b) { return b ? (Math.round(a * 1000 / b) / 10) + '%' : '–' }
  // 표 안 증감 — 값 바로 옆 괄호(전년 대비). 전년이 0 · 없음이면 비움
  function gp(cur, prev) { if (cur == null || prev == null || !prev) return ''; var g = Math.round((cur - prev) * 1000 / Math.abs(prev)) / 10; return ' <small class="' + (g >= 0 ? 'up' : 'dn') + '">(' + (g >= 0 ? '▲' : '▼') + Math.abs(g) + '%)</small>' }
  function growth(cur, prev) { if (!prev) return ''; var g = Math.round((cur - prev) * 1000 / Math.abs(prev)) / 10; return '<small class="' + (g >= 0 ? 'up' : 'dn') + '">' + (g >= 0 ? '▲' : '▼') + Math.abs(g) + '%</small>' }
  // 막대 그림(SVG) — series: [{name, color, vals:[…]}], stack: 쌓기, line: 꺾은선 하나 {name,color,vals}
  function svgBars(labels, series, stack, line, unit) {
    unit = unit || '원'
    var W = Math.max(640, labels.length * 46), H = 230, L = 44, B = 26, T = 12, cw = (W - L - 8) / labels.length
    var tops = labels.map(function (_, i) { return stack ? series.reduce(function (a, s) { return a + Math.max(0, s.vals[i] || 0) }, 0) : Math.max.apply(null, series.map(function (s) { return s.vals[i] || 0 })) })
    var lows = labels.map(function (_, i) { return Math.min.apply(null, series.map(function (s) { return s.vals[i] || 0 }).concat(line ? [line.vals[i] || 0] : []).concat([0])) })
    var mx = Math.max.apply(null, tops.concat(line ? line.vals.map(function (v) { return v || 0 }) : []).concat([1])), mn = Math.min.apply(null, lows)
    var y = function (v) { return T + (mx - v) * (H - T - B) / (mx - mn) }
    var g = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMinYMin meet">'
    for (var k = 0; k <= 4; k++) { var v = mn + (mx - mn) * k / 4; g += '<line x1="' + L + '" x2="' + (W - 4) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="gl"/><text x="' + (L - 4) + '" y="' + (y(v) + 4) + '" class="ax" text-anchor="end">' + eok(v) + '</text>' }
    g += '<line x1="' + L + '" x2="' + (W - 4) + '" y1="' + y(0) + '" y2="' + y(0) + '" class="zl"/>'
    labels.forEach(function (lb, i) {
      var x0 = L + i * cw + cw * 0.15, bw = cw * 0.7
      if (stack) {
        var acc = 0
        series.forEach(function (s) { var v = Math.max(0, s.vals[i] || 0); if (!v) return; g += '<rect x="' + x0 + '" y="' + y(acc + v) + '" width="' + bw + '" height="' + (y(acc) - y(acc + v)) + '" fill="' + s.color + '"><title>' + lb + ' ' + s.name + ' ' + Math.round(v).toLocaleString() + unit + '</title></rect>'; acc += v })
      } else {
        var w = bw / series.length
        series.forEach(function (s, j) { var v = s.vals[i]; if (v == null) return; var a = y(Math.max(0, v)), b = y(Math.min(0, v)); g += '<rect x="' + (x0 + j * w) + '" y="' + a + '" width="' + (w - 1) + '" height="' + Math.max(1, b - a) + '" fill="' + s.color + '" rx="2"><title>' + lb + ' ' + s.name + ' ' + Math.round(v).toLocaleString() + unit + '</title></rect>' })
      }
      g += '<text x="' + (x0 + bw / 2) + '" y="' + (H - 8) + '" class="ax" text-anchor="middle">' + String(lb).slice(-2) + '</text>'
    })
    if (line) {
      var pts = line.vals.map(function (v, i) { return v == null ? null : [L + i * cw + cw / 2, y(v)] }).filter(Boolean)
      g += '<polyline fill="none" stroke="' + line.color + '" stroke-width="2.2" points="' + pts.map(function (p) { return p.join(',') }).join(' ') + '"/>' +
        pts.map(function (p, i) { return '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="3" fill="' + line.color + '"/>' }).join('')
    }
    var lg = series.concat(line ? [line] : []).map(function (s) { return '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>' }).join('')
    return '<div class="chartbox"><div class="legend">' + lg + '</div><div class="chscroll">' + g + '</svg></div></div>'
  }
  function statView(pl, cs) {
    var from = Number(PREF.dFrom) || 0
    pl = pl.filter(function (o) { return o.y >= from }); cs = cs.filter(function (o) { return o.y >= from })
    var Y = pl.map(function (o) { return o.y }), last = pl[pl.length - 1], prev = pl[pl.length - 2]
    if (!pl.length) return '<p class="muted">시트에 「손익」 탭이 비어 있어요 — 실적 엑셀을 옮기면 채워집니다.</p>'
    var estBtn = pl.some(function (o) { return o.hasEst }) ? '<label class="chk"><input type="checkbox" id="dEst"' + (dEst ? ' checked' : '') + '> ' + last.y + '년 예정 포함(추정)</label>' : ''
    var h = ''
    if (dMode === 'pl') {
      var tot = last['전체'], cum = pl.reduce(function (a, o) { return a + (o['전체'].o || 0) }, 0)
      h += '<div class="kpi">' +
        '<div><span>' + last.y + '년 매출' + (last.est ? '(추정)' : '') + '</span><b>' + eok(tot.s) + growth(tot.s, prev && prev['전체'].s) + '</b></div>' +
        '<div><span>순매출</span><b>' + eok(tot.n) + growth(tot.n, prev && prev['전체'].n) + '</b></div>' +
        '<div><span>영업이익</span><b>' + eok(tot.o) + '<small>' + (tot.o != null && tot.n ? ' 이익률 ' + pct(tot.o, tot.s) : '') + '</small></b></div>' +
        '<div><span>계획 대비</span><b>' + (tot.p ? pct(tot.s, tot.p) : '–') + '<small>' + (tot.p ? ' 계획 ' + eok(tot.p) : '') + '</small></b></div></div>'
      h += '<h4>연도별 매출 · 순매출 · 영업이익</h4>' + svgBars(Y, [{ name: '매출', color: '#9db7fb', vals: pl.map(function (o) { return o['전체'].part ? null : o['전체'].s }) }, { name: '순매출', color: '#3b6cf6', vals: pl.map(function (o) { return o['전체'].part ? null : o['전체'].n }) }], false,
        { name: '영업이익', color: DCOL['영업이익'], vals: pl.map(function (o) { return o['전체'].o }) })
      h += '<h4>연도별 손익표</h4><div class="tw"><table class="tbl num"><tr><th>연도</th><th>매출 <small>(전년 대비)</small></th><th>매입</th><th>순매출</th><th>비용</th><th>영업이익 <small>(전년 대비)</small></th><th>이익률</th><th>계획 매출</th><th>매출 달성률</th><th>계획 영업이익</th><th>이익 달성률</th></tr>' +
        pl.slice().reverse().map(function (o, i, a) { var t = o['전체'], p = a[i + 1] && a[i + 1]['전체']
          return '<tr><td>' + o.y + (o.est ? '<small>추정</small>' : '') + '</td><td class="nw">' + money(t.s) + (p && !t.part && !p.part ? gp(t.s, p.s) : '') + '</td><td>' + money(t.b) + '</td><td>' + money(t.n) + '</td><td>' + (t.c == null ? '–' : money(t.c)) + '</td><td class="nw' + (t.o < 0 ? ' neg' : '') + '">' + (t.o == null ? '–' : money(t.o) + (p && p.o != null ? gp(t.o, p.o) : '')) + '</td><td>' + (t.o == null ? '–' : pct(t.o, t.s)) + '</td><td>' + (t.p ? money(t.p) : '–') + '</td><td>' + (t.p ? pct(t.s, t.p) : '–') + '</td><td>' + (t.po ? money(t.po) : '–') + '</td><td class="' + (t.po && t.o != null && t.o < t.po ? 'neg' : '') + '">' + (t.po && t.o != null ? pct(t.o, t.po) : '–') + '</td></tr>' }).join('') + '</table></div>'
      h += '<p class="hint">보안사업부(Mpower) 손익 — 회사 「YYYY년 실적」 엑셀의 월별손익(그 해에 인식한 금액). 비용 = 제조원가 + 판관비. 2010년은 사업부 구분이 없어 제품(Mpower)만, 2011년은 판관비 · 영업이익 칸이 없어 비어 있어요. 17년 영업이익 합계 ' + eok(cum) + '.</p>'
    } else if (dMode === 'cat') {
      h += '<div class="kpi">' + DCAT.map(function (k) { var c = last[k], p = prev && prev[k]
        return '<div><span>' + last.y + ' ' + k + (last.est ? '(추정)' : '') + '</span><b style="color:' + DCOL[k] + '">' + eok(c.s) + growth(c.s, p && p.s) + '</b><small class="sub">순매출 ' + eok(c.n) + ' · 비중 ' + pct(c.s, DCAT.reduce(function (a, x) { return a + last[x].s }, 0)) + '</small></div>' }).join('') + '</div>'
      h += '<h4>구분별 매출(쌓은 막대)</h4>' + svgBars(Y, DCAT.map(function (k) { return { name: k, color: DCOL[k], vals: pl.map(function (o) { return o[k].s }) } }), true)
      h += '<h4>구분별 순매출</h4>' + svgBars(Y, DCAT.map(function (k) { return { name: k, color: DCOL[k], vals: pl.map(function (o) { return o[k].n }) } }), false)
      h += '<h4>구분별 표</h4><div class="tw"><table class="tbl num"><tr><th rowspan="2">연도</th>' + DCAT.map(function (k) { return '<th colspan="4" style="color:' + DCOL[k] + '">' + k + '</th>' }).join('') + '<th rowspan="2">유지보수 비중</th></tr><tr>' +
        DCAT.map(function () { return '<th>매출</th><th>매입</th><th>순매출</th><th>마진</th>' }).join('') + '</tr>' +
        pl.slice().reverse().map(function (o) { var all = DCAT.reduce(function (a, x) { return a + o[x].s }, 0)
          return '<tr><td>' + o.y + (o.est ? '<small>추정</small>' : '') + '</td>' + DCAT.map(function (k) { var c = o[k]; return '<td>' + money(c.s) + '</td><td>' + money(c.b) + '</td><td>' + money(c.n) + '</td><td>' + pct(c.n, c.s) + '</td>' }).join('') + '<td>' + pct(o['유지보수'].s, all) + '</td></tr>' }).join('') + '</table></div>'
      h += '<p class="hint">그 해에 인식(발행)한 금액이에요 — 여러 해 계약도 그 해 몫만 들어갑니다. 마진 = 순매출 ÷ 매출. 비용 · 영업이익은 사업부 전체로만 나와 「연도별 손익」에 있어요.</p>'
    } else if (dMode === 'cust') {
      var lc = cs[cs.length - 1] || {}
      h += '<div class="kpi">' +
        '<div><span>' + (lc.y || '') + ' 유지보수 고객</span><b>' + (lc.mcust || 0) + '곳<small> 평균 ' + eok(lc.mavg) + '</small></b></div>' +
        '<div><span>전년 고객 유지율</span><b>' + (lc.keepRate == null ? '–' : lc.keepRate + '%') + '<small>' + (lc.lost != null ? ' 이탈 ' + lc.lost + ' · 새로 ' + lc.gain : '') + '</small></b></div>' +
        '<div><span>' + (lc.y || '') + ' 제품 · 서비스 구매 고객</span><b>' + (lc.buyers || 0) + '곳<small> 그중 신규 ' + (lc.fresh || 0) + '곳</small></b></div>' +
        '<div><span>' + (lc.y || '') + ' 제품 · 서비스 계약</span><b>' + (((lc.n || {})['제품'] || 0) + ((lc.n || {})['서비스'] || 0)) + '건<small> 제품 ' + ((lc.n || {})['제품'] || 0) + ' · 서비스 ' + ((lc.n || {})['서비스'] || 0) + '</small></b></div></div>' +
        '<p class="hint">구매 고객은 곳 수, 계약은 건수예요 — 한 고객이 제품과 서비스를 함께 사거나 여러 건 계약하면 건수가 곳 수보다 많아요. 유지보수 계약은 건수에 넣지 않아요.</p>'
      // 무상 → 유상 전환은 무상 기간(보통 1년)이 지나야 알 수 있어 2년 전 신규 고객으로 본다
      var cv = cs.filter(function (o) { return o.y <= (lc.y || 0) - 2 && o.coh }).slice(-1)[0] || {}
      h += '<div class="kpi">' +
        '<div><span>' + (lc.y || '') + ' 추가 구매(기존 고객 재구매)</span><b>' + (lc.again || 0) + '곳<small> 매출의 ' + (lc.againShare == null ? '–' : lc.againShare + '%') + ' · ' + eok(lc.againAmt) + '</small></b></div>' +
        '<div><span>무상 → 유상 전환율 (' + (cv.y || '–') + '년 신규 제품 고객)</span><b>' + (cv.convRate == null ? '–' : cv.convRate + '%') + '<small> ' + (cv.coh ? cv.conv + ' / ' + cv.coh + '곳' : '') + '</small></b></div></div>' +
        '<p class="hint">추가 구매 = 그 해 제품 · 서비스를 산 고객 중 전에도 산 적 있는 곳. 무상 → 유상 전환율 = 그 해 처음 제품을 산 고객 중 그 뒤 유상 유지보수 매출이 생긴 곳의 비율 — 무상 기간이 끝나야 알 수 있어 최근 1~2년은 낮게 보여요.</p>'
      h += '<h4>추가 구매 · 무상 → 유상 전환</h4><div class="tw"><table class="tbl num"><tr><th>연도</th><th>구매 고객</th><th>신규</th><th>추가 구매</th><th>추가 구매 매출</th><th>매출 중 추가 구매</th><th>신규 제품 고객</th><th>유상 전환</th><th>전환율</th></tr>' +
        cs.slice().reverse().map(function (o) { var fresh2 = o.y > (lc.y || 0) - 2
          return '<tr><td>' + o.y + '</td><td>' + o.buyers + '</td><td>' + o.fresh + '</td><td>' + o.again + '</td><td>' + money(o.againAmt) + '</td><td>' + (o.againShare == null ? '–' : o.againShare + '%') + '</td><td>' + o.coh + '</td><td>' + o.conv + '</td><td>' + (o.convRate == null ? '–' : o.convRate + '%' + (fresh2 ? '<small> 무상 중일 수 있음</small>' : '')) + '</td></tr>' }).join('') + '</table></div>'
      h += '<h4>유지보수 고객 수 · 유지율</h4>' + svgBars(cs.map(function (o) { return o.y }), [{ name: '유지보수 고객(곳)', color: DCOL['유지보수'], vals: cs.map(function (o) { return o.mcust }) }, { name: '신규 구매 고객(곳)', color: DCOL['제품'], vals: cs.map(function (o) { return o.fresh }) }], false, null, '곳')
      h += '<h4>연도별 고객 · 건수</h4><div class="tw"><table class="tbl num"><tr><th>연도</th><th>제품 건</th><th>서비스 건</th><th>구매 고객</th><th>신규 고객</th><th>유지보수 고객</th><th>유지보수 인식</th><th>고객당 평균</th><th>전년 유지율</th><th>이탈</th><th>새로</th></tr>' +
        cs.slice().reverse().map(function (o) { return '<tr><td>' + o.y + '</td><td>' + o.n['제품'] + '</td><td>' + o.n['서비스'] + '</td><td>' + o.buyers + '</td><td>' + o.fresh + '</td><td>' + o.mcust + '</td><td>' + money(o.mamt) + '</td><td>' + money(o.mavg) + '</td><td>' + (o.keepRate == null ? '–' : o.keepRate + '%') + '</td><td>' + (o.lost == null ? '–' : o.lost) + '</td><td>' + (o.gain == null ? '–' : o.gain) + '</td></tr>' }).join('') + '</table></div>'
      h += '<p class="hint">시트 「실적」 탭(계약 한 건 한 줄)으로 셉니다. 유지보수 고객 = 그 해 유지보수 인식 금액이 있는 곳. 유지율 = 전년 유지보수 고객 중 올해도 이어진 곳. 신규 고객 = 그 해 처음 제품 · 서비스를 산 곳(2010년은 모두 신규로 보임).</p>'
    }
    // 설정에서 끈 부분(숫자 카드 · 그래프 · 표)은 빼고 보여 준다
    var box = document.createElement('div'); box.innerHTML = h
    if (!pOn('kpi')) Array.prototype.forEach.call(box.querySelectorAll('.kpi'), function (x) { x.remove() })
    if (!pOn('chart')) Array.prototype.forEach.call(box.querySelectorAll('.chartbox'), function (x) { var p = x.previousElementSibling; if (p && p.tagName === 'H4') p.remove(); x.remove() })
    if (!pOn('table')) Array.prototype.forEach.call(box.querySelectorAll('.tw'), function (x) { var p = x.previousElementSibling; if (p && p.tagName === 'H4') p.remove(); x.remove() })
    return '<div class="dash stat"><div class="fchead"><div></div>' + estBtn + '</div>' + box.innerHTML + '</div>'
  }
  function showDash() {
    var shown = DTABS.filter(function (x) { return dOn(x[0]) }); if (!shown.length) shown = [DTABS[0]]
    if (!shown.some(function (x) { return x[0] === dMode })) dMode = shown[0][0]
    var bar = '<div class="tools"><span class="seg" id="dMode">' + shown.map(function (x) { return '<button data-m="' + x[0] + '"' + (dMode === x[0] ? ' class="on"' : '') + '>' + x[1] + '</button>' }).join('') + '</span><button class="addbtn" id="dXls" title="지금 보이는 현황(요약 숫자 · 표)을 엑셀로">⬇ 엑셀 받기</button><button class="addbtn" id="dSet" title="현황에 보일 것 고르기">⚙ 표시 설정</button></div><div id="dbody"><p class="muted">불러오는 중…</p></div>'
    $('#main').innerHTML = bar
    $('#dXls').onclick = function () { domXlsx($('#dbody'), '현황 - ' + ((shown.filter(function (x) { return x[0] === dMode })[0] || [0, ''])[1])) }
    $('#dSet').onclick = function () { go('set'); setTimeout(function () { var x = $('#setDash'); if (x) x.scrollIntoView() }, 400) }
    $('#dMode').onclick = function (e) { var b = e.target.closest('button'); if (!b) return; dMode = b.getAttribute('data-m'); localStorage.setItem('sa.dMode', dMode); showDash() }
    if (dMode === 'partner') { showPartners(); return }
    if (dMode === 'check') { showChecks(); return }
    if (dMode === 'mail') { showMails(); return }
    if (dMode !== 'sum') {
      readMany(['손익', '실적']).then(function (d) {
        if (view !== 'dash') return
        $('#dbody').innerHTML = statView(statPL(d['손익'].rows, dEst), statCust(d['실적'].rows))
        var c = $('#dEst'); if (c) c.onchange = function () { dEst = c.checked; localStorage.setItem('sa.dEst', dEst ? '1' : '0'); showDash() }
      }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#dbody').innerHTML = '<p class="err">「손익」 · 「실적」 탭을 읽지 못했어요 — ' + esc(e.message) + '</p>' })
      return
    }
    showSummary()
  }
  // 협력사 — 우리와 계약서를 쓴 중간 업체. 구축(계약 탭 「계약사」)과 유지보수(유지보수 탭 「계약사」)를 따로 본다
  function cn(s) { return String(s || '').replace(/\(주\)|㈜|주식회사|\s|\(.*?\)/g, '').toLowerCase() }
  function partnerStat(K, M) {
    var P = {}, C = {}
    var mid = function (who, cust) { var a = cn(who), b = cn(cust); return !!(a && b && a !== b && a.indexOf(b) < 0 && b.indexOf(a) < 0) }
    var get = function (n) { return P[n] = P[n] || { name: n, bc: {}, bn: 0, bs: 0, last: '', mc: {}, mn: 0, ms: 0 } }
    var cu = function (c) { return C[c] = C[c] || { b: {}, m: {} } }
    K.forEach(function (r) {
      var w = String(r['계약사'] || '').trim(); if (!mid(w, r['고객명'])) return
      var o = get(w); o.bc[r['고객명']] = 1; o.bn++; o.bs += nz(r['계약금액(원)']); if (String(r['계약일'] || '') > o.last) o.last = String(r['계약일'] || ''); cu(r['고객명']).b[w] = 1
    })
    M.forEach(function (r) {
      var w = String(r['계약사'] || '').trim(); if (!mid(w, r['고객명']) || !/^(계약 중|기간 만료|무상)$/.test(r['상태'])) return
      var o = get(w); o.mc[r['고객명']] = 1; o.mn++; if (r['상태'] === '계약 중') o.ms += nz(r['금액(원/년)']); cu(r['고객명']).m[w] = 1
    })
    return { list: Object.keys(P).map(function (k) { return P[k] }), cust: C }
  }
  function showPartners() {
    readMany(['계약', '유지보수']).then(function (d) {
      if (view !== 'dash') return
      var S = partnerStat(d['계약'].rows, d['유지보수'].rows), L = S.list
      var bl = L.filter(function (o) { return o.bn }).sort(function (a, b) { return b.bs - a.bs })
      var ml = L.filter(function (o) { return o.mn }).sort(function (a, b) { return b.ms - a.ms })
      var diff = Object.keys(S.cust).filter(function (c) { var x = S.cust[c]; return Object.keys(x.b).length && Object.keys(x.m).length && Object.keys(x.m).some(function (w) { return !x.b[w] }) }).sort()
      var few = function (o) { var cs = Object.keys(o); return esc(cs.slice(0, 8).join(', ') + (cs.length > 8 ? ' 외 ' + (cs.length - 8) + '곳' : '')) }
      var h = '<div class="dash stat"><div class="kpi">' +
        '<div><span>구축 계약 협력사</span><b>' + bl.length + '곳</b></div>' +
        '<div><span>유지보수 계약 협력사</span><b>' + ml.length + '곳</b></div>' +
        '<div><span>협력사 통한 유지보수(계약 중)</span><b>' + eok(ml.reduce(function (a, o) { return a + o.ms }, 0)) + '<small>/년</small></b></div>' +
        '<div><span>구축 · 유지보수 계약사가 다른 고객</span><b>' + diff.length + '곳</b></div></div>' +
        '<h4>유지보수 계약 협력사 <small class="muted">(계약 중 · 기간 만료 · 무상 줄)</small></h4><div class="tw"><table class="tbl num"><tr><th>협력사</th><th>고객 수</th><th>줄</th><th>계약 중 연 금액</th><th style="text-align:left">고객</th></tr>' +
        ml.map(function (o) { return '<tr><td>' + esc(o.name) + '</td><td>' + Object.keys(o.mc).length + '</td><td>' + o.mn + '</td><td>' + money(o.ms) + '</td><td class="wrap" style="text-align:left">' + few(o.mc) + '</td></tr>' }).join('') + '</table></div>' +
        '<h4>구축 계약 협력사 <small class="muted">(계약 탭)</small></h4><div class="tw"><table class="tbl num"><tr><th>협력사</th><th>고객 수</th><th>계약 건</th><th>계약 금액</th><th>최근 계약</th><th style="text-align:left">고객</th></tr>' +
        bl.map(function (o) { return '<tr><td>' + esc(o.name) + '</td><td>' + Object.keys(o.bc).length + '</td><td>' + o.bn + '</td><td>' + money(o.bs) + '</td><td>' + esc(o.last) + '</td><td class="wrap" style="text-align:left">' + few(o.bc) + '</td></tr>' }).join('') + '</table></div>' +
        '<h4>구축과 유지보수 계약사가 다른 고객</h4><div class="tw"><table class="tbl num click"><tr><th>고객</th><th style="text-align:left">구축 계약사</th><th style="text-align:left">유지보수 계약사</th></tr>' +
        diff.map(function (c) { var x = S.cust[c]; return '<tr data-cust="' + esc(c) + '"><td>' + esc(c) + '</td><td style="text-align:left">' + esc(Object.keys(x.b).join(', ')) + '</td><td style="text-align:left">' + esc(Object.keys(x.m).join(', ')) + '</td></tr>' }).join('') + '</table></div>' +
        '<p class="hint">계약사 = 우리와 계약서를 쓴 곳이에요. 고객과 이름이 같으면 직접 계약이라 빼고, 중간 업체(구축 납품 · 유지보수)만 셉니다. 고치는 곳: 계약 탭 · 유지보수 탭의 「계약사」 칸.</p></div>'
      $('#dbody').innerHTML = h
      $('#dbody').onclick = function (e) { var t = e.target.closest('[data-cust]'); if (t) showCustomer(t.getAttribute('data-cust')) }
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#dbody').innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  // 메일 주소록 — 시트(고객 탭 메모 · 연락처 · 고객 담당자, 유지보수 탭 계산서 메일 · 발행 방법 · 메모)에 적힌 메일을 모아 고객사 · 협력사로 나눈다
  //  협력사: 계약사가 고객과 다른(중간 업체) 줄의 계산서 메일 · 발행 방법에 나온 주소, 또는 그 주소와 같은 도메인
  //  고객사: 나머지. 국세청(hometax) 주소는 뺀다. 한 주소는 한 곳에만(협력사 우선)
  var FREEMAIL = /^(naver\.com|hanmail\.net|daum\.net|gmail\.com|hotmail\.com|nate\.com|outlook\.com|yahoo\.co\.kr|yahoo\.com|kakao\.com|korea\.com|empas\.com|paran\.com|chol\.com|dreamwiz\.com|lycos\.co\.kr|hanmir\.com|freechal\.com)$/
  var MAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
  function mailsIn(v) { return (String(v || '').match(MAIL_RE) || []).map(function (m) { return m.toLowerCase().replace(/(https?|www)$/, '').replace(/[.-]+$/, '') }).filter(function (m) { return /\.[a-z]{2,}$/.test(m) }) }
  function mailBook(C, M) {
    var hits = [], pdom = {}, pmail = {}
    var mid = function (who, cust) { var a = cn(who), b = cn(cust); return !!(a && b && a !== b && a.indexOf(b) < 0 && b.indexOf(a) < 0) }
    ;(M || []).forEach(function (r) {
      ;['계산서 메일', '발행 방법', '메모', '검수 · 발행 사이트'].forEach(function (k) {
        mailsIn(r[k]).forEach(function (m) {
          var bill = k !== '메모', p = mid(r['계약사'], r['고객명']) ? String(r['계약사']).trim() : ''
          hits.push({ m: m, cust: r['고객명'], partner: p, bill: bill, src: '유지보수 ' + r._row + '행 ' + k })
          if (bill && p) { var d = m.split('@')[1]; pmail[m] = p; if (!FREEMAIL.test(d)) (pdom[d] = pdom[d] || {})[p] = ((pdom[d] || {})[p] || 0) + 1 }
        })
      })
    })
    ;(C || []).forEach(function (r) { ['연락처', '고객 담당자', '메모'].forEach(function (k) { mailsIn(r[k]).forEach(function (m) { hits.push({ m: m, cust: r['고객명'], partner: '', bill: false, src: '고객 ' + r._row + '행 ' + k }) }) }) })
    var by = {}
    hits.forEach(function (h) {
      var d = h.m.split('@')[1]; if (/hometax\.go\.kr$/.test(d)) return
      var p = pmail[h.m] || (pdom[d] && Object.keys(pdom[d]).sort(function (a, b) { return pdom[d][b] - pdom[d][a] })[0]) || ''
      var o = by[h.m] = by[h.m] || { m: h.m, kind: '', org: '', cust: {}, src: [], tax: /tax|bill|vat|invoice|account|계산서/.test(h.m.split('@')[0]) }
      if (p) { o.kind = '협력사'; o.org = p } else if (o.kind !== '협력사') { o.kind = '고객사'; o.org = o.org || h.cust }
      o.cust[h.cust] = 1; if (o.src.indexOf(h.src) < 0) o.src.push(h.src)
    })
    return Object.keys(by).map(function (k) { return by[k] }).sort(function (a, b) { return a.kind.localeCompare(b.kind) || String(a.org).localeCompare(String(b.org)) || a.m.localeCompare(b.m) })
  }
  var mSep = localStorage.getItem('sa.mSep') || '; ', mNoTax = localStorage.getItem('sa.mNoTax') === '1'
  function showMails() {
    readMany(['고객', '유지보수']).then(function (d) {
      if (view !== 'dash') return
      var all = mailBook(d['고객'].rows, d['유지보수'].rows)
      var draw = function () {
        var L = all.filter(function (x) { return !mNoTax || !x.tax })
        var grp = function (k) { return L.filter(function (x) { return x.kind === k }) }
        var box = function (k) { var g = grp(k); return '<div class="mbox"><div class="sh"><h4>' + k + ' <small class="muted">' + g.length + '개 · ' + Object.keys(g.reduce(function (a, x) { a[x.org] = 1; return a }, {})).length + '곳</small></h4><button class="mini" data-copy="' + k + '">전체 복사</button></div>' +
          '<textarea readonly rows="5" data-ta="' + k + '">' + esc(g.map(function (x) { return x.m }).join(mSep)) + '</textarea></div>' }
        $('#dbody').innerHTML = '<div class="dash stat mails"><div class="filters"><label>구분 기호 <select id="mSep"><option value="; "' + (mSep === '; ' ? ' selected' : '') + '>; (아웃룩)</option><option value=", "' + (mSep === ', ' ? ' selected' : '') + '>, (지메일 · 네이버)</option><option value="\n"' + (mSep === '\n' ? ' selected' : '') + '>줄바꿈(엑셀에 붙여 넣기)</option></select></label>' +
          '<label class="chk"><input type="checkbox" id="mNoTax"' + (mNoTax ? ' checked' : '') + '> 계산서 전용 주소(tax · bill · vat …) 빼기</label></div>' +
          '<div class="mgrid">' + box('고객사') + box('협력사') + '</div>' +
          '<p class="hint">칸을 누르면 전체가 선택돼요 — 그대로 복사(Ctrl+C)해서 메일 받는 사람(숨은 참조 권장)에 붙여 넣으세요. 주소는 시트에 적힌 것에서 모았어요: 고객 탭(연락처 · 고객 담당자 · 메모), 유지보수 탭(계산서 메일 · 발행 방법 · 메모). 협력사 = 계약사가 고객과 다른 줄의 계산서 주소와 같은 회사 도메인. 아래 표의 「나온 곳」이 확인 경로예요. 오래된 주소가 섞여 있을 수 있어요.</p>' +
          '<h4>주소 하나씩 <small class="muted">(누르면 고객 보기)</small></h4><div class="tw"><table class="tbl click"><tr><th>구분</th><th>회사</th><th>메일</th><th>관련 고객</th><th>나온 곳</th></tr>' +
          L.map(function (x) { var cs = Object.keys(x.cust); return '<tr data-cust="' + esc(cs[0]) + '"><td class="nw">' + x.kind + (x.tax ? ' <small class="muted">계산서</small>' : '') + '</td><td>' + esc(x.org) + '</td><td class="nw">' + esc(x.m) + '</td><td class="wrap">' + esc(cs.slice(0, 4).join(', ') + (cs.length > 4 ? ' 외 ' + (cs.length - 4) : '')) + '</td><td class="wrap small muted">' + esc(x.src.slice(0, 2).join(' · ') + (x.src.length > 2 ? ' 외 ' + (x.src.length - 2) : '')) + '</td></tr>' }).join('') + '</table></div></div>'
        $('#mSep').onchange = function () { mSep = this.value; localStorage.setItem('sa.mSep', mSep); draw() }
        $('#mNoTax').onchange = function () { mNoTax = this.checked; localStorage.setItem('sa.mNoTax', mNoTax ? '1' : '0'); draw() }
      }
      draw()
      $('#dbody').onclick = function (e) {
        var ta = e.target.closest('textarea[data-ta]'); if (ta) { ta.select(); return }
        var cp = e.target.closest('[data-copy]')
        if (cp) { var t = $('textarea[data-ta="' + cp.getAttribute('data-copy') + '"]'); t.select(); var fin = function () { toast(cp.getAttribute('data-copy') + ' 메일 주소를 복사했어요') }; if (navigator.clipboard) navigator.clipboard.writeText(t.value).then(fin, function () { document.execCommand('copy'); fin() }); else { document.execCommand('copy'); fin() } return }
        var tr = e.target.closest('tr[data-cust]'); if (tr && tr.getAttribute('data-cust')) showCustomer(tr.getAttribute('data-cust'))
      }
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#dbody').innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  // 확인 필요 — 메모 · 비고 · 계약 구분 · 유지보수 방식에 「중복」 · 「확인」 · 「애매」가 적힌 줄을 탭마다 모아 보여 준다(누르면 그 줄 고치기 · 지우기)
  var CHK_TABS = ['계약', '유지보수', '영업기회', '고객', '수금']
  function checkRows(D) {
    var out = []
    CHK_TABS.forEach(function (t) {
      if (!D[t]) return
      D[t].rows.forEach(function (r) {
        var txt = ['메모', '비고', '계약 구분', '구분', '유지보수 방식'].map(function (k) { return String(r[k] || '') }).join(' ')
        if (!/중복|확인 필요|확인 후|애매/.test(txt)) return
        var line = ['메모', '비고'].map(function (k) { return String(r[k] || '') }).join(' / ').split(/ \/ |\n/).filter(function (x) { return /중복|확인|애매/.test(x) }).pop() || txt.trim()
        out.push({ tab: t, r: r, kind: /중복 의심/.test(txt) ? '중복 의심' : /중복/.test(txt) ? '중복(지울 줄)' : '확인 필요', text: line.slice(0, 160) })
      })
    })
    return out
  }
  function showChecks() {
    readMany(CHK_TABS).then(function (D) {
      if (view !== 'dash') return
      var X = checkRows(D), by = {}
      X.forEach(function (x) { (by[x.kind] = by[x.kind] || []).push(x) })
      var h = '<div class="dash stat"><p class="hint">시트의 메모 · 비고 · 계약 구분 · 유지보수 방식에 「중복」 · 「확인 필요」 · 「애매」가 적힌 줄이에요. 줄을 누르면 고치기 창이 열리고, 왼쪽 아래 「삭제」로 지울 수 있어요. 표의 「탭 · 행」이 시트에서 찾는 경로예요.</p>' +
        (X.length ? '' : '<p class="muted">확인할 줄이 없어요.</p>') +
        ['중복(지울 줄)', '중복 의심', '확인 필요'].filter(function (k) { return by[k] }).map(function (k) {
          return '<h4>' + k + ' — ' + by[k].length + '줄</h4><div class="tw"><table class="tbl click"><tr><th>메뉴</th><th>고객</th><th>건</th><th>적힌 내용</th></tr>' + by[k].map(function (x) {
            var tt = TITLE[x.tab] || ['고객명', '']
            return '<tr data-ck="' + X.indexOf(x) + '"><td class="nw">' + esc(menuName(x.tab)) + '</td><td>' + esc(x.r['고객명']) + '</td><td class="wrap">' + esc(x.r[tt[1]] || '') + '</td><td class="wrap">' + esc(x.text) + '</td></tr>'
          }).join('') + '</table></div>'
        }).join('') + '</div>'
      $('#dbody').innerHTML = h
      $('#dbody').onclick = function (e) { var t = e.target.closest('[data-ck]'); if (!t) return; var x = X[+t.getAttribute('data-ck')]; if (FORM[x.tab]) openForm(x.tab, D[x.tab].head, x.r, null, function () { showDash() }) }
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#dbody').innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }

  // ---------- 설정 — 영업 인력 · 고르기 목록 · 등급 수주율(시트, 모두 함께 씀) · 화면 설정(이 기기) ----------
  // 고르기 목록 이름 → 그 값을 쓰는 탭 · 칸(이름을 바꿀 때 함께 바꿀 곳)
  var LIST_USE = { '담당 영업': [['고객', '담당 영업'], ['영업기회', '담당 영업'], ['영업활동', '담당 영업'], ['일정', '담당 영업'], ['이슈', '담당'], ['지원이력', '담당'], ['실적', '영업 담당']],
    '업종': [['고객', '업종']], '세부 업종': [['고객', '세부 업종']], '청구 주기': [['유지보수', '청구 주기'], ['계약', '청구 주기']], '자동연장': [['유지보수', '자동연장']],
    '활동 유형': [['영업활동', '유형']], '일정 유형': [['일정', '유형']], '일정 상태': [['일정', '상태']], 'CS 유형': [['지원이력', '유형']], 'CS 상태': [['지원이력', '상태']], 'CS 인력': [['이슈', '담당'], ['지원이력', '담당'], ['일정', '담당 영업']],
    '신규여부': [['영업기회', '신규여부']], '판매형태': [['영업기회', '판매형태']], '수금 상태': [['수금', '상태']] }
  var LOCKED = ['유지보수 상태', '캘린더']  // (화면 계산이 이 값들에 기대고 있어 여기서는 못 바꿈)
  // ---------- 사용자(계정) — 앱은 「이 시트를 공유받은 Google 계정」만 열린다. 그래서 계정 등록 = 시트(와 회의록 · 음성 폴더) 공유 ----------
  function drive(path, opt) {
    opt = opt || {}
    if (!auth) return Promise.reject(new Error('auth'))
    if (opt.method && opt.method !== 'GET' && devReal()) return Promise.reject(new Error('개발용 주소(localhost)에서는 실제 시트의 계정을 바꾸지 않아요'))
    var h = { Authorization: 'Bearer ' + auth.access_token }; if (opt.body) h['Content-Type'] = 'application/json'
    return fetch('https://www.googleapis.com/drive/v3/' + path, { method: opt.method || 'GET', headers: h, body: opt.body ? JSON.stringify(opt.body) : undefined }).then(function (r) {
      if (r.status === 204) return {}
      return r.json().catch(function () { return {} }).then(function (j) { if (!r.ok) { var e = new Error((j.error && j.error.message) || '드라이브가 답하지 않았어요(' + r.status + ')'); e.status = r.status; throw e } return j })
    })
  }
  var ROLE = { owner: '소유자', organizer: '관리자', fileOrganizer: '관리자', writer: '편집 — 앱에서 고치기 가능', commenter: '댓글만', reader: '보기만' }
  var APP_URL = 'https://mocomsys34-bit.github.io/sales-assistant-web/'
  function shareUrl() { return 'https://docs.google.com/spreadsheets/d/' + sheetId() + '/edit' }
  function usersBox() {
    var box = $('#setUsers'); if (!box) return
    var body = $('#usersBody', box)
    Promise.all([drive('files/' + sheetId() + '/permissions?supportsAllDrives=true&fields=permissions(id,type,emailAddress,role,displayName)'), readTab('설정').then(function (t) { return t.rows }, function () { return [] }), loadLists()]).then(function (all) {
      var j = all[0], SR = all[1], names = staff(all[2] || {}, '이슈')
      var P = (j.permissions || []).slice().sort(function (a, b) { return (a.role === 'owner' ? 0 : 1) - (b.role === 'owner' ? 0 : 1) || String(a.displayName || a.emailAddress).localeCompare(String(b.displayName || b.emailAddress)) })
      body.innerHTML = '<div class="tw"><table class="tbl"><tr><th>이름</th><th>계정</th><th>권한</th><th>영업 · CS 인력</th><th></th></tr>' + P.map(function (p) {
        var cur = p.type === 'user' ? linkedName(SR, p.emailAddress) : '', opts = names.indexOf(cur) < 0 && cur ? [cur].concat(names) : names
        var link = p.type !== 'user' ? '' : '<select class="ulink" data-em="' + esc(p.emailAddress) + '"><option value="">' + (cur ? '연결 풀기' : '— 연결 안 됨 —') + '</option>' + opts.map(function (n) { return '<option' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>' }).join('') + '</select>'
        var me = auth.me && p.emailAddress === auth.me.email
        var who = p.type === 'anyone' ? '링크가 있는 모든 사람' : p.type === 'domain' ? '도메인 전체' : (p.displayName || '')
        return '<tr><td>' + esc(who) + (me ? ' <small class="muted">(나)</small>' : '') + '</td><td>' + esc(p.emailAddress || '') + '</td><td>' + esc(ROLE[p.role] || p.role) + '</td><td>' + link + '</td><td>' +
          (p.role !== 'owner' && !me && p.type === 'user' ? '<button class="mini danger" data-unshare="' + esc(p.id) + '" data-em="' + esc(p.emailAddress) + '">빼기</button>' : '') + '</td></tr>'
      }).join('') + '</table></div>'
    }, function (e) {
      if (e.message === 'auth') return
      body.innerHTML = '<p class="muted small">지금 로그인 권한으로는 등록된 계정 목록을 읽지 못했어요(' + esc(e.message) + '). 아래 「시트 공유 화면 열기」에서 볼 수 있어요.</p>'
    })
  }
  function addUser(email, role, mail) {
    var ok0 = function () { append('변경기록', [nowKst(), auth.me.name + '(화면)', '설정', '', '계정 등록: ' + email + ' (' + (ROLE[role] || role) + ')']).catch(function () {}) }
    var q = 'supportsAllDrives=true&sendNotificationEmail=' + (mail ? 'true' : 'false')
    return drive('files/' + sheetId() + '/permissions?' + q, { method: 'POST', body: { type: 'user', role: role, emailAddress: email } }).then(function () {
      // 회의록 폴더(편집) · 음성 폴더(보기)도 — 「설정」 탭에 적힌 것만, 안 되면 넘어간다(시트만 되면 앱은 열린다)
      return readTab('설정').then(function (t) {
        var f = function (k) { var r = t.rows.filter(function (x) { return x['항목'] === k })[0]; return r && r['값'] ? String(r['값']) : '' }
        return Promise.all([[f('회의록 폴더'), role], [f('음성 폴더'), 'reader']].filter(function (x) { return x[0] }).map(function (x) {
          return drive('files/' + x[0] + '/permissions?supportsAllDrives=true&sendNotificationEmail=false', { method: 'POST', body: { type: 'user', role: x[1], emailAddress: email } }).catch(function () {})
        }))
      }, function () {}).then(function () { ok0(); return true })
    })
  }
  // 알림 메일 기간 — 「설정」 탭 「알림:유지보수 · 구축 · 일정」 = 「60,30,7,0」 (Apps Script remind.gs 가 읽는다 — 기본값도 같게)
  var RDEF = [['유지보수', '유지보수 만료(계약 중 · 무상 종료일)', '60,30,7,0'], ['구축', '구축 마감(검수 전 계약의 계약 종료일)', '30,7,1'], ['일정', '일정 탭에 넣은 일정', '1,0'], ['입찰', '입찰 마감(검토 중 · 참여로 둔 공고)', '7,3,1']]
  function remindDays(setRows, k) {
    var r = (setRows || []).filter(function (x) { return String(x['항목'] || '').trim() === '알림:' + k })[0]
    var v = r ? String(r['값'] || '') : RDEF.filter(function (x) { return x[0] === k })[0][2]
    return v.split(/[,\s·]+/).filter(function (x) { return /^\d{1,3}$/.test(x) }).map(Number).sort(function (a, b) { return b - a })
  }
  function remindBox() {
    var box = $('#remindBody'); if (!box) return
    readTab('설정').then(function (t) {
      box.innerHTML = '<div class="tw"><table class="tbl rem"><tr><th>알림</th><th>며칠 전</th><th>기본</th></tr>' + RDEF.map(function (x) {
        return '<tr><td>' + esc(x[1]) + '</td><td><input class="rdays" data-k="' + x[0] + '" value="' + esc(remindDays(t.rows, x[0]).join(', ')) + '" placeholder="' + x[2] + '"></td><td class="muted">' + x[2].replace(/,/g, ', ') + '</td></tr>' }).join('') + '</table></div>'
      box.onchange = function (e) {
        var i = e.target.closest('.rdays'); if (!i) return
        var k = i.getAttribute('data-k'), raw = i.value.trim(), xs = raw.split(/[,\s·]+/).filter(Boolean)
        if (xs.some(function (x) { return !/^\d{1,3}$/.test(x) })) { toast('숫자만 쉼표로 적어 주세요(예: 30, 7, 1)'); return }
        var v = xs.map(Number).sort(function (a, b) { return b - a }).filter(function (x, j, a) { return a.indexOf(x) === j }).join(','); i.disabled = true
        readTab('설정').then(function (t2) {
          var key = '알림:' + k, r = t2.rows.filter(function (x) { return String(x['항목'] || '').trim() === key })[0]
          var w = r ? api('/values/' + rng('설정', 'A' + r._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [[key, v]] } }) : append('설정', [key, v])
          return w.then(function () { append('변경기록', [nowKst(), auth.me.name + '(화면)', '설정', '', '알림 메일 기간: ' + k + ' → ' + (v || '(안 보냄)')]).catch(function () {}) })
        }).then(function () { i.value = v.replace(/,/g, ', '); i.disabled = false; toast(k + ' 알림: ' + (v ? v.replace(/,/g, ' · ') + '일 전' : '안 보냄')) }, function (e2) { i.disabled = false; if (e2.message !== 'auth') toast('저장하지 못했어요 — ' + e2.message) })
      }
    }, function (e) { if (e.message !== 'auth') box.innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  // 담당자 회사 메일 — 「설정」 탭 「메일:<이름>」 = 주소
  function mailOf(setRows, name) { var r = (setRows || []).filter(function (x) { return String(x['항목'] || '').trim() === '메일:' + name })[0]; return r ? String(r['값'] || '').trim() : '' }
  function mailBox() {
    var box = $('#mailBody'); if (!box) return
    Promise.all([readTab('설정'), loadLists()]).then(function (a) {
      var SR = a[0].rows, names = staff(a[1] || {}, '이슈')
      box.innerHTML = '<div class="tw"><table class="tbl"><tr><th>이름</th><th>회사 메일</th></tr>' + names.map(function (n) {
        return '<tr><td>' + esc(n) + '</td><td><input class="umail" type="email" data-nm="' + esc(n) + '" value="' + esc(mailOf(SR, n)) + '" placeholder="이름@innotena.com" style="width:100%;max-width:260px"></td></tr>' }).join('') + '</table></div>'
      box.onchange = function (e) {
        var i = e.target.closest('.umail'); if (!i) return
        var nm = i.getAttribute('data-nm'), v = i.value.trim().toLowerCase()
        if (v && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { toast('메일 주소를 확인해 주세요'); return }
        i.disabled = true
        readTab('설정').then(function (t) {
          var k = '메일:' + nm, r = t.rows.filter(function (x) { return String(x['항목'] || '').trim() === k })[0]
          var w = r ? api('/values/' + rng('설정', 'A' + r._row) + '?valueInputOption=RAW', { method: 'PUT', body: { values: [[k, v]] } }) : v ? append('설정', [k, v]) : Promise.resolve()
          return w.then(function () { append('변경기록', [nowKst(), auth.me.name + '(화면)', '설정', '', '회사 메일: ' + nm + ' → ' + (v || '(지움)')]).catch(function () {}) })
        }).then(function () { toast(nm + ' 회사 메일 ' + (v ? '저장' : '지움')); i.disabled = false }, function (e2) { i.disabled = false; if (e2.message !== 'auth') toast('저장하지 못했어요 — ' + e2.message) })
      }
    }, function (e) { if (e.message !== 'auth') box.innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  function usersWire() {
    var box = $('#setUsers'); if (!box) return
    $('#uOpen', box).onclick = function () { window.open(shareUrl(), '_blank', 'noopener') }
    $('#uCopy', box).onclick = function () { var done = function () { toast('앱 주소를 복사했어요 — 새 사용자에게 보내 주세요') }; if (navigator.clipboard) navigator.clipboard.writeText(APP_URL).then(done, function () { prompt('앱 주소', APP_URL) }); else prompt('앱 주소', APP_URL) }
    $('#uAdd', box).onclick = function () {
      var em = $('#uEmail', box).value.trim().toLowerCase(), role = $('#uRole', box).value, mail = $('#uMail', box).checked
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { toast('이메일 주소를 확인해 주세요'); return }
      if (!confirm(em + ' 계정을 등록할까요?\n권한: ' + ROLE[role] + '\n이 계정에 영업 관리 시트가 공유되고, 그 계정으로 AI Agent 앱에 로그인할 수 있게 됩니다.' + (mail ? '\n(구글이 안내 메일을 보냅니다)' : ''))) return
      $('#uAdd', box).disabled = true
      addUser(em, role, mail).then(function () {
        $('#uEmail', box).value = ''; toast(em + ' 계정을 등록했어요 — 앱 주소를 보내 주세요'); usersBox()
      }, function (e) {
        if (e.message === 'auth') return
        // 이 로그인 권한(시트 · 앱이 만든 파일)으로 공유가 막히면 구글 시트 공유 화면을 띄운다
        toast('앱에서 바로 등록하지 못했어요 — 열린 시트에서 오른쪽 위 「공유」에 이메일을 넣어 주세요')
        window.open(shareUrl(), '_blank', 'noopener')
      }).then(function () { $('#uAdd', box).disabled = false })
    }
    box.addEventListener('change', function (e) {
      var s = e.target.closest('.ulink'); if (!s) return
      var em = s.getAttribute('data-em'), nm = s.value
      s.disabled = true
      setLink(em, nm).then(function () {
        toast(nm ? em + ' → ' + nm + ' 연결했어요' : em + ' 연결을 풀었어요')
        if (auth.me.email.toLowerCase() === em.toLowerCase()) linkMe().then(function () { shell(); go('set') }); else usersBox()
      }, function (e2) { s.disabled = false; if (e2.message !== 'auth') toast('저장하지 못했어요 — ' + e2.message) })
    })
    box.addEventListener('click', function (e) {
      var u = e.target.closest('[data-unshare]'); if (!u) return
      var em = u.getAttribute('data-em')
      if (!confirm(em + ' 계정을 뺄까요?\n이 계정은 더 이상 AI Agent 앱과 시트를 열 수 없게 됩니다.')) return
      drive('files/' + sheetId() + '/permissions/' + u.getAttribute('data-unshare') + '?supportsAllDrives=true', { method: 'DELETE' }).then(function () {
        append('변경기록', [nowKst(), auth.me.name + '(화면)', '설정', '', '계정 뺌: ' + em]).catch(function () {}); toast(em + ' 계정을 뺐어요'); usersBox()
      }, function (e2) { if (e2.message !== 'auth') { toast('앱에서 빼지 못했어요 — 열린 시트의 「공유」에서 빼 주세요'); window.open(shareUrl(), '_blank', 'noopener') } })
    })
    usersBox()
  }
  function showSettings() {
    readMany(['목록', '단계']).then(function (d) {
      if (view !== 'set') return
      var LH = d['목록'].head.filter(Boolean), LR = d['목록'].rows
      var col = function (h) { return LR.map(function (r) { return String(r[h] == null ? '' : r[h]).trim() }).filter(Boolean) }
      var cur = PREF.setList && LH.indexOf(PREF.setList) >= 0 && PREF.setList !== '담당 영업' && PREF.setList !== 'CS 인력' ? PREF.setList : '업종'
      var chip = function (h, v) { return '<span class="chip2">' + esc(v) + '<button data-ren="' + esc(v) + '" data-l="' + esc(h) + '" title="이름 바꾸기">✎</button><button data-del="' + esc(v) + '" data-l="' + esc(h) + '" title="목록에서 빼기">✕</button></span>' }
      var editor = function (h) { return '<div class="chips">' + col(h).map(function (v) { return chip(h, v) }).join('') + '</div><div class="addline"><input data-in="' + esc(h) + '" placeholder="새 값 넣기" autocomplete="off"><button class="primary" data-add="' + esc(h) + '">더하기</button></div>' }
      var st = d['단계'].rows.slice().sort(function (a, b) { return Number(a['순서']) - Number(b['순서']) })
      var views = VIEWS.filter(function (v) { return v[0] !== 'set' })
      var h = '<div class="setp">' +
        '<section class="sbox" id="setUsers"><h3>사용자(계정) 등록</h3><p class="hint">AI Agent 는 영업 관리 시트를 공유받은 Google 계정만 들어올 수 있어요. 여기서 이메일을 등록하면 그 계정에 시트(와 회의록 · 음성 폴더)가 공유되고, 그 계정으로 앱에 로그인할 수 있어요. 「편집」은 앱에서 고치기 · 지우기까지, 「보기만」은 읽기만 돼요. 「영업 · CS 인력」 에서 계정마다 「목록」 의 이름을 골라 두면, 그 계정으로 로그인했을 때 앱 안 이름(채팅 질문자 · 내 일정 · 기록 담당)이 그 이름으로 맞춰져요.</p>' +
          '<div class="addline" style="max-width:640px;flex-wrap:wrap"><input id="uEmail" type="email" placeholder="name@gmail.com" autocomplete="off" style="min-width:220px"><select id="uRole"><option value="writer">편집 — 앱에서 고치기 가능</option><option value="reader">보기만</option></select><button class="primary" id="uAdd">계정 등록</button></div>' +
          '<label class="chk"><input type="checkbox" id="uMail"> 구글 안내 메일 보내기</label>' +
          '<div class="row" style="justify-content:flex-start;gap:6px"><button id="uOpen">시트 공유 화면 열기</button><button id="uCopy">앱 주소 복사</button></div>' +
          '<div id="usersBody"><p class="muted small">등록된 계정 불러오는 중…</p></div>' +
          '<p class="hint">새 계정이 로그인할 때 「액세스 차단됨 · 앱이 테스트 중」이 뜨면, 구글 클라우드의 테스트 사용자 목록에도 그 이메일을 넣어야 해요(프로젝트 관리자만): <a href="https://console.cloud.google.com/auth/audience?project=309873215811" target="_blank" rel="noopener">테스트 사용자 등록 화면 열기</a></p></section>' +
        '<section class="sbox" id="setMail"><h3>담당자 회사 메일</h3><p class="hint">일정 · 만료 알림을 받을 메일이에요(로그인용 구글 계정과 따로). 시트 「설정」 탭 「메일:이름」 줄에 저장돼요.</p><div id="mailBody"><p class="muted small">불러오는 중…</p></div></section>' +
        '<section class="sbox" id="setRemind"><h3>알림 메일 기간</h3><p class="hint">담당자에게 알림 메일을 며칠 전에 보낼지예요(0 = 당일, 쉼표로 여러 개, 비우면 안 보냄). 매일 아침 6시, 주말 · 공휴일은 다음 일하는 날 같이. 시트 「설정」 탭 「알림:…」 줄에 저장돼요.</p><div id="remindBody"><p class="muted small">불러오는 중…</p></div></section>' +
        '<section class="sbox"><h3>영업 인력</h3><p class="hint">담당 영업 고르기 목록이에요. 사람이 오거나 떠나면 여기서 더하고 빼세요. 빼도 예전 기록의 담당 이름은 그대로 남아요. ✎로 이름을 바꾸면 다른 탭에 적힌 담당 이름도 함께 바꿀지 물어봐요. (시트 「목록」 탭 「담당 영업」 칸 — 모두 함께 씀)</p>' + editor('담당 영업') + '</section>' +
        (LH.indexOf('CS 인력') >= 0 ? '<section class="sbox"><h3>CS 인력</h3><p class="hint">CS팀 사람 목록이에요. 이슈 · CS 지원 · 일정의 담당 고르기에 영업 인력과 함께 나오고(CS 지원은 CS팀 먼저), 영업 현황 · 담당자별 집계에는 들어가지 않아요. 앱에 로그인하려면 위 「사용자(계정) 등록」에 메일도 넣어 주세요. (시트 「목록」 탭 「CS 인력」 칸)</p>' + editor('CS 인력') + '</section>' : '') +
        '<section class="sbox"><h3>고르기 목록</h3><p class="hint">입력 창의 고르기 상자에 나오는 값이에요(시트 「목록」 탭). 유지보수 상태 · 캘린더는 화면 계산에 쓰여 여기서는 못 바꿔요.</p>' +
        '<select id="setList">' + LH.filter(function (x) { return x !== '담당 영업' && x !== 'CS 인력' && LOCKED.indexOf(x) < 0 }).map(function (x) { return '<option' + (x === cur ? ' selected' : '') + '>' + esc(x) + '</option>' }).join('') + '</select>' + editor(cur) + '</section>' +
        '<section class="sbox"><h3>영업기회 등급 · 수주율</h3><p class="hint">등급별 기대 순매출 = 순매출 × 수주율. 저장하면 영업기회 화면 계산이 바로 바뀌어요(시트 「단계」 탭).</p><div class="tw"><table class="tbl"><tr><th>등급</th><th>구분</th><th>수주율(%)</th><th>설명</th></tr>' +
        st.map(function (x) { return '<tr><td><span class="badge b-' + bc(x['단계']) + '">' + esc(x['단계']) + '</span></td><td>' + esc(x['구분']) + '</td><td><input class="prob" type="number" min="0" max="100" data-srow="' + x._row + '" value="' + esc(x['확률(%)']) + '" style="width:80px"></td><td class="wrap">' + esc(x['설명'] || '') + '</td></tr>' }).join('') +
        '</table></div><div class="row"><button class="primary" id="saveProb">수주율 저장</button></div></section>' +
        '<section class="sbox"><h3>메뉴 · 시작 화면 <small class="muted">(이 기기만)</small></h3><p class="hint">끈 메뉴는 왼쪽(아래) 메뉴에서 숨겨져요. 설정은 늘 보여요.</p><div class="chks">' +
        views.map(function (v) { return '<label class="chk"><input type="checkbox" data-nav="' + v[0] + '"' + ((PREF.navHide || {})[v[0]] ? '' : ' checked') + '> ' + esc(v[1]) + '</label>' }).join('') + '</div>' +
        '<label class="fl">앱을 열면 <select id="home">' + views.map(function (v) { return '<option value="' + v[0] + '"' + ((PREF.home || 'chat') === v[0] ? ' selected' : '') + '>' + esc(v[1]) + '</option>' }).join('') + '</select> 화면부터</label></section>' +
        '<section class="sbox" id="setDash"><h3>현황에 보일 것 <small class="muted">(이 기기만)</small></h3><p class="hint">필요한 하위 탭과 부분만 켜 두세요.</p><div class="chks">' +
        DTABS.map(function (x) { return '<label class="chk"><input type="checkbox" data-dt="' + x[0] + '"' + (dOn(x[0]) ? ' checked' : '') + '> ' + esc(x[1]) + '</label>' }).join('') + '</div><div class="chks">' +
        DPARTS.map(function (x) { return '<label class="chk"><input type="checkbox" data-dp="' + x[0] + '"' + (pOn(x[0]) ? ' checked' : '') + '> ' + esc(x[1]) + '</label>' }).join('') + '</div>' +
        '<label class="fl">연도별 통계는 <input id="dFrom" type="number" min="2010" max="2100" value="' + esc(PREF.dFrom || 2010) + '" style="width:90px"> 년부터</label></section>' +
        '</div>'
      $('#main').innerHTML = h
      var m = $('#main')
      var writeCol = function (hname, vals) {
        var j0 = d['목록'].head.indexOf(hname), n = Math.max(LR.length, vals.length), body = []
        for (var i = 0; i < n; i++) body.push([vals[i] == null ? '' : vals[i]])
        return api('/values/' + rng('목록', colA(j0) + '2:' + colA(j0) + (n + 1)) + '?valueInputOption=RAW', { method: 'PUT', body: { values: body } }).then(function () { lists = null })
      }
      var logC = function (t) { append('변경기록', [nowKst(), auth.me.name + '(화면)', '목록', '', t]).catch(function () {}) }
      var fail = function (e2) { if (e2.message !== 'auth') toast('저장하지 못했어요 — ' + e2.message) }
      m.onclick = function (e) {
        var a = e.target.closest('[data-add]'), dl = e.target.closest('[data-del]'), rn = e.target.closest('[data-ren]')
        if (a) {
          var hn = a.getAttribute('data-add'), inp = m.querySelector('[data-in="' + hn + '"]'), v = inp.value.trim()
          if (!v) return
          if (col(hn).indexOf(v) >= 0) { toast('이미 있어요'); return }
          writeCol(hn, col(hn).concat([v])).then(function () { logC('목록 「' + hn + '」에 더함: ' + v); toast('「' + v + '」을(를) 더했어요'); showSettings() }, fail)
        }
        if (dl) {
          var hn2 = dl.getAttribute('data-l'), v2 = dl.getAttribute('data-del')
          if (!confirm('「' + v2 + '」을(를) ' + hn2 + ' 목록에서 뺄까요?\n예전 기록에 적힌 값은 그대로 남아요.')) return
          writeCol(hn2, col(hn2).filter(function (x) { return x !== v2 })).then(function () { logC('목록 「' + hn2 + '」에서 뺌: ' + v2); toast('뺐어요'); showSettings() }, fail)
        }
        if (rn) {
          var hn3 = rn.getAttribute('data-l'), v3 = rn.getAttribute('data-ren'), nv = prompt('「' + v3 + '」의 새 이름', v3)
          if (!nv || !(nv = nv.trim()) || nv === v3) return
          var use = LIST_USE[hn3] || []
          var both = use.length && confirm('다른 탭에 적힌 「' + v3 + '」도 모두 「' + nv + '」로 바꿀까요?\n(' + use.map(function (u) { return u[0] + ' · ' + u[1] }).join(', ') + ')\n취소를 누르면 목록만 바꿔요.')
          writeCol(hn3, col(hn3).map(function (x) { return x === v3 ? nv : x })).then(function () {
            logC('목록 「' + hn3 + '」 이름 바꿈: ' + v3 + ' → ' + nv)
            if (!both) return 0
            var tabs = {}; use.forEach(function (u) { (tabs[u[0]] = tabs[u[0]] || []).push(u[1]) })
            return Object.keys(tabs).reduce(function (p, t) { return p.then(function (k) { return renameEverywhere(null, v3, nv, [t], tabs[t]).then(function (k2) { return k + k2 }, function () { return k }) }) }, Promise.resolve(0))
          }).then(function (k) { toast('바꿨어요' + (k ? ' — 다른 탭 ' + k + '곳도' : '')); showSettings() }, fail)
        }
      }
      usersWire(); mailBox(); remindBox()
      $('#setList').onchange = function () { PREF.setList = this.value; savePref(); showSettings() }
      $('#saveProb').onclick = function () {
        var pc = colA(d['단계'].head.indexOf('확률(%)'))
        var data = Array.prototype.map.call(m.querySelectorAll('.prob'), function (x) { return { range: "'단계'!" + pc + x.getAttribute('data-srow'), values: [[Number(x.value) || 0]] } })
        api('/values:batchUpdate', { method: 'POST', body: { valueInputOption: 'RAW', data: data } }).then(function () { lists = null; append('변경기록', [nowKst(), auth.me.name + '(화면)', '단계', '', '수주율 고침']).catch(function () {}); toast('수주율을 저장했어요') }, fail)
      }
      Array.prototype.forEach.call(m.querySelectorAll('[data-nav]'), function (x) { x.onchange = function () { PREF.navHide = PREF.navHide || {}; PREF.navHide[x.getAttribute('data-nav')] = !x.checked; savePref(); shell(); go('set') } })
      $('#home').onchange = function () { PREF.home = this.value; savePref(); toast('다음에 열 때 이 화면부터 보여요') }
      Array.prototype.forEach.call(m.querySelectorAll('[data-dt]'), function (x) { x.onchange = function () { PREF.dHide = PREF.dHide || {}; PREF.dHide[x.getAttribute('data-dt')] = !x.checked; savePref() } })
      Array.prototype.forEach.call(m.querySelectorAll('[data-dp]'), function (x) { x.onchange = function () { PREF.pHide = PREF.pHide || {}; PREF.pHide[x.getAttribute('data-dp')] = !x.checked; savePref() } })
      $('#dFrom').onchange = function () { PREF.dFrom = Number(this.value) || 2010; savePref() }
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#main').innerHTML = '<p class="err">' + esc(e.message) + '</p>' })
  }
  // 고객 나눔 한 줄 — 전체 고객 = 계약 중 + 기간 만료 + 무상 + 미계약 + 유지보수 기록 없음(대시보드 탭 핵심 숫자에서)
  function kpiName(s) { return String(s || '').replace(/^유지보수 미계약(\s*\(.*\))?$/, MLABEL['미계약']) }  // (카드 이름 — 유지보수 · 고객 탭 필터와 같게)
  function custSplit(kp) {
    var row = function (pre) { return (kp || []).filter(function (x) { return String(x[0]).indexOf(pre) === 0 })[0] }
    var v = function (pre) { var r = row(pre); return r ? Number(String(r[1]).replace(/[^\d.-]/g, '')) || 0 : null }
    var all = v('전체 고객'), pre = v('(고객 아님)'), parts = [['유지보수 중', v('유지보수 중')], ['기간 만료', v('기간 만료')], ['미계약 (종료)', v('유지보수 미계약')], ['납품 중', v('납품 중')]].filter(function (p, i) { return i < 3 || p[1] })
    if (all == null || parts.some(function (p) { return p[1] == null })) return ''
    var sum = parts.reduce(function (a, p) { return a + p[1] }, 0)
    return '<p class="hint">전체 고객 ' + all + '곳 = ' + parts.map(function (p) { return p[0] + ' ' + p[1] }).join(' + ') + (sum === all ? '' : ' (합 ' + sum + ' — 맞지 않음, 확인 필요)') +
      '. 유지보수 중 = 유상 계약 중 + 무상. 종료일이 지나면(새 계약이 없으면) 기간 만료로 저절로 넘어가요. 미계약 (종료) = 제품은 샀지만 유지보수를 안 하는 곳(무상이 끝나고 3년 넘게 전환 안 함 포함).' + (pre ? ' 영업기회만 있는 ' + pre + '곳(구매 전)은 아직 고객이 아니라 빼고 셉니다 — 계약으로 넘어가면 저절로 고객이 돼요.' : '') + '</p>'
  }
  function showSummary() {
    var R = ['A3:B3', 'A6:C15', 'E5:H12', 'A17:D30', 'E17:G24', 'E26:G40', 'J5:O80']
    api('/values:batchGet?' + R.map(function (a) { return 'ranges=' + rng('대시보드', a) }).join('&') + '&valueRenderOption=FORMATTED_VALUE').then(function (j) {
      if (view !== 'dash') return
      var V = (j.valueRanges || []).map(function (x) { return (x.values || []).filter(function (r) { return r.some(function (c) { return String(c).trim() }) }) })
      var table = function (rows, title, foot) {
        if (!rows.length) return ''
        return '<h4>' + esc(title) + '</h4><table class="tbl"><tr>' + rows[0].map(function (c) { return '<th>' + esc(c) + '</th>' }).join('') + '</tr>' +
          rows.slice(1).map(function (r, i) { return '<tr' + (foot && i === rows.length - 2 ? ' class="tot"' : '') + '>' + rows[0].map(function (_, k) { return '<td>' + esc(r[k] == null ? '' : r[k]) + '</td>' }).join('') + '</tr>' }).join('') + '</table>'
      }
      var year = (V[0][0] || [])[1] || ''
      var html = '<div class="dash"><div class="kpi">' + V[1].map(function (r) { return '<div><span>' + esc(kpiName(r[0])) + '</span><b>' + esc(r[1]) + '<small>' + esc(r[2] || '') + '</small></b></div>' }).join('') + '</div>' + custSplit(V[1])
      html += table(V[2], '등급별 유지보수(유지보수 중)', true)
      html += table(V[3].map(function (r, i) { return i === 0 ? ['월', '발행 완료', '발행 전', '합계'] : r }), year + '년 월별 유지보수 세금계산서', true)
      html += table(V[4], '담당 영업별')
      html += table(V[5], '업종별')
      var renew = V[6].slice(1)
      html += renew.length ? table(renew, '갱신 챙길 유지보수(종료 90일 안 · 지난 것)') : ''
      html += '<p class="hint">시트 「대시보드」 탭의 계산 결과예요. 장부를 고치면 저절로 바뀝니다.</p></div>'
      $('#dbody').innerHTML = html
    }, function (e) { if (e.message !== 'auth' && e.message !== 'access') $('#dbody').innerHTML = '<p class="err">「대시보드」 탭을 읽지 못했어요 — ' + esc(e.message) + '</p>' })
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
  // 홈 화면 앱(PWA) — 서비스 워커. 새 판이 올라오면: 입력 창이 열려 있지 않을 때만 새로고침(적던 내용을 잃지 않게), 아니면 알려만 준다
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    var hadSW = !!navigator.serviceWorker.controller, reloaded = false
    navigator.serviceWorker.register('sw.js', { scope: './' }).then(function (reg) {
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () {}) })
    }).catch(function () {})
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!hadSW || reloaded) { hadSW = true; return }
      if (document.querySelector('.sheet') || (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) { toast('새 판이 나왔어요 — 저장한 뒤 화면을 새로고침해 주세요'); return }
      reloaded = true; location.reload()
    })
  }
  // 기능 점검(tools/check.py)용 — 시험 페이지가 window.SA_TEST 를 두면 로그인 · 화면 시작 없이 함수만 내준다
  if (window.SA_TEST) { window.SA_TEST.api = { lapseCalc: lapseCalc, lapseYears: lapseYears, lapseView: lapseView, lapseAoa: lapseAoa, kindsOf: kindsOf, tcoPlan: tcoPlan, tcoRows: tcoRows, fitem: fitem, fmark: fmark, freset: freset, doneBox: doneBox, billDoneList: billDoneList, billPlan: billPlan, billEdit: billEdit, sameBill: sameBill, fcAoa: fcAoa, domSheets: domSheets, freeRowFor: freeRowFor, freeEnd: freeEnd, remindDays: remindDays, autoDeadlines: autoDeadlines, markDlv: markDlv, prodGroups: prodGroups, inPeriod: inPeriod, prodCatalog: prodCatalog, prodSplit: prodSplit, prodPicker: prodPicker, prodWire: prodWire, mailOf: mailOf, freshView: freshView, getModes: function () { return [billMode, mMode, calMonth, dMode, !!FST['수금']] }, setModes: function () { billMode = 'list'; mMode = 'fc'; calMonth = '2025-01'; dMode = 'x'; FST['수금'] = { v: {} } }, billVat: billVat, setCalMonth: function (m) { calMonth = m }, billGrid: billGrid, billDoneDay: billDoneDay, billShow: billShow, billLate: billLate, bizDay: bizDay, scheduleActivity: scheduleActivity, personColor: personColor, calHead: calHead, setHols: setHols, monthGrid: monthGrid, custSplit: custSplit, newMaint: newMaint, deliveredRows: deliveredRows, markDlv: markDlv, FLABEL: FLABEL, REQ: REQ, COND: COND, mergeTargets: mergeTargets, mergePreset: mergePreset, winLoss: winLoss, wonContract: wonContract, buyers: buyers, devReal: devReal, staff: staff, exportAoa: exportAoa, fileKind: fileKind, markM: markM, mlabel: mlabel, jumpLinks: jumpLinks, fmtAnswer: fmtAnswer, isBuild: isBuild, cbOf: cbOf, cbWait: cbWait, cbSplit: cbSplit, cbCheck: cbCheck, cbText: cbText, cbContact: cbContact, cbHeld: cbHeld, kpiName: kpiName, mopt: mopt, MORDER: MORDER, MRANK: MRANK, billInfo: billInfo, billItem: billItem, seqNext: seqNext, dropOk: dropOk, dropSetup: dropSetup, confirmUpload: confirmUpload, sendFiles: sendFiles, pendingFiles: function () { return pending }, setView: function (v) { view = v }, doneBox: doneBox, billOrigDate: billOrigDate, attList: attList, fileChips: fileChips, fileQuestion: fileQuestion, linkedName: linkedName, linkKey: linkKey, personLegend: personLegend, billOpen: billOpen, chatMine: chatMine, maintOwners: maintOwners, billKind: billKind, mtags: mtags, billGrid: billGrid, billSum: billSum, korDate: korDate, planRows: planRows, fcCalc: fcCalc, fcBase: fcBase, statPL: statPL, statCust: statCust, svgBars: svgBars, statView: statView, gp: gp, fcView: fcView, partnerStat: partnerStat, mailBook: mailBook, mailsIn: mailsIn, checkRows: checkRows, PREF: PREF, setD: function (m, e) { dMode = m; dEst = !!e }, custRows: custRows, planMerge: planMerge, custMerge: custMerge, ymOf: ymOf, yearAfter: yearAfter, colA: colA, bc: bc, FORM: FORM, PICK_BY: PICK_BY, csMatch: csMatch, bidMatch: bidMatch, bidGroups: bidGroups, oppTable: oppTable, today: today }; return }
  if (!takeRedirect()) start()
})()
