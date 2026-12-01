'use strict';
/* 콩알집
   - 예정일의 해 = 마을. 마을 안은 벚꽃 언덕·해바라기 들판 같은 테마 장소 6곳이고, 엄마가 살 곳을 골라요.
   - 엄마가 집을 짓고 초대 링크를 보내면, 가족은 이름만 적고 들어와 선물·편지를 남기고 집을 함께 꾸며요.
   - 모두의 광장: 모든 마을 사람이 모이는 곳. 제휴 가게 자리가 있어요.
   - 지금 같은 곳에 있는 사람들은 실시간으로 같이 걸어요(저장 안 함). 선물·꾸미기·편지는 저장돼요. */
if (!window.THREE) { document.getElementById('err').hidden = false; throw new Error('three'); }
const $ = id => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let toastT = 0;
function toastOnce(k, t, ms) { let seen = false; try { seen = localStorage.getItem('bv_tip_' + k) === '1'; localStorage.setItem('bv_tip_' + k, '1'); } catch { } if (!seen) toast(t, ms); }
function toast(t, ms = 2600) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), ms); }
const BAD = ['씨발', '시발', '씨팔', '시팔', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '븅신', '개새끼', '개새', '좆', '존나', '졸라', 'ㅈㄴ', '지랄', 'ㅈㄹ', '닥쳐', '엿먹', '느금', '니애미', '니엄마', '창녀', '죽어라', '미친놈', '미친년', 'fuck', 'shit', 'bitch'];
const BAD_RE = new RegExp(BAD.map(w => [...w].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\d_.~!*-]{0,2}')).join('|'), 'gi');
const clean = t => String(t || '').replace(BAD_RE, m => '♡'.repeat(Math.min(3, [...m.replace(/[\s\d_.~!*-]/g, '')].length)));
const errText = (e, d) => (e && /[가-힣]/.test(e.message || '') ? e.message.replace(/^.*?:\s*/, '') : d);
// 계절 행사: 11/25~1/6 크리스마스 (주소에 ?season=xmas 를 붙이면 미리 볼 수 있어요)
const SEASON = (() => { const q = new URLSearchParams(location.search).get('season'); if (q !== null) return q; const d = new Date(Date.now() + 9 * 3600e3), m = d.getUTCMonth() + 1, day = d.getUTCDate(); if ((m === 11 && day >= 25) || m === 12 || (m === 1 && day <= 6)) return 'xmas'; return ''; })();
const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1); return (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) ? a : b; };

/* ---------- Supabase ---------- */
const PINGED = new Set();
function ping(kind) { if (PINGED.has(kind) || typeof sb === 'undefined' || !sb || !myUid) return; PINGED.add(kind); sb.rpc('bv_ping', { p_kind: kind }).then(() => {}, () => PINGED.delete(kind)); }
const SB_URL = 'https://wagwdnoqcvrumpjxypov.supabase.co';
const SB_KEY = 'sb_publishable_6C1i4Rkzzqlyps9bmlrhWQ_nyXk-atm';   // 공개용 키. 실제 권한은 DB의 RLS가 정해요
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null;
/* 오류 자동 수집: 같은 오류는 한 번만, 한 화면에서 최대 8개 */
{ const seen = new Set(); const send = (msg, src) => { try { msg = String(msg || '').slice(0, 400); if (!sb || !msg || seen.size >= 8 || seen.has(msg)) return; if (/ResizeObserver|Script error\.?$|extension:\/\//i.test(msg + ' ' + src)) return; seen.add(msg); sb.rpc('bv_log_error', { p_msg: msg, p_src: String(src || '').slice(0, 300), p_ua: navigator.userAgent.slice(0, 200) }).then(() => { }, () => { }); } catch { } };
  window.addEventListener('error', e => send(e.message, (e.filename || '').split('/').pop() + ':' + e.lineno + ':' + e.colno));
  window.addEventListener('unhandledrejection', e => { const r = e.reason; send(r && (r.message || r.toString && r.toString()) || 'promise', r && r.stack ? String(r.stack).split('\n')[1] || '' : ''); }); }
let myUid = null;
async function ensureAuth() {
  if (myUid) return myUid;
  const { data: s } = await sb.auth.getSession();
  if (s && s.session) {   // 저장된 계정이 서버에서 지워졌으면(초기화 등) 새로 시작해요
    const { data: u, error: ue } = await sb.auth.getUser();
    if (u && u.user) { myUid = u.user.id; authFrom(u.user); return myUid; }
    if (ue && (ue.status === 401 || ue.status === 403 || /not.*found|does not exist|invalid/i.test(ue.message || ''))) { try { await sb.auth.signOut({ scope: 'local' }); } catch { } }
    else { myUid = s.session.user.id; return myUid; }   // 잠깐 연결이 안 될 때는 그대로 써요
  }
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw error; myUid = data.user.id; authFrom(data.user); return myUid;
}
/* ---------- 💬 카카오 연결: 사진을 올리기 전에 계정을 지켜요 (지금 쓰던 기록은 그대로 이어져요) ---------- */
const AUTH = { anon: true, kakao: false, name: '' }, KAKAO = { ready: null };
function authFrom(user) { if (!user) return; AUTH.anon = !!user.is_anonymous; AUTH.kakao = (user.identities || []).some(i => i.provider === 'kakao'); const md = user.user_metadata || {}; AUTH.name = md.name || md.full_name || md.nickname || md.preferred_username || ''; }
async function kakaoReady() {
  if (KAKAO.ready !== null) return KAKAO.ready;
  try { const r = await fetch(SB_URL + '/auth/v1/settings', { headers: { apikey: SB_KEY } }); const j = await r.json(); KAKAO.ready = !!(j.external && j.external.kakao); } catch { KAKAO.ready = false; }
  return KAKAO.ready;
}
async function kakaoConnect(after, fresh) {
  try { localStorage.setItem('bv_after_login', after || 'hi'); } catch { }
  const redirectTo = location.origin + location.pathname;
  if (!fresh && myUid && AUTH.anon) { const { error } = await sb.auth.linkIdentity({ provider: 'kakao', options: { redirectTo } }); if (error) toast(errText(error, '카카오 연결을 시작하지 못했어요')); return; }
  const { error } = await sb.auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo } }); if (error) toast(errText(error, '카카오 로그인을 시작하지 못했어요'));
}
// 사진을 올리려는 순간: 아직 카카오 연결 전이면 먼저 지켜요
function openProtect(after) {
  const ov = popup('protect', `<header><b>🔒 앨범 지키기</b><button type="button" data-x>닫기</button></header><div class="protect"><div class="big">📷💛</div><p><b>사진은 다시 찍을 수 없으니까요.</b><br>카카오로 한 번만 연결해 주세요.</p><ul><li>폰을 바꾸거나 인터넷 기록을 지워도 <b>앨범이 그대로</b> 남아요</li><li>지금까지 만든 집, 대화, 기록도 <b>모두 그대로</b> 이어져요</li><li>카카오 이름과 프로필만 받아요. 다른 사람에게 보이지 않아요</li></ul><button type="button" class="kakao" id="pkGo"><span aria-hidden="true">💬</span> 카카오로 연결하기</button><p class="fine" style="margin-top:8px">사진 올리기를 뺀 모든 기능은 연결 없이도 쓸 수 있어요.</p></div>`);
  ov.querySelector('#pkGo').onclick = () => { ping('kakao_try'); kakaoConnect(after); };
}
// 카카오에서 돌아왔을 때
async function kakaoReturn() {
  const q = new URLSearchParams(location.search + '&' + location.hash.replace(/^#/, '')), code = q.get('error_code') || '', err = q.get('error_description') || q.get('error') || '';
  let after = ''; try { after = localStorage.getItem('bv_after_login') || ''; localStorage.removeItem('bv_after_login'); } catch { }
  if (err) { history.replaceState(null, '', location.pathname);
    if (/identity_already_exists|already.*linked|already been linked/i.test(code + ' ' + err)) {
      const ov = popup('kexist', `<header><b>💬 이미 연결된 카카오 계정이에요</b><button type="button" data-x>닫기</button></header><p class="sub">이 카카오 계정은 이미 콩알집에 쓰던 기록이 있어요. 그 계정으로 로그인하면 <b>예전 집과 앨범</b>이 보여요.</p><p class="sub">${myHouses.size ? '⚠️ 이 기기에서 방금 새로 만든 집은 카카오 계정에 옮겨지지 않아요.' : ''}</p><button type="button" class="kakao" id="keGo">💬 그 계정으로 로그인</button>`);
      ov.querySelector('#keGo').onclick = () => kakaoConnect('hi', true); return;
    }
    if (after) toast('카카오 연결을 마치지 못했어요. 다시 한 번 해 주세요', 3500); return;
  }
  if (!after) return;
  const { data } = await sb.auth.getUser(); if (data && data.user) authFrom(data.user);
  if (AUTH.kakao) { ping('kakao_ok'); toast(`💬 카카오 연결 완료${AUTH.name ? ` · ${clean(AUTH.name)}님` : ''}! 이제 앨범이 안전하게 지켜져요`, 3800); if (after === 'upload') setTimeout(() => { if (mainRec()) openUpload(); }, 2600); }
}

/* ---------- 주수 ---------- */
const DAY = 86400000;
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const parseDue = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function weekInfo(due) { const left = Math.round((parseDue(due) - today0()) / DAY), gone = 280 - left; return { left, w: Math.max(0, Math.floor(gone / 7)), d: Math.max(0, gone % 7) }; }
const SIZES = { 7: '블루베리', 8: '라즈베리', 9: '체리', 10: '딸기', 11: '무화과', 12: '라임', 13: '레몬', 14: '복숭아', 15: '사과', 16: '아보카도', 17: '배', 18: '파프리카', 19: '망고', 20: '바나나', 21: '당근', 22: '파파야', 23: '자몽', 24: '옥수수', 25: '콜리플라워', 26: '양상추', 27: '브로콜리', 28: '가지', 29: '단호박', 30: '양배추', 31: '코코넛', 32: '배추', 33: '파인애플', 34: '멜론', 35: '허니듀 멜론', 36: '로메인 상추', 37: '근대', 38: '호박', 39: '수박' };
const sizeOf = w => SIZES[Math.min(39, Math.max(7, w))];
const ddayText = due => { const { left } = weekInfo(due); return left > 0 ? 'D-' + left : left === 0 ? 'D-day' : '곧 만나요'; };

/* ---------- 3D 무대: 눈부시지 않게 차분한 오후빛 ---------- */
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .92;
const SKY = '#8fb9cc';
const scene = new THREE.Scene(); scene.background = new THREE.Color(SKY); scene.fog = new THREE.Fog(SKY, 40, 105);
const camera = new THREE.PerspectiveCamera(48, 1, .1, 400);
const hemi = new THREE.HemisphereLight('#f3ead8', '#58744c', .62); scene.add(hemi);
{ const PL = THREE.PointLight; THREE.PointLight = class extends PL { constructor(...a) { super(...a); if (!THREE.__noPool) { this.layers.disable(0); this.userData.pooled = true; (window.__plights = window.__plights || []).push(this); } } }; }
const sun = new THREE.DirectionalLight('#ffe7c4', .78); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 }); scene.add(sun, sun.target);
const matCache = new Map();
const M = c => { const k = 'f' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: .9, flatShading: true })); return matCache.get(k); };
const neonMat = c => { const k = 'n' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshBasicMaterial({ color: c, toneMapped: false })); return matCache.get(k); };
const S = (c, o) => { if (o) return new THREE.MeshStandardMaterial({ color: c, roughness: .75, ...o }); const k = 's' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: .75 })); return matCache.get(k); };
const toonGrad = (() => { const t = new THREE.DataTexture(new Uint8Array([110, 185, 255]), 3, 1, THREE.LuminanceFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
const hairSide = c => { const k = 'h' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshToonMaterial({ color: c, gradientMap: toonGrad, side: THREE.DoubleSide })); return matCache.get(k); };
const TN = c => { const k = 't' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshToonMaterial({ color: c, gradientMap: toonGrad })); return matCache.get(k); };
const mesh = (g, m, x = 0, y = 0, z = 0, parent) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (parent) parent.add(o); return o; };
function shadows(g, cast = true) { g.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = true; } }); return g; }
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 56 : 46; camera.updateProjectionMatrix(); document.documentElement.style.setProperty('--hudH', (($('hud') && $('hud').offsetHeight) || 82) + 14 + 'px'); }
addEventListener('resize', resize);
function textTex(lines, w, h, bg, fg, size) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.beginPath(); if (g.roundRect) g.roundRect(0, 0, w, h, 24); else g.rect(0, 0, w, h); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { let fs = i === 0 ? size : Math.round(size * .62); g.font = '400 ' + fs + 'px "Jua", sans-serif'; const mw = g.measureText(l).width; if (mw > w * .9) { fs = Math.floor(fs * w * .9 / mw); g.font = '400 ' + fs + 'px "Jua", sans-serif'; } g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.05); });
  return new THREE.CanvasTexture(c);
}
function vertTex(text, w, h, bg, fg) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.beginPath(); if (g.roundRect) g.roundRect(0, 0, w, h, 20); else g.rect(0, 0, w, h); g.fill();
  const ch = [...text.replace(/\s+/g, '')], fs = Math.min(w * .72, (h * .9) / ch.length);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '400 ' + Math.floor(fs) + 'px "Jua", sans-serif';
  ch.forEach((t, i) => g.fillText(t, w / 2, h / 2 + (i - (ch.length - 1) / 2) * fs * 1.02));
  return new THREE.CanvasTexture(c);
}
const signMesh = (lines, w, h, bg = '#fbf3e6', fg = '#5a3e4e') => mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textTex(lines, Math.round(w * 160), Math.round(h * 160), bg, fg, Math.round(h * 160 * (lines.length > 1 ? .42 : .6))), toneMapped: false }));

/* ---------- 마을 배치: 장소 6곳이 남→북으로 한 줄씩. DB의 lane 1~6은 큰길 왼쪽, 7~12는 같은 장소의 오른쪽 ---------- */
const PLACES = [
  { n: '벚꽃 언덕', e: '🌸', tc: ['#e09aa8', '#f0b8c8', '#e8a7b6'], sign: '#f3c7cf' },
  { n: '해바라기 들판', e: '🌻', tc: ['#78ad60', '#9cc46a', '#5f9a5a'], sign: '#f6dc80' },
  { n: '숲속 오솔길', e: '🌲', tc: ['#3f7a4e', '#4f8a58', '#5f9a5a'], sign: '#b9d8a8', pine: true },
  { n: '별빛 호수', e: '⭐', tc: ['#69a57a', '#78ad60', '#8fb8a8'], sign: '#b9cdee' },
  { n: '단풍 마을', e: '🍁', tc: ['#e0884a', '#d9663e', '#e8b04a'], sign: '#f2b48a' },
  { n: '구름 목장', e: '☁️', tc: ['#78ad60', '#8cbf70', '#69a57a'], sign: '#e6ecf2' }
];
const placeOf = lane => PLACES[(lane - 1) % 6];
const ROW_GAP = 40, ROW0 = -30, LOT = 20, LOT0 = 20;   // 장소 사이·집 사이를 넉넉하게 (장소를 더 늘릴 수 있게)
const rowZ = lane => ROW0 - ((lane - 1) % 6) * ROW_GAP;
const side = lane => (lane <= 6 ? -1 : 1);
const housePos = h => ({ x: side(h.lane) * (LOT0 + h.slot * LOT), z: rowZ(h.lane) });
const streetZ = lane => rowZ(lane) + 12.2;
const WX = 230, WZ0 = ROW0 - 5 * ROW_GAP - 18, WZ1 = 44;
const POND = { x: 0, z: 22, r: 7 };
const GATE = { x: 0, z: 40 };   // 광장 가는 길
const MOM = { x: -21, z: 25 };   // 엄마들 사랑방 (문은 동쪽, 큰길을 봐요)
const solids = [];
const BENCHES = [[-6.8, 30.5], [6.8, 30.5], [-9.5, 17]];

const treeParts = { trunk: new THREE.CylinderGeometry(.18, .26, 1.6, 6), leaf: [new THREE.IcosahedronGeometry(1.25, 0), new THREE.IcosahedronGeometry(.85, 0), new THREE.IcosahedronGeometry(.9, 0)] };
/* ---------- 3D 모델 (KayKit, CC0 · Kay Lousberg): 기본 도형을 먼저 보여주고, 모델이 오면 바꿔 끼워요 ---------- */
const KK = { cache: {}, loader: null };
function kkLoad(name) {
  if (!THREE.GLTFLoader) return Promise.reject(); if (!KK.loader) KK.loader = new THREE.GLTFLoader();
  return KK.cache[name] || (KK.cache[name] = new Promise((ok, no) => KK.loader.load(`models/kk/${name}.gltf`, gl => { gl.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; const m = o.material; if (m && m.map) { m.map.encoding = THREE.LinearEncoding; m.map.needsUpdate = true; } if (m) { m.metalness = 0; m.roughness = Math.max(.7, m.roughness || .7); } } }); ok(gl.scene); }, undefined, no)));
}
// spec: [모델 이름, 가로 크기(m), 돌리기(라디안), 기준: 'w'(가로)·'h'(높이)]
function kkSwap(g, spec) {
  const [name, size, ry = 0, by = 'w'] = spec;
  kkLoad(name).then(src => {
    const o = src.clone(true); o.rotation.y = ry; const box = new THREE.Box3().setFromObject(o), sz = box.getSize(new THREE.Vector3());
    const k = by === 'h' ? size / (sz.y || 1) : size / (Math.max(sz.x, sz.z) || 1); o.scale.setScalar(k);
    const b2 = new THREE.Box3().setFromObject(o), c = b2.getCenter(new THREE.Vector3()); o.position.set(-c.x, -b2.min.y, -c.z);
    const keep = g.children.filter(ch => ch.userData && ch.userData.keep); g.clear(); keep.forEach(ch => g.add(ch)); g.add(o);
  }).catch(() => { });
}
const KK_ITEMS = { shelf: ['shelf_B_large_decorated', 1.25], rug: ['rug_oval_A', 2.2], lampf: ['lamp_standing', 1.75, 0, 'h'], drawer: ['cabinet_medium_decorated', 1.05], plant: ['cactus_medium_A', 1.0, 0, 'h'],
  armchair: ['armchair_pillows', 1.1], couch2: ['couch', 2.0], tablelow: ['table_low', 1.2], lamptable: ['lamp_table', .6, 0, 'h'], books: ['book_set', .6], framest: ['pictureframe_standing_A', .5, 0, 'h'], striperug: ['rug_rectangle_stripes_A', 2.4], pillow: ['pillow_A', .6] };
function tree(x, z, k, c, parent = scene, solid = true) { const g = new THREE.Group(); mesh(treeParts.trunk, M('#8a6044'), 0, .8, 0, g); [[0, 2.1, 0], [.6, 1.7, .2], [-.55, 1.8, -.1]].forEach(([a, b, d], i) => mesh(treeParts.leaf[i], M(c), a, b, d, g)); g.scale.setScalar(k); g.position.set(x, 0, z); parent.add(shadows(g)); if (solid) solids.push({ x, z, r: 1 * k }); return g; }
const TC = ['#5f9a5a', '#78ad60', '#e09aa8', '#69a57a'];
function bench(x, z, ry = 0, parent = scene) { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(2, .12, .6), M('#b07e57'), 0, .55, 0, g); mesh(new THREE.BoxGeometry(2, .5, .1), M('#b07e57'), 0, .85, -.25, g); [-.8, .8].forEach(lx => mesh(new THREE.BoxGeometry(.1, .55, .5), M('#6a4e3e'), lx, .27, 0, g)); g.position.set(x, 0, z); g.rotation.y = ry; parent.add(shadows(g)); kkSwap(g, ['bench', 2.1, Math.PI]); return g; }

function pine(x, z, k, c, parent = scene) { const g = new THREE.Group(); mesh(treeParts.trunk, M('#7a5038'), 0, .8, 0, g); [[1.5, 2.2, 1.6], [1.15, 1.8, 2.6], [.75, 1.4, 3.5]].forEach(([r, h, y]) => mesh(new THREE.ConeGeometry(r, h, 7), M(c), 0, y, 0, g)); g.scale.setScalar(k); g.position.set(x, 0, z); parent.add(shadows(g)); solids.push({ x, z, r: .9 * k }); return g; }
function landmark(pi, x, z) {
  const g = new THREE.Group(); g.position.set(x, 0, z); scene.add(g);
  if (pi === 0) { const t = tree(0, 0, 2.1, '#f0b8c8', g, false); solids.push({ x, z, r: 1.6 }); for (let k = 0; k < 30; k++) mesh(new THREE.CircleGeometry(.12, 5), new THREE.MeshBasicMaterial({ color: '#f6c8d4' }), (Math.random() - .5) * 6, .04, (Math.random() - .5) * 6, g).rotation.x = -Math.PI / 2; }
  else if (pi === 1) { for (let k = 0; k < 9; k++) { const f = itemMesh('sunflower'); f.scale.setScalar(1.5 + (k % 3) * .2); f.position.set((k % 3 - 1) * 1.3, 0, (Math.floor(k / 3) - 1) * 1.3); g.add(f); } solids.push({ x, z, r: 2 }); }
  else if (pi === 2) { [[0, 0, 1.5], [1.6, .8, 1.1], [-1.4, 1, 1.2]].forEach(([a, b, k]) => { pine(x + a, z + b, k, '#3f7a4e'); }); const mu = new THREE.Group(); mesh(new THREE.CylinderGeometry(.18, .22, .5, 8), M('#f3e7d4'), 0, .25, 0, mu); const cap = mesh(new THREE.SphereGeometry(.45, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), S('#e2826b'), 0, .5, 0, mu); mu.position.set(.6, 0, -1.6); g.add(mu); }
  else if (pi === 3) { mesh(new THREE.CylinderGeometry(2.6, 2.6, .08, 32), S('#5f9fbf', { roughness: .2 }), 0, .05, 0, g); mesh(new THREE.CylinderGeometry(.08, .1, 3, 8), M('#4a4450'), 2.8, 1.5, 0, g); const st2 = new THREE.Shape(); for (let k = 0; k < 10; k++) { const r = k % 2 ? .22 : .5, a = k / 10 * Math.PI * 2 - Math.PI / 2; k ? st2.lineTo(Math.cos(a) * r, Math.sin(a) * r) : st2.moveTo(Math.cos(a) * r, Math.sin(a) * r); } const sm = mesh(new THREE.ExtrudeGeometry(st2, { depth: .12, bevelEnabled: false }), S('#f0c75a', { emissive: '#d99a20', emissiveIntensity: .8 }), 2.8, 3.3, 0, g); sm.rotation.z = Math.PI; solids.push({ x, z, r: 2.7 }); }
  else if (pi === 4) { [[0, 0, 1.4, '#d9663e'], [1.8, .6, 1.1, '#e8b04a'], [-1.6, .8, 1.2, '#e0884a']].forEach(([a, b, k, c]) => tree(x + a, z + b, k, c)); }
  else { const wm = new THREE.Group(); mesh(new THREE.CylinderGeometry(.7, 1.1, 4.2, 8), M('#f3ece2'), 0, 2.1, 0, wm); mesh(new THREE.ConeGeometry(1, 1.2, 8), M('#e2826b'), 0, 4.8, 0, wm); const bl = new THREE.Group(); bl.position.set(0, 3.8, .95); for (let k = 0; k < 4; k++) { const b2 = mesh(new THREE.BoxGeometry(.3, 2.2, .05), M('#f6efe4'), 0, 1.1, 0); const pv = new THREE.Group(); pv.rotation.z = k * Math.PI / 2; pv.add(b2); bl.add(pv); } wm.add(bl); g.add(wm); g.userData.mill = bl; mills.push(bl); solids.push({ x, z, r: 1.3 });
    for (let k = -2; k <= 2; k++) mesh(new THREE.BoxGeometry(.12, .8, .12), M('#e9dfcd'), k * .9, .4, 2.2, g); mesh(new THREE.BoxGeometry(3.8, .08, .08), M('#e9dfcd'), 0, .6, 2.2, g); }
  shadows(g); return g;
}
const mills = [];
function buildVillage() {
  const ground = mesh(new THREE.BoxGeometry(WX * 2, 2, WZ1 - WZ0), M('#78a862'), 0, -1, (WZ0 + WZ1) / 2); ground.receiveShadow = true; scene.add(ground);
  const road = M('#cdb894');
  for (let l = 1; l <= 6; l++) { const r = mesh(new THREE.BoxGeometry(WX * 2 - 4, .06, 4.4), road, 0, .03, streetZ(l)); r.receiveShadow = true; scene.add(r); }
  const blvd = mesh(new THREE.BoxGeometry(6, .05, -WZ0 + 14), M('#c4ad8a'), 0, .025, (WZ0 + 14) / 2); blvd.receiveShadow = true; scene.add(blvd);
  scene.add(mesh(new THREE.BoxGeometry(5, .05, 12), M('#c4ad8a'), 0, .025, 36));
  scene.add(mesh(new THREE.CylinderGeometry(POND.r + 3.4, POND.r + 3.4, .04, 48), M('#d2c1a3'), POND.x, .02, POND.z));
  scene.add(mesh(new THREE.CylinderGeometry(POND.r + 1.6, POND.r + 1.6, .05, 48), M('#78a862'), POND.x, .03, POND.z));
  scene.add(mesh(new THREE.CylinderGeometry(POND.r, POND.r, .1, 48), S('#5f9fbf', { roughness: .2, metalness: .1 }), POND.x, .06, POND.z));
  const rock = new THREE.DodecahedronGeometry(.4, 0);
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; scene.add(shadows(mesh(rock, M('#b3ada2'), POND.x + Math.cos(a) * (POND.r + .2), .12, POND.z + Math.sin(a) * (POND.r + .2)))); }
  // 장소마다: 큰길 위 아치 간판 + 양쪽 기념물
  for (let l = 1; l <= 6; l++) {
    const P = PLACES[l - 1], z = streetZ(l), ar = new THREE.Group();
    [-3.6, 3.6].forEach(x => mesh(new THREE.CylinderGeometry(.18, .22, 4.2, 8), M('#e7d9c2'), x, 2.1, 0, ar));
    mesh(new THREE.BoxGeometry(8, .5, .5), M('#b08a6c'), 0, 4.3, 0, ar);
    [1, -1].forEach(f => { const sg2 = signMesh([P.n], 5.6, 1.3, P.sign, '#3a2f3a'); sg2.position.set(0, 4.3, f * .27); if (f < 0) sg2.rotation.y = Math.PI; ar.add(sg2); });
    ar.position.set(0, 0, z); scene.add(shadows(ar)); solids.push({ x: -3.6, z, r: .35 }, { x: 3.6, z, r: .35 });
    [-1, 1].forEach(sd => landmark(l - 1, sd * 9.5, rowZ(l) + 2));
  }
  BENCHES.forEach(([x, z]) => bench(x, z));
  // 엄마들 사랑방: 아늑한 2층 찻집
  { const g = new THREE.Group(); g.position.set(MOM.x, 0, MOM.z); g.rotation.y = Math.PI / 2; scene.add(g);
    mesh(new THREE.BoxGeometry(9, 4.2, 7), M('#f6e6d2'), 0, 2.1, 0, g);
    const rf = mesh(new THREE.ConeGeometry(6.4, 3, 4), M('#c9946c'), 0, 5.7, 0, g); rf.rotation.y = Math.PI / 4; rf.scale.set(1, 1, .8);
    mesh(new THREE.BoxGeometry(1.6, 2.6, .12), M('#9a6748'), 0, 1.3, 3.53, g);
    [-3, 3].forEach(x => { mesh(new THREE.PlaneGeometry(2, 1.6), S('#f6d896', { emissive: '#d9a65a', emissiveIntensity: .5 }), x, 2, 3.52, g); mesh(new THREE.BoxGeometry(2.2, .2, .4), M('#e2826b'), x, 1.1, 3.6, g); [-0.6, 0, .6].forEach(fx => mesh(new THREE.SphereGeometry(.16, 8, 6), S(['#e89aae', '#efcf78', '#b6a6e0'][Math.abs(fx * 5) % 3 | 0]), x + fx, 1.3, 3.65, g)); });
    for (let k = 0; k < 8; k++) { const aw = mesh(new THREE.BoxGeometry(9 / 8, .1, 1.4), M(k % 2 ? '#fbf3e6' : '#e8a7b6'), -4.5 + 9 / 16 + k * 9 / 8, 3.3, 4.1, g); aw.rotation.x = .35; }
    const sg = signMesh(['엄마들 사랑방', '엄마들끼리 수다 한 잔'], 4.8, 1.5, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 4.85, 5.3); g.add(sg); [-2.2, 2.2].forEach(x => mesh(new THREE.BoxGeometry(.08, 1.2, .08), M('#6a4e3e'), x, 5.6, 5.2, g));
    [[-3, 6], [3, 6]].forEach(([x, z]) => { mesh(new THREE.CylinderGeometry(.5, .5, .06, 16), M('#f1e9de'), x, .75, z, g); mesh(new THREE.CylinderGeometry(.05, .05, .74, 6), M('#6a4e3e'), x, .37, z, g); mesh(new THREE.CylinderGeometry(.03, .03, 2.2, 6), M('#e7d9c2'), x, 1.1, z, g); mesh(new THREE.ConeGeometry(1.3, .45, 12), M('#e8a7b6'), x, 2.3, z, g); });
    shadows(g); solids.push({ x: MOM.x, z: MOM.z, r: 4.4 }, { x: MOM.x, z: MOM.z - 3, r: 3.2 }, { x: MOM.x, z: MOM.z + 3, r: 3.2 }, { x: MOM.x + 6, z: MOM.z + 3, r: .6 }, { x: MOM.x + 6, z: MOM.z - 3, r: .6 });
  }
  // 광장 가는 아치
  const arch = new THREE.Group();
  [-2.4, 2.4].forEach(x => mesh(new THREE.CylinderGeometry(.22, .26, 3.6, 8), M('#e7d9c2'), x, 1.8, 0, arch));
  const top = mesh(new THREE.TorusGeometry(2.4, .2, 8, 24, Math.PI), M('#e2826b'), 0, 3.6, 0, arch);
  const sg = signMesh(['콩알 거리', '여기로 가요'], 2.6, 1.1, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 3.1, .25); arch.add(sg);
  arch.position.set(GATE.x, 0, GATE.z); scene.add(shadows(arch)); solids.push({ x: -2.4, z: GATE.z, r: .4 }, { x: 2.4, z: GATE.z, r: .4 });
  let i = 0;
  for (let l = 1; l <= 6; l++) for (let s = 0; s < 9; s++) for (const sd of [-1, 1]) { const P = PLACES[l - 1], x = sd * (LOT0 + s * LOT + LOT / 2), z = rowZ(l) - 5 + ((s + l) % 2) * 1.5, c = P.tc[i++ % 3]; if (P.pine) pine(x, z, .9 + (i % 3) * .2, c); else tree(x, z, .8 + (i % 3) * .15, c); }
  for (let x = -WX + 6; x <= WX - 6; x += 11) tree(x, WZ0 + 4, 1, TC[i++ % 4]);
  [[-16, 14], [16, 20], [-30, 32], [18, 29], [-24, 12], [24, 12], [-30, 18], [30, 34], [-10, 40], [10, 40]].forEach(([x, z]) => tree(x, z, 1, TC[i++ % 4]));
  const n = 1400, fl = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 6, 4), new THREE.MeshStandardMaterial({ roughness: .8 }), n);
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), pal = ['#e89aae', '#efcf78', '#ece6dc', '#b6a6e0', '#eeb48c'];
  for (let k = 0; k < n; k++) {
    let x, z, tries = 0;
    do { x = (Math.random() - .5) * (WX * 2 - 4); z = WZ0 + 2 + Math.random() * (WZ1 - WZ0 - 4); tries++; }
    while (tries < 20 && (Math.abs(x) < 4 || Math.hypot(x - POND.x, z - POND.z) < POND.r + 4 || [1, 2, 3, 4, 5, 6].some(l => Math.abs(z - streetZ(l)) < 3 || (z > rowZ(l) - 3 && z < rowZ(l) + 10 && Math.abs(x) > 9))));
    m4.makeTranslation(x, .14, z); fl.setMatrixAt(k, m4); fl.setColorAt(k, col.set(pal[k % 5]));
  }
  scene.add(fl);
}
buildVillage();
/* ---------- 크리스마스: 눈 · 트리 · 눈사람 · 산타 ---------- */
function xmasTree(x, z, k, parent) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(k); parent.add(g);
  mesh(new THREE.CylinderGeometry(.35, .45, 1.6, 8), M('#7a5038'), 0, .8, 0, g);
  [[3.2, 2.6, 2.2], [2.6, 2.4, 3.8], [2, 2.2, 5.3], [1.3, 2, 6.7]].forEach(([r, h, y]) => mesh(new THREE.ConeGeometry(r, h, 10), M('#2f6a45'), 0, y, 0, g));
  for (let i = 0; i < 46; i++) { const t = i / 46, a = t * 20, r = 3 * (1 - t) + .2, y = 1.6 + t * 6; mesh(new THREE.SphereGeometry(.13, 6, 4), neonMat(['#ffe14d', '#ff5fa2', '#4de8ff', '#ffffff', '#e2423a'][i % 5]), Math.cos(a) * r, y, Math.sin(a) * r, g); }
  const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .3 : .7, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const st = mesh(new THREE.ExtrudeGeometry(sh, { depth: .2, bevelEnabled: false }), neonMat('#ffe14d'), 0, 8.3, -.1, g); st.rotation.z = Math.PI;
  [[-1.4, .4, '#e2423a'], [1.2, .9, '#8fa6dc'], [.3, -1.5, '#f0c75a'], [-.5, 1.6, '#8cc4af']].forEach(([a, b, c]) => { mesh(new THREE.BoxGeometry(.7, .55, .7), M(c), a, .28, b, g); mesh(new THREE.BoxGeometry(.72, .12, .2), M('#fbf6ee'), a, .5, b, g); });
  shadows(g); return g;
}
function snowman(x, z, parent, ry = 0) { const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; parent.add(g); mesh(new THREE.SphereGeometry(.75, 14, 10), S('#ffffff'), 0, .7, 0, g); mesh(new THREE.SphereGeometry(.5, 14, 10), S('#ffffff'), 0, 1.7, 0, g); [-.16, .16].forEach(a => mesh(new THREE.SphereGeometry(.06, 6, 4), M('#2b2a33'), a, 1.82, .44, g)); const n = mesh(new THREE.ConeGeometry(.08, .35, 8), M('#ff9a4d'), 0, 1.7, .6, g); n.rotation.x = Math.PI / 2; mesh(new THREE.CylinderGeometry(.3, .35, .45, 12), M('#3a3048'), 0, 2.32, 0, g); mesh(new THREE.TorusGeometry(.42, .08, 6, 16), M('#e2423a'), 0, 1.3, 0, g).rotation.x = Math.PI / 2; shadows(g); return g; }
const SNOW = { pts: null, n: 1600 };
if (SEASON === 'xmas') {
  xmasTree(10, 31, 1, scene); solids.push({ x: 10, z: 31, r: 3 });
  [[-8, 30], [7, 14]].forEach(([x, z], k) => { snowman(x, z, scene, k ? -1 : .8); solids.push({ x, z, r: .8 }); });
  const pos = new Float32Array(SNOW.n * 3); for (let i = 0; i < SNOW.n; i++) { pos[i * 3] = (Math.random() - .5) * 70; pos[i * 3 + 1] = Math.random() * 30; pos[i * 3 + 2] = (Math.random() - .5) * 70; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const fl = document.createElement('canvas'); fl.width = fl.height = 32; { const x = fl.getContext('2d'), gr = x.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 32, 32); }
  SNOW.pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: .35, map: new THREE.CanvasTexture(fl), transparent: true, depthWrite: false, color: '#ffffff' })); SNOW.pts.frustumCulled = false; scene.add(SNOW.pts);
}
function snowFrame(dt) {
  if (!SNOW.pts) return; const inHotel = zone === 'hotel' || zone === 'hroom', out = zone === 'room' || zone === 'shop' || zone === 'cafe' || zone === 'beach' || zone === 'fly' || zone === 'aqua' || (zone === 'air' && me && me.g.position.z - AIR.z < 45); SNOW.pts.visible = !out; if (out) return;
  const a = SNOW.pts.geometry.attributes.position.array, c = camera.position, HX = PLAZA.x + HOTEL.lx, HZ = PLAZA.z + HOTEL.lz;
  for (let i = 0; i < SNOW.n; i++) { let x = a[i * 3], y = a[i * 3 + 1], z = a[i * 3 + 2]; y -= dt * (1.2 + (i % 5) * .25); x += Math.sin(T + i) * dt * .3;
    if (y < c.y - 12 || y < 0) { y = c.y + 18 + Math.random() * 4; x = c.x + (Math.random() - .5) * 70; z = c.z + (Math.random() - .5) * 70; }
    if (Math.abs(x - c.x) > 36) x = c.x + (Math.random() - .5) * 70; if (Math.abs(z - c.z) > 36) z = c.z + (Math.random() - .5) * 70;
    if (inHotel && Math.abs(x - HX) < HOTEL.W / 2 + 1 && Math.abs(z - HZ) < HOTEL.D / 2 + 1) y = -999;   // 호텔 안에는 눈이 안 와요 (창밖만)
    a[i * 3] = x; a[i * 3 + 1] = y; a[i * 3 + 2] = z; }
  SNOW.pts.geometry.attributes.position.needsUpdate = true;
}
const clouds = [];
for (let i = 0; i < 9; i++) { const g = new THREE.Group(); for (let j = 0; j < 4; j++) mesh(new THREE.SphereGeometry(1.4 + Math.random(), 10, 8), S('#eef2f4'), j * 1.6 - 2.4, Math.random() * .6, Math.random() - .5, g); g.position.set(-90 + i * 22, 17 + Math.random() * 6, -40 - Math.random() * 120); scene.add(g); clouds.push(g); }
const ducks = [];
for (let i = 0; i < 3; i++) { const d = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.32, 10, 8), S('#f4ead0'), 0, 0, 0, d); b.scale.set(1, .8, 1.3); mesh(new THREE.SphereGeometry(.2, 10, 8), S('#f4ead0'), 0, .3, .32, d); const bk = mesh(new THREE.ConeGeometry(.07, .2, 6), S('#e0954a'), 0, .28, .55, d); bk.rotation.x = Math.PI / 2; scene.add(d); ducks.push({ d, a: i * 2.1, r: 2.5 + i * 1.3 }); }
const butterflies = [];
for (let i = 0; i < 14; i++) { const g = new THREE.Group(); const c = ['#e89aae', '#efcf78', '#b6a6e0', '#8fa6e0'][i % 4]; [-1, 1].forEach(s => { const w = mesh(new THREE.CircleGeometry(.14, 8), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }), .12 * s, 0, 0, g); w.userData.s = s; }); g.userData = { cx: (Math.random() - .5) * 120, cz: WZ0 + 20 + Math.random() * (WZ1 - WZ0 - 20), a: Math.random() * 6, r: 1.5 + Math.random() * 2 }; scene.add(g); butterflies.push(g); }

// 등급: premium(고층, 넓은 플래그십) · standard(일반 매장) · small(작은 가게)
const SHOP_TIERS = {
  premium: { w: 15, d: 11, slots: 16, label: '프리미엄 플래그십' },
  standard: { w: 8, d: 6, slots: 8, label: '일반 매장' },
  small: { w: 4.5, d: 3.6, slots: 3, label: '작은 가게' }
};
const SHOP_DATA = {
  '아기옷 브랜드관': {
    id: 'sample', brand: '보들배냇', sample: true, tier: 'premium', color: '#e8a7b6',
    greet: '어서 오세요! 이번 시즌 신상 배냇저고리 보고 가세요',
    coupon: { code: 'BYEOL10', text: '콩알집 가족 10% 할인' },
    products: [
      { key: 'p1', name: '오가닉 배냇저고리', price: '29,000원', color: '#f6efe4', pat: 'dot', desc: '부드러운 오가닉 면으로 만든 첫 옷이에요.', decor: true, hero: true },
      { key: 'p2', name: '구름 우주복', price: '39,000원', color: '#a9c9e8', pat: 'cloud', desc: '구름 무늬 긴팔 우주복이에요.', decor: true },
      { key: 'p3', name: '딸기 바디슈트', price: '25,000원', color: '#f3c7cf', pat: 'dot', desc: '똑딱이로 입히기 쉬운 바디슈트예요.', decor: true },
      { key: 'p4', name: '곰돌이 모자', price: '15,000원', color: '#d9b48f', pat: 'none', desc: '곰 귀가 달린 신생아 모자예요.' },
      { key: 'p5', name: '첫 양말 세트', price: '12,000원', color: '#c9e6d6', pat: 'stripe', desc: '미끄럼 방지 신생아 양말 3켤레예요.' },
      { key: 'p6', name: '배냇 손싸개', price: '9,000원', color: '#f0d58a', pat: 'none', desc: '얼굴 긁힘을 막는 손싸개예요.' },
      { key: 'p7', name: '속싸개 블랭킷', price: '33,000원', color: '#c9b8f2', pat: 'stripe', desc: '사계절 쓰는 거즈 속싸개예요.' },
      { key: 'p8', name: '출산 선물 세트', price: '59,000원', color: '#f6efe4', pat: 'cloud', desc: '배냇저고리·손싸개·모자를 한 상자에 담았어요.', decor: true },
      { key: 'p9', name: '레이스 턱받이', price: '11,000원', color: '#fbe3ea', pat: 'dot', desc: '침 흘려도 보송한 턱받이예요.' },
      { key: 'p10', name: '니트 가디건', price: '42,000원', color: '#e8d2b8', pat: 'stripe', desc: '외출할 때 걸치는 니트예요.', decor: true },
      { key: 'p11', name: '여름 거즈 세트', price: '35,000원', color: '#d6eadf', pat: 'cloud', desc: '여름에 시원한 거즈 상하복이에요.' },
      { key: 'p12', name: '백일 한복', price: '68,000원', color: '#f2b8c6', pat: 'stripe', desc: '백일 사진 찍을 때 입는 한복이에요.', decor: true }
    ]
  },
  '장난감 가게': {
    id: 'sample2', brand: '딸랑딸랑', sample: true, tier: 'standard', color: '#8cc4af',
    coupon: { code: 'TOY5', text: '첫 구매 5% 할인' },
    products: [
      { key: 't1', name: '헝겊 딸랑이', price: '14,000원', color: '#8cc4af', shape: 'rattle', desc: '아기 손에 쏙 들어가는 딸랑이예요.' },
      { key: 't2', name: '곰돌이 애착인형', price: '27,000원', color: '#cf9a70', shape: 'bear', desc: '같이 자는 첫 애착인형이에요.' },
      { key: 't3', name: '흑백 초점책', price: '12,000원', color: '#f6efe4', shape: 'book', desc: '신생아 시력 발달용 초점책이에요.' },
      { key: 't4', name: '별 모빌', price: '45,000원', color: '#f0c75a', shape: 'star', desc: '침대 위에서 빙글빙글 도는 모빌이에요.' },
      { key: 't5', name: '토끼 애착인형', price: '27,000원', color: '#efe8de', shape: 'bear', desc: '귀가 긴 토끼 인형이에요.' },
      { key: 't6', name: '치발기', price: '9,000원', color: '#b3a0e0', shape: 'rattle', desc: '이 날 때 씹는 치발기예요.' },
      { key: 't7', name: '헝겊 그림책', price: '16,000원', color: '#a9c9e8', shape: 'book', desc: '바스락 소리 나는 헝겊책이에요.' },
      { key: 't8', name: '오뚝이', price: '19,000원', color: '#e8907c', shape: 'star', desc: '밀어도 다시 서는 오뚝이예요.' }
    ]
  },
  '손뜨개 공방': {
    id: 'sample3', brand: '한코 공방', sample: true, tier: 'small', color: '#c9b8f2',
    products: [
      { key: 'k1', name: '손뜨개 모자', price: '18,000원', color: '#c9b8f2', pat: 'stripe', desc: '한 땀 한 땀 뜬 아기 모자예요.' },
      { key: 'k2', name: '손뜨개 신발', price: '15,000원', color: '#f3c7cf', pat: 'none', desc: '보들보들한 첫 신발이에요.' },
      { key: 'k3', name: '이름 자수 손수건', price: '8,000원', color: '#f6efe4', pat: 'dot', desc: '태명을 수놓아 드려요.' }
    ]
  }
};
// 나머지 가게들도 입점 예시로 채워요 (브랜드 이름은 모두 예시)
Object.assign(SHOP_DATA, {
  '육아용품 플래그십': {
    id: 'sample4', brand: '포근베이비', sample: true, tier: 'premium', color: '#8fa6dc',
    greet: '출산 준비물, 한 번에 같이 골라 드릴게요!', coupon: { code: 'POGEUN7', text: '출산 준비 세트 7% 할인' },
    products: [
      { key: 'g1', name: '디럭스 유모차', price: '890,000원', color: '#8fa6dc', shape: 'stroller', desc: '신생아부터 쓰는 양대면 유모차예요.', hero: true },
      { key: 'g2', name: '절충형 유모차', price: '420,000원', color: '#c9b8f2', shape: 'stroller', desc: '가볍게 접히는 외출용 유모차예요.' },
      { key: 'g3', name: '회전형 카시트', price: '560,000원', color: '#5a6a8a', shape: 'seat', desc: '360도 돌아가는 신생아 카시트예요.' },
      { key: 'g4', name: '바구니 카시트', price: '310,000원', color: '#e8a7b6', shape: 'seat', desc: '유모차에 끼우는 바구니형 카시트예요.' },
      { key: 'g5', name: 'PPSU 젖병 세트', price: '48,000원', color: '#f0c75a', shape: 'bottle', desc: '160ml 두 개, 260ml 두 개 세트예요.' },
      { key: 'g6', name: '젖병 소독기', price: '159,000원', color: '#e6ecf2', shape: 'box', desc: '자외선으로 소독하고 말려 줘요.' },
      { key: 'g7', name: '아기띠', price: '189,000원', color: '#c9946c', shape: 'box', desc: '허리 받침이 있는 힙시트 아기띠예요.' },
      { key: 'g8', name: '분유 포트', price: '89,000원', color: '#f6efe4', shape: 'bottle', desc: '70도로 물 온도를 맞춰 줘요.' },
      { key: 'g9', name: '아기 욕조', price: '45,000원', color: '#a9c9e8', shape: 'bowl', desc: '접이식 신생아 욕조예요.' },
      { key: 'g10', name: '기저귀 가방', price: '79,000원', color: '#7cc2a8', shape: 'box', desc: '수납 칸이 많은 백팩형 가방이에요.' },
      { key: 'g11', name: '수유 쿠션', price: '52,000원', color: '#f3c7cf', shape: 'bowl', desc: '수유할 때 팔이 편한 쿠션이에요.' },
      { key: 'g12', name: '체온계', price: '39,000원', color: '#efe5d5', shape: 'bottle', desc: '귀에 1초 대면 재는 체온계예요.' }
    ]
  },
  '유아 가구 쇼룸': {
    id: 'sample5', brand: '나무곁 키즈', sample: true, tier: 'premium', color: '#c9946c',
    greet: '원목 아기 침대 직접 보고 가세요!', coupon: { code: 'NAMU5', text: '가구 5% 할인 · 무료 배송' },
    products: [
      { key: 'f1', name: '원목 아기 침대', price: '480,000원', color: '#c9946c', shape: 'crib', desc: '높이 조절되는 원목 침대예요.', hero: true },
      { key: 'f2', name: '범퍼 침대', price: '390,000원', color: '#f3e2d2', shape: 'crib', desc: '모서리가 푹신한 저상형 침대예요.' },
      { key: 'f3', name: '기저귀 교환대', price: '260,000원', color: '#e6ecf2', shape: 'box', desc: '서랍이 달린 교환대 겸 수납장이에요.' },
      { key: 'f4', name: '4단 서랍장', price: '320,000원', color: '#d9b48f', shape: 'box', desc: '아기 옷 수납용 서랍장이에요.' },
      { key: 'f5', name: '수유 의자', price: '450,000원', color: '#c9b8f2', shape: 'seat', desc: '흔들리는 수유 의자예요.' },
      { key: 'f6', name: '놀이 매트', price: '210,000원', color: '#8cc4af', shape: 'bowl', desc: '접이식 폴더 매트예요.' },
      { key: 'f7', name: '책장', price: '150,000원', color: '#e8c26e', shape: 'book', desc: '표지가 보이는 그림책 책장이에요.' },
      { key: 'f8', name: '아기 식탁 의자', price: '230,000원', color: '#f0b8c8', shape: 'seat', desc: '자라면서 높이를 바꾸는 의자예요.' }
    ]
  },
  '산후조리원 홍보관': {
    id: 'sample6', brand: '별빛 산후조리원', sample: true, tier: 'premium', color: '#a9a0d8',
    greet: '상담 예약하시면 객실 투어 도와드려요', coupon: { code: 'STAR2W', text: '사전 예약 시 마사지 2회 추가' },
    products: [
      { key: 'c1', name: '스탠다드 2주', price: '3,200,000원', color: '#a9a0d8', shape: 'room', desc: '모자동실이 가능한 기본 객실이에요.', hero: true },
      { key: 'c2', name: '스위트 2주', price: '4,800,000원', color: '#f0c75a', shape: 'room', desc: '남편 숙박이 편한 넓은 객실이에요.' },
      { key: 'c3', name: '산후 마사지', price: '120,000원', color: '#f3c7cf', shape: 'heart', desc: '전문 관리사의 회복 마사지예요.' },
      { key: 'c4', name: '신생아 사진 촬영', price: '150,000원', color: '#e6ecf2', shape: 'camera', desc: '조리원에서 찍는 첫 사진이에요.' },
      { key: 'c5', name: '모유수유 교실', price: '무료', color: '#8cc4af', shape: 'heart', desc: '입소 전 예비 엄마 교실이에요.' },
      { key: 'c6', name: '객실 투어 예약', price: '무료', color: '#c9946c', shape: 'card', desc: '원하는 날짜에 둘러볼 수 있어요.' }
    ]
  },
  '사진관': {
    id: 'sample7', brand: '첫날 스튜디오', sample: true, tier: 'standard', color: '#b3a0e0', coupon: { code: 'FIRST', text: '만삭 촬영 예약 시 액자 증정' },
    products: [
      { key: 's1', name: '만삭 촬영', price: '290,000원', color: '#b3a0e0', shape: 'camera', desc: '실내 스튜디오 만삭 촬영이에요.' },
      { key: 's2', name: '50일 촬영', price: '180,000원', color: '#f3c7cf', shape: 'camera', desc: '소품까지 준비된 50일 촬영이에요.' },
      { key: 's3', name: '백일 촬영', price: '220,000원', color: '#f0c75a', shape: 'camera', desc: '한복·드레스 콘셉트 백일 촬영이에요.' },
      { key: 's4', name: '원목 액자', price: '45,000원', color: '#c9946c', shape: 'card', desc: '아기방에 거는 원목 액자예요.' },
      { key: 's5', name: '성장 앨범', price: '160,000원', color: '#e6ecf2', shape: 'book', desc: '첫 돌까지 사진을 담는 앨범이에요.' }
    ]
  },
  '키즈 헤어': {
    id: 'sample8', brand: '꼬마 가위', sample: true, tier: 'standard', color: '#7cc2a8', coupon: { code: 'BABYCUT', text: '첫 이발 배냇머리 붓 증정' },
    products: [
      { key: 'h1', name: '첫 이발', price: '25,000원', color: '#7cc2a8', shape: 'scissors', desc: '울지 않게 천천히 잘라 드려요.' },
      { key: 'h2', name: '배냇머리 붓', price: '59,000원', color: '#f0c75a', shape: 'brush', desc: '첫 머리카락으로 만드는 기념 붓이에요.' },
      { key: 'h3', name: '탯줄 도장', price: '89,000원', color: '#e8a7b6', shape: 'box', desc: '탯줄을 담은 기념 도장이에요.' },
      { key: 'h4', name: '아기 샴푸', price: '18,000원', color: '#a9c9e8', shape: 'bottle', desc: '눈이 따갑지 않은 순한 샴푸예요.' }
    ]
  },
  '돌잔치 홀': {
    id: 'sample9', brand: '첫돌 연회장', sample: true, tier: 'standard', color: '#ec9fb6', coupon: { code: 'DOL100', text: '돌상 대여 10% 할인' },
    products: [
      { key: 'd1', name: '소규모 돌잔치', price: '1,200,000원', color: '#ec9fb6', shape: 'cake', desc: '가족 20명까지 오붓한 홀이에요.' },
      { key: 'd2', name: '돌상 대여', price: '280,000원', color: '#f0c75a', shape: 'cake', desc: '전통·모던 돌상을 고를 수 있어요.' },
      { key: 'd3', name: '돌잡이 세트', price: '65,000원', color: '#c9b8f2', shape: 'box', desc: '실·연필·청진기가 든 돌잡이 세트예요.' },
      { key: 'd4', name: '백일 떡 답례품', price: '3,500원', color: '#f6efe4', shape: 'box', desc: '백설기 답례품 한 상자예요.' },
      { key: 'd5', name: '아기 한복', price: '98,000원', color: '#f2b8c6', pat: 'stripe', desc: '돌잔치에 입는 색동 한복이에요.', decor: true }
    ]
  },
  '수유·이유식': {
    id: 'sample10', brand: '맘마 키친', sample: true, tier: 'standard', color: '#e8907c', coupon: { code: 'MAMMA', text: '이유식 첫 주문 무료 배송' },
    products: [
      { key: 'm1', name: '초기 이유식 2주', price: '79,000원', color: '#f6efe4', shape: 'bowl', desc: '쌀미음부터 시작하는 초기 이유식이에요.' },
      { key: 'm2', name: '실리콘 식판', price: '24,000원', color: '#e8907c', shape: 'bowl', desc: '흡착되는 실리콘 식판이에요.' },
      { key: 'm3', name: '유축기', price: '230,000원', color: '#e6ecf2', shape: 'bottle', desc: '양쪽 동시에 되는 전동 유축기예요.' },
      { key: 'm4', name: '모유 저장팩', price: '15,000원', color: '#a9c9e8', shape: 'box', desc: '200ml 저장팩 50매예요.' },
      { key: 'm5', name: '아기 숟가락', price: '9,000원', color: '#f0c75a', shape: 'spoon', desc: '온도에 따라 색이 바뀌는 숟가락이에요.' }
    ]
  },
  '문구·선물': {
    id: 'sample11', brand: '축하 상점', sample: true, tier: 'standard', color: '#f0c75a', coupon: { code: 'HELLO', text: '축하 카드 1장 무료' },
    products: [
      { key: 'w1', name: '출산 축하 카드', price: '4,000원', color: '#f3c7cf', shape: 'card', desc: '손글씨를 적어 보내는 축하 카드예요.' },
      { key: 'w2', name: '성장 일기장', price: '22,000원', color: '#a9c9e8', shape: 'book', desc: '첫 1년을 기록하는 일기장이에요.' },
      { key: 'w3', name: '선물 상자', price: '6,000원', color: '#f0c75a', shape: 'gift', desc: '리본으로 묶어 드리는 상자예요.' },
      { key: 'w4', name: '이름 스티커', price: '8,000원', color: '#c9b8f2', shape: 'star', desc: '젖병·옷에 붙이는 이름 스티커예요.' },
      { key: 'w5', name: '손발 도장 키트', price: '19,000원', color: '#e8a7b6', shape: 'heart', desc: '아기 손발을 찍어 남기는 키트예요.' }
    ]
  }
});
/* ---------- 콩알 거리: 모든 마을 사람이 모이는 진짜 거리. 큰길과 가로길을 따라 가게가 늘어서고, 카페·공원·놀이터가 있어요 ---------- */
const PLAZA = { x: -800, z: 0, r: 114 };
const SW = 11, SQ = 25;   // 큰길 반폭 · 가운데 광장 반지름 (넉넉하게)
const LOT_SC = 1.5;   // 가게 사이 간격 (LOTS 위치에 곱해요)
const TIER_TEXT = {
  premium: '거리 모퉁이의 높은 건물이에요. 거리 어디서나 보이는 가장 눈에 띄는 자리라 입점비가 가장 높아요. 지금 입점 문의를 받고 있어요.',
  standard: '거리를 따라 늘어선 가게 자리예요. 지나가는 가족들이 들러 구경하기 좋아요.',
  place: '',
  small: '작은 가게 자리예요. 부담 없는 입점비로 시작할 수 있어요.',
  vacant: '비어 있는 가게예요. 작은 가게부터 시작하고 싶은 분의 입점 문의를 받고 있어요.'
};
// [길, 쪽, 위치, 이름, 등급, 색, 설명, 높이]  main=남북 큰길(x쪽 ±1, z위치), cross=동서 가로길(z쪽 ±1, x위치)
const LOTS = [
  ['main', -1, -14, '아기옷 브랜드관', 'premium', '#e8a7b6', '배냇저고리, 우주복, 첫 신발까지. 마음에 드는 옷을 골라 가족 아기에게 선물할 수 있게 준비하고 있어요.', 24],
  ['main', -1, -26, '그림책 도서관', 'place', '#8fa6dc', '태교 동화와 첫 그림책이 가득한 조용한 도서관이에요. 창가 자리에서 쉬어 가세요.'],
  ['main', -1, -44, '콩알 옷가게', 'closet', '#f3a6c0', '엄마 아빠 캐릭터 옷을 무료로 골라 입는 곳이에요. 상의·하의·신발·모자가 100벌 가까이 있어요.'],
  ['main', -1, -62, '사진관', 'standard', '#b3a0e0', '만삭 사진, 50일·백일 촬영. 찍은 사진은 아기 방 액자에 걸 수 있게 할 거예요.'],
  ['main', -1, 14, '카페 별빛', 'place', '#c9946c', '가족들과 만나 쉬어 가는 동네 카페예요. 옆 테라스에 앉아 이야기 나눠 보세요.'],
  ['main', -1, 26, '꽃 온실 카페', 'green', '#f6c8d4'],
  ['main', -1, 38, '꽃집 봄', 'place', '#ec9fb6', '아기 방에 놓을 꽃다발을 고르는 곳이에요.'],
  ['main', -1, 50, '빈 가게', 'vacant', '#d8cbb8'],
  ['main', -1, 62, '빈 가게', 'vacant', '#d8cbb8'],
  ['main', 1, 14, '육아용품 플래그십', 'premium', '#8fa6dc', '유모차, 카시트, 젖병. 가족이 함께 출산 준비물을 고를 수 있는 곳이 될 거예요.', 22],
  ['main', 1, 26, '아이스크림 가게', 'place', '#f0b8c8', '산책하다 들르는 아이스크림 가게예요.'],
  ['main', 1, 38, '돌잔치 홀', 'standard', '#ec9fb6', '백일·돌잔치를 준비하는 가족을 위한 자리예요.'],
  ['main', 1, 50, '빈 가게', 'vacant', '#d8cbb8'],
  ['main', 1, 62, '빈 가게', 'vacant', '#d8cbb8'],
  ['cross', -1, -26, '키즈카페 뭉게', 'place', '#a9c9e8', '아이들이 뛰어노는 실내 놀이터예요. 백일 지나면 놀러 와요.'],
  ['cross', -1, -38, '유아 가구 쇼룸', 'premium', '#c9946c', '아기 침대, 범퍼 침대, 수납장. 고른 가구를 우리 아기 집 안에 놓아 볼 수 있게 할 거예요.', 19],
  ['cross', -1, -50, '빈 가게', 'vacant', '#d8cbb8'],
  ['cross', -1, -62, '거리 안내소', 'place', '#8fa6dc', '콩알 거리 안내소예요. 제휴·입점 문의를 받고 있어요.'],
  ['cross', 1, -38, '빈 가게', 'vacant', '#d8cbb8'],
  ['cross', 1, -50, '빈 가게', 'vacant', '#d8cbb8'],
  ['cross', 1, -62, '빈 가게', 'vacant', '#d8cbb8'],
  ['cross', 1, 26, '산후조리원 홍보관', 'premium', '#a9a0d8', '산후조리원과 산부인과를 둘러보고 상담을 예약할 수 있는 곳이 될 거예요.', 18],
  ['cross', 1, 38, '빈 가게', 'vacant', '#d8cbb8'],
  ['cross', 1, 50, '빈 가게', 'vacant', '#d8cbb8'],
  ['cross', 1, 62, '빈 가게', 'vacant', '#d8cbb8']
];
const plazaSolids = [], shopDoors = [], plazaSeats = [], plazaMarks = [];
const GREEN = { x: 0, z: 0, ry: 0 }; let CAFE_FROM = null;   // 꽃 온실 카페 문 · 사랑방에 어디서 들어왔는지
let plazaGroup = null;
const TERRACE = { x0: -33, x1: -21, z0: 11.3, z1: 19.5 };
function streetWalkable(lx, lz) {
  if (Math.abs(lx) < 5.8 && lz < -PLAZA.r + 1 && lz > -140.6) return true;   // 호텔 가는 길
  if (Math.abs(lx) > PLAZA.r - .5 || Math.abs(lz) > PLAZA.r - .5) return false;
  if (Math.abs(lx) < SW || Math.abs(lz) < SW || Math.hypot(lx, lz) < SQ) return true;
  if (lx > SW && lz < -SW) return true;                                     // 공원
  // 가게 사이 골목과 뒷골목 동네: 건물 안만 빼고 다닐 수 있어요
  for (const m of plazaMarks) if (m.tier && Math.abs(lx - m.x) < m.w / 2 + .35 && Math.abs(lz - m.z) < m.d / 2 + .35) return false;
  return true;
  if (lx > TERRACE.x0 && lx < TERRACE.x1 && lz > TERRACE.z0 - .5 && lz < TERRACE.z1) return true;   // 카페 테라스
  return false;
}
const winTexCache = {}, winEmi = {};
const NEON = ['#ff5fa2', '#4de8ff', '#ffe14d', '#b77bff', '#5dffa8', '#ff9a4d'];
function facadeTex(col) {
  if (winTexCache[col]) return winTexCache[col];
  const c = document.createElement('canvas'); c.width = 128; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = col; g.fillRect(0, 0, 128, 128);
  // 밤에 켜지는 창문만 따로 그린 발광 지도
  const e = document.createElement('canvas'); e.width = 128; e.height = 128; const ge = e.getContext('2d'); ge.fillStyle = '#000'; ge.fillRect(0, 0, 128, 128);
  for (let y = 14; y < 120; y += 56) for (let x = 12; x < 120; x += 40) { g.fillStyle = '#efe6d6'; g.fillRect(x - 3, y - 3, 30, 38); const on = Math.random() < .75; g.fillStyle = on ? '#f6dc9e' : '#6f7f9a'; g.fillRect(x, y, 24, 32); if (on) { ge.fillStyle = ['#ffd890', '#ffc0d8', '#c8e4ff'][(x + y) % 3]; ge.fillRect(x, y, 24, 32); } }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  const te = new THREE.CanvasTexture(e); te.wrapS = te.wrapT = THREE.RepeatWrapping; t.userData = {}; winEmi[col] = te; winTexCache[col] = t; return t;
}
/* ---------- 가게마다 다른 얼굴: 벽색 · 지붕 · 차양 · 옥상 상징물 ---------- */
const SHOP_STY = {
  '아기옷 브랜드관': { wall: '#f6d3dc', base: '#e8a7b6', trim: '#fff6f8', prop: 'bow', lace: 1 },
  '육아용품 플래그십': { wall: '#cfdcf3', base: '#8fa6dc', trim: '#f6f9ff', prop: 'stroller' },
  '유아 가구 쇼룸': { wall: '#efdcc4', base: '#b98a5e', trim: '#fff8ee', prop: 'horse' },
  '산후조리원 홍보관': { wall: '#ddd6f3', base: '#a9a0d8', trim: '#fbf9ff', prop: 'moon' },
  '그림책 도서관': { wall: '#d9e4f6', base: '#7e98d2', trim: '#ffffff', roof: 'gable', rc: '#5e78b8', awn: ['#7e98d2', '#ffffff'], prop: 'books', boxes: 1 },
  '사진관': { wall: '#e7ddf6', base: '#9a86cf', trim: '#ffffff', roof: 'mansard', rc: '#6c5aa6', awn: ['#3a3048', '#e7ddf6'], prop: 'camera' },
  '카페 별빛': { wall: '#f1e2cf', base: '#a8774f', trim: '#fff8ec', roof: 'gable', rc: '#8a5a3a', awn: ['#7a4e34', '#f6ead6'], prop: 'cup', boxes: 1 },
  '꽃집 봄': { wall: '#fbe3ea', base: '#e48aa6', trim: '#ffffff', roof: 'gable', rc: '#e8a7b6', awn: ['#7fb77a', '#ffffff'], scallop: 1, prop: 'tulips', boxes: 2 },
  '아이스크림 가게': { wall: '#dff4ec', base: '#f2a8c0', trim: '#ffffff', roof: 'barrel', rc: '#f6c3d3', awn: ['#f2a8c0', '#ffffff'], scallop: 1, prop: 'icecream', pillars: ['#f2a8c0', '#ffffff'] },
  '돌잔치 홀': { wall: '#fbeede', base: '#e6b4a8', trim: '#e8c46a', roof: 'dome', rc: '#e8c46a', awn: ['#e6b4a8', '#fff8ec'], prop: 'cake', balloons: 1 },
  '키즈카페 뭉게': { wall: '#d8ecfb', base: '#86b8e8', trim: '#ffffff', roof: 'cloud', awn: ['#f6d36b', '#86b8e8'], scallop: 1, prop: 'rainbow' },
  '거리 안내소': { wall: '#e3ecdf', base: '#6f9e8a', trim: '#ffffff', roof: 'mansard', rc: '#4f7f6c', awn: ['#4f7f6c', '#ffffff'], prop: 'clock' },
};
const VACANT_STY = [
  { wall: '#f4e6d4', base: '#d9b99a', trim: '#ffffff', roof: 'gable', rc: '#c98f6e', boxes: 1 },
  { wall: '#e2eef0', base: '#9cc3c8', trim: '#ffffff', roof: 'barrel', rc: '#7fa9b0' },
  { wall: '#f3e9f4', base: '#c7a7cf', trim: '#ffffff', roof: 'mansard', rc: '#9a7aa8', boxes: 1 },
  { wall: '#f6f0d8', base: '#d8c37a', trim: '#ffffff', roof: 'gable', rc: '#7fa36a' },
  { wall: '#fde8e0', base: '#e8a894', trim: '#ffffff', roof: 'mansard', rc: '#c97a68', boxes: 1 },
  { wall: '#e6ecf8', base: '#a6b6dc', trim: '#ffffff', roof: 'barrel', rc: '#8597c8' },
];
const VENUE_STY = {
  'CLUB 별빛': { wall: '#3a2a52', base: '#2b2240', trim: '#ff5fa2', prop: 'disco', noPillars: 1 },
  '달빛 바': { wall: '#4a2f45', base: '#3a2230', trim: '#e8c46a', roof: 'mansard', rc: '#2b2240', prop: 'cocktail', noPillars: 1 },
  '별빛 찜질방': { wall: '#f3dcc4', base: '#c98a5a', trim: '#ffffff', roof: 'gable', rc: '#a8603e', prop: 'onsen', boxes: 1 },
  '포근 마사지': { wall: '#ece4f6', base: '#b9a6dc', trim: '#ffffff', roof: 'barrel', rc: '#9a86cf', prop: 'stones', boxes: 2 },
  '꿀잠 캡슐': { wall: '#d6dcf0', base: '#5a6a9a', trim: '#ffffff', roof: 'barrel', rc: '#3f4c7a', prop: 'moon' },
  '숨 요가': { wall: '#e0f2ea', base: '#7fb8a2', trim: '#ffffff', roof: 'dome', rc: '#8cc4af', prop: 'lotus', boxes: 1 },
  '별빛 오락실': { wall: '#3a2f6a', base: '#2a2250', trim: '#4de8ff', prop: 'joystick', noPillars: 1 },
  '노래방 반짝': { wall: '#5a3a7a', base: '#4a2a6a', trim: '#ffe14d', prop: 'mic', noPillars: 1 },
  '인형뽑기 왕국': { wall: '#fbe0ea', base: '#e8a7b6', trim: '#ffffff', roof: 'gable', rc: '#f2a8c0', prop: 'teddy', boxes: 2 },
};
let vacantN = 0;
function shopSty(name, tier) { return SHOP_STY[name] || (tier === 'vacant' ? VACANT_STY[vacantN++ % VACANT_STY.length] : null); }
const PET = ['#f6a8bd', '#f9d36b', '#c7a4f0', '#ffffff', '#ff8f8f', '#9fd2ff'];
function decoShop(b, st, W, Dp, H, tier) {
  const fz = Dp / 2, top = H + .35, trim = M(st.trim), lf = M('#6fae6a'), lf2 = M('#4f8f58'), glowM = c => S(c, { emissive: c, emissiveIntensity: .35 });
  // 모서리 기둥 · 층 사이 띠 · 지붕 장식 띠
  if (!st.noPillars) [-1, 1].forEach(k => mesh(new THREE.BoxGeometry(.32, H, .32), trim, k * (W / 2 - .02), H / 2, fz - .02, b));
  if (tier !== 'premium') for (let i = 0; i < 12; i++) mesh(new THREE.BoxGeometry(.26, .28, .22), trim, -W / 2 + .5 + i * (W - 1) / 11, top - .12, fz + .18, b);
  // 창문 아래 꽃상자 (창 무늬에 맞춰요)
  if (st.boxes && H > 5) {
    const ry = Math.max(1, (H - 3.4) / 4), th = (H - 3.4) / ry;
    for (let j = 0; j < Math.ceil(ry); j++) [.203, .64].forEach(v => { const wy = 3.4 + j * th + v * th; if (wy + .25 * th > H - .2 || wy < 5.1) return;
      for (let x0 = 0; x0 < W; x0 += 4) [.75, 2, 3.25].forEach((u, k) => { const x = -W / 2 + x0 + u; if (x > W / 2 - .4) return;
        mesh(new THREE.BoxGeometry(.85, .22, .28), M('#a8765a'), x, wy - .1, fz + .14, b);
        if (st.boxes === 2 || (k + j) % 2 === 0) { mesh(new THREE.SphereGeometry(.16, 6, 4), lf, x - .2, wy + .06, fz + .16, b); mesh(new THREE.SphereGeometry(.11, 6, 4), M(PET[(k + j * 2 + x0) % 6]), x + .15, wy + .1, fz + .2, b); }
        else mesh(new THREE.SphereGeometry(.17, 6, 4), lf2, x, wy + .05, fz + .16, b);
      }); });
  }
  // 지붕
  const rc = st.rc && M(st.rc);
  if (st.roof === 'gable') {
    const sh = new THREE.Shape(); sh.moveTo(-W / 2 - .4, 0); sh.lineTo(W / 2 + .4, 0); sh.lineTo(0, 3.2); sh.closePath();
    const g2 = new THREE.ExtrudeGeometry(sh, { depth: Dp + .4, bevelEnabled: false }); g2.translate(0, 0, -(Dp + .4) / 2); mesh(g2, rc, 0, top, 0, b);
    const tri = new THREE.Shape(); tri.moveTo(-W / 2 + .3, 0); tri.lineTo(W / 2 - .3, 0); tri.lineTo(0, 2.75); tri.closePath(); mesh(new THREE.ShapeGeometry(tri), M(st.wall), 0, top + .02, fz + .22, b);
    mesh(new THREE.CircleGeometry(.6, 20), S('#fff1c8', { emissive: '#f6c770', emissiveIntensity: .6 }), 0, top + 1.05, fz + .24, b); mesh(new THREE.TorusGeometry(.62, .07, 6, 20), trim, 0, top + 1.05, fz + .25, b);
  } else if (st.roof === 'mansard') {
    const m2 = mesh(new THREE.CylinderGeometry(.5, .72, 2.2, 4, 1), rc, 0, top + 1.1, 0, b); m2.rotation.y = Math.PI / 4; m2.scale.set(W * .98, 1, Dp * .98);
    for (let i = -1; i <= 1; i++) { const dm = new THREE.Group(); dm.position.set(i * W * .3, top + .9, fz - .45); b.add(dm); mesh(new THREE.BoxGeometry(1.1, 1.1, .8), trim, 0, 0, 0, dm); mesh(new THREE.PlaneGeometry(.75, .75), S('#fff1c8', { emissive: '#f6c770', emissiveIntensity: .55 }), 0, 0, .41, dm); const cap = mesh(new THREE.CylinderGeometry(.01, .85, .6, 4), rc, 0, .85, 0, dm); cap.rotation.y = Math.PI / 4; }
    mesh(new THREE.BoxGeometry(W * .7, .16, Dp * .5), trim, 0, top + 2.25, 0, b);
  } else if (st.roof === 'barrel') {
    const bc = mesh(new THREE.CylinderGeometry(1, 1, W + .3, 24, 1, false, 0, Math.PI), rc, 0, top, 0, b); bc.rotation.z = Math.PI / 2; bc.scale.set(2.2, 1, Dp / 2 + .2);
    for (let i = 0; i < 5; i++) { const rb = mesh(new THREE.TorusGeometry(1, .05, 5, 20, Math.PI), trim, -W / 2 + .2 + i * (W - .4) / 4, top, 0, b); rb.rotation.y = Math.PI / 2; rb.scale.set(Dp / 2 + .22, 2.22, 1); }
  } else if (st.roof === 'dome') {
    mesh(new THREE.CylinderGeometry(2.6, 2.6, 1, 20), trim, 0, top + .5, -.5, b);
    const d = mesh(new THREE.SphereGeometry(2.6, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), S(st.rc, { metalness: .45, roughness: .35 }), 0, top + 1, -.5, b); d.scale.y = 1.15;
    if (st.prop !== 'cake') mesh(new THREE.ConeGeometry(.25, 1.2, 8), S(st.rc, { metalness: .5, roughness: .3 }), 0, top + 4.5, -.5, b);
  } else if (st.roof === 'cloud') {
    [[-4, .6, 0, 1.6], [-1.6, 1.2, -.5, 2.1], [1.2, 1, .3, 1.9], [3.8, .6, -.4, 1.5], [0, 2.2, -1, 1.6], [-2.6, 1.8, -1.6, 1.3], [2.6, 1.9, -1.4, 1.3]].forEach(([x, y, z, r]) => mesh(new THREE.SphereGeometry(r, 14, 10), S('#ffffff', { emissive: '#dde9ff', emissiveIntensity: .25 }), x, top + y, z, b));
  }
  // 차양: 줄무늬 + (있으면) 물결 끝단
  if (st.awn && tier !== 'premium') {
    for (let k = 0; k < 8; k++) { const aw = mesh(new THREE.BoxGeometry(W / 8, .12, 1.5), M(st.awn[k % 2]), -W / 2 + W / 16 + k * W / 8, 3.1, fz + .6, b); aw.rotation.x = .32; }
    if (st.scallop) for (let k = 0; k < 16; k++) mesh(new THREE.CircleGeometry(.36, 10, Math.PI, Math.PI), M(st.awn[(k >> 1) % 2]), -W / 2 + W / 32 + k * W / 16, 2.87, fz + 1.33, b);
  }
  if (st.pillars) [-1, 1].forEach(k => { for (let i = 0; i < 6; i++) mesh(new THREE.CylinderGeometry(.18, .18, .45, 10), M(st.pillars[i % 2]), k * (W / 2 - .7), .23 + i * .45, fz + 1.2, b); mesh(new THREE.SphereGeometry(.25, 10, 8), M(st.pillars[0]), k * (W / 2 - .7), 2.9, fz + 1.2, b); });
  if (st.balloons) [-1, 1].forEach(k => { const bx = k * (W / 2 - .9); mesh(new THREE.CylinderGeometry(.015, .015, 2.4, 4), M('#e7dcc8'), bx, 1.2, fz + 1.3, b); [[0, 0], [.35, .25], [-.35, .2], [.15, .55], [-.2, .6], [.45, -.1], [-.45, -.15]].forEach(([dx, dy], i) => mesh(new THREE.SphereGeometry(.3, 10, 8), glowM(['#f6a8bd', '#ffffff', '#e8c46a'][i % 3]), bx + dx, 2.7 + dy, fz + 1.3 + (i % 2) * .15, b)); });
  if (st.lace) for (let k = 0; k < 9; k++) { const x = -W / 2 + .8 + k * (W - 1.6) / 8; mesh(new THREE.BoxGeometry(.5, .6, .04), M(['#ffffff', '#cfe2ff', '#ffe0ea'][k % 3]), x, 7.6 - Math.sin(k / 8 * Math.PI) * .5, fz + .45, b); }
  if (st.lace) { const ln = mesh(new THREE.TorusGeometry(W / 2, .02, 4, 30, Math.PI), M('#8a6a5a'), 0, 8.15, fz + .43, b); ln.rotation.z = Math.PI; ln.scale.y = .1; }
  // 상징물
  const P = new THREE.Group(); b.add(P);
  const prem = tier === 'premium', baseY = prem ? 7.4 : top;
  if (prem) { P.position.set(-W / 2 + 2, 0, fz + .9); mesh(new THREE.BoxGeometry(3.4, .25, 1.8), trim, 0, baseY - .12, 0, P); }
  else P.position.set(0, 0, st.roof === 'gable' || st.roof === 'mansard' ? -Dp * .1 : 0);
  const y0 = st.roof === 'gable' ? baseY + 2.9 : st.roof === 'mansard' ? baseY + 2.35 : st.roof === 'barrel' ? baseY + 2.1 : st.roof === 'cloud' ? baseY + 3.2 : baseY;
  const pr = st.prop;
  if (pr === 'books') { [['#e2826b', 0, 0], ['#f0c75a', .1, .55], ['#7fb77a', -.15, 1.1]].forEach(([c, r, y]) => { const bk = new THREE.Group(); bk.position.set(0, y0 + y + .25, 0); bk.rotation.y = r; P.add(bk); mesh(new THREE.BoxGeometry(3, .5, 2.1), M(c), 0, 0, 0, bk); mesh(new THREE.BoxGeometry(2.8, .38, 2.12), M('#fbf6ee'), .12, 0, 0, bk); }); const ob = new THREE.Group(); ob.position.set(0, y0 + 2.1, .2); P.add(ob); [-1, 1].forEach(k => { const pg = mesh(new THREE.BoxGeometry(1.3, .06, 1.6), M('#fffaf0'), k * .64, 0, 0, ob); pg.rotation.z = -k * .3; }); }
  if (pr === 'camera') { const c = new THREE.Group(); c.position.set(0, y0 + 1, 0); P.add(c); mesh(new THREE.BoxGeometry(3, 1.8, 1.4), M('#3a3048'), 0, 0, 0, c); mesh(new THREE.BoxGeometry(3.04, .5, 1.44), M('#c9a27a'), 0, -.45, 0, c); mesh(new THREE.CylinderGeometry(.7, .7, .7, 20), M('#2b2a33'), 0, 0, .9, c).rotation.x = Math.PI / 2; mesh(new THREE.CircleGeometry(.5, 20), S('#9fd2ff', { emissive: '#6fa8e8', emissiveIntensity: .6 }), 0, 0, 1.26, c); mesh(new THREE.BoxGeometry(.7, .45, .5), M('#e7ddf6'), -1, 1.1, 0, c); mesh(new THREE.BoxGeometry(.5, .3, .3), glowM('#fff3c0'), -1, 1.1, .3, c); mesh(new THREE.CylinderGeometry(.25, .25, .25, 12), M('#e2826b'), 1, 1, 0, c); }
  if (pr === 'cup') { const c = new THREE.Group(); c.position.set(0, y0, 0); P.add(c); mesh(new THREE.CylinderGeometry(1.7, 1.7, .15, 24), M('#fbf6ee'), 0, .08, 0, c); mesh(new THREE.CylinderGeometry(1.15, .85, 1.7, 24), M('#fbf6ee'), 0, 1, 0, c); mesh(new THREE.CylinderGeometry(1.05, 1.05, .05, 24), M('#7a4e34'), 0, 1.82, 0, c); const h = mesh(new THREE.TorusGeometry(.5, .14, 8, 16), M('#fbf6ee'), 1.2, 1.05, 0, c); mesh(new THREE.TorusGeometry(.35, .04, 6, 14), M('#fbf6ee'), 0, 1.86, 0, c).rotation.x = Math.PI / 2; [[.0, 2.5, .2], [.35, 3.2, -.1], [-.2, 3.9, 0]].forEach(([x, y, z], i) => mesh(new THREE.SphereGeometry(.38 - i * .07, 10, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', transparent: true, opacity: .6, depthWrite: false }), x, y, z, c)); mesh(new THREE.BoxGeometry(1.2, .5, .06), M('#e8a7b6'), 0, 1, 1.02, c).rotation.x = -.1; }
  if (pr === 'tulips') [[-2.2, 0, 1.6], [0, -.4, 2.3], [2.2, .1, 1.8]].forEach(([x, z, h], i) => { mesh(new THREE.CylinderGeometry(.09, .12, h, 6), lf2, x, y0 + h / 2, z, P); const lfm = mesh(new THREE.SphereGeometry(.4, 8, 6), lf, x + .3, y0 + h * .35, z, P); lfm.scale.set(1, .35, .5); lfm.rotation.z = .6; const bl = mesh(new THREE.SphereGeometry(.6, 12, 10), M(['#ff8fa8', '#f9d36b', '#f6a8bd'][i]), x, y0 + h + .35, z, P); bl.scale.y = 1.25; for (let k = 0; k < 3; k++) { const pt = mesh(new THREE.ConeGeometry(.28, .5, 6), M(['#ff8fa8', '#f9d36b', '#f6a8bd'][i]), x + Math.cos(k * 2.1) * .35, y0 + h + .95, z + Math.sin(k * 2.1) * .35, P); } });
  if (pr === 'icecream') { const c = new THREE.Group(); c.position.set(0, y0, 0); P.add(c); const cn = mesh(new THREE.ConeGeometry(1, 2.8, 16), M('#e3b06a'), 0, 1.4, 0, c); cn.rotation.x = Math.PI; for (let i = 0; i < 4; i++) { const r = mesh(new THREE.TorusGeometry(.9 - i * .2, .03, 4, 16), M('#c78f4e'), 0, 2.4 - i * .55, 0, c); r.rotation.x = Math.PI / 2; } mesh(new THREE.SphereGeometry(1.1, 16, 12), M('#f6b8cc'), 0, 3.1, 0, c); mesh(new THREE.SphereGeometry(.95, 16, 12), M('#bfe8d8'), 0, 4.2, 0, c); mesh(new THREE.SphereGeometry(.25, 10, 8), glowM('#e2414f'), 0, 5.25, 0, c); for (let k = 0; k < 10; k++) mesh(new THREE.BoxGeometry(.08, .22, .08), M(PET[k % 6]), Math.cos(k) * .8, 3.4 + (k % 3) * .3, Math.sin(k) * .8, c); }
  if (pr === 'cake') { const c = new THREE.Group(); c.position.set(0, top + 3.85, -.5); P.add(c); [[1.1, .5, '#fff8ec'], [.8, .45, '#f6c8d4'], [.5, .4, '#fff8ec']].reduce((y, [r, h, col]) => { mesh(new THREE.CylinderGeometry(r, r, h, 20), M(col), 0, y + h / 2, 0, c); mesh(new THREE.TorusGeometry(r, .06, 5, 20), M('#e8c46a'), 0, y + h, 0, c).rotation.x = Math.PI / 2; return y + h; }, 0); mesh(new THREE.CylinderGeometry(.06, .06, .4, 6), M('#f6a8bd'), 0, 1.55, 0, c); mesh(new THREE.SphereGeometry(.1, 8, 6), glowM('#ffcf5a'), 0, 1.82, 0, c); P.position.set(0, 0, 0); }
  if (pr === 'rainbow') { ['#ff8f8f', '#f9b56b', '#f9d36b', '#8fd18a', '#86b8e8', '#b49ae8'].forEach((cl, i) => { const r = mesh(new THREE.TorusGeometry(3.4 - i * .3, .16, 6, 28, Math.PI), glowM(cl), 0, top + 2.2, -.6, P); }); }
  if (pr === 'clock') { const t = new THREE.Group(); t.position.set(0, y0, 0); P.add(t); mesh(new THREE.BoxGeometry(1.8, 3, 1.8), M('#e3ecdf'), 0, 1.5, 0, t); mesh(new THREE.CylinderGeometry(.01, 1.5, 1.6, 4), M('#4f7f6c'), 0, 3.8, 0, t).rotation.y = Math.PI / 4; mesh(new THREE.CircleGeometry(.72, 24), S('#fffaf0', { emissive: '#fff1c8', emissiveIntensity: .5 }), 0, 2.1, .91, t); mesh(new THREE.TorusGeometry(.74, .07, 6, 24), M('#4f7f6c'), 0, 2.1, .92, t); mesh(new THREE.BoxGeometry(.06, .5, .02), M('#2b2a33'), 0, 2.3, .94, t); const hd = mesh(new THREE.BoxGeometry(.06, .4, .02), M('#2b2a33'), .14, 2.03, .94, t); hd.rotation.z = -2; mesh(new THREE.SphereGeometry(.22, 10, 8), M('#e8c46a'), 0, 4.75, 0, t); }
  if (pr === 'bow') { const c = new THREE.Group(); c.position.set(0, baseY + 1.3, 0); P.add(c); [-1, 1].forEach(k => { const lp = mesh(new THREE.TorusGeometry(.6, .26, 8, 18), S('#ff7fa3', { emissive: '#ff7fa3', emissiveIntensity: .2 }), k * .7, .2, 0, c); lp.scale.set(1.1, .8, .6); const tl = mesh(new THREE.BoxGeometry(.35, 1.1, .12), S('#ff7fa3'), k * .4, -.75, 0, c); tl.rotation.z = k * .35; }); mesh(new THREE.SphereGeometry(.32, 12, 10), S('#ff5f8a'), 0, .2, .05, c); }
  if (pr === 'stroller') { const c = new THREE.Group(); c.position.set(0, baseY + .35, 0); c.rotation.y = .5; P.add(c); mesh(new THREE.BoxGeometry(1.8, .7, 1.1), M('#8fa6dc'), 0, .9, 0, c); const hd = mesh(new THREE.SphereGeometry(.85, 14, 10, 0, Math.PI, 0, Math.PI / 2), M('#f6f9ff'), -.45, 1.25, 0, c); hd.rotation.y = Math.PI / 2; hd.rotation.z = .2; [[-.7, .55], [.7, .55], [-.7, -.55], [.7, -.55]].forEach(([x, z]) => mesh(new THREE.TorusGeometry(.28, .08, 6, 14), M('#3a3f52'), x, .3, z, c)); const hb = mesh(new THREE.CylinderGeometry(.05, .05, 1.2, 6), M('#3a3f52'), 1.05, 1.5, 0, c); hb.rotation.z = -.5; }
  if (pr === 'horse') { const c = new THREE.Group(); c.position.set(0, baseY + .15, 0); c.rotation.y = .4; P.add(c); const rk = mesh(new THREE.TorusGeometry(1.6, .08, 5, 20, Math.PI * .5), M('#8a5e40'), 0, 1.55, 0, c); rk.rotation.z = Math.PI * 1.25; [-.35, .35].forEach(z => { const r2 = rk.clone(); r2.position.z = z; c.add(r2); }); rk.visible = false; mesh(new THREE.BoxGeometry(1.5, .65, .6), M('#e8c9a0'), 0, 1.1, 0, c); mesh(new THREE.BoxGeometry(.45, .9, .45), M('#e8c9a0'), .8, 1.6, 0, c); mesh(new THREE.BoxGeometry(.6, .35, .4), M('#e8c9a0'), 1.05, 2, 0, c); mesh(new THREE.BoxGeometry(.18, .7, .5), M('#c9614a'), .62, 1.75, 0, c); [[-.55, .2], [.55, .2], [-.55, -.2], [.55, -.2]].forEach(([x, z]) => mesh(new THREE.BoxGeometry(.14, .6, .14), M('#e8c9a0'), x, .6, z, c)); mesh(new THREE.BoxGeometry(.6, .1, .7), M('#c9614a'), -.1, 1.47, 0, c); }
  if (pr === 'moon') { const c = new THREE.Group(); c.position.set(0, baseY + 1.6, 0); P.add(c); const mn = mesh(new THREE.TorusGeometry(.9, .34, 10, 28, Math.PI * 1.3), S('#ffe9a8', { emissive: '#f6d070', emissiveIntensity: .55 }), 0, 0, 0, c); mn.rotation.z = Math.PI * .35; [[1.3, .9], [-1.2, 1.1], [.4, 1.6]].forEach(([x, y]) => mesh(new THREE.OctahedronGeometry(.22), new THREE.MeshBasicMaterial({ color: '#fff6c8', toneMapped: false }), x, y, 0, c)); }
  if (pr === 'disco') { const c = new THREE.Group(); c.position.set(0, y0 + 2.4, 0); P.add(c); mesh(new THREE.CylinderGeometry(.03, .03, 1.2, 4), M('#c9cdd6'), 0, 1.2, 0, c); mesh(new THREE.SphereGeometry(1.3, 12, 8), S('#d8dce8', { metalness: .9, roughness: .15, flatShading: true, emissive: '#6a5a8a', emissiveIntensity: .3 }), 0, 0, 0, c); ['#ff2f8a', '#2fe8ff', '#7dff4d', '#ffe14d'].forEach((cl, i) => { const bm = mesh(new THREE.ConeGeometry(.35, 2.4, 8, 1, true), new THREE.MeshBasicMaterial({ color: cl, transparent: true, opacity: .35, depthWrite: false, toneMapped: false }), Math.cos(i * 1.57) * 1.1, -1.4, Math.sin(i * 1.57) * 1.1, c); bm.rotation.z = Math.cos(i * 1.57) * .5; bm.rotation.x = -Math.sin(i * 1.57) * .5; }); }
  if (pr === 'cocktail') { const c = new THREE.Group(); c.position.set(0, y0, 0); P.add(c); mesh(new THREE.CylinderGeometry(.6, .6, .08, 16), M('#e8c46a'), 0, .04, 0, c); mesh(new THREE.CylinderGeometry(.08, .08, 1.3, 8), M('#e8c46a'), 0, .7, 0, c); const gl = mesh(new THREE.ConeGeometry(1.1, 1.3, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: .45, side: THREE.DoubleSide }), 0, 2, 0, c); gl.rotation.x = Math.PI; const lq = mesh(new THREE.ConeGeometry(.95, 1.1, 20), S('#ff6fa0', { emissive: '#ff5f8a', emissiveIntensity: .5 }), 0, 2.08, 0, c); lq.rotation.x = Math.PI; mesh(new THREE.SphereGeometry(.2, 10, 8), glowM('#9fe870'), .5, 2.75, 0, c); const pk = mesh(new THREE.CylinderGeometry(.03, .03, 1.2, 4), M('#ffffff'), .25, 2.9, 0, c); pk.rotation.z = -.5; }
  if (pr === 'onsen') { const c = new THREE.Group(); c.position.set(0, y0, 0); P.add(c); const bw = mesh(new THREE.SphereGeometry(1.2, 18, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M('#e2826b'), 0, 1.1, 0, c); mesh(new THREE.CylinderGeometry(1.15, 1.15, .06, 18), S('#9fd2ff', { emissive: '#6fa8e8', emissiveIntensity: .4 }), 0, 1.05, 0, c); [-.6, 0, .6].forEach((x, i) => { for (let k = 0; k < 5; k++) mesh(new THREE.SphereGeometry(.17 - k * .015, 8, 6), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffd0c0', emissiveIntensity: .4, transparent: true, opacity: .85 }), x + Math.sin(k * 1.3 + i) * .18, 1.5 + k * .38, 0, c); }); }
  if (pr === 'stones') { const c = new THREE.Group(); c.position.set(0, y0, 0); P.add(c); [[1.1, .45, '#8a8f98'], [.85, .4, '#a8aeb8'], [.62, .35, '#c4c8d0'], [.4, .3, '#dfe2e8']].reduce((y, [r, h, cl]) => { const st2 = mesh(new THREE.SphereGeometry(r, 14, 10), S(cl), 0, y + h / 2, 0, c); st2.scale.y = h / r / 1.6; return y + h * .8; }, 0); for (let k = 0; k < 5; k++) mesh(new THREE.ConeGeometry(.22, .5, 6), M(['#f6a8bd', '#ffffff'][k % 2]), Math.cos(k * 1.26) * 1.4, .2, Math.sin(k * 1.26) * 1.4, c).rotation.z = Math.cos(k) * .3; mesh(new THREE.CylinderGeometry(.15, .15, .35, 10), M('#fff8ec'), 1.2, .2, .7, c); mesh(new THREE.SphereGeometry(.08, 6, 5), glowM('#ffcf5a'), 1.2, .45, .7, c); }
  if (pr === 'lotus') { const c = new THREE.Group(); c.position.set(0, top + 3.9, -.5); P.add(c); for (let r = 0; r < 2; r++) for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2 + r * .4, pt = mesh(new THREE.SphereGeometry(.5 - r * .12, 10, 8), S(r ? '#ffd0e0' : '#f6a8c8', { emissive: '#f6a8c8', emissiveIntensity: .2 }), Math.cos(a) * (.7 - r * .3), .3 + r * .2, Math.sin(a) * (.7 - r * .3), c); pt.scale.set(.5, .35, 1); pt.rotation.y = -a; pt.rotation.x = .3; } mesh(new THREE.SphereGeometry(.25, 10, 8), glowM('#f9d36b'), 0, .6, 0, c); }
  if (pr === 'joystick') { const c = new THREE.Group(); c.position.set(0, y0, 0); P.add(c); mesh(new THREE.BoxGeometry(2.8, .8, 1.8), M('#2a2250'), 0, .4, 0, c); mesh(new THREE.BoxGeometry(2.84, .1, 1.84), neonMat('#4de8ff'), 0, .82, 0, c); mesh(new THREE.CylinderGeometry(.1, .1, 1.3, 8), M('#c9cdd6'), -.6, 1.4, 0, c); mesh(new THREE.SphereGeometry(.42, 14, 10), glowM('#ff3f6a'), -.6, 2.1, 0, c); [[.5, '#ffe14d'], [1, '#5dffa8']].forEach(([x, cl]) => mesh(new THREE.CylinderGeometry(.22, .22, .2, 14), glowM(cl), x, .9, 0, c)); }
  if (pr === 'mic') { const c = new THREE.Group(); c.position.set(0, y0, 0); c.rotation.z = -.25; P.add(c); mesh(new THREE.CylinderGeometry(.22, .32, 2.2, 14), M('#2b2a33'), 0, 1.1, 0, c); mesh(new THREE.CylinderGeometry(.45, .4, .3, 16), M('#e8c46a'), 0, 2.3, 0, c); mesh(new THREE.SphereGeometry(.65, 16, 12), S('#c9cdd6', { metalness: .7, roughness: .3, emissive: '#7a6aa8', emissiveIntensity: .2 }), 0, 2.85, 0, c); [-1, 1].forEach(k => { for (let i = 0; i < 3; i++) mesh(new THREE.OctahedronGeometry(.13), neonMat(['#ffe14d', '#ff5fa2', '#4de8ff'][i]), k * (1 + i * .3), 2.6 + i * .45, 0, c); }); }
  if (pr === 'teddy') { const c = new THREE.Group(); c.position.set(0, y0 - .3, 0); P.add(c); const fur = M('#c9946c'), lt = M('#f1d6b8'); mesh(new THREE.SphereGeometry(1, 16, 12), fur, 0, 1, 0, c); mesh(new THREE.SphereGeometry(.55, 12, 10), lt, 0, .95, .62, c); mesh(new THREE.SphereGeometry(.78, 16, 12), fur, 0, 2.3, 0, c); [-1, 1].forEach(k => { mesh(new THREE.SphereGeometry(.3, 10, 8), fur, k * .6, 2.9, 0, c); mesh(new THREE.SphereGeometry(.16, 8, 6), M('#f6a8bd'), k * .6, 2.9, .15, c); mesh(new THREE.SphereGeometry(.08, 8, 6), M('#2b2a33'), k * .25, 2.42, .7, c); mesh(new THREE.SphereGeometry(.32, 10, 8), fur, k * .95, 1.3, .2, c); mesh(new THREE.SphereGeometry(.36, 10, 8), fur, k * .5, .25, .45, c); }); mesh(new THREE.SphereGeometry(.28, 10, 8), lt, 0, 2.15, .65, c); mesh(new THREE.SphereGeometry(.09, 8, 6), M('#2b2a33'), 0, 2.25, .9, c); const bw = mesh(new THREE.TorusGeometry(.18, .08, 6, 12), M('#ff7fa3'), 0, 1.72, .6, c); }

}
(function buildStreet() {
  const g = new THREE.Group(); g.position.set(PLAZA.x, 0, PLAZA.z); scene.add(g); plazaGroup = g;
  const L = PLAZA.r;
  mesh(new THREE.BoxGeometry(L * 2 + 40, 2, L * 2 + 40), M('#78a862'), 0, -1, 0, g).receiveShadow = true;
  // 블록 안쪽(건물 뒤)은 낮은 지붕들로 채워 빈 땅이 안 보이게
  // 가게 뒤 블록: 불 켜진 작은 집들과 나무가 모인 뒷골목 동네 (하늘기차에서 내려다보여요)
  { const quads = [[-1, -1], [-1, 1], [1, 1]], spots = [];
    quads.forEach(([sx, sz]) => { mesh(new THREE.BoxGeometry(L - 24, .1, L - 24), M('#6f9a5e'), sx * (L / 2 + 12), .05, sz * (L / 2 + 12), g); for (let a = 30; a < L - 4; a += 9) for (let b2 = 30; b2 < L - 4; b2 += 9) spots.push([sx * a + (Math.random() - .5) * 2, sz * b2 + (Math.random() - .5) * 2]); });
    const bodyGeo = new THREE.BoxGeometry(4.2, 3.2, 4.2), roofGeo = new THREE.ConeGeometry(3.4, 2, 4), trunkGeo = new THREE.CylinderGeometry(.2, .3, 1.6, 6), leafGeo = new THREE.IcosahedronGeometry(1.4, 0);
    const wtex = facadeTex('#efe5d5').clone(); wtex.needsUpdate = true; wtex.repeat.set(1, 1); const wemi = winEmi['#efe5d5'].clone(); wemi.needsUpdate = true;
    const farD = ([x, z]) => { const ax = Math.abs(x), az = Math.abs(z); if (Math.hypot(ax - 64, az - 64) < 44) return false; if (Math.abs(ax - az) < 10 && ax < 74) return false; return true; }, houses2 = spots.filter((q, i) => i % 3 === 0 && farD(q)), trees2 = spots.filter((q, i) => i % 6 === 1 && farD(q));
    const hb = new THREE.InstancedMesh(bodyGeo, new THREE.MeshStandardMaterial({ map: wtex, emissiveMap: wemi, emissive: '#ffffff', emissiveIntensity: 1, roughness: .85 }), houses2.length);
    const hr = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ roughness: .8 }), houses2.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), col = new THREE.Color(), RC = ['#e2826b', '#8fa6dc', '#7482c8', '#5a8f64', '#c99a6a', '#e8a7b6'];
    houses2.forEach(([x, z], i) => { const k = .8 + (i % 3) * .2; plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: 2.4 * k + .3 }); }); houses2.forEach(([x, z], i) => { const k = .8 + (i % 3) * .2, ry = (i % 4) * Math.PI / 2; q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry); sc.set(k, k * (1 + (i % 2) * .35), k); m4.compose(new THREE.Vector3(x, 1.6 * sc.y, z), q, sc); hb.setMatrixAt(i, m4); q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 4 + ry); sc.set(k, k, k); m4.compose(new THREE.Vector3(x, 3.2 * k * (1 + (i % 2) * .35) + k, z), q, sc); hr.setMatrixAt(i, m4); hr.setColorAt(i, col.set(RC[i % RC.length])); });
    const tt = new THREE.InstancedMesh(trunkGeo, M('#8a6044'), trees2.length), tl = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ roughness: .9, flatShading: true }), trees2.length);
    trees2.forEach(([x, z]) => plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: 1 }));
    trees2.forEach(([x, z], i) => { m4.makeTranslation(x, .8, z); tt.setMatrixAt(i, m4); m4.makeTranslation(x, 2.4, z); tl.setMatrixAt(i, m4); tl.setColorAt(i, col.set(TC[i % 4])); });
    [hb, hr, tt, tl].forEach(o => { o.castShadow = false; o.receiveShadow = true; g.add(o); });
    // 뒷골목 길과 가로등
    quads.forEach(([sx, sz]) => {
      for (let a = 25.5; a < L - 4; a += 9) { mesh(new THREE.BoxGeometry(L - 26, .04, 2.4), M('#cdbd9c'), sx * (L / 2 + 13), .13, sz * a, g); mesh(new THREE.BoxGeometry(2.4, .04, L - 26), M('#cdbd9c'), sx * a, .15, sz * (L / 2 + 13), g); }
      for (let a = 34.5; a < L - 8; a += 18) for (let b2 = 34.5; b2 < L - 8; b2 += 18) { const x = sx * a + .9, z = sz * b2 + .9; mesh(new THREE.CylinderGeometry(.06, .08, 3, 6), M('#4a4450'), x, 1.5, z, g); mesh(new THREE.SphereGeometry(.22, 10, 8), S('#fff0c8', { emissive: '#f6c770', emissiveIntensity: 1 }), x, 3.1, z, g); }
    });
  }
  // 길: 벽돌 길 + 보도
  const brick = M('#c9b292'), walk = M('#e2d6c2');
  mesh(new THREE.CylinderGeometry(SQ, SQ, .07, 64), M('#d9c8a8'), 0, .035, 0, g).receiveShadow = true; mesh(new THREE.TorusGeometry(SQ - .6, .25, 4, 64), M('#c9b292'), 0, .07, 0, g).rotation.x = Math.PI / 2;
  [[0, 0, 12, L * 2], [0, 0, L * 2, 12]].forEach(([x, z, w, d]) => mesh(new THREE.BoxGeometry(w, .06, d), brick, x, .03, z, g).receiveShadow = true);
  [[-8.65, 0, 5.3, L * 2], [8.65, 0, 5.3, L * 2], [0, -8.65, L * 2, 5.3], [0, 8.65, L * 2, 5.3]].forEach(([x, z, w, d]) => mesh(new THREE.BoxGeometry(w, .1, d), walk, x, .05, z, g).receiveShadow = true);
  for (let k = -L + 4; k < L; k += 3) { if (Math.abs(k) < SQ + 1) continue; mesh(new THREE.BoxGeometry(5, .02, .12), M('#b89f7e'), 0, .07, k, g); mesh(new THREE.BoxGeometry(.12, .02, 5), M('#b89f7e'), k, .07, 0, g); }
  // 가운데 작은 분수 광장
  mesh(new THREE.CylinderGeometry(7.5, 7.5, .08, 40), M('#e8dcc6'), 0, .08, 0, g);
  mesh(new THREE.CylinderGeometry(3.6, 3.8, .7, 32), M('#ece2cf'), 0, .35, 0, g);
  mesh(new THREE.CylinderGeometry(3.2, 3.2, .1, 32), S('#5fa6c9', { roughness: .15 }), 0, .66, 0, g);
  mesh(new THREE.CylinderGeometry(.35, .55, 4.4, 10), M('#f3ebdd'), 0, 2.6, 0, g);
  const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .45 : 1.1, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const st = mesh(new THREE.ExtrudeGeometry(sh, { depth: .3, bevelEnabled: true, bevelSize: .06, bevelThickness: .06 }), S('#f0c75a', { emissive: '#d99a20', emissiveIntensity: .5 }), 0, 5.6, -.15, g); st.rotation.z = Math.PI; g.userData.star = st;
  g.userData.jets = []; for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.userData.jets.push(mesh(new THREE.CylinderGeometry(.06, .16, 1.6, 6), S('#cfe8f4', { transparent: true, opacity: .7 }), Math.cos(a) * 2.2, 1.4, Math.sin(a) * 2.2, g)); }
  plazaSolids.push({ x: PLAZA.x, z: PLAZA.z, r: 4 }); plazaMarks.push({ n: '별 분수', x: 0, z: 0, kind: 'fountain' });
  // 가로등 · 가로수 · 벤치
  const lamp = (x, z) => { mesh(new THREE.CylinderGeometry(.07, .1, 3.8, 8), M('#4a4450'), x, 1.9, z, g); mesh(new THREE.SphereGeometry(.28, 12, 10), S('#fff0c8', { emissive: '#f6c770', emissiveIntensity: 1 }), x, 3.95, z, g); plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: .3 }); };
  const planterTree = (x, z, i) => { mesh(new THREE.BoxGeometry(1.4, .4, 1.4), M('#b8a58a'), x, .2, z, g); tree(x, z, .85, TC[i % 4], g, false); plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: .85 }); };
  let i = 0;
  for (let k = -(L - 6); k <= L - 6; k += 12) {
    if (Math.abs(k) < SQ + 2) continue;
    [-1, 1].forEach(s => { lamp(s * 10.4, k); lamp(k, s * 10.4); planterTree(s * 9.6, k + 6 * (k > 0 ? -1 : 1), i++); if (!(s > 0 && k < 0)) planterTree(k + 6 * (k > 0 ? -1 : 1), s * 9.6, i++); });
  }
  const sideBench = (x, z, ry) => { bench(x, z, ry, g); plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: .6 }); [-.45, .45].forEach(o => plazaSeats.push({ x: PLAZA.x + x + Math.cos(ry) * o + Math.sin(ry) * .05, z: PLAZA.z + z - Math.sin(ry) * o + Math.cos(ry) * .05, ry, h: .55 })); };
  [[-9.6, 36, Math.PI / 2], [9.6, -38, -Math.PI / 2], [-9.6, -50, Math.PI / 2], [36, 9.6, Math.PI], [-50, -9.6, 0], [9.6, 50, -Math.PI / 2], [-16, -16, Math.PI / 4], [16, 16, -Math.PI * .75]].forEach(([x, z, ry]) => sideBench(x, z, ry));
  [[5.5, 5.5], [-5.5, 5.5], [5.5, -5.5], [-5.5, -5.5]].forEach(([x, z]) => sideBench(x, z, Math.atan2(-x, -z)));
  // 큰길 위 줄전구
  const bulbC = ['#ffe3a0', '#ffc8d0', '#c8e0ff', '#d8ffd0'];
  for (let k = -(L - 10); k <= L - 10; k += 12) { if (Math.abs(k) < SQ + 2) continue; for (let t = 0; t <= 12; t++) { const x = -10.4 + t * 20.8 / 12, y = 5.2 - Math.sin(t / 12 * Math.PI) * 1.1; mesh(new THREE.SphereGeometry(.09, 6, 4), new THREE.MeshBasicMaterial({ color: bulbC[t % 4], toneMapped: false }), x, y, k, g); } }
  // 건물
  LOTS.forEach(([street, sd, c, name, tier, col, text, hh]) => {
    const W = 11.6, Dp = tier === 'premium' ? 12 : 9;
    let x, z, ry;
    const cc = Math.sign(c) * (Math.abs(c) * LOT_SC + 10);
    if (street === 'main') { x = sd * (SW + .3 + Dp / 2); z = cc; ry = sd > 0 ? -Math.PI / 2 : Math.PI / 2; }
    else { z = sd * (SW + .3 + Dp / 2); x = cc; ry = sd > 0 ? Math.PI : 0; }
    if (tier === 'closet') { const Lw = W * 2 + 6.4, H = buildClosetShop(g, x, z, ry, Lw, Dp); const fx = Math.sin(ry), fz = Math.cos(ry);
      shopDoors.push({ shop: { n: name, tier, t: text || '', H, bx: x, bz: z, ry, W: Lw, Dp }, x: PLAZA.x + x + fx * (Dp / 2 + 1.4), z: PLAZA.z + z + fz * (Dp / 2 + 1.4) });
      plazaMarks.push({ n: name, x, z, w: Dp, d: Lw, tier: 'place', col });
      [-1, 1].forEach(k => { const cx = k * Lw * .3, lz = Dp / 2 + .75; plazaMarks.push({ x: x + cx * Math.cos(ry) + lz * Math.sin(ry), z: z - cx * Math.sin(ry) + lz * Math.cos(ry), w: street === 'main' ? 1.5 : 6.6, d: street === 'main' ? 6.6 : 1.5, tier: 'case', col }); });   // 쇼윈도 진열대도 못 지나가게
      return; }
    // 가게와 가게 사이: 작은 정원과 나무
    { const gx = street === 'main' ? sd * 15.5 : cc + 9 * Math.sign(cc), gz = street === 'main' ? cc + 9 * Math.sign(cc) : sd * 15.5;
      if (Math.abs(street === 'main' ? gz : gx) < L - 4) {
        const along = street === 'main', ln = 16;   // 큰길에서 뒷골목 동네로 이어지는 골목길
        mesh(new THREE.BoxGeometry(along ? ln : 4, .04, along ? 4 : ln), M('#dccdb3'), along ? sd * (SW + ln / 2) : gx, .17, along ? gz : sd * (SW + ln / 2), g);
        for (let t = 0; t <= 8; t++) { const u = SW + 1 + t * (ln - 2) / 8; mesh(new THREE.SphereGeometry(.09, 6, 4), new THREE.MeshBasicMaterial({ color: ['#ffe3a0', '#ffc8d0', '#c8e0ff', '#d8ffd0'][t % 4], toneMapped: false }), along ? sd * u : gx + Math.sin(t) * .8, 4.2 - Math.sin(t / 8 * Math.PI) * .5, along ? gz + Math.sin(t) * .8 : sd * u, g); }
        const gs = signMesh(['골목'], .9, .4, '#3a3048', '#ffe9a8'); gs.position.set(along ? sd * (SW + .6) : gx - 2.4, 2.6, along ? gz - 2.4 : sd * (SW + .6)); gs.rotation.y = along ? (sd > 0 ? -Math.PI / 2 : Math.PI / 2) : (sd > 0 ? Math.PI : 0); g.add(gs);
      } }
    if (tier === 'green') { buildGreenhouse(g, x, z, ry, W, Dp); plazaMarks.push({ n: name, x, z, w: Dp, d: W, tier, col }); return; }
    const H = tier === 'premium' ? hh : tier === 'standard' ? 9 + (Math.abs(c) % 3) : tier === 'place' ? 7 + (Math.abs(c) % 2) * 1.5 : 6;
    const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = ry; g.add(b);
    const st = shopSty(name, tier);
    const wallCol = st ? st.wall : tier === 'premium' ? '#5a6a8a' : tier === 'vacant' ? '#d9cfc0' : ['#efe5d5', '#f3e2d2', '#e6ecf2', '#efe8d8'][Math.abs(c) % 4];
    const tex = facadeTex(wallCol).clone(); tex.needsUpdate = true; tex.repeat.set(W / 4, Math.max(1, (H - 3.4) / 4));
    const emi = winEmi[wallCol].clone(); emi.needsUpdate = true; emi.repeat.copy(tex.repeat);
    const upper = new THREE.MeshStandardMaterial({ map: tex, roughness: .8, emissiveMap: emi, emissive: '#ffffff', emissiveIntensity: 1 });
    // 네온: 가게마다 색이 달라요. 1층 테두리 + 지붕선 + (큰 건물은) 모서리 세로줄
    if (tier !== 'vacant') {
      const nc = neonMat(NEON[(Math.abs(c) + (street === 'main' ? 0 : 3) + (sd > 0 ? 1 : 0)) % NEON.length]), nc2 = neonMat(NEON[(Math.abs(c) + 2) % NEON.length]), fz = Dp / 2 + .1;
      mesh(new THREE.BoxGeometry(W * .82, .09, .09), nc, 0, 2.68, fz, b); [-1, 1].forEach(k => mesh(new THREE.BoxGeometry(.09, 2.4, .09), nc, k * W * .41, 1.48, fz, b));
      mesh(new THREE.BoxGeometry(W + .1, .12, .12), nc2, 0, H - .15, fz, b);
      if (tier === 'premium' || H > 9) [-1, 1].forEach(k => mesh(new THREE.BoxGeometry(.14, H - 3.6, .14), nc2, k * (W / 2 - .05), 3.4 + (H - 3.6) / 2, fz, b));
    }
    mesh(new THREE.BoxGeometry(W, H - 3.4, Dp), upper, 0, 3.4 + (H - 3.4) / 2, 0, b);
    mesh(new THREE.BoxGeometry(W, 3.4, Dp), M(st ? st.base : tier === 'premium' ? '#3a3f52' : col), 0, 1.7, 0, b);
    mesh(new THREE.BoxGeometry(W + .3, .35, Dp + .3), M(st ? (tier === 'premium' ? st.base : st.trim) : tier === 'premium' ? col : '#e7dcc8'), 0, H + .17, 0, b);
    // 1층 가게 앞면: 큰 유리창 + 문
    mesh(new THREE.PlaneGeometry(W * .78, 2.3), S(tier === 'vacant' ? (st ? '#ece4d6' : '#8a8f98') : '#f6dc9e', { emissive: tier === 'vacant' ? '#000000' : '#d9a65a', emissiveIntensity: tier === 'vacant' ? 0 : .45 }), 0, 1.45, Dp / 2 + .02, b);
    mesh(new THREE.BoxGeometry(1.5, 2.5, .08), M('#6a4e3e'), W * .3, 1.25, Dp / 2 + .05, b);
    if (tier !== 'vacant' && tier !== 'premium' && !(st && st.awn)) for (let k = 0; k < 8; k++) { const aw = mesh(new THREE.BoxGeometry(W / 8, .12, 1.5), M(k % 2 ? '#f6efe4' : col), -W / 2 + W / 16 + k * W / 8, 3.1, Dp / 2 + .6, b); aw.rotation.x = .32; }
    if (tier === 'place' && !(st && st.roof)) { const roof = mesh(new THREE.BoxGeometry(W + .2, 1.6, Dp * .7), M(col), 0, H + 1, 0, b); roof.rotation.x = 0; mesh(new THREE.CylinderGeometry(.45, .45, .6, 10), M('#e7dcc8'), W * .3, H + 2, -Dp * .1, b); }
    const sd0 = SHOP_DATA[name], title = sd0 ? sd0.brand : name;
    const sign = tier === 'vacant' ? signMesh(['입점 준비 중', '이 자리 입점 문의'], 3.2, 1.1, '#fbf3e6', '#8a7a6a') : sd0 && tier !== 'premium' ? signMesh([title, name], Math.min(W * .85, 3.6 + title.length * .5), 1.35, '#fbf3e6', '#3a2f3a') : signMesh([name], Math.min(W * .8, 1.2 + name.length * .7), 1.05, tier === 'premium' ? col : '#fbf3e6', '#3a2f3a');
    sign.position.set(0, tier === 'premium' ? 3.75 : 3.85, Dp / 2 + .06); b.add(sign);
    if (tier === 'premium') {
      // 상호가 멀리서도 보이게: 2층 큰 간판 + 모서리 세로 간판 + 옥상 양면 간판
      const lit = S(col, { emissive: col, emissiveIntensity: .7 });
      mesh(new THREE.BoxGeometry(W * .94, 2.6, .3), lit, 0, 5.6, Dp / 2 + .12, b);
      const band = signMesh([title], W * .88, 2.2, '#fbf6ee', '#2b2a3a'); band.position.set(0, 5.6, Dp / 2 + .29); b.add(band);
      const vt = vertTex(title, 160, 160 * 5, '#2b2a3a', '#fbf3e6');
      [1, -1].forEach(sd2 => { const blade = mesh(new THREE.PlaneGeometry(1.5, 7.5), new THREE.MeshBasicMaterial({ map: vt, toneMapped: false }), W / 2 - .5, 7.6, Dp / 2 + 1.05, b); blade.rotation.y = sd2 * Math.PI / 2; blade.position.x += sd2 * .07; });
      mesh(new THREE.BoxGeometry(.12, 7.9, 1.7), lit, W / 2 - .5, 7.6, Dp / 2 + 1.05, b);
      [5, 10].forEach(y => mesh(new THREE.BoxGeometry(.1, .1, 1.1), M('#4a4450'), W / 2 - .5, y, Dp / 2 + .45, b));
      const sub = sd0 ? name + ' · 입점 예시' : '프리미엄 자리 · 입점 문의';
      const rz = Dp / 2 - .6;   // 옥상 간판은 앞쪽 끝에 세워서 길에서도 보여요
      [0, Math.PI].forEach(r => { const bb = signMesh([title, sub], 10, 3, '#2b2a3a', '#f6efe4'); bb.position.set(0, H + 2.9, rz + (r ? -.16 : .14)); bb.rotation.y = r; b.add(bb); });
      mesh(new THREE.BoxGeometry(10.5, 3.5, .25), lit, 0, H + 2.9, rz, b);
      [-4, 4].forEach(px => mesh(new THREE.BoxGeometry(.25, 1.3, .25), M('#4a4450'), px, H + 1, rz - .1, b));
    }
    if (name === '카페 별빛') { for (let k = 0; k < 6; k++) mesh(new THREE.PlaneGeometry(1.5, 2), S('#f6dc9e', { emissive: '#d9a65a', emissiveIntensity: .45 }), -W / 2 - .02, 1.5, -Dp / 2 + 1.2 + k * 1.5, b).rotation.y = -Math.PI / 2; }
    if (st) decoShop(b, st, W, Dp, H, tier);
    shadows(b);
    const fx = Math.sin(ry), fz = Math.cos(ry);
    const dx = x + fx * (Dp / 2 + 1.4) + Math.cos(ry) * W * .3, dz = z + fz * (Dp / 2 + 1.4) - Math.sin(ry) * W * .3;
    shopDoors.push({ shop: { n: name, tier, t: text || '', H, bx: x, bz: z, ry, W, Dp }, x: PLAZA.x + dx, z: PLAZA.z + dz });
    plazaMarks.push({ n: name, x, z, w: street === 'main' ? Dp : W, d: street === 'main' ? W : Dp, tier, col });
  });
  // 카페 테라스
  const T = TERRACE; mesh(new THREE.BoxGeometry(T.x1 - T.x0, .12, T.z1 - T.z0), M('#b5875f'), (T.x0 + T.x1) / 2, .06, (T.z0 + T.z1) / 2, g);
  [[-30, 13.6], [-24, 13.6], [-30, 17.8], [-24, 17.8]].forEach(([x, z], k) => {
    mesh(new THREE.CylinderGeometry(.55, .55, .06, 18), M('#f1e9de'), x, .78, z, g); mesh(new THREE.CylinderGeometry(.05, .05, .76, 6), M('#6a4e3e'), x, .4, z, g);
    mesh(new THREE.CylinderGeometry(.03, .03, 2.4, 6), M('#e7d9c2'), x, 1.2, z, g); mesh(new THREE.ConeGeometry(1.5, .5, 12), S(['#e8a7b6', '#8cc4af', '#f0c75a', '#86a0de'][k]), x, 2.5, z, g);
    plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: .65 });
    [[0, -1.05, 0], [0, 1.05, Math.PI], [1.05, 0, -Math.PI / 2]].forEach(([ox, oz, ry]) => {
      const ch = new THREE.Group(); mesh(new THREE.BoxGeometry(.48, .06, .48), M('#c79a6e'), 0, .47, 0, ch); mesh(new THREE.BoxGeometry(.48, .5, .06), M('#c79a6e'), 0, .74, -.21, ch);
      [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2]].forEach(([lx, lz]) => mesh(new THREE.BoxGeometry(.04, .46, .04), M('#8c6346'), lx, .23, lz, ch));
      const cry = ry + Math.PI; ch.position.set(x + ox, 0, z + oz); ch.rotation.y = cry; g.add(ch);
      plazaSeats.push({ x: PLAZA.x + x + ox, z: PLAZA.z + z + oz, ry: cry + Math.PI, h: .5 });
    });
  });
  for (let t = 0; t <= 10; t++) mesh(new THREE.SphereGeometry(.08, 6, 4), new THREE.MeshBasicMaterial({ color: bulbC[t % 4], toneMapped: false }), T.x0 + t * 1.2, 3.4 - Math.sin(t / 10 * Math.PI) * .6, T.z1 - .4, g);
  [[T.x0 + .5, T.z1 - .5], [T.x0 + .5, T.z0 + .6]].forEach(([x, z]) => { const p2 = itemMesh('plant'); p2.scale.setScalar(1.6); p2.position.set(x, 0, z); g.add(p2); });
  plazaMarks.push({ n: '카페 테라스', x: (T.x0 + T.x1) / 2, z: (T.z0 + T.z1) / 2, kind: 'terrace' });
  // 공원과 놀이터 (북동쪽)
  mesh(new THREE.BoxGeometry(L - SW, .05, L - SW), M('#86b96c'), (L + SW) / 2, .03, -(L + SW) / 2, g);
  [[76, -16], [94, -20], [94, -62], [92, -84], [78, -96], [36, -95], [10, -94], [66, -66], [40, -62], [96, -40]].forEach(([x, z], k) => { tree(x, z, 1.2, TC[k % 4], g, false); plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: 1.2 }); });
  const pathM = M('#dccdb3'); mesh(new THREE.TorusGeometry(18, 1.1, 4, 48), pathM, 39, .02, -39, g).rotation.x = Math.PI / 2;
  mesh(new THREE.BoxGeometry(2.2, .06, 12), pathM, 39, .04, -14, g); mesh(new THREE.BoxGeometry(12, .06, 2.2), pathM, 14, .04, -39, g);
  mesh(new THREE.CylinderGeometry(6, 6, .1, 32), S('#5fa6c9', { roughness: .15 }), 52, .06, -52, g); plazaSolids.push({ x: PLAZA.x + 52, z: PLAZA.z - 52, r: 6.3 });
  // 미끄럼틀
  const sl = new THREE.Group(); mesh(new THREE.BoxGeometry(1.6, .12, 1.6), M('#e8907c'), 0, 2, 0, sl); [[-.7, -.7], [.7, -.7], [-.7, .7], [.7, .7]].forEach(([a, c2]) => mesh(new THREE.CylinderGeometry(.06, .06, 2, 6), M('#f0c75a'), a, 1, c2, sl));
  const ramp = mesh(new THREE.BoxGeometry(1, .08, 3.2), M('#86a0de'), 0, 1.05, 2.2, sl); ramp.rotation.x = .62; for (let k = 0; k < 5; k++) mesh(new THREE.BoxGeometry(1.2, .06, .25), M('#f1e9de'), 0, .35 + k * .38, -1 - k * .05, sl);
  mesh(new THREE.ConeGeometry(1.3, 1.1, 4), M('#ec9fb6'), 0, 3.2, 0, sl).rotation.y = Math.PI / 4;
  sl.position.set(32, 0, -30); g.add(shadows(sl)); plazaSolids.push({ x: PLAZA.x + 32, z: PLAZA.z - 29, r: 1.8 });
  // 그네 (앉을 수 있어요)
  const sw = new THREE.Group(); [-1.8, 1.8].forEach(px => [-.6, .6].forEach(pz => { const lg = mesh(new THREE.CylinderGeometry(.06, .06, 3, 6), M('#8cc4af'), px, 1.4, pz * .8, sw); lg.rotation.x = pz > 0 ? -.25 : .25; }));
  mesh(new THREE.CylinderGeometry(.06, .06, 3.8, 6), M('#8cc4af'), 0, 2.85, 0, sw).rotation.z = Math.PI / 2;
  [-.8, .8].forEach(px => { [-.25, .25].forEach(o => mesh(new THREE.CylinderGeometry(.015, .015, 2, 4), M('#e7d9c2'), px + o, 1.85, 0, sw)); mesh(new THREE.BoxGeometry(.6, .06, .3), M('#e8907c'), px, .85, 0, sw); });
  sw.position.set(44, 0, -26); g.add(shadows(sw)); [-.8, .8].forEach(px => plazaSeats.push({ x: PLAZA.x + 44 + px, z: PLAZA.z - 26, ry: 0, h: .9 }));
  plazaSolids.push({ x: PLAZA.x + 42.2, z: PLAZA.z - 26, r: .3 }, { x: PLAZA.x + 45.8, z: PLAZA.z - 26, r: .3 });
  // 모래놀이터 · 시소
  mesh(new THREE.BoxGeometry(5, .25, 5), M('#b8a58a'), 30, .12, -44, g); mesh(new THREE.BoxGeometry(4.6, .27, 4.6), M('#ead9a8'), 30, .13, -44, g);
  const bucket = itemMesh('toybox'); bucket.scale.setScalar(.6); bucket.position.set(29, .25, -43); g.add(bucket);
  const ss = new THREE.Group(); mesh(new THREE.BoxGeometry(.3, .5, .3), M('#e8c26e'), 0, .25, 0, ss); const plank = mesh(new THREE.BoxGeometry(.35, .08, 3.6), M('#86a0de'), 0, .55, 0, ss); plank.rotation.x = .15; ss.position.set(46, 0, -40); g.add(shadows(ss)); g.userData.seesaw = plank;
  plazaSolids.push({ x: PLAZA.x + 46, z: PLAZA.z - 40, r: .6 });
  // 공원 벤치 · 나무 · 돗자리
  [[39, -20.5, Math.PI], [56, -36, -Math.PI / 2], [22, -39, Math.PI / 2]].forEach(([x, z, ry]) => sideBench(x, z, ry));
  [[21, -23], [20, -60], [60, -20], [64, -62], [26, -54], [58, -44], [34, -62], [50, -16], [14, -50], [66, -32]].forEach(([x, z], k) => { tree(x, z, 1.1, TC[k % 4], g, false); plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r: 1.1 }); });
  [[40, -48, '#e8a7b6'], [36, -36, '#a9c9e8']].forEach(([x, z, c]) => mesh(new THREE.BoxGeometry(2.6, .03, 2), M(c), x, .05, z, g));
  plazaMarks.push({ n: '놀이터 공원', x: 39, z: -39, kind: 'park' });
  // 남쪽 문 (마을로)
  const arch = new THREE.Group(); [-4.6, 4.6].forEach(x => mesh(new THREE.BoxGeometry(.9, 6.5, .9), M('#ece2cf'), x, 3.25, 0, arch));
  mesh(new THREE.BoxGeometry(10.5, 1.3, 1), M('#e2826b'), 0, 6.8, 0, arch);
  const sg = signMesh(['콩알 거리', '모든 마을 사람이 모여요'], 7, 1.2, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 6.8, -.52); sg.rotation.y = Math.PI; arch.add(sg);
  arch.position.set(0, 0, L - 1.5); g.add(shadows(arch)); plazaSolids.push({ x: PLAZA.x - 4.6, z: PLAZA.z + L - 1.5, r: .7 }, { x: PLAZA.x + 4.6, z: PLAZA.z + L - 1.5, r: .7 });
  // 밤하늘: 별 · 달 · 거리 조명
  { const n = 900, pos = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const a = Math.random() * Math.PI * 2, e = .12 + Math.random() * 1.35, r = 230; pos[k * 3] = Math.cos(a) * Math.cos(e) * r; pos[k * 3 + 1] = Math.sin(e) * r; pos[k * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: '#fff6dc', size: 1.6, sizeAttenuation: true, fog: false, transparent: true, opacity: .95 })); g.add(stars); g.userData.stars = stars;
    const glow = (c1, sz) => { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, c1); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(sz); return sp; };
    const moon = new THREE.Group(); mesh(new THREE.SphereGeometry(9, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff3d0', fog: false }), 0, 0, 0, moon);
    [[-2.5, 2, 2], [3, -1.5, 1.6], [.5, 3.6, 1.1]].forEach(([a, b2, r]) => mesh(new THREE.SphereGeometry(r, 12, 8), new THREE.MeshBasicMaterial({ color: '#efe0b8', fog: false }), a, b2, 8.2, moon));
    const mg = glow('rgba(255,240,200,.55)', 70); moon.add(mg); moon.position.set(-90, 120, -160); moon.lookAt(0, 0, 0); g.add(moon);
    // 가로등 불빛 번짐
    g.children.filter(o => o.geometry && o.geometry.type === 'SphereGeometry' && o.position.y > 3.8 && o.position.y < 4.1).forEach(o => { const s2 = glow('rgba(255,214,150,.6)', 3.2); s2.position.copy(o.position); g.add(s2); });
    [[0, 30], [0, -30], [0, 66], [0, -66], [30, 0], [-30, 0], [66, 0], [-66, 0], [0, 0], [40, -40]].forEach(([x, z], k) => { const l = new THREE.PointLight(['#ffd6a0', '#ffb8d8', '#b8d8ff'][k % 3], .9, 34, 1.6); l.position.set(x, 7, z); g.add(l); });
  }
  // 떠 있는 풍선
  g.userData.balloons = []; for (let k = 0; k < 10; k++) { const bl = mesh(new THREE.SphereGeometry(.5, 12, 10), S(bulbC[k % 4].replace('ff', 'e8'), { roughness: .3 }), (Math.random() - .5) * 16, 18 + Math.random() * 8, (Math.random() - .5) * 160, g); bl.scale.set(1, 1.2, 1); g.userData.balloons.push(bl); }
})();
const PLAZA_GATE = { x: PLAZA.x, z: PLAZA.z + PLAZA.r - 4 };
/* ---------- 콩알 거리 놀거리: 관람차 · 회전목마 · 야외 무대 · 포토 부스 · 이름 투표소 · 출산 축하 전광판 · 오늘의 별 · 가족 별자리 ---------- */
const FUN = { wheel: null, caro: null, stage: null, booth: null, vote: null, board: null, stars: [], sky: null, fw: [] };
const FW = { x: 80, z: -40, r: 12, hub: 14.5, n: 8, speed: Math.PI * 2 / 48 };
const CARO = { x: 24, z: -76, r: 3.6, n: 8, speed: .55 };
const STAGE = { x: 54, z: -88 };
const XMAS = { x: -15, z: 15 };   // 크리스마스 트리: 가운데 광장 북서쪽 구석
const BOOTH = { x: 19, z: -19, ry: -Math.PI / 4 };   // 분수 쪽을 봐요
const VOTE = { x: 30, z: -14.5 };
const BOARD = { x: 12.4, z: -62 };
function glowSprite(c1, sz) { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, c1); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sp.scale.setScalar(sz); return sp; }
(function buildFun() {
  const g = plazaGroup, solid = (x, z, r) => plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r });
  // 관람차: 거리에서 정면으로 보이게 바퀴 면이 서쪽(큰길)을 봐요
  { const w = new THREE.Group(); w.position.set(FW.x, 0, FW.z); g.add(w);
    [-1, 1].forEach(s => { [-1, 1].forEach(k => { const leg = mesh(new THREE.CylinderGeometry(.25, .35, FW.hub + 1, 8), M('#e8e2f0'), s * 1.6, FW.hub / 2, k * 5, w); leg.rotation.x = -k * .33; }); });
    mesh(new THREE.CylinderGeometry(.6, .6, 3.6, 12), M('#b9a6dc'), 0, FW.hub, 0, w).rotation.z = Math.PI / 2;
    const rim = new THREE.Group(); rim.position.set(0, FW.hub, 0); w.add(rim);
    [-1.1, 1.1].forEach(x => { const t = mesh(new THREE.TorusGeometry(FW.r, .18, 8, 48), neonMat('#ff8fc8'), x, 0, 0, rim); t.rotation.y = Math.PI / 2; });
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; [-1.1, 1.1].forEach(x => { const sp = mesh(new THREE.CylinderGeometry(.07, .07, FW.r, 6), neonMat(k % 2 ? '#7fe8ff' : '#ffe14d'), x, Math.sin(a) * FW.r / 2, Math.cos(a) * FW.r / 2, rim); sp.rotation.x = a - Math.PI / 2; }); }
    const gons = [];
    for (let k = 0; k < FW.n; k++) {
      const gd = new THREE.Group(), c = ['#e8a7b6', '#8fa6dc', '#f0c75a', '#8cc4af'][k % 4];
      mesh(new THREE.BoxGeometry(1.6, 1.4, 1.6), M(c), 0, -.9, 0, gd); mesh(new THREE.BoxGeometry(1.7, .18, 1.7), M('#fbf6ee'), 0, -.15, 0, gd);
      mesh(new THREE.PlaneGeometry(1.2, .7), new THREE.MeshBasicMaterial({ color: '#fff2c8', toneMapped: false }), -.81, -.8, 0, gd).rotation.y = -Math.PI / 2;
      mesh(new THREE.CylinderGeometry(.04, .04, .6, 4), M('#4a4450'), 0, .15, 0, gd);
      g.add(gd); gons.push(gd);
    }
    mesh(new THREE.BoxGeometry(6, .5, 4), M('#d9cfe6'), -1, .25, 0, w);
    const sg = signMesh(['별빛 관람차', '꼭대기에서 거리를 내려다봐요'], 5.4, 1.5, '#2b2a3a', '#fbf3e6'); sg.position.set(-4.4, 2.2, 0); sg.rotation.y = -Math.PI / 2; w.add(sg);
    FUN.wheel = { rim, gons, a: 0 }; solid(FW.x, FW.z, 4); solid(FW.x, FW.z - 5, 1.2); solid(FW.x, FW.z + 5, 1.2);
    plazaMarks.push({ n: '별빛 관람차', x: FW.x, z: FW.z, kind: 'fun' });
  }
  // 회전목마
  { const c = new THREE.Group(); c.position.set(CARO.x, 0, CARO.z); g.add(c);
    mesh(new THREE.CylinderGeometry(CARO.r + 1.3, CARO.r + 1.5, .5, 32), M('#f3e7d4'), 0, .25, 0, c);
    const rot = new THREE.Group(); c.add(rot);
    mesh(new THREE.CylinderGeometry(CARO.r + 1.1, CARO.r + 1.1, .12, 32), M('#e8a7b6'), 0, .56, 0, rot);
    mesh(new THREE.CylinderGeometry(.45, .45, 5, 12), M('#f0c75a'), 0, 3, 0, rot);
    const roof = mesh(new THREE.ConeGeometry(CARO.r + 1.8, 2.2, 16), M('#e2826b'), 0, 6.1, 0, rot);
    for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; mesh(new THREE.SphereGeometry(.13, 8, 6), neonMat(['#ffe14d', '#ff8fc8', '#7fe8ff'][k % 3]), Math.cos(a) * (CARO.r + 1.75), 5, Math.sin(a) * (CARO.r + 1.75), rot); }
    const horses = [];
    for (let k = 0; k < CARO.n; k++) {
      const a = k / CARO.n * Math.PI * 2, h = new THREE.Group(), col = ['#fbf6ee', '#f3c7cf', '#c8e0ff', '#f6dc9e'][k % 4];
      const body = mesh(new THREE.BoxGeometry(.5, .5, 1.2), M(col), 0, 1.1, 0, h); mesh(new THREE.BoxGeometry(.38, .6, .36), M(col), 0, 1.55, .55, h); mesh(new THREE.BoxGeometry(.2, .5, .2), M('#e2826b'), 0, 1.6, .3, h);
      [[-.18, -.4], [.18, -.4], [-.18, .4], [.18, .4]].forEach(([x, z]) => mesh(new THREE.BoxGeometry(.1, .5, .1), M(col), x, .7, z, h));
      mesh(new THREE.CylinderGeometry(.04, .04, 5, 6), M('#f0c75a'), 0, 2.6, 0, h);
      h.position.set(Math.cos(a) * CARO.r, 0, Math.sin(a) * CARO.r); h.rotation.y = -a; rot.add(h); horses.push({ h, a, body });
    }
    const sg = signMesh(['회전목마'], 2.6, .8, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 4.3, CARO.r + 1.6); c.add(sg);
    FUN.caro = { rot, horses, a: 0 }; solid(CARO.x, CARO.z, CARO.r + 1.5);
    plazaMarks.push({ n: '회전목마', x: CARO.x, z: CARO.z, kind: 'fun' });
  }
  // 야외 무대
  { const s = new THREE.Group(); s.position.set(STAGE.x, 0, STAGE.z); g.add(s);
    mesh(new THREE.BoxGeometry(14, 1.2, 7), M('#5a4a6a'), 0, .6, 0, s); mesh(new THREE.BoxGeometry(14.6, 9, .5), M('#3a3048'), 0, 4.5, -3.6, s);
    const arch = mesh(new THREE.TorusGeometry(7.4, .35, 8, 32, Math.PI), neonMat('#b77bff'), 0, 1.2, -3.2, s);
    [-6.8, 6.8].forEach(x => mesh(new THREE.BoxGeometry(.6, 8, .6), M('#2b2a3a'), x, 4, -3.2, s));
    const curtain = new THREE.MeshStandardMaterial({ color: '#c94a6a', roughness: .9 }); const cl = mesh(new THREE.BoxGeometry(6.6, 6.6, .2), curtain, -3.3, 4.5, -3.2, s), cr = mesh(new THREE.BoxGeometry(6.6, 6.6, .2), curtain, 3.3, 4.5, -3.2, s);
    const scv = document.createElement('canvas'); scv.width = 512; scv.height = 160; const stex = new THREE.CanvasTexture(scv);
    const spots = [-4, 0, 4].map((x, k) => { const sp = glowSprite(['rgba(255,140,200,.7)', 'rgba(140,220,255,.7)', 'rgba(255,230,120,.7)'][k], 5); sp.position.set(x, 3, -2.5); s.add(sp); return sp; });
    const sl = new THREE.SpotLight('#ffd8f0', 0, 30, .5, .5); sl.position.set(0, 12, 8); sl.target.position.set(STAGE.x, 1, STAGE.z); g.add(sl, sl.target); sl.position.add(new THREE.Vector3(STAGE.x, 0, STAGE.z));
    // 무대 위 대형 전광판 + 하늘로 뻗는 조명
    const bcv = document.createElement('canvas'); bcv.width = 1024; bcv.height = 512; const btex = new THREE.CanvasTexture(bcv);
    mesh(new THREE.BoxGeometry(17, 8.6, .6), M('#2b2a33'), 0, 14.2, -3.9, s); mesh(new THREE.PlaneGeometry(16.2, 7.9), new THREE.MeshBasicMaterial({ map: btex, toneMapped: false }), 0, 14.2, -3.58, s);
    [-6, 6].forEach(x => mesh(new THREE.BoxGeometry(.5, 6, .5), M('#2b2a33'), x, 9, -4.2, s));
    mesh(new THREE.BoxGeometry(17.2, .18, .18), neonMat('#ff8fc8'), 0, 18.6, -3.5, s); mesh(new THREE.BoxGeometry(17.2, .18, .18), neonMat('#7fe8ff'), 0, 9.8, -3.5, s);
    const beams = [-6, -2, 2, 6].map((x, k) => { const bm = new THREE.Mesh(new THREE.CylinderGeometry(2.2, .25, 34, 16, 1, true), new THREE.MeshBasicMaterial({ color: ['#ff5fa2', '#4de8ff', '#ffe14d', '#b77bff'][k], transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); bm.geometry.translate(0, 17, 0); bm.position.set(x, 1.2, 2.8); bm.visible = false; s.add(bm); return bm; });
    FUN.stage = { cl, cr, scv, stex, spots, sl, last: '', bcv, btex, beams, bt: 0 }; solid(STAGE.x, STAGE.z, 7.4); solid(STAGE.x - 5, STAGE.z, 2.5); solid(STAGE.x + 5, STAGE.z, 2.5);
    plazaMarks.push({ n: '야외 무대', x: STAGE.x, z: STAGE.z, kind: 'fun' });
  }
  // 포토 부스 (네컷 · 주수 기념)
  { const b = new THREE.Group(); b.position.set(BOOTH.x, 0, BOOTH.z); b.rotation.y = BOOTH.ry; g.add(b);
    const bcv = document.createElement('canvas'); bcv.width = 512; bcv.height = 512; const btex = new THREE.CanvasTexture(bcv);
    mesh(new THREE.BoxGeometry(4.6, 3.6, .2), M('#3a3048'), 0, 1.8, -1.6, b);
    const back = mesh(new THREE.PlaneGeometry(4.2, 3.2), new THREE.MeshBasicMaterial({ map: btex, toneMapped: false }), 0, 1.8, -1.48, b);
    [-2.3, 2.3].forEach(x => mesh(new THREE.BoxGeometry(.2, 3.6, 3.2), M('#e8a7b6'), x, 1.8, 0, b));
    mesh(new THREE.BoxGeometry(4.8, .3, 3.4), M('#ff8fc8'), 0, 3.75, 0, b);
    const sg = signMesh(['📸 별빛 포토부스', '네컷 · 주수 기념 사진'], 4.4, 1.2, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 4.55, 1.2); b.add(sg);
    mesh(new THREE.BoxGeometry(4.8, .1, .1), neonMat('#ffe14d'), 0, 3.95, 1.7, b);
    FUN.booth = { b, bcv, btex }; boothBack('');
    solid(BOOTH.x - Math.sin(BOOTH.ry) * 1.6, BOOTH.z - Math.cos(BOOTH.ry) * 1.6, 1.4);
    plazaMarks.push({ n: '포토부스', x: BOOTH.x, z: BOOTH.z, kind: 'fun' });
  }
  // 아기 이름 투표소
  { const v = new THREE.Group(); v.position.set(VOTE.x, 0, VOTE.z); g.add(v);
    mesh(new THREE.BoxGeometry(4, 2.6, .25), M('#c99a6a'), 0, 2.1, 0, v); mesh(new THREE.BoxGeometry(3.6, 2.2, .06), M('#fbf3e6'), 0, 2.1, .15, v);
    [-1.7, 1.7].forEach(x => mesh(new THREE.BoxGeometry(.18, 3.4, .18), M('#8a5e40'), x, 1.7, -.05, v));
    const sg = signMesh(['👶 아기 이름 투표소', '가족이 하트로 골라요'], 3.4, 1.9, '#fff3c8', '#5a3e4e'); sg.position.set(0, 2.15, .2); v.add(sg);
    for (let k = 0; k < 5; k++) mesh(new THREE.SphereGeometry(.12, 8, 6), neonMat('#ff8fc8'), -1.6 + k * .8, 3.55, .1, v);
    solid(VOTE.x, VOTE.z, 2.1); plazaMarks.push({ n: '이름 투표소', x: VOTE.x, z: VOTE.z - 3, kind: 'fun' });
  }
  // 출산 축하 전광판: 큰길에서 보이게 서쪽을 봐요
  { const t = new THREE.Group(); t.position.set(BOARD.x + 3, 0, BOARD.z); t.rotation.y = -Math.PI / 2; g.add(t);
    [-4, 4].forEach(x => mesh(new THREE.BoxGeometry(.6, 8, .6), M('#3a3440'), x, 4, 0, t));
    mesh(new THREE.BoxGeometry(13, 7.6, .5), M('#2b2a33'), 0, 10.5, 0, t);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 576; const tex = new THREE.CanvasTexture(cv);
    mesh(new THREE.PlaneGeometry(12.4, 7), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 10.5, .27, t);
    mesh(new THREE.BoxGeometry(13.2, .14, .14), neonMat('#ffe14d'), 0, 14.4, .3, t); mesh(new THREE.BoxGeometry(13.2, .14, .14), neonMat('#ffe14d'), 0, 6.6, .3, t);
    FUN.board = { cv, tex, i: 0, at: 0, list: [], cheers: {}, cur: null }; solid(BOARD.x + 3, BOARD.z - 4, .5); solid(BOARD.x + 3, BOARD.z + 4, .5);
    plazaMarks.push({ n: '축하 전광판', x: BOARD.x + 3, z: BOARD.z, kind: 'fun' });
  }
  // 무대 앞 · 관람차 주변 길
  mesh(new THREE.BoxGeometry(18, .06, 10), M('#dccdb3'), STAGE.x, .05, STAGE.z + 9, g);
  mesh(new THREE.CylinderGeometry(7.5, 7.5, .06, 32), M('#dccdb3'), FW.x - 4, .05, FW.z, g);
  mesh(new THREE.CylinderGeometry(CARO.r + 3.5, CARO.r + 3.5, .05, 32), M('#dccdb3'), CARO.x, .04, CARO.z, g);
  // 동쪽 끝: 동물원 가는 문
  { const ar = new THREE.Group(); [-4.4, 4.4].forEach(z => mesh(new THREE.BoxGeometry(.9, 6.5, .9), M('#a8702a'), 0, 3.25, z, ar)); mesh(new THREE.BoxGeometry(1, 1.3, 10.3), M('#e8b04a'), 0, 6.8, 0, ar);
    const zs = signMesh(['🦒 콩알 동물원', '이 문으로 가요'], 7, 1.4, '#fbf3e6', '#5a3e4e'); zs.position.set(-.53, 6.8, 0); zs.rotation.y = -Math.PI / 2; ar.add(zs);
    for (let k = 0; k < 7; k++) mesh(new THREE.SphereGeometry(.14, 8, 6), neonMat(['#ffe14d', '#ff8fc8', '#7fe8ff'][k % 3]), -.55, 7.6, -3.6 + k * 1.2, ar);
    ar.position.set(PLAZA.r - 1.5, 0, 0); g.add(shadows(ar)); solid(PLAZA.r - 1.5, -4.4, .7); solid(PLAZA.r - 1.5, 4.4, .7); plazaMarks.push({ n: '동물원 가는 문', x: PLAZA.r - 6, z: 0, kind: 'fun' }); }
  // 크리스마스: 큰길 남쪽 대형 트리 · 눈사람 · 산타
  if (SEASON === 'xmas') {
    xmasTree(XMAS.x, XMAS.z, 1.5, g); solid(XMAS.x, XMAS.z, 3);
    const ts = signMesh(['🎄 메리 크리스마스', '콩알 거리 크리스마스 축제'], 5, 1.4, '#e2423a', '#fff8ec'); ts.position.set(XMAS.x + 5, 1.6, XMAS.z - 5); ts.lookAt(0, 1.6, 0); g.add(ts);
    [[-8, 40, .6], [8, 40, -.6], [-20, -6, 1.6], [34, -22, -2], [-9, 20, 2.2]].forEach(([x, z, ry]) => { snowman(x, z, g, ry); solid(x, z, .8); });
  }
  // 가족 별자리 (북쪽 하늘)
  { const sky = new THREE.Group(); sky.position.set(0, 120, -175); g.add(sky); FUN.sky = { g: sky, n: -1 }; }
})();
// 포토 부스 뒷배경 (주수 기념일 때 글씨를 바꿔요)
function boothBack(text) {
  const B = FUN.booth; if (!B) return; const x = B.bcv.getContext('2d');
  const gr = x.createLinearGradient(0, 0, 512, 512); gr.addColorStop(0, '#2b2350'); gr.addColorStop(1, '#6a3a7a'); x.fillStyle = gr; x.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 40; k++) { x.fillStyle = ['#ffe9a8', '#ffc8e0', '#c8e8ff'][k % 3]; x.globalAlpha = .5 + (k % 5) * .1; x.beginPath(); x.arc((k * 97) % 512, (k * 53) % 512, 2 + k % 4, 0, 7); x.fill(); }
  x.globalAlpha = 1; x.textAlign = 'center'; x.fillStyle = '#fff3c8';
  if (text) { x.font = '92px "Jua", sans-serif'; x.fillText(text, 256, 140); x.font = '40px "Jua", sans-serif'; x.fillStyle = '#ffc8e0'; x.fillText('콩알 거리 사진관', 256, 200); }
  else { x.font = '54px "Jua", sans-serif'; x.fillText('✨ 콩알 거리 ✨', 256, 110); }
  B.btex.needsUpdate = true;
}

/* 놀이기구 타기: 앉은 자세로 좌석을 따라가요 */
function rideSpot(r) {
  if (r.type === 'wheel') { const gd = FUN.wheel.gons[r.k]; return { x: PLAZA.x + gd.position.x, y: gd.position.y - 1.55, z: PLAZA.z + gd.position.z, ry: -Math.PI / 2 }; }
  const h = FUN.caro.horses[r.k], a = h.a + FUN.caro.a, bob = Math.sin(T * 2.2 + r.k) * .25;
  return { x: PLAZA.x + CARO.x + Math.cos(a) * CARO.r, y: .6 + bob, z: PLAZA.z + CARO.z + Math.sin(a) * CARO.r, ry: -a };
}
function startRide(type) {
  stopWalk(); standUp(); if (me.riding) toggleBike(false);
  let k = 0;
  if (type === 'wheel') { let best = 1e9; FUN.wheel.gons.forEach((gd, i) => { if (gd.position.y < best) { best = gd.position.y; k = i; } }); }
  else { const p = me.g.position; let best = 1e9; FUN.caro.horses.forEach((h, i) => { const a = h.a + FUN.caro.a, d = Math.hypot(PLAZA.x + CARO.x + Math.cos(a) * CARO.r - p.x, PLAZA.z + CARO.z + Math.sin(a) * CARO.r - p.z); if (d < best) { best = d; k = i; } }); }
  me.ride = { type, k, t: 0, from: { x: me.g.position.x, z: me.g.position.z } };
  toast(type === 'wheel' ? '관람차를 탔어요. 한 바퀴 돌면 내려 줘요' : '회전목마를 탔어요! 내리려면 내리기를 눌러요', 2800);
  camYaw = type === 'wheel' ? Math.PI / 2 : camYaw; camTilt = .9;
}
function endRide() {
  if (!me.ride) return; const r = me.ride; me.ride = null; me.sitH = 0; me.g.position.y = 0; me.g.visible = true;
  const out = r.type === 'train' ? r.tr.kiosk : r.type === 'wheel' ? { x: PLAZA.x + FW.x - 6.5, z: PLAZA.z + FW.z } : { x: PLAZA.x + CARO.x, z: PLAZA.z + CARO.z + CARO.r + 3.2 };
  me.g.position.set(out.x, 0, out.z); camSnap = true; pushMe(true);
}
function rideFrame(dt) {
  const W2 = FUN.wheel, C2 = FUN.caro; if (!W2) return;
  W2.a += dt * FW.speed; W2.rim.rotation.x = W2.a;
  W2.gons.forEach((gd, k) => { const a = k / FW.n * Math.PI * 2 - W2.a; gd.position.set(FW.x, FW.hub + Math.sin(a) * FW.r, FW.z + Math.cos(a) * FW.r); });
  C2.a += dt * CARO.speed; C2.rot.rotation.y = -C2.a; C2.horses.forEach((h, k) => { h.h.position.y = Math.sin(T * 2.2 + k) * .25; });
  if (me && me.ride && me.ride.type !== 'train') {
    const r = me.ride, s = rideSpot(r); r.t += dt;
    me.g.position.set(s.x, 0, s.z); me.g.rotation.y = s.ry; me.sitH = s.y + .5;
    if (r.type === 'wheel' && r.t > 45 && s.y < FW.hub - FW.r + .5) { endRide(); toast('관람차 한 바퀴 끝! 또 타러 와요'); }
  }
}

/* 야외 무대: 15분마다(정각·15분·30분·45분) 3분 동안 자장가 공연과 불꽃놀이 */
function showState() { const d = new Date(), m = d.getMinutes(), on = m % 15 < 3, sec = (m % 15) * 60 + d.getSeconds(); const nx = new Date(d); nx.setSeconds(0, 0); nx.setMinutes((Math.floor(m / 15) + 1) * 15); return { on, sec, next: `${nx.getHours() % 24}:${String(nx.getMinutes()).padStart(2, '0')}` }; }
const fwGeo = new THREE.BufferGeometry(), FW_N = 7000, fwPos = new Float32Array(FW_N * 3), fwCol = new Float32Array(FW_N * 3), fwVel = new Float32Array(FW_N * 3), fwLife = new Float32Array(FW_N), fwMax = new Float32Array(FW_N), fwBase = new Float32Array(FW_N * 3), fwKind = new Uint8Array(FW_N);
fwPos.fill(-999);
fwGeo.setAttribute('position', new THREE.BufferAttribute(fwPos, 3)); fwGeo.setAttribute('color', new THREE.BufferAttribute(fwCol, 3));
const fwPts = new THREE.Points(fwGeo, new THREE.PointsMaterial({ size: 3, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, map: (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })() }));
fwPts.frustumCulled = false; plazaGroup.add(fwPts);
const fwFlash = new THREE.PointLight('#ffd8f0', 0, 160, 1.2); plazaGroup.add(fwFlash);
let fwNext = 0, fwHead = 0; const rockets = [];
const FW_COLORS = ['#ff5fa2', '#ffe14d', '#4de8ff', '#b77bff', '#5dffa8', '#ffffff', '#ff9a4d', '#ff3b5c'];
function fwP(x, y, z, vx, vy, vz, c, life, kind = 0) { const i = fwHead++ % FW_N; fwPos[i * 3] = x; fwPos[i * 3 + 1] = y; fwPos[i * 3 + 2] = z; fwVel[i * 3] = vx; fwVel[i * 3 + 1] = vy; fwVel[i * 3 + 2] = vz; fwLife[i] = fwMax[i] = life; fwBase[i * 3] = c.r; fwBase[i * 3 + 1] = c.g; fwBase[i * 3 + 2] = c.b; fwKind[i] = kind; }
// 모양: 국화 · 이중 고리 · 하트 · 금빛 버드나무 · 반짝이 · 별
function burst(x, y, z, type) {
  type = type || ['peony', 'peony', 'ring', 'heart', 'willow', 'crackle', 'star', 'double'][Math.floor(Math.random() * 8)];
  const c = new THREE.Color(FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)]), c2 = new THREE.Color(FW_COLORS[Math.floor(Math.random() * FW_COLORS.length)]);
  const sz = 1.2 + Math.random() * .6;
  if (type === 'peony' || type === 'double') { for (let k = 0; k < 220; k++) { const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1), sp = (13 + Math.random() * 3) * sz; fwP(x, y, z, Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp, c, 2.4); } if (type === 'double') for (let k = 0; k < 120; k++) { const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1), sp = 7 * sz; fwP(x, y, z, Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp, c2, 2); } }
  if (type === 'ring') { const tilt = Math.random() * 1.2; for (let k = 0; k < 160; k++) { const a = k / 160 * 6.283, sp = 15 * sz; fwP(x, y, z, Math.cos(a) * sp, Math.sin(a) * Math.cos(tilt) * sp, Math.sin(a) * Math.sin(tilt) * sp, c, 2.2); } for (let k = 0; k < 60; k++) { const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1); fwP(x, y, z, Math.sin(ph) * Math.cos(th) * 4, Math.cos(ph) * 4, Math.sin(ph) * Math.sin(th) * 4, c2, 1.6); } }
  if (type === 'heart') { const hc = new THREE.Color('#ff5fa2'); for (let k = 0; k < 200; k++) { const t = k / 200 * 6.283, hx = 16 * Math.pow(Math.sin(t), 3), hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t); fwP(x, y, z, hx * .9 * sz, hy * .9 * sz + 2, (Math.random() - .5) * 2, hc, 2.6, 2); } }
  if (type === 'willow') { const gc = new THREE.Color('#ffd27a'); for (let k = 0; k < 240; k++) { const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1), sp = 10 * sz; fwP(x, y, z, Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp + 3, Math.sin(ph) * Math.sin(th) * sp, gc, 4.2, 1); } }
  if (type === 'crackle') { const wc = new THREE.Color('#ffffff'); for (let k = 0; k < 260; k++) { const th = Math.random() * 6.283, ph = Math.acos(2 * Math.random() - 1), sp = (6 + Math.random() * 10) * sz; fwP(x, y, z, Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp, Math.random() < .5 ? wc : c, 2.2, 3); } }
  if (type === 'star') { for (let k = 0; k < 250; k++) { const a = k / 250 * 6.283, arm = Math.abs(Math.cos(a * 2.5)), sp = (8 + arm * 10) * sz; fwP(x, y, z, Math.cos(a) * sp, Math.sin(a) * sp, (Math.random() - .5) * 2, c, 2.4); } }
  fwFlash.position.set(x, y, z); fwFlash.color.copy(c); fwFlash.intensity = 3.2;
}
function launch(x, z, y, type) { rockets.push({ x, z, y: 0, ty: y, vy: 34 + Math.random() * 8, type }); }
function fwFrame(dt, st) {
  const S2 = FUN.stage; const sx = STAGE.x, sz2 = STAGE.z - 6;
  if (st.on && st.sec != null && st.sec > 30 && st.sec < 174 && T > fwNext) {
    const fin = st.sec > 158, n = fin ? 3 + Math.floor(Math.random() * 3) : 1 + (Math.random() < .5 ? 1 : 0);
    fwNext = T + (fin ? .35 : .9 + Math.random() * .6);
    for (let k = 0; k < n; k++) launch(sx + (Math.random() - .5) * 60, sz2 - Math.random() * 20, 30 + Math.random() * 26, fin && Math.random() < .3 ? 'heart' : null);
  }
  for (let i = rockets.length - 1; i >= 0; i--) { const r = rockets[i]; r.y += r.vy * dt; r.vy *= .985; fwP(r.x + (Math.random() - .5) * .3, r.y, r.z, (Math.random() - .5) * 1.5, -3, (Math.random() - .5) * 1.5, new THREE.Color('#ffd8a0'), .5); if (r.y >= r.ty || r.vy < 8) { burst(r.x, r.y, r.z, r.type); rockets.splice(i, 1); } }
  fwFlash.intensity = Math.max(0, fwFlash.intensity - dt * 4);
  let any = false;
  for (let i = 0; i < FW_N; i++) {
    if (fwLife[i] <= 0) continue; any = true; fwLife[i] -= dt; const k = fwKind[i], g = k === 1 ? 2.2 : k === 2 ? 1.2 : 6, drag = k === 1 ? .965 : .975;
    fwVel[i * 3 + 1] -= g * dt; fwVel[i * 3] *= drag; fwVel[i * 3 + 1] *= drag; fwVel[i * 3 + 2] *= drag;
    fwPos[i * 3] += fwVel[i * 3] * dt; fwPos[i * 3 + 1] += fwVel[i * 3 + 1] * dt; fwPos[i * 3 + 2] += fwVel[i * 3 + 2] * dt;
    let f = Math.min(1, fwLife[i] / fwMax[i] * 1.6); if (k === 3) f *= Math.random() < .5 ? 1 : .15;
    fwCol[i * 3] = fwBase[i * 3] * f; fwCol[i * 3 + 1] = fwBase[i * 3 + 1] * f; fwCol[i * 3 + 2] = fwBase[i * 3 + 2] * f;
    if (fwLife[i] <= 0) fwPos[i * 3 + 1] = -999;
  }
  if (any) { fwGeo.attributes.position.needsUpdate = true; fwGeo.attributes.color.needsUpdate = true; }
}
// 공연 출연진: 사회자 별이 언니 · 자장가 가수 · 춤추는 곰돌이 둘. 3분 동안 대본대로 진행해요
const SHOW_SCRIPT = [
  [0, 'mc', '안녕하세요, 콩알 거리 여러분! 별이 언니예요 🎤', 'wave'], [6, 'mc', '오늘도 곧 태어날 아기들을 위해 모였어요!', 'heart'],
  [12, 'singer', '🎵 잘 자라 우리 아가, 별빛이 너를 지켜 줄게 🎵', ''], [19, 'singer', '🎵 엄마 아빠 품 안에서 꿈나라로 가자 🎵', 'heart'],
  [25, 'mc', '자, 다 같이 하늘을 봐 주세요! 셋!', 'jump'], [27, 'mc', '둘!', 'jump'], [29, 'mc', '하나! 🎆', 'jump'],
  [31, 'all', '', 'dance'], [40, 'mc', '와아! 아기들아, 건강하게 만나자!', 'wave'], [60, 'singer', '🎵 반짝반짝 작은 별, 우리 아가 작은 별 🎵', ''],
  [85, 'mc', '가족 분들 손 한번 흔들어 주세요! 👋', 'wave'], [100, 'all', '', 'dance'], [120, 'mc', '오늘 소원 분수에 소원 비셨나요? ✨', 'heart'],
  [140, 'all', '', 'dance'], [160, 'mc', '마지막 불꽃 갑니다! 🎆🎆', 'jump'], [172, 'mc', '고마워요! 다음 공연에서 또 만나요 💕', 'wave'], [176, 'all', '', 'wave']
];
if (SEASON === 'xmas') { SHOW_SCRIPT[12] = [120, 'mc', '메리 크리스마스! 🎄 큰길 트리 앞에 산타 할아버지도 오셨어요!', 'heart']; SHOW_SCRIPT[9] = [60, 'singer', '🎵 루돌프 사슴코는 매우 반짝이는 코 🎵', '']; }
const CAST = { on: false, people: {}, step: -1 };
function showCast(st) {
  const want = st.on && zone === 'plaza';
  if (want && !CAST.on) {
    CAST.on = true; CAST.step = -1;
    [['mc', '별이 언니', '2410', -3], ['singer', '자장가 가수', '1320', 0], ['bear1', '곰돌이', '3140', 3.2], ['bear2', '토끼', '0230', 5.2]].forEach(([k, n, look, x]) => {
      const pp = makePerson({ name: n, look, cls: 'fam' }); pp.g.position.set(PLAZA.x + STAGE.x + x, 1.2, PLAZA.z + STAGE.z + .8); pp.g.rotation.y = 0; pp.baseY = 1.2; CAST.people[k] = pp;
    });
  }
  if (!want && CAST.on) { CAST.on = false; Object.values(CAST.people).forEach(dropPerson); CAST.people = {}; return; }
  if (!CAST.on) return;
  const sec = st.sec == null ? 0 : st.sec;
  while (CAST.step + 1 < SHOW_SCRIPT.length && SHOW_SCRIPT[CAST.step + 1][0] <= sec) {
    CAST.step++; const [, who, line, emo] = SHOW_SCRIPT[CAST.step];
    const list = who === 'all' ? Object.values(CAST.people) : [CAST.people[who]];
    list.forEach(pp => { if (!pp) return; if (line) say(pp, line, 5500); if (emo) doEmote(pp, emo); });
  }
}
function castFrame(dt) {
  if (!CAST.on) return;
  Object.values(CAST.people).forEach((pp, k) => { animPerson(pp, dt, false); if (pp.emote !== 'jump' && pp.emote !== 'dance') pp.g.position.y = pp.baseY; else pp.g.position.y += pp.baseY; placeLabel(pp.el, pp.g.position.x, pp.g.position.y + 2.05, pp.g.position.z, 60); });
}
function stageScreen(dt, st) {
  const S2 = FUN.stage; S2.bt -= dt;
  S2.beams.forEach((b, k) => { b.visible = st.on; if (st.on) { b.rotation.z = Math.sin(T * .8 + k * 1.3) * .5; b.rotation.x = Math.cos(T * .6 + k) * .25 - .15; } });
  if (S2.bt > 0) return; S2.bt = st.on ? .08 : 1;
  const x = S2.bcv.getContext('2d'), W = 1024, H = 512, sec = st.sec || 0;
  const gr = x.createLinearGradient(0, 0, W, H); gr.addColorStop(0, st.on ? `hsl(${(T * 40) % 360},60%,22%)` : '#1e1a30'); gr.addColorStop(1, st.on ? `hsl(${(T * 40 + 120) % 360},60%,18%)` : '#2b2350'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  for (let k = 0; k < 70; k++) { const px = (k * 137 + T * (st.on ? 60 : 8) * (k % 3 + 1)) % W, py = (k * 71) % H; x.fillStyle = ['#ffe9a8', '#ffc8e0', '#c8e8ff'][k % 3]; x.globalAlpha = .3 + .5 * Math.abs(Math.sin(T * 3 + k)); x.beginPath(); x.arc(px, py, 2 + k % 4, 0, 7); x.fill(); } x.globalAlpha = 1;
  x.textAlign = 'center'; x.fillStyle = '#ffffff';
  if (!st.on) { x.font = '84px "Jua", sans-serif'; x.fillText('🎆 콩알 불꽃 공연', W / 2, 210); x.font = '52px "Jua", sans-serif'; x.fillStyle = '#ffc8e0'; x.fillText(`다음 공연 ${st.next} · 3분 동안`, W / 2, 310); x.font = '36px "Jua", sans-serif'; x.fillStyle = '#c8e8ff'; x.fillText('15분마다(정각·15분·30분·45분) 시작해요', W / 2, 380); }
  else if (sec < 25) { x.font = '96px "Jua", sans-serif'; x.fillText('🎤 콩알 자장가 공연', W / 2, 220); x.font = '48px "Jua", sans-serif'; x.fillStyle = '#ffe14d'; x.fillText('곧 태어날 아기들을 위해', W / 2, 320); }
  else if (sec < 31) { const n = Math.max(1, 3 - Math.floor((sec - 25) / 2)); x.font = `${230 + Math.sin(T * 12) * 20}px "Jua", sans-serif`; x.fillStyle = '#ffe14d'; x.fillText(sec >= 30 ? '🎆' : String(n), W / 2, 330); }
  else { x.font = `${100 + Math.sin(T * 6) * 8}px "Jua", sans-serif`; x.fillStyle = '#ffffff'; x.fillText(sec > 158 ? '🎆 피날레! 🎆' : '건강하게 만나자 💕', W / 2, 230); x.font = '46px "Jua", sans-serif'; x.fillStyle = '#ffc8e0'; x.fillText('하늘을 올려다보세요!', W / 2, 330); for (let k = 0; k < 6; k++) { x.fillStyle = '#ff5fa2'; x.font = '54px "Jua", sans-serif'; x.fillText('♥', (k * 190 + T * 120) % W, 440 + Math.sin(T * 4 + k) * 20); } }
  S2.btex.needsUpdate = true;
}
function stageFrame(dt) {
  const S2 = FUN.stage; if (!S2) return; const st = showState();
  const txt = st.on ? '🎶 지금 자장가 공연 중 · 불꽃놀이 🎆' : `다음 공연 ${st.next} · 자장가와 불꽃놀이`;
  if (S2.last !== txt) { S2.last = txt; const x = S2.scv.getContext('2d'); x.fillStyle = '#1e1a28'; x.fillRect(0, 0, 512, 160); x.fillStyle = st.on ? '#ffe14d' : '#fbf3e6'; x.textAlign = 'center'; x.font = '40px "Jua", sans-serif'; x.fillText(st.on ? '콩알 거리 공연' : '야외 무대', 256, 62); x.font = '28px "Jua", sans-serif'; x.fillStyle = '#ffc8e0'; x.fillText(txt, 256, 118); S2.stex.needsUpdate = true; }
  const open = st.on ? 1 : 0; S2.cl.position.x += ((open ? -6.4 : -3.3) - S2.cl.position.x) * .05; S2.cr.position.x += ((open ? 6.4 : 3.3) - S2.cr.position.x) * .05;
  S2.spots.forEach((s, k) => { s.material.opacity = st.on ? .6 + .4 * Math.sin(T * 3 + k * 2) : .25; });
  S2.sl.intensity = st.on ? 1.4 : 0;
  showCast(st);
  fwFrame(dt, st); stageScreen(dt, st);
}

/* 오늘의 별: 날짜로 정해지는 다섯 자리. 하루에 다섯 개까지 주워요 */
const kstDay = () => { const d = new Date(Date.now() + 9 * 3600000); return d.toISOString().slice(0, 10); };
function dayRand(seed) { let s = 0; for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
let starDay = '', starPicked = new Set(), starBal = null;
function layStars() {
  // 별 줍기·별 소품은 없앴어요 (돈 쓰는 느낌이 들지 않게) — 이미 놓은 별 소품은 그대로 있어요
  FUN.stars.forEach(s => plazaGroup.remove(s.m)); FUN.stars = []; return;
  const day = kstDay(); if (day === starDay && FUN.stars.length) return; starDay = day;
  FUN.stars.forEach(s => plazaGroup.remove(s.m)); FUN.stars = [];
  const rnd = dayRand(day); let tries = 0;
  while (FUN.stars.length < 5 && tries++ < 400) {
    const x = (rnd() * 2 - 1) * (PLAZA.r - 6), z = (rnd() * 2 - 1) * (PLAZA.r - 6);
    if (!streetWalkable(x, z) || Math.hypot(x, z) < 9 || plazaSolids.some(q => Math.hypot(PLAZA.x + x - q.x, PLAZA.z + z - q.z) < q.r + 1.5)) continue;
    const m = new THREE.Group(); const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .22 : .5, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    mesh(new THREE.ExtrudeGeometry(sh, { depth: .14, bevelEnabled: false }), neonMat('#ffe14d'), 0, 0, -.07, m).rotation.z = Math.PI;
    const gl = glowSprite('rgba(255,230,120,.8)', 2.6); m.add(gl); m.position.set(x, 1.1, z); plazaGroup.add(m);
    FUN.stars.push({ m, idx: FUN.stars.length, x: PLAZA.x + x, z: PLAZA.z + z });
  }
  refreshStars();
}
async function refreshStars() {
  if (!sb || !myUid) { FUN.stars.forEach(s => s.m.visible = true); return; }
  const { data } = await sb.from('bv_stars').select('idx').eq('uid', myUid).eq('day', starDay); starPicked = new Set((data || []).map(r => r.idx));
  FUN.stars.forEach(s => s.m.visible = !starPicked.has(s.idx));
  const b = await sb.rpc('bv_star_balance'); if (!b.error) starBal = b.data;
}
let picking = false;
async function starFrame() {
  FUN.stars.forEach((s, k) => { if (s.m.visible) { s.m.rotation.y = T * 2 + k; s.m.position.y = 1.1 + Math.sin(T * 2 + k) * .15; } });
  if (picking || !me || me.ride) return; const p = me.g.position;
  const s = FUN.stars.find(s2 => s2.m.visible && Math.hypot(p.x - s2.x, p.z - s2.z) < 1.5); if (!s) return;
  picking = true; s.m.visible = false; hearts(p, 4);
  try { await ensureAuth(); const { data, error } = await sb.rpc('bv_pick_star', { p_idx: s.idx }); if (error) throw error; starBal = data; starPicked.add(s.idx); toast(`⭐ 별을 주웠어요! 모은 별 ${data}개 · 오늘 ${starPicked.size}/5`, 2600); }
  catch { s.m.visible = true; toast('별을 줍지 못했어요. 잠시 후 다시 해 주세요'); }
  picking = false;
}

/* 가족 별자리: 하트 모양 24개 별. 가족이 거리에 온 날마다 하나씩 켜져요 */
const SKY_PTS = (() => { const out = []; for (let k = 0; k < 24; k++) { const t = k / 24 * Math.PI * 2; out.push([16 * Math.pow(Math.sin(t), 3) * 1.6, (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 1.6]); } return out; })();
async function skyVisit() {
  const r = mainRec(); if (!sb || !r || !myUid) { drawSky(0, ''); return; }
  const { data, error } = await sb.rpc('bv_sky_visit', { p_house: r.data.id }); if (error) return;
  drawSky(r.data.born_on ? SKY_PTS.length : data, r.data.nick);
}
function drawSky(n, nick) {
  const S2 = FUN.sky; if (!S2 || S2.n === n) return; S2.n = n; while (S2.g.children.length) S2.g.remove(S2.g.children[0]);
  if (!nick) return; const lit = Math.min(n, SKY_PTS.length);
  SKY_PTS.forEach(([x, y], k) => { const on = k < lit, s = glowSprite(on ? 'rgba(255,240,170,1)' : 'rgba(180,190,255,.3)', on ? 5 : 2.5); s.position.set(x, y, 0); S2.g.add(s); });
  if (lit > 1) { const pts = SKY_PTS.slice(0, lit).map(([x, y]) => new THREE.Vector3(x, y, 0)); if (lit === SKY_PTS.length) pts.push(pts[0].clone()); S2.g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffe9a8', transparent: true, opacity: .6, fog: false }))); }
  const lbl = new THREE.Sprite(new THREE.SpriteMaterial({ map: textTex([`${nick}네 별자리`, lit >= SKY_PTS.length ? '완성!' : `${lit}/${SKY_PTS.length}`], 400, 124, 'rgba(20,24,60,.35)', '#fff3c8', 56), fog: false, transparent: true, depthWrite: false }));
  lbl.scale.set(18, 5.6, 1); lbl.position.set(0, -32, 0); S2.g.add(lbl);
}

/* 출산 축하 전광판 */
async function loadBoard() {
  if (!sb || !FUN.board) return;
  const { data } = await sb.from('bv_houses').select('id,nick,village,born_on').not('born_on', 'is', null).eq('closed', false).order('born_on', { ascending: false }).limit(20);
  FUN.board.list = data || []; FUN.board.i = 0; FUN.board.at = 0;
  if (FUN.board.list.length && myUid) { const { data: ch } = await sb.from('bv_cheers').select('house_id').in('house_id', FUN.board.list.map(h => h.id)); const c = {}; (ch || []).forEach(r => c[r.house_id] = (c[r.house_id] || 0) + 1); FUN.board.cheers = c; }
}
function boardFrame(dt) {
  const B = FUN.board; if (!B) return; B.at -= dt; if (B.at > 0) return; B.at = 6;
  const x = B.cv.getContext('2d'), W = 1024, H = 576, L = B.list;
  const gr = x.createLinearGradient(0, 0, W, H); gr.addColorStop(0, '#2b1f4a'); gr.addColorStop(1, '#5a2a5a'); x.fillStyle = gr; x.fillRect(0, 0, W, H);
  for (let k = 0; k < 60; k++) { x.fillStyle = ['#ffe9a8', '#ffc8e0', '#c8e8ff'][k % 3]; x.globalAlpha = .4 + Math.random() * .5; x.beginPath(); x.arc(Math.random() * W, Math.random() * H, 2 + Math.random() * 3, 0, 7); x.fill(); } x.globalAlpha = 1;
  x.textAlign = 'center';
  if (!L.length) { B.cur = null; x.fillStyle = '#fff3c8'; x.font = '74px "Jua", sans-serif'; x.fillText('🌙 출산 소식 전광판', W / 2, 220); x.font = '40px "Jua", sans-serif'; x.fillStyle = '#ffc8e0'; x.fillText('아기가 태어나면 여기에서 모두 함께 축하해요', W / 2, 320); x.fillText(`${houses.size}명의 아기가 이 마을에서 기다리고 있어요`, W / 2, 390); B.tex.needsUpdate = true; return; }
  const h = L[B.i++ % L.length]; B.cur = h; const d = new Date(h.born_on);
  x.fillStyle = '#ffe14d'; x.font = '56px "Jua", sans-serif'; x.fillText('🎉 출산 소식 🎉', W / 2, 120);
  x.fillStyle = '#ffffff'; x.font = '110px "Jua", sans-serif'; x.fillText(`${h.nick}${josa(h.nick, '이가', '가')} 태어났어요!`, W / 2, 270);
  x.fillStyle = '#ffc8e0'; x.font = '42px "Jua", sans-serif'; x.fillText(`${h.village}년생 마을 · ${d.getMonth() + 1}월 ${d.getDate()}일`, W / 2, 360);
  x.fillStyle = '#ff8fc8'; x.font = '50px "Jua", sans-serif'; x.fillText(`♥ 축하 하트 ${B.cheers[h.id] || 0}`, W / 2, 460);
  x.fillStyle = '#c8e8ff'; x.font = '30px "Jua", sans-serif'; x.fillText('전광판 앞에서 축하 하트를 보내 주세요', W / 2, 530);
  B.tex.needsUpdate = true;
}
async function sendCheer() {
  const B = FUN.board, h = B && B.cur; if (!h) { toast('아직 출산 소식이 없어요. 소식이 오면 같이 축하해요'); return; }
  hearts(me.g.position, 10); doEmote(me, 'heart');
  try { await ensureAuth(); const { error } = await sb.from('bv_cheers').insert({ house_id: h.id }); if (error && error.code !== '23505') throw error; if (!error) B.cheers[h.id] = (B.cheers[h.id] || 0) + 1; B.at = 0; B.i = Math.max(0, B.i - 1); toast(error ? `${h.nick}에게 이미 하트를 보냈어요` : `${h.nick}에게 축하 하트를 보냈어요 ♥`); }
  catch { toast('하트를 보내지 못했어요'); }
}
/* ---------- 콩알 동물원: 거리 동쪽 끝 문으로 가요. 둥근 산책길을 따라 동물 우리가 있고, 먹이를 줄 수 있어요 ---------- */
const ZOO = { x: -1400, z: 0, ring: 30, gateZ: 66 };
const zooSolids = [], zooSeats = [], zooPens = [], zooAnimals = [];
function zooWalkable(lx, lz) {
  const r = Math.hypot(lx, lz);
  if (r < 12 || (r > 26 && r < 34.5)) return true;
  if ((Math.abs(lx) < 2.6 || Math.abs(lz) < 2.6) && r < 34) return true;
  if (Math.abs(lx) < 3.6 && lz > 0 && lz < ZOO.gateZ) return true;
  return false;
}
// 동물 모양 (단순한 도형으로 귀엽게)
function animalMesh(kind) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body); g.userData.body = body;
  const B = (x, y, z, w, h, d, c, p = body) => mesh(new THREE.BoxGeometry(w, h, d), TN(c), x, y, z, p);
  const Sp = (x, y, z, r, c, p = body) => mesh(new THREE.SphereGeometry(r, 12, 10), TN(c), x, y, z, p);
  const eyes = (y, z, dx, r = .05) => [-dx, dx].forEach(x => Sp(x, y, z, r, '#2b2a33'));
  const legs = (y, h, dx, dz, c, w = .16) => [[-dx, -dz], [dx, -dz], [-dx, dz], [dx, dz]].forEach(([x, z]) => B(x, y - h / 2, z, w, h, w, c));
  switch (kind) {
    case 'giraffe': legs(1.4, 1.4, .3, .5, '#e8b04a'); B(0, 1.65, 0, .8, .6, 1.4, '#f0c060'); const nk = B(0, 2.6, .55, .3, 1.8, .3, '#f0c060'); nk.rotation.x = .25; B(0, 3.45, .85, .35, .35, .6, '#f0c060'); eyes(3.55, 1.15, .14); [-.1, .1].forEach(x => B(x, 3.75, .75, .06, .25, .06, '#8a5e40')); [[.2, 1.7, .3], [-.25, 1.75, -.3], [.1, 2.3, .55]].forEach(([x, y, z]) => B(x, y, z, .2, .2, .05, '#a8702a')); break;
    case 'elephant': legs(.8, .8, .45, .5, '#9aa4b4', .35); B(0, 1.3, 0, 1.3, 1.1, 1.8, '#a8b2c2'); Sp(0, 1.6, 1.05, .6, '#a8b2c2'); const tr = mesh(new THREE.CylinderGeometry(.1, .16, .9, 8), TN('#a8b2c2'), 0, 1.15, 1.55, body); tr.rotation.x = .3; [-1, 1].forEach(s => { const ear = B(s * .6, 1.65, .9, .1, .8, .7, '#b8c0ce'); ear.rotation.y = s * .4; }); eyes(1.8, 1.55, .25, .06); break;
    case 'lion': legs(.55, .55, .25, .45, '#e8b060'); B(0, .8, 0, .7, .55, 1.3, '#f0c070'); Sp(0, 1.05, .75, .52, '#c8783a'); Sp(0, 1.05, .95, .35, '#f0c070'); eyes(1.15, 1.25, .12); Sp(0, 1, 1.28, .07, '#5a3e3e'); B(0, .95, -.8, .08, .08, .6, '#f0c070').rotation.x = .6; break;
    case 'panda': legs(.4, .4, .28, .3, '#2b2a33', .26); Sp(0, .75, 0, .6, '#f6f6f2'); body.children[body.children.length - 1].scale.set(1, .9, 1.15); Sp(0, 1.35, .35, .42, '#f6f6f2'); [-.25, .25].forEach(x => Sp(x, 1.7, .3, .13, '#2b2a33')); [-.14, .14].forEach(x => { Sp(x, 1.4, .7, .1, '#2b2a33'); Sp(x, 1.42, .78, .04, '#ffffff'); }); Sp(0, 1.28, .76, .06, '#2b2a33'); break;
    case 'penguin': Sp(0, .55, 0, .38, '#2b2a33'); body.children[0].scale.set(1, 1.4, .9); Sp(0, .55, .12, .3, '#ffffff'); body.children[1].scale.set(1, 1.3, .8); Sp(0, 1.1, 0, .25, '#2b2a33'); eyes(1.17, .2, .08, .04); const bk = mesh(new THREE.ConeGeometry(.07, .2, 6), TN('#f0a040'), 0, 1.08, .28, body); bk.rotation.x = Math.PI / 2; [-.12, .12].forEach(x => B(x, .05, .1, .14, .05, .22, '#f0a040')); break;
    case 'rabbit': Sp(0, .3, 0, .3, '#f6f1ea'); body.children[0].scale.set(1, .9, 1.2); Sp(0, .6, .25, .2, '#f6f1ea'); [-.08, .08].forEach(x => { const e = B(x, .9, .22, .07, .35, .05, '#f6f1ea'); }); eyes(.65, .43, .07, .03); Sp(0, .32, -.35, .08, '#ffffff'); break;
    case 'flamingo': [-.06, .06].forEach(x => B(x, .6, 0, .04, 1.2, .04, '#f08aa0')); Sp(0, 1.35, 0, .32, '#f6a0b8'); body.children[2].scale.set(.9, .8, 1.3); const nk2 = mesh(new THREE.TorusGeometry(.25, .06, 6, 12, Math.PI), TN('#f6a0b8'), 0, 1.65, .25, body); nk2.rotation.y = Math.PI / 2; Sp(0, 1.65, .5, .1, '#f6a0b8'); B(0, 1.6, .62, .05, .05, .14, '#2b2a33'); break;
    case 'monkey': legs(.35, .35, .15, .1, '#8a5e40', .12); Sp(0, .65, 0, .32, '#8a5e40'); Sp(0, 1.1, .05, .26, '#8a5e40'); Sp(0, 1.08, .22, .17, '#e8c9a8'); [-.26, .26].forEach(x => Sp(x, 1.12, 0, .09, '#e8c9a8')); eyes(1.16, .33, .07, .035); const tl = mesh(new THREE.TorusGeometry(.25, .04, 6, 12, Math.PI * 1.3), TN('#8a5e40'), 0, .6, -.35, body); tl.rotation.y = Math.PI / 2; break;
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
const ZOO_PENS = [
  { k: 'giraffe', n: '기린', a: -1.9, r: 11, n2: 2, fact: '기린은 하루에 20~30분만 자요', food: '아카시아 잎' },
  { k: 'elephant', n: '코끼리', a: -1.15, r: 12, n2: 2, fact: '아기 코끼리는 태어나서 한 시간이면 걸어요', food: '사과' },
  { k: 'lion', n: '사자', a: -.4, r: 10, n2: 2, fact: '사자는 하루에 20시간 가까이 쉬어요', food: '고기' },
  { k: 'panda', n: '판다', a: .35, r: 10, n2: 2, fact: '아기 판다는 태어날 때 겨우 100g이에요', food: '대나무' },
  { k: 'penguin', n: '펭귄', a: 1.15, r: 10, n2: 5, fact: '펭귄 아빠는 알을 발 위에 올려 품어요', food: '물고기', water: true },
  { k: 'rabbit', n: '토끼 체험장', a: 1.95, r: 9, n2: 5, fact: '토끼는 기분이 좋으면 깡충 점프해요', food: '당근' },
  { k: 'flamingo', n: '홍학', a: 2.75, r: 9, n2: 4, fact: '홍학의 분홍색은 먹이 속 색소 덕분이에요', food: '새우', water: true },
  { k: 'monkey', n: '원숭이', a: -2.65, r: 10, n2: 3, fact: '원숭이 엄마는 아기를 등에 업고 다녀요', food: '바나나' }
];
(function buildZoo() {
  const g = new THREE.Group(); g.position.set(ZOO.x, 0, ZOO.z); scene.add(g);
  mesh(new THREE.BoxGeometry(220, 2, 220), M('#86b96c'), 0, -1, 0, g).receiveShadow = true;
  const path = M('#dccdb3');
  mesh(new THREE.RingGeometry(26, 34.5, 64), path, 0, .03, 0, g).rotation.x = -Math.PI / 2;
  mesh(new THREE.CircleGeometry(12, 40), path, 0, .03, 0, g).rotation.x = -Math.PI / 2;
  [[0, 0, 5.2, 68], [0, 0, 68, 5.2]].forEach(([x, z, w, d]) => mesh(new THREE.BoxGeometry(w, .05, d), path, x, .025, z, g));
  mesh(new THREE.BoxGeometry(7.2, .05, ZOO.gateZ - 30), path, 0, .03, (ZOO.gateZ + 30) / 2, g);
  // 가운데: 안내판 · 벤치 · 나무
  const sg = signMesh(['🦒 콩알 동물원', '먹이 주기 체험을 해 보세요'], 4.4, 1.4, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 2.4, 2); g.add(sg); mesh(new THREE.BoxGeometry(.15, 2, .15), M('#8a5e40'), -1.8, 1, 1.95, g); mesh(new THREE.BoxGeometry(.15, 2, .15), M('#8a5e40'), 1.8, 1, 1.95, g);
  tree(0, -4, 1.6, '#69a57a', g, false); zooSolids.push({ x: ZOO.x, z: ZOO.z - 4, r: 1.6 });
  [[-6, 5, 0], [6, 5, 0], [-7, -6, Math.PI], [7, -6, Math.PI]].forEach(([x, z, ry]) => { bench(x, z, ry, g); zooSolids.push({ x: ZOO.x + x, z: ZOO.z + z, r: .6 }); [-.45, .45].forEach(o => zooSeats.push({ x: ZOO.x + x + Math.cos(ry) * o, z: ZOO.z + z - Math.sin(ry) * o + (ry ? -.05 : .05), ry, h: .55 })); });
  // 입구 문
  const arch = new THREE.Group(); [-4.2, 4.2].forEach(x => mesh(new THREE.BoxGeometry(.8, 6, .8), M('#a8702a'), x, 3, 0, arch)); mesh(new THREE.BoxGeometry(9.8, 1.2, 1), M('#e8b04a'), 0, 6.4, 0, arch);
  const as = signMesh(['콩알 동물원'], 6, 1.1, '#fbf3e6', '#5a3e4e'); as.position.set(0, 6.4, -.52); as.rotation.y = Math.PI; arch.add(as); const as2 = signMesh(['콩알 거리로'], 4, .9, '#fbf3e6', '#5a3e4e'); as2.position.set(0, 6.4, .52); arch.add(as2);
  arch.position.set(0, 0, ZOO.gateZ); g.add(shadows(arch)); zooSolids.push({ x: ZOO.x - 4.2, z: ZOO.z + ZOO.gateZ, r: .6 }, { x: ZOO.x + 4.2, z: ZOO.z + ZOO.gateZ, r: .6 });
  // 길가 나무 · 가로등
  for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2 + .2, r = 23.5; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) < 6 && z > 0) continue; tree(x, z, .9, TC[k % 4], g, false); zooSolids.push({ x: ZOO.x + x, z: ZOO.z + z, r: .9 }); }
  // 동물 우리
  ZOO_PENS.forEach((P, i) => {
    const cx = Math.cos(P.a) * (34.5 + P.r + 1), cz = Math.sin(P.a) * (34.5 + P.r + 1);
    mesh(new THREE.CylinderGeometry(P.r, P.r, .1, 40), M(P.k === 'panda' ? '#7fb06a' : P.k === 'lion' || P.k === 'giraffe' || P.k === 'elephant' ? '#d8c08a' : '#8cc078'), cx, .06, cz, g);
    if (P.water) mesh(new THREE.CylinderGeometry(P.r * .45, P.r * .45, .12, 32), S('#5fa6c9', { roughness: .15 }), cx + Math.cos(P.a) * P.r * .35, .08, cz + Math.sin(P.a) * P.r * .35, g);
    if (P.k === 'monkey') { tree(cx, cz, 2, '#5f9a5a', g, false); }
    if (P.k === 'panda') for (let b = 0; b < 6; b++) { const a2 = b / 6 * 6.28; mesh(new THREE.CylinderGeometry(.08, .08, 3, 6), M('#8cbf50'), cx + Math.cos(a2) * P.r * .7, 1.5, cz + Math.sin(a2) * P.r * .7, g); }
    if (P.k === 'rabbit') { const hs = new THREE.Group(); mesh(new THREE.BoxGeometry(1.6, 1, 1.2), M('#e8c9a8'), 0, .5, 0, hs); const rf = mesh(new THREE.ConeGeometry(1.3, .8, 4), M('#e2826b'), 0, 1.4, 0, hs); rf.rotation.y = Math.PI / 4; hs.position.set(cx - Math.cos(P.a) * 2, 0, cz - Math.sin(P.a) * 2 + 3); g.add(hs); }
    // 울타리
    const posts = Math.round(P.r * 2.2); for (let k = 0; k < posts; k++) { const a2 = k / posts * Math.PI * 2; mesh(new THREE.BoxGeometry(.14, 1.1, .14), M('#b07e57'), cx + Math.cos(a2) * P.r, .55, cz + Math.sin(a2) * P.r, g); }
    [.45, .95].forEach(y => { const t = mesh(new THREE.TorusGeometry(P.r, .05, 4, 48), M('#c99a6a'), cx, y, cz, g); t.rotation.x = Math.PI / 2; });
    // 안내판 (길 쪽)
    const fx = Math.cos(P.a) * 33.2, fz = Math.sin(P.a) * 33.2;
    const sa = P.a + 4.2 / 35.6, ps = signMesh([P.n, P.fact], 3.2, 1.1, '#fbf3e6', '#3a2f3a'); ps.position.set(Math.cos(sa) * 35.2, 1.15, Math.sin(sa) * 35.2); ps.lookAt(0, 1.15, 0); g.add(ps); mesh(new THREE.BoxGeometry(.1, .6, .1), M('#8a5e40'), Math.cos(sa) * 35.25, .3, Math.sin(sa) * 35.25, g);
    const pen = { ...P, cx: ZOO.x + cx, cz: ZOO.z + cz, feed: { x: ZOO.x + fx, z: ZOO.z + fz }, animals: [] };
    for (let k = 0; k < P.n2; k++) {
      const an = animalMesh(P.k), s = P.k === 'rabbit' || P.k === 'penguin' ? 1.5 : P.k === 'flamingo' ? 1.4 : P.k === 'giraffe' || P.k === 'elephant' ? 1.7 : 1.6; an.scale.setScalar(s * (k === P.n2 - 1 && P.n2 > 1 ? .65 : 1));   // 막내는 아기 동물
      const a3 = Math.random() * 6.28, rr = Math.random() * P.r * .55; an.position.set(ZOO.x + cx + Math.cos(a3) * rr, 0, ZOO.z + cz + Math.sin(a3) * rr); an.rotation.y = Math.random() * 6.28; scene.add(an);
      const st = { g: an, pen, tx: an.position.x, tz: an.position.z, wait: Math.random() * 3, hop: 0, sp: P.k === 'rabbit' ? 1.6 : P.k === 'penguin' ? .9 : 1.1 };
      pen.animals.push(st); zooAnimals.push(st);
    }
    zooPens.push(pen);
  });
  shadows(g);
})();
function zooFrame(dt) {
  zooAnimals.forEach(a => {
    const p = a.g.position, P = a.pen;
    if (a.wait > 0) { a.wait -= dt; } else {
      const dx = a.tx - p.x, dz = a.tz - p.z, d = Math.hypot(dx, dz);
      if (d < .2) { a.wait = 1.5 + Math.random() * 4; const ang = Math.random() * 6.28, rr = Math.random() * P.r * .7; a.tx = P.cx + Math.cos(ang) * rr; a.tz = P.cz + Math.sin(ang) * rr; }
      else { const s = Math.min(d, a.sp * dt); p.x += dx / d * s; p.z += dz / d * s; let r2 = Math.atan2(dx, dz) - a.g.rotation.y; r2 = Math.atan2(Math.sin(r2), Math.cos(r2)); a.g.rotation.y += r2 * Math.min(1, dt * 5); }
    }
    const moving = a.wait <= 0; a.t = (a.t || Math.random() * 6) + dt * (moving ? 9 : 2);
    a.g.userData.body.position.y = (moving ? Math.abs(Math.sin(a.t)) * (P.k === 'rabbit' ? .25 : .06) : Math.sin(a.t) * .015) + (a.hop > 0 ? Math.abs(Math.sin(a.hop * 9)) * .5 : 0);
    if (a.hop > 0) a.hop -= dt;
  });
}
function feedPen(pen) {
  say(me, `${pen.food} 먹어 볼래? 🥕`, 2600); doEmote(me, 'wave');
  pen.animals.forEach((a, k) => { const ang = Math.atan2(pen.feed.z - pen.cz, pen.feed.x - pen.cx); a.tx = pen.cx + Math.cos(ang + (k - 1) * .25) * pen.r * .82; a.tz = pen.cz + Math.sin(ang + (k - 1) * .25) * pen.r * .82; a.wait = 0; setTimeout(() => { a.hop = 1.2; hearts(a.g.position, 3); }, 1800 + k * 200); });
  setTimeout(() => toast(`${pen.n}${josa(pen.n, '이', '가')} ${pen.food}${josa(pen.food, '을', '를')} 맛있게 먹었어요! 💕`), 2400);
}
function goZoo() { ping('zoo'); fadeTo(async () => { leaveRoomNow(); if (me.ride) endRide(); zone = 'zoo'; resetMove(); me.g.position.set(ZOO.x, 0, ZOO.z + ZOO.gateZ - 4); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard(); pushMe(true); toastOnce('zoo', '콩알 동물원이에요! 동물 우리 앞에서 먹이를 줘 보세요 🦒', 3600); }); }
function leaveZoo() { fadeTo(async () => { zone = 'plaza'; resetMove(); me.g.position.set(PLAZA.x + PLAZA.r - 7, 0, PLAZA.z); me.g.rotation.y = -Math.PI / 2; camYaw = Math.PI / 2; refreshCard(); pushMe(true); }); }

/* ---------- 꼬마기차: 콩알 거리 공원 위 하늘길과 동물원 바깥 하늘길을 한 바퀴 돌아요 ---------- */
const TRAINS = [];
function makeTrain(o) {
  const g = new THREE.Group(); g.position.set(o.ox, 0, o.oz); (o.parent || scene).add(g);
  const N = 220, pts = []; for (let k = 0; k < N; k++) pts.push(o.f(k / N));
  let len = 0; for (let k = 0; k < N; k++) { const a = pts[k], b = pts[(k + 1) % N]; len += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const rail = M('#8a8f9a'), sleeper = M('#8a5e40'), beam = M('#e8e2f0');
  for (let k = 0; k < N; k++) {
    const a = pts[k], b = pts[(k + 1) % N], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), ang = Math.atan2(dx, dz), mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const deck = mesh(new THREE.BoxGeometry(1.9, .25, l + .05), beam, mx, o.y - .2, mz, g); deck.rotation.y = ang;
    [-.55, .55].forEach(s => { const r = mesh(new THREE.BoxGeometry(.1, .12, l + .05), rail, mx + Math.cos(ang) * s, o.y, mz - Math.sin(ang) * s, g); r.rotation.y = ang; });
    const sl = mesh(new THREE.BoxGeometry(1.5, .06, .25), sleeper, mx, o.y - .05, mz, g); sl.rotation.y = ang;
    if (!o.float && k % 9 === 0) mesh(new THREE.CylinderGeometry(.22, .3, o.y - .3, 8), M('#cfc6dc'), a[0], (o.y - .3) / 2, a[1], g);
    if (o.float && k % 3 === 0) mesh(new THREE.SphereGeometry(.18, 6, 4), neonMat('#c8e8ff'), a[0], o.y - .45, a[1], g);
    if (k % 5 === 0) [-1, 1].forEach(s => mesh(new THREE.SphereGeometry(.1, 6, 4), neonMat(['#ffe14d', '#ff8fc8', '#7fe8ff'][k % 3]), a[0] + Math.cos(ang) * s, o.y - .05, a[1] - Math.sin(ang) * s, g));
  }
  // 역: 승강장 + 계단 + 간판
  const sp = o.f(o.stationT), sp2 = o.f(o.stationT + .004), sa = Math.atan2(sp2[0] - sp[0], sp2[1] - sp[1]), out = [Math.cos(sa) * o.side, -Math.sin(sa) * o.side];
  const st = new THREE.Group(); st.position.set(sp[0] + out[0] * 2.2, 0, sp[1] + out[1] * 2.2); st.rotation.y = sa; g.add(st);
  mesh(new THREE.BoxGeometry(2.4, .3, 8), M('#f3e7d4'), 0, o.y - .35, 0, st);
  if (!o.float) [-3.5, 3.5].forEach(z => mesh(new THREE.BoxGeometry(.3, o.y - .5, .3), M('#cfc6dc'), 0, (o.y - .5) / 2, z, st));
  mesh(new THREE.BoxGeometry(2.6, .15, 8.2), M(o.color), 0, o.y + 2.6, 0, st); [-1.1, 1.1].forEach(x => [-3.8, 3.8].forEach(z => mesh(new THREE.BoxGeometry(.12, 2.6, .12), M('#ffffff'), x, o.y + 1.3, z, st)));
  const sg = signMesh(['🚂 ' + o.name, '꼬마기차 타는 곳'], 3, .9, '#fbf3e6', '#5a3e4e'); sg.position.set(o.side * 1.25, o.y + 3.25, 0); sg.rotation.y = o.side > 0 ? Math.PI / 2 : -Math.PI / 2; st.add(sg);
  const kiosk = { x: o.ox + o.kiosk[0], z: o.oz + o.kiosk[1] };
  if (o.float) { const bm = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.2, o.y, 16, 1, true), new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: .18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); bm.position.set(o.kiosk[0], o.y / 2, o.kiosk[1]); g.add(bm); mesh(new THREE.CylinderGeometry(1.6, 1.6, .12, 24), neonMat(o.color), o.kiosk[0], .06, o.kiosk[1], g); }
  const ks = new THREE.Group(); ks.position.set(o.kiosk[0], 0, o.kiosk[1]); g.add(ks); mesh(new THREE.BoxGeometry(.15, 2.2, .15), M('#8a5e40'), 0, 1.1, 0, ks); const ksg = signMesh(['🚂 꼬마기차', '여기서 타요'], 1.8, .8, o.color, '#2b2a3a'); ksg.position.set(0, 2.3, .1); ks.add(ksg); ks.lookAt(o.ox + sp[0], 0, o.oz + sp[1]);
  // 기차: 기관차 + 객차 3량
  const cars = [], colors = ['#e2826b', '#8fa6dc', '#f0c75a', '#8cc4af'];
  for (let k = 0; k < 4; k++) {
    const c = new THREE.Group();
    if (k === 0) { mesh(new THREE.BoxGeometry(1.4, .5, 2.4), M('#3a3048'), 0, .35, 0, c); mesh(new THREE.CylinderGeometry(.55, .55, 1.5, 14), M(colors[0]), 0, .95, .35, c).rotation.x = Math.PI / 2; mesh(new THREE.BoxGeometry(1.3, 1.3, .9), M(colors[0]), 0, 1.15, -.7, c); mesh(new THREE.BoxGeometry(1.5, .15, 1.1), M('#fbf6ee'), 0, 1.88, -.7, c); mesh(new THREE.CylinderGeometry(.16, .22, .6, 10), M('#3a3048'), 0, 1.6, .8, c); mesh(new THREE.SphereGeometry(.14, 8, 6), neonMat('#fff3c8'), 0, .95, 1.12, c); }
    else { mesh(new THREE.BoxGeometry(1.4, .5, 2.3), M('#3a3048'), 0, .35, 0, c); mesh(new THREE.BoxGeometry(1.4, .7, 2.3), M(colors[k]), 0, .85, 0, c); mesh(new THREE.BoxGeometry(1.2, .2, 2.1), M('#fbf6ee'), 0, 1.1, 0, c); if (!o.float) { [-1.05, 1.05].forEach(z => mesh(new THREE.BoxGeometry(.06, .9, .06), M('#ffffff'), .62, 1.6, z, c)); mesh(new THREE.BoxGeometry(1.5, .1, 2.4), M(colors[k]), 0, 2.05, 0, c); } }
    [-0.55, .55].forEach(z => [-.7, .7].forEach(x => { const w = mesh(new THREE.CylinderGeometry(.2, .2, .1, 12), M('#2b2a33'), x, .2, z, c); w.rotation.z = Math.PI / 2; }));
    c.traverse(m => { if (m.isMesh) m.castShadow = true; }); g.add(c); cars.push(c);
  }
  const tr = { ...o, g, pts, len, cars, t: o.stationT, stop: 3, kiosk, loopStart: 0, smoke: [] };
  TRAINS.push(tr); return tr;
}
function trainPos(tr, t) { t = ((t % 1) + 1) % 1; const a = tr.f(t), b = tr.f(t + .002); return { x: tr.ox + a[0], z: tr.oz + a[1], ry: Math.atan2(b[0] - a[0], b[1] - a[1]) }; }
function trainFrame(dt, zn) {
  TRAINS.forEach(tr => {
    if (tr.zone !== zn) return;
    const speed = (tr.speed || 7) / tr.len, prev = tr.t;
    if (tr.stop > 0) tr.stop -= dt; else tr.t = (tr.t + speed * dt) % 1;
    const crossed = tr.stop <= 0 && ((prev < tr.stationT && tr.t >= tr.stationT) || (prev > tr.t && (tr.stationT >= prev || tr.stationT < tr.t)));
    if (crossed) { tr.t = tr.stationT; tr.stop = 5; tr.loops = (tr.loops || 0) + 1; }
    const gap = 2.8 / tr.len;
    tr.cars.forEach((c, k) => { const q = trainPos(tr, tr.t - k * gap); c.position.set(q.x - tr.ox, tr.y + Math.sin(T * 9 + k) * .02, q.z - tr.oz); c.rotation.y = q.ry; });
    if (me && me.ride && me.ride.type === 'train' && me.ride.tr === tr) {
      const q = trainPos(tr, tr.t - me.ride.car * gap); me.g.position.set(q.x, 0, q.z); me.g.rotation.y = q.ry; me.sitH = tr.y + 1.2;
      if (crossed && tr.loops > me.ride.loop0) { endRide(); toast(`${tr.name}에 도착했어요. 또 타러 와요!`); }
    }
  });
}
(function buildTrains() {
  makeTrain({ zone: 'plaza', name: '별빛 하늘기차', ox: PLAZA.x, oz: PLAZA.z, y: 40, float: true, speed: 4.2, cx: 0, cz: 0, color: '#ff8fc8', side: -1, stationT: .25, kiosk: [5.5, 90], f: t => { const a = t * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a); return [Math.sign(c) * Math.pow(Math.abs(c), .6) * 98, Math.sign(sn) * Math.pow(Math.abs(sn), .6) * 98]; } });   // 거리 전체를 크게 한 바퀴   // 공원 위 하늘길: 관람차·무대·회전목마를 내려다봐요
  makeTrain({ zone: 'zoo', name: '동물원역', ox: ZOO.x, oz: ZOO.z, y: 4.6, color: '#e8b04a', side: 1, stationT: .25, kiosk: [2.6, 55], f: t => { const a = t * Math.PI * 2; return [Math.cos(a) * 62, Math.sin(a) * 62]; } });
})();
function trainNear(p) { return TRAINS.find(tr => tr.zone === zone && Math.hypot(p.x - tr.kiosk.x, p.z - tr.kiosk.z) < 2.6); }
function boardTrain(tr) { stopWalk(); standUp(); if (me.riding) toggleBike(false); tr.t = tr.stationT; tr.stop = 2.5; me.ride = { type: 'train', tr, car: 1 + Math.floor(Math.random() * 3), loop0: tr.loops || 0 }; camSnap = true; camTilt = tr.float ? 2 : .9; toast(tr.float ? '🚂 별빛 하늘기차 출발! 하늘 높이 거리 위를 한 바퀴 돌아요. 화면을 끌어 내려다보세요' : `🚂 ${tr.name} 출발! 한 바퀴 돌고 돌아와요. 화면을 끌어 구경해 보세요`, 3600); }
// 광장 서쪽 끝: 공항 리무진 정류장
(function buildAirStop() {
  const g = plazaGroup; if (!g) return; const _B = (R, x, y, z, w, h, d, c) => mesh(new THREE.BoxGeometry(w, h, d), M(c), x, y, z, R); const b = new THREE.Group(); _B(b, 0, 2, 0, 12, 3.2, 3, '#e2826b'); _B(b, 0, 2.6, 0, 11.2, 1.1, 3.05, '#2b3a5a'); _B(b, 0, 3.65, 0, 11.8, .1, 2.9, '#f4f1ea');
  [[4, -1.5], [4, 1.5], [-4, -1.5], [-4, 1.5]].forEach(([x, z]) => mesh(new THREE.CylinderGeometry(.55, .55, .4, 14), M('#2b2a33'), x, .55, z, b).rotation.x = Math.PI / 2);
  const s = signMesh(['✈ 공항 리무진'], 3, .55, '#ffe14d', '#2b2a3a'); s.position.set(6.02, 3.1, 0); s.rotation.y = Math.PI / 2; b.add(s); const s2 = signMesh(['콩알 국제공항 ↔ 콩알 거리'], 6, .6, '#f4f1ea', '#2f4a8a'); s2.position.set(0, 2, 1.53); b.add(s2);
  b.position.set(-PLAZA.r + 7, 0, -7.5); g.add(shadows(b)); [-4, 0, 4].forEach(o => plazaSolids.push({ x: PLAZA.x - PLAZA.r + 7 + o, z: PLAZA.z - 7.5, r: 1.9 }));
  const st = new THREE.Group(); _B(st, 0, 1.4, 0, .15, 2.8, .15, '#5a6a8a'); _B(st, 0, 2.9, 0, 1.8, .15, 4, '#5a6a8a'); _B(st, -.85, 1.5, 0, .08, 2.4, 4, '#bfe3f5'); const ss = signMesh(['🚌 공항 리무진 타는 곳', '해외여행은 여기서 출발!'], 2.8, 1, '#2f4a8a', '#ffffff'); ss.position.set(0, 3.7, 0); ss.rotation.y = Math.PI / 2; st.add(ss); st.position.set(-PLAZA.r + 3, 0, 6.5); g.add(st); plazaSolids.push({ x: PLAZA.x - PLAZA.r + 3, z: PLAZA.z + 6.5, r: 1.2 });
})();
/* ---------- 콩알 국제공항: 리무진 → 체크인 → 보안검색 → 출국심사 → 면세 구역 → 탑승 게이트 ---------- */
const AIR = { x: -2200, z: 0, built: false, g: null };
const AIRP = (() => { try { return JSON.parse(store.get('bvAir') || '{}') || {}; } catch { return {}; } })();
function airSave() { store.set('bvAir', JSON.stringify(AIRP)); }
const AIR_AREAS = [[-80, 80, 46.5, 70], [-77.5, 77.5, -4.6, 43.4], [-10.5, 10.5, -22, -4.6], [-77.5, 77.5, -40, -21.5], [-77.5, 77.5, -62.6, -39.5]];
const AIR_DOORS = [-52, -26, 0, 26, 52];
const AIR_ISL = []; for (let k = 0; k < 6; k++) { AIR_ISL.push({ x: -72 + k * 9, l: 'ABCDEF'[k] }); AIR_ISL.push({ x: 27 + k * 9, l: 'GHIJKL'[k] }); }
const AIR_GATES = [-70, -50, -30, -10, 10, 30, 50, 70].map((x, k) => ({ x, n: 10 + k }));
const AIR_MY_GATE = AIR_GATES[4];
const AIR_DEST = ['별빛 해변', '도쿄', '파리', '하와이', '별빛 해변', '방콕', '뉴욕', '제주'];
const AIR_SHOPS = [
  { x: -62, n: '별빛 뷰티', c: '#ff8fc8', line: '임산부도 쓰기 좋은 순한 화장품이에요' }, { x: -44, n: '포근 아기용품', c: '#8cc4af', line: '아기 첫 여행 준비물 다 있어요' },
  { x: -26, n: '달콤 과자점', c: '#f0c75a', line: '한국 과자 선물 세트 어떠세요?' }, { x: 26, n: '향기 공방', c: '#b77bff', line: '은은한 향이라 태교에도 좋아요' },
  { x: 44, n: '여행 소품', c: '#7fb3d0', line: '목베개랑 압박 양말 챙기셨어요?' }, { x: 62, n: '한국 기념품', c: '#e2826b', line: '전통 매듭 열쇠고리가 인기예요' }];
let airBlocks = [], airSolids = [], airSeats = [], airNPC = [], airFx = null;
function airInRect(lx, lz, r) { return lx > r[0] && lx < r[1] && lz > r[2] && lz < r[3]; }
function airWalkable(lx, lz) {
  let ok = AIR_AREAS.some(r => airInRect(lx, lz, r)) || AIR_DOORS.some(d => Math.abs(lx - d) < 3 && lz > 42 && lz < 48);
  if (!ok) return false;
  if (lz < -5 && !AIRP.pass) return false;
  for (const b of airBlocks) if (lx > b[0] - .3 && lx < b[1] + .3 && lz > b[2] - .3 && lz < b[3] + .3) return false;
  for (const q of airSolids) if (Math.hypot(lx - q[0], lz - q[1]) < q[2]) return false;
  return true;
}
function buildAir() {
  if (AIR.built) return; AIR.built = true;
  const g = new THREE.Group(); g.position.set(AIR.x, 0, AIR.z); scene.add(g); AIR.g = g;
  const B = (x, y, z, w, h, d, c, solid) => { const o = TB(g, x, y, z, w, h, d, c); if (solid) airBlocks.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]); return o; };
  const glass = new THREE.MeshStandardMaterial({ color: '#bfe3f5', transparent: true, opacity: .28, roughness: .05, metalness: .2, depthWrite: false });
  const tileTex = (a, b2, n) => { const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'); x.fillStyle = a; x.fillRect(0, 0, 256, 256); x.strokeStyle = b2; x.lineWidth = 3; for (let k = 0; k <= 256; k += 256 / n) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, 256); x.stroke(); x.beginPath(); x.moveTo(0, k); x.lineTo(256, k); x.stroke(); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  // 바깥 땅 · 도로 · 계류장
  { const gr = mesh(new THREE.PlaneGeometry(700, 520), M('#8fbf7a'), 0, -.02, -60, g); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; }
  { const t = tileTex('#e9e6e1', '#d3cec6', 4); t.repeat.set(40, 30); const f = mesh(new THREE.PlaneGeometry(160, 112), new THREE.MeshStandardMaterial({ map: t, roughness: .35, metalness: .05 }), 0, .02, -10, g); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; }
  { const f = mesh(new THREE.PlaneGeometry(170, 7), M('#d8d2c8'), 0, .03, 49.5, g); f.rotation.x = -Math.PI / 2; }
  { const f = mesh(new THREE.PlaneGeometry(190, 16), M('#55575f'), 0, .02, 61, g); f.rotation.x = -Math.PI / 2; for (let k = -90; k < 90; k += 6) { const l = mesh(new THREE.PlaneGeometry(3, .25), M('#f3efe6'), k, .04, 61, g); l.rotation.x = -Math.PI / 2; } }
  { const f = mesh(new THREE.PlaneGeometry(400, 130), M('#9a9ca4'), 0, .01, -130, g); f.rotation.x = -Math.PI / 2; f.receiveShadow = true; }
  { const f = mesh(new THREE.PlaneGeometry(480, 26), M('#4a4c54'), 0, .03, -190, g); f.rotation.x = -Math.PI / 2; for (let k = -230; k < 230; k += 14) { const l = mesh(new THREE.PlaneGeometry(7, .6), M('#f6f2e8'), k, .05, -190, g); l.rotation.x = -Math.PI / 2; } [-12.5, 12.5].forEach(o => { const l = mesh(new THREE.PlaneGeometry(480, .5), M('#f6f2e8'), 0, .05, -190 + o, g); l.rotation.x = -Math.PI / 2; }); }
  // 유리벽: 앞(도로 쪽, 문 5개) · 양옆 · 뒤(활주로 쪽)
  const glassWall = (x0, x1, z, gaps) => { const segs = []; let a = x0; gaps.slice().sort((p, q) => p - q).forEach(gx => { segs.push([a, gx - 3]); a = gx + 3; }); segs.push([a, x1]); segs.forEach(([s0, s1]) => { if (s1 - s0 < .2) return; mesh(new THREE.BoxGeometry(s1 - s0, 14, .2), glass, (s0 + s1) / 2, 7, z, g); for (let k = s0; k <= s1 + .01; k += 4) TB(g, k, 7, z, .25, 14, .35, '#e8eaee'); }); TB(g, (x0 + x1) / 2, 14.1, z, x1 - x0, .4, .5, '#e8eaee'); };
  glassWall(-78, 78, 44, AIR_DOORS); glassWall(-78, 78, -63.5, []);
  [-78, 78].forEach(x => { const w = mesh(new THREE.BoxGeometry(.2, 14, 107.5), glass, x, 7, -9.75, g); for (let k = -63; k <= 44; k += 4) TB(g, x, 7, k, .35, 14, .25, '#e8eaee'); });
  AIR_DOORS.forEach(dx => { TB(g, dx, 4.2, 44, 6.4, .5, .6, '#c9ced6'); const s = signMesh(['출발 Departures'], 3.4, .7, '#2f4a8a', '#ffffff'); s.position.set(dx, 5, 44.4); g.add(s); });
  // 물결 지붕 (안에서 올려다보면 하얀 곡면 천장 + 채광창)
  { const N = 28; for (let k = 0; k < N; k++) { const z0 = 46 - k * 4, z1 = z0 - 4, yF = z => 17 + 4.2 * Math.sin(Math.PI * (46 - z) / 112), y0 = yF(z0), y1 = yF(z1), len = Math.hypot(4, y1 - y0); const r = mesh(new THREE.BoxGeometry(162, .5, len + .1), S(k % 4 === 1 ? '#f6fbff' : '#f2f0ec', { emissive: k % 4 === 1 ? '#dfe9f2' : '#d9d4ca', emissiveIntensity: .75 }), 0, (y0 + y1) / 2, (z0 + z1) / 2, g); r.rotation.x = Math.atan2(y1 - y0, 4); if (k % 4 === 1) { const sk = mesh(new THREE.BoxGeometry(150, .1, 1.2), neonMat('#fffbea'), 0, (y0 + y1) / 2 - .3, (z0 + z1) / 2, g); sk.rotation.x = r.rotation.x; } } }
  { const s = signMesh(['콩알 국제공항', 'KONGAL INTERNATIONAL AIRPORT'], 7.5, 1, '#2f4a8a', '#ffffff'); s.scale.setScalar(4); s.position.set(0, 18.4, 46.6); g.add(s); }
  // 나무 모양 기둥
  [[-18, 37], [18, 37], [-18, -2], [18, -2], [-45, 37], [45, 37], [-14, -30], [14, -30], [-40, -55], [40, -55]].forEach(([x, z]) => { TC2(g, x, 7, z, .45, .6, 14, '#e6e8ec', 12); [0, 1, 2, 3].forEach(k => { const a = k * Math.PI / 2 + Math.PI / 4, br = TC2(g, x + Math.cos(a) * 1.6, 15.2, z + Math.sin(a) * 1.6, .18, .28, 4.6, '#e6e8ec', 8); br.rotation.set(Math.sin(a) * .7, 0, -Math.cos(a) * .7); }); airSolids.push([x, z, .9]); });
  // 체크인 카운터 섬 A~L
  AIR_ISL.forEach(I => {
    TB(g, I.x, 1.4, 18, 1.6, 2.8, 24, '#d9dde4'); TB(g, I.x, 2.9, 18, 1.8, .2, 24.2, '#2f4a8a'); airBlocks.push([I.x - 2.45, I.x + 2.45, 6.6, 29.4]);
    [-1, 1].forEach(s => { for (let z = 8; z <= 28; z += 4) { TB(g, I.x + s * 2, .55, z, .8, 1.1, 2.6, '#f4f1ea'); TB(g, I.x + s * 2, 1.15, z, .9, .08, 2.7, '#8a96a8'); TB(g, I.x + s * 2, 1.45, z - .6, .06, .45, .6, '#2b2a33'); } });
    TB(g, I.x, 4.6, 30.5, .3, 9, .3, '#c9ced6'); const sg = signMesh([I.l, '탑승권'], 2.4, 2.4, '#2f4a8a', '#ffe14d'); sg.position.set(I.x, 8.2, 30.75); g.add(sg); const sg2 = sg.clone(); sg2.rotation.y = Math.PI; sg2.position.z = 30.25; g.add(sg2);
  });
  // 탑승권 받는 곳 간판 (체크인 구역 위 · 양면) + 입구 안내판
  [[-49.5, 'A ~ F'], [49.5, 'G ~ L']].forEach(([x, r]) => { TB(g, x - 14, 10.5, 33, .15, 7, .15, '#c9ced6'); TB(g, x + 14, 10.5, 33, .15, 7, .15, '#c9ced6'); [0, Math.PI].forEach(ry => { const s = signMesh(['🎫 탑승권 받는 곳 · 체크인', `카운터 ${r} · Check-in`], 6.5, .9, '#ffe14d', '#2b2a3a'); s.scale.setScalar(4); s.position.set(x, 9.6, 33 + (ry ? -.08 : .08)); s.rotation.y = ry; g.add(s); }); });
  { const st = new THREE.Group(); TB(st, -1.7, 1.6, 0, .15, 3.2, .15, '#5a6a8a'); TB(st, 1.7, 1.6, 0, .15, 3.2, .15, '#5a6a8a'); const s = signMesh(['✈ 출발 순서', '① 🎫 체크인 카운터에서 탑승권 받기', '② 뒤쪽 2번 출국장 → 보안검색 · 출국심사', '③ 면세 구역 지나 14번 게이트 탑승'], 4.2, 2.6, '#2f4a8a', '#ffffff'); s.position.set(0, 2.2, .1); st.add(s); const s2 = s.clone(); s2.rotation.y = Math.PI; s2.position.z = -.1; st.add(s2); st.position.set(-5, 0, 39.5); g.add(st); airSolids.push([-6.7, 39.5, .5], [-3.3, 39.5, .5]); }
  // 출발 안내판 (돌아가는 플랩 전광판)
  { const cv = document.createElement('canvas'); cv.width = 1536; cv.height = 768; const tx = new THREE.CanvasTexture(cv); TB(g, 0, 9.5, -4.6, 31, 9, .6, '#1a1d26'); const sc = mesh(new THREE.PlaneGeometry(30, 8.4), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), 0, 9.5, -4.25, g); airFx = { cv, tx, t: 0, flip: 0 }; [-15.2, 15.2].forEach(x => TB(g, x, 7, -4.6, .3, 14, .3, '#c9ced6')); }
  // 뒤쪽 벽 + 출국장 입구
  B(-41, 2.5, -5.4, 73, 5, .8, '#e9ebef', true); B(41, 2.5, -5.4, 73, 5, .8, '#e9ebef', true); TB(g, 0, 4.8, -5.4, 9, .8, .8, '#e9ebef');
  { const s = signMesh(['✈ 출국장 Departure Gate 2'], 9, 1, '#ffe14d', '#2b2a3a'); s.position.set(0, 4.4, -4.9); g.add(s); }
  [-30, 30].forEach((x, k) => { TB(g, x, 1.8, -4.95, 7, 3.6, .1, '#b8c4d4'); const s = signMesh([`출국장 ${k ? 3 : 1}`, '이 시간에는 2번 출국장을 이용해 주세요'], 6, 1.1, '#2f4a8a', '#ffffff'); s.position.set(x, 4.1, -4.9); g.add(s); });
  // 보안검색 (문형 탐지기 + 엑스레이)
  { const arch = new THREE.Group(); TB(arch, -1.2, 1.2, 0, .3, 2.4, .5, '#c9ced6'); TB(arch, 1.2, 1.2, 0, .3, 2.4, .5, '#c9ced6'); TB(arch, 0, 2.5, 0, 2.7, .3, .5, '#c9ced6'); const led = mesh(new THREE.BoxGeometry(.4, .14, .1), neonMat('#5dffa8'), 0, 2.5, .3, arch); arch.position.set(0, 0, -10); g.add(arch); airFx.led = led; airBlocks.push([-2.6, -1, -10.3, -9.7], [1, 2.6, -10.3, -9.7], [-10.5, -7, -10.6, -9.4], [7, 10.5, -10.6, -9.4]);
    B(-4.8, .5, -10, 4.6, 1, 1.2, '#7f8794', true); TB(g, -4.8, 1.3, -10, 1.6, 1.4, 1.3, '#d9dde4'); B(4.8, .5, -10, 4.6, 1, 1.2, '#7f8794', true); TB(g, 4.8, 1.3, -10, 1.6, 1.4, 1.3, '#d9dde4');
    [-6.6, -3, 3, 6.6].forEach(x => { for (let k = 0; k < 2; k++) TB(g, x + (k - .5) * .4, .12, -10, .35, .12, .5, ['#9fd0e8', '#f3c7cf'][k]); }); }
  // 출국심사대
  [-8, -3.2, 3.2, 8].forEach(x => { B(x, .9, -16, 2.2, 1.8, 1.8, '#d9dde4', true); TB(g, x, 1.85, -16, 2.3, .1, 1.9, '#2f4a8a'); TB(g, x, 2.6, -16.6, 2.2, 1.4, .1, '#bfe3f5'); const s = signMesh(['출국심사'], 1.8, .45, '#2f4a8a', '#ffffff'); s.position.set(x, 3.5, -15.9); g.add(s); });
  B(-11, 2.5, -14, .6, 5, 16, '#e9ebef', true); B(11, 2.5, -14, .6, 5, 16, '#e9ebef', true);
  // 면세 구역
  { const s = signMesh(['DUTY FREE · 면세점'], 6, .8, '#1a1d26', '#ffe14d'); s.scale.setScalar(2); s.position.set(0, 9, -24); g.add(s); }
  AIR_SHOPS.forEach(sh => { const z = -31; B(sh.x, 2.2, z - 3.6, 14, 4.4, .6, '#f4f1ea', true); [-7, 7].forEach(o => B(sh.x + o, 2.2, z - .5, .4, 4.4, 6.6, '#f4f1ea', true)); TB(g, sh.x, 4.6, z + 2.8, 14.4, .9, .5, sh.c); const s = signMesh([sh.n], 6, .8, sh.c, '#ffffff'); s.position.set(sh.x, 4.6, z + 3.1); g.add(s);
    for (let k = 0; k < 4; k++) { const sx = sh.x - 5 + k * 3.3; B(sx, 1.2, z - 2.6, 2.6, 2.4, .9, '#e2d6c2', true); for (let r = 0; r < 3; r++) for (let q = 0; q < 4; q++) TB(g, sx - .9 + q * .6, .6 + r * .7, z - 2.2, .4, .45, .3, ['#ff8fc8', '#ffe14d', '#8cc4af', '#b77bff', '#7fb3d0'][(k + r + q) % 5]); }
    B(sh.x + 3, .55, z + .6, 3, 1.1, 1, '#2f4a8a', true); sh.staffAt = { x: sh.x + 3, z: z - .6 }; });
  { // 가운데 장식: 금빛 별 조형물과 정원
    const t = new THREE.Group(); TC2(t, 0, .4, 0, 4.6, 5, .8, '#d8c8a8', 24); const star = mesh(new THREE.OctahedronGeometry(2.2, 0), S('#ffd76a', { metalness: .7, roughness: .25, emissive: '#5a4000', emissiveIntensity: .3 }), 0, 4.6, 0, t); airFx.star = star; TC2(t, 0, 2, 0, .12, .12, 3, '#c9b48a', 6);
    for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; mesh(new THREE.SphereGeometry(.6, 8, 6), M(['#69a57a', '#8cc4af', '#f3c7cf'][k % 3]), Math.cos(a) * 3.8, 1.1, Math.sin(a) * 3.8, t); }
    t.position.set(0, 0, -31); g.add(t); airSolids.push([0, -31, 5.2]); }
  // 탑승 게이트 · 의자 · 탑승교 · 비행기
  const plane = (o) => { const p = new THREE.Group(); const body = mesh(new THREE.CylinderGeometry(2.3, 2.3, 34, 18), M('#f6f6f8'), 0, 3.6, 0, p); body.rotation.x = Math.PI / 2; const nose = mesh(new THREE.SphereGeometry(2.3, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), M('#f6f6f8'), 0, 3.6, 17, p); nose.rotation.x = Math.PI / 2; const tailc = mesh(new THREE.ConeGeometry(2.3, 6, 18), M('#f6f6f8'), 0, 4.1, -20, p); tailc.rotation.x = -Math.PI / 2;
    mesh(new THREE.BoxGeometry(34, .35, 6), M('#e8eaee'), 0, 2.8, 0, p); [-8, 8].forEach(x => { mesh(new THREE.CylinderGeometry(1, 1, 3.4, 14), M('#d3d6dc'), x, 1.9, 1.4, p).rotation.x = Math.PI / 2; });
    mesh(new THREE.BoxGeometry(.35, 6.5, 5), M(o.tail), 0, 8, -20, p); mesh(new THREE.BoxGeometry(11, .3, 3), M('#e8eaee'), 0, 4.6, -20.5, p); mesh(new THREE.BoxGeometry(4.65, .9, 30), M(o.tail), 0, 2.6, -1, p);
    for (let k = -12; k <= 12; k += 1.6) [-1, 1].forEach(s => mesh(new THREE.BoxGeometry(.05, .35, .5), M('#2b3a5a'), s * 2.28, 4.3, k, p));
    [[0, 15], [-2.6, -1], [2.6, -1]].forEach(([x, z]) => { TC2(p, x, .8, z, .12, .12, 1.6, '#555', 6); mesh(new THREE.CylinderGeometry(.5, .5, .5, 12), M('#2b2a33'), x, .5, z, p).rotation.z = Math.PI / 2; });
    if (o.logo) { const lg = signMesh(['★'], 3, 3, o.tail, '#ffe14d'); lg.position.set(.2, 8.4, -20); lg.rotation.y = Math.PI / 2; p.add(lg); const lg2 = lg.clone(); lg2.position.x = -.2; lg2.rotation.y = -Math.PI / 2; p.add(lg2); const nm = signMesh(['콩알항공'], 7, 1, '#f6f6f8', o.tail); nm.position.set(2.32, 4.6, 6); nm.rotation.y = Math.PI / 2; p.add(nm); }
    return p; };
  const tails = ['#ff8fc8', '#2f4a8a', '#e2826b', '#8cc4af', '#ff8fc8', '#f0c75a', '#7fb3d0', '#b77bff'];
  AIR_GATES.forEach((G, k) => {
    B(G.x, .6, -58, 3.4, 1.2, 1.2, '#2f4a8a', true); TB(g, G.x, 1.25, -58, 3.5, .1, 1.3, '#f4f1ea');
    TB(g, G.x - 3, 3, -60, .2, 6, .2, '#c9ced6'); const sg = signMesh([`${G.n}`, AIR_DEST[k]], 2.6, 1.6, k === 4 ? '#ffe14d' : '#2f4a8a', k === 4 ? '#2b2a3a' : '#ffffff'); sg.position.set(G.x - 3, 6, -59.88); sg.rotation.y = 0; g.add(sg); const sgb = sg.clone(); sgb.rotation.y = Math.PI; sgb.position.z = -60.12; g.add(sgb);
    for (let r = 0; r < 3; r++) { const z = -52 + r * 3.2; for (const side of [-1, 1]) { const x0 = G.x + side * 5.2; B(x0, .25, z, 6.2, .5, 1, '#7f8794', true); for (let q = 0; q < 5; q++) { const sx = x0 - 2.4 + q * 1.2; TB(g, sx, .5, z, 1, .12, .9, '#2f4a8a'); TB(g, sx, .95, z + .45, 1, .9, .12, '#2f4a8a'); airSeats.push({ x: AIR.x + sx, z: AIR.z + z - .05, ry: Math.PI, h: .55 }); } } }
    const jb = new THREE.Group(); TB(jb, 0, 2.7, 0, 2.4, 2, 16, '#d9dde4'); TC2(jb, 0, .85, 4, .25, .25, 1.7, '#8a8f9a', 8); TB(jb, 0, .3, 4, 1.2, .6, 1, '#555'); jb.position.set(G.x + 4.6, 0, -72); g.add(jb);
    const p = plane({ tail: tails[k], logo: k === 4 || k === 0 }); p.scale.setScalar(.62); p.position.set(G.x + 6, 0, -88 - (k % 2) * 3); g.add(p);
  });
  { const s = signMesh([`✈ ${AIR_MY_GATE.n}번 게이트 · 별빛 해변행 KB 0412`, '탑승 중 · Now Boarding'], 7, 1.4, '#ffe14d', '#2b2a3a'); s.position.set(AIR_MY_GATE.x, 5.4, -58.6); g.add(s); }
  // 관제탑 · 이착륙하는 비행기
  { const t = new THREE.Group(); TC2(t, 0, 14, 0, 1.6, 2.6, 28, '#e6e8ec', 12); TC2(t, 0, 29.5, 0, 4.2, 3, 3, '#7fb3d0', 12); TC2(t, 0, 31.5, 0, 4.6, 4.6, .6, '#e6e8ec', 12); mesh(new THREE.SphereGeometry(.4, 8, 6), neonMat('#ff3b5c'), 0, 33, 0, t); t.position.set(130, 0, -120); g.add(t); }
  airFx.fly = plane({ tail: '#2f4a8a' }); airFx.fly.scale.setScalar(.62); airFx.fly.rotation.order = 'YXZ'; g.add(airFx.fly); airFx.flyT = 0;
  // 바깥: 리무진 버스 · 택시 · 정류장
  const bus = (c) => { const b = new THREE.Group(); TB(b, 0, 2, 0, 3, 3.2, 12, c); TB(b, 0, 2.6, 0, 3.05, 1.1, 11.2, '#2b3a5a'); TB(b, 0, 3.65, 0, 2.9, .1, 11.8, '#f4f1ea'); [[-1.5, 4], [1.5, 4], [-1.5, -4], [1.5, -4]].forEach(([x, z]) => mesh(new THREE.CylinderGeometry(.55, .55, .4, 14), M('#2b2a33'), x, .55, z, b).rotation.z = Math.PI / 2); const s = signMesh(['콩알 거리 ↔ 공항'], 2.8, .5, '#ffe14d', '#2b2a3a'); s.position.set(0, 3.1, 6.02); b.add(s); return shadows(b); };
  { const b = bus('#e2826b'); b.position.set(-8, 0, 56.5); b.rotation.y = Math.PI / 2; g.add(b); airBlocks.push([-14.5, -1.5, 54.5, 58.5]); }
  { const st = new THREE.Group(); TB(st, 0, 1.4, 0, .15, 2.8, .15, '#5a6a8a'); TB(st, 0, 2.9, 0, 4, .15, 1.8, '#5a6a8a'); TB(st, 0, 1.5, -.85, 4, 2.4, .08, '#bfe3f5'); const s = signMesh(['🚌 공항 리무진', '콩알 거리 가는 버스'], 2.4, .9, '#2f4a8a', '#ffffff'); s.position.set(0, 3.6, 0); st.add(s); st.position.set(6, 0, 50.5); g.add(st); }
  [[30, 56.5, '#f0c75a'], [40, 56.5, '#f0c75a'], [-40, 65, '#f6f6f8'], [50, 65, '#7fb3d0']].forEach(([x, z, c]) => { const t = new THREE.Group(); TB(t, 0, .7, 0, 4.2, .9, 1.9, c); TB(t, -.2, 1.45, 0, 2.4, .7, 1.7, '#2b3a5a'); [-1.4, 1.4].forEach(a => [-.95, .95].forEach(b2 => mesh(new THREE.CylinderGeometry(.35, .35, .3, 10), M('#2b2a33'), a, .35, b2, t).rotation.x = Math.PI / 2)); t.position.set(x, 0, z); g.add(shadows(t)); airBlocks.push([x - 2.3, x + 2.3, z - 1.1, z + 1.1]); });
  for (const x of [-65, -39, -13, 13, 39, 65]) { tree(x, 47.6, .8, '#69a57a', g, false); airSolids.push([x, 47.6, .7]); }
  // 안내 데스크 · 카페
  { B(12, .6, 36, 5, 1.2, 1.6, '#2f4a8a', true); TB(g, 12, 1.25, 36, 5.1, .1, 1.7, '#f4f1ea'); const s = signMesh(['ⓘ 안내 Information'], 3.4, .6, '#ffe14d', '#2b2a3a'); s.position.set(12, 3.4, 36); g.add(s); const s2 = s.clone(); s2.rotation.y = Math.PI; g.add(s2); }
  { B(-12, .6, 36, 5, 1.2, 1.6, '#8a5e40', true); TB(g, -12, 1.25, 36, 5.1, .1, 1.7, '#f4f1ea'); TC2(g, -13.5, 1.6, 36, .25, .25, .6, '#ffffff', 10); const s = signMesh(['☕ 출발 카페'], 3, .6, '#8a5e40', '#ffffff'); s.position.set(-12, 3.4, 36); g.add(s); const s2 = s.clone(); s2.rotation.y = Math.PI; g.add(s2); [[-15, 40], [-9, 40], [-15, 32], [-9, 32]].forEach(([x, z]) => { TC2(g, x, .55, z, .6, .6, .08, '#f4f1ea', 14); TC2(g, x, .28, z, .06, .06, .55, '#8a8f9a', 6); airSolids.push([x, z, .7]); }); }
  // 전통 공연 무대 (왕가의 산책 느낌)
  { B(0, .3, 22, 10, .6, 6, '#a8342e', true); TB(g, 0, .62, 22, 10.2, .05, 6.2, '#e8b04a'); [-4.6, 4.6].forEach(x => { TC2(g, x, 2.6, 19.4, .2, .2, 4, '#a8342e', 8); }); TB(g, 0, 4.7, 19.4, 9.6, .5, .4, '#2d6a5a'); TB(g, 0, 5.1, 19.4, 10.4, .3, .8, '#3a3048'); const s = signMesh(['한국 전통 공연', '하루 여러 번 · 왕가의 산책'], 5, 1.1, '#2d6a5a', '#ffe9a8'); s.position.set(0, 4.7, 19.65); g.add(s); }
  g.traverse(o => { if (o.isMesh && o.geometry.type !== 'PlaneGeometry') { o.castShadow = o.position.y < 12; } });
}
// NPC: 체크인 직원 · 면세점 직원 · 게이트 직원 · 여행객 · 전통 공연단
function airNPCs() {
  airNPC.forEach(p => dropPerson(p.p)); airNPC = [];
  const add = (name, look, x, z, ry, kind, extra) => { const p = makePerson({ name, look, cls: 'fam' }); p.g.position.set(AIR.x + x, 0, AIR.z + z); p.g.rotation.y = ry || 0; const o = { p, kind, ...extra }; airNPC.push(o); return o; };
  const cap = (p, c) => { if (!p.head) return; const h = new THREE.Group(); mesh(new THREE.CylinderGeometry(.3, .32, .16, 14), M(c), 0, 0, 0, h); mesh(new THREE.BoxGeometry(.4, .03, .2), M('#2b2a33'), 0, -.06, .3, h); h.position.set(0, .42, 0); p.head.add(h); };
  [[-72, 12], [-45, 20], [36, 16], [63, 22]].forEach(([x, z], k) => { const o = add('체크인 직원', ['1140', '2310', '3220', '0430'][k], x + 1.2, z, Math.PI / 2, 'staff'); cap(o.p, '#2f4a8a'); });
  add('보안요원', '0430', -2.6, -11.4, 0, 'staff'); cap(airNPC[airNPC.length - 1].p, '#3a3048');
  add('출국심사관', '2310', 0, -16.8, 0, 'staff').p.g.position.x = AIR.x + 5.6;
  AIR_SHOPS.forEach((sh, k) => add('직원', ['1140', '3220', '2310', '0430', '1300', '3410'][k], sh.staffAt.x, sh.staffAt.z, 0, 'shop', { sh }));
  { const o = add('승무원', '3410', AIR_MY_GATE.x, -59.2, 0, 'staff'); cap(o.p, '#ff8fc8'); airFx.crew = o.p; }
  // 여행객: 캐리어 끌고 정해진 길을 따라 걸어요
  const routes = [[[-58.5, 40], [-58.5, 2], [58.5, 2], [58.5, 40]], [[70, 33], [-70, 33]], [[-40, 40], [-8, 34], [-8, 3], [-40, 3]], [[40, 3], [8, 3], [8, 34], [40, 40]], [[-70, -37.5], [70, -37.5]], [[60, -42.5], [-60, -42.5]], [[-17, -24], [17, -24], [17, -38], [-17, -38]]];
  const looks = ['2220', '1300', '0130', '3020', '1140', '2310', '3220'];
  routes.forEach((r, k) => { for (let j = 0; j < (k < 4 ? 2 : 1); j++) { const o = add(`${taeName()} ${j ? '아빠' : '엄마'}`, looks[(k + j * 3) % 7], r[0][0], r[0][1], 0, 'trav', { route: r, i: j ? Math.floor(r.length / 2) : 1, speed: 2.2 + Math.random() * .8 }); if (j) o.p.g.position.set(AIR.x + r[o.i - 1 < 0 ? 0 : o.i - 1][0], 0, AIR.z + r[o.i - 1 < 0 ? 0 : o.i - 1][1]); const bag = new THREE.Group(); TB(bag, 0, .45, 0, .5, .7, .3, ['#e2826b', '#7fb3d0', '#f0c75a', '#b77bff'][k % 4]); TB(bag, 0, 1, 0, .05, .5, .05, '#555'); bag.position.set(.5, 0, -.4); o.p.g.add(bag); } });
  // 왕가의 산책: 3분마다 한 바퀴
  const parade = [[0, 40], [-40, 40], [-40, 3], [40, 3], [40, 40], [0, 40]];
  ['왕', '왕비', '수문장', '수문장', '취타대', '취타대'].forEach((n, k) => { const o = add(n, ['3410', '2220', '0430', '1140', '2310', '3020'][k], 0, 25, Math.PI, 'parade', { k }); o.p.g.visible = false; o.p.el.style.display = 'none';
    const robe = new THREE.Group(); TC2(robe, 0, .55, 0, .32, .5, 1.1, k < 2 ? (k ? '#c94a6a' : '#a8342e') : k < 4 ? '#2d6a5a' : '#e8b04a', 12); o.p.g.add(robe); if (k === 0) { const crown = new THREE.Group(); TC2(crown, 0, 0, 0, .28, .3, .3, '#2b2a33', 10); crown.position.set(0, .5, 0); if (o.p.head) o.p.head.add(crown); } });
  airFx.parade = parade;
}
function airFrame(dt) {
  if (!airFx) return; const F = airFx; F.t += dt;
  // 플랩 전광판
  F.flip -= dt; if (F.flip <= 0) { F.flip = 4; const x = F.cv.getContext('2d'), W = 1536, H = 768; x.fillStyle = '#12141c'; x.fillRect(0, 0, W, H); x.font = '700 54px "Jua", sans-serif'; x.fillStyle = '#ffe14d'; x.textAlign = 'left'; x.fillText('출발 DEPARTURES', 40, 76); x.font = '40px "Jua", sans-serif'; x.fillStyle = '#9aa3b5'; ['시간', '편명', '목적지', '게이트', '현황'].forEach((h, i) => x.fillText(h, [40, 230, 470, 960, 1160][i], 150));
    const now = new Date(), base = now.getHours() * 60 + now.getMinutes(); const st = (m) => m < 15 ? ['탑승 중', '#5dffa8'] : m < 40 ? ['수속 중', '#ffe14d'] : ['정시', '#ffffff'];
    AIR_GATES.forEach((G, k) => { const m = (k * 11 + 5) % 60, tm = base + m, y = 220 + k * 66, [s, c] = k === 4 ? ['탑승 중', '#5dffa8'] : st(m); x.fillStyle = k % 2 ? '#181b25' : '#1d2130'; x.fillRect(20, y - 48, W - 40, 62); x.fillStyle = '#ffffff'; x.fillText(`${String(Math.floor(tm / 60) % 24).padStart(2, '0')}:${String(tm % 60).padStart(2, '0')}`, 40, y); x.fillText(`KB ${String(400 + k * 3 + (k === 4 ? 0 : 1)).padStart(4, '0')}`, 230, y); x.fillText(AIR_DEST[k], 470, y); x.fillText(String(G.n), 990, y); x.fillStyle = c; x.fillText(s, 1160, y); });
    F.tx.needsUpdate = true; }
  if (F.star) F.star.rotation.y += dt * .5;
  if (F.led) F.led.material = F.beepT > 0 ? neonMat('#ff3b5c') : neonMat('#5dffa8'); if (F.beepT > 0) F.beepT -= dt;
  // 이착륙: 활주로를 따라 달리다 떠올라요
  { F.flyT = (F.flyT + dt) % 30; const t = F.flyT, p = F.fly; if (t < 22) { const x = t < 14 ? -200 + 1.9 * t * t : 172 + 53 * (t - 14), y = t < 14 ? 0 : Math.pow(t - 14, 1.6) * 2.2; p.visible = true; p.position.set(x, y, -190); p.rotation.y = Math.PI / 2; p.rotation.x = t < 14 ? 0 : -.18; } else p.visible = false; }
  // NPC
  const pt = (x, z) => [AIR.x + x, AIR.z + z];
  airNPC.forEach(o => {
    const p = o.p; let moving = false;
    if (o.kind === 'trav') { const [tx, tz] = pt(...o.route[o.i % o.route.length]), dx = tx - p.g.position.x, dz = tz - p.g.position.z, d = Math.hypot(dx, dz); if (d < .4) o.i = (o.i + 1) % o.route.length; else { p.g.position.x += dx / d * o.speed * dt; p.g.position.z += dz / d * o.speed * dt; p.g.rotation.y = Math.atan2(dx, dz); moving = true; } }
    if (o.kind === 'parade') { const cyc = (Date.now() / 1000) % 180, on = cyc < 70; p.g.visible = on; if (on) { const P = F.parade, segs = []; let L = 0; for (let i = 0; i < P.length - 1; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); segs.push(l); L += l; } let s = Math.max(0, cyc * 3.4 - o.k * 2.2) % L, i = 0; while (s > segs[i]) { s -= segs[i]; i++; } const a = P[i], b = P[i + 1], f = s / segs[i], x = a[0] + (b[0] - a[0]) * f, z = a[1] + (b[1] - a[1]) * f; p.g.position.set(AIR.x + x, 0, AIR.z + z); p.g.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); moving = true; if (o.k === 0 && !o.said && cyc > 2) { o.said = true; say(p, '어서 오시오, 먼 길 떠나는 여행객들이여!', 4000); } if (cyc > 60) o.said = false; } }
    animPerson(p, dt, moving);
    if (p.g.visible && o.kind !== 'parade') placeLabel(p.el, p.g.position.x, 2.05, p.g.position.z, 30); else if (o.kind === 'parade') p.el.style.display = 'none';
  });
  // 보안검색 · 출국심사: 지나가면 저절로
  const lx = me.g.position.x - AIR.x, lz = me.g.position.z - AIR.z;
  const pz = F.lastZ == null ? lz : F.lastZ; F.lastZ = lz;
  if (pz >= -10 && lz < -10 && pz - lz < 2 && Math.abs(lx) < 1.2) { F.beepT = 1.2; beepSound(); toast('삑! 보안 검색 통과 ✅ 이제 출국 심사대로 가요', 2600); }
  if (pz >= -16.6 && lz < -16.6 && pz - lz < 2 && Math.abs(lx) < 10.5) stampPassport();
}
function beepSound() { const ac = getAC(); if (!ac) return; const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = 1320; g.gain.setValueAtTime(.08, ac.currentTime); g.gain.exponentialRampToValueAtTime(.001, ac.currentTime + .25); o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + .26); }
function airNear(p) {
  const lx = p.x - AIR.x, lz = p.z - AIR.z;
  if (Math.hypot(lx - 6, lz - 51) < 4.6) return { k: 'leaveAir', label: '🚌 리무진 타고 콩알 거리로' };
  if (lz > 6 && lz < 30 && AIR_ISL.some(I => Math.abs(lx - I.x) > 2.4 && Math.abs(lx - I.x) < 4.3)) return { k: 'airAct', label: AIRP.pass ? '🎫 내 탑승권 다시 보기' : '🎫 체크인하고 탑승권 받기', fn: () => showBoardingPass(!AIRP.pass) };
  if (Math.hypot(lx - 12, lz - 38) < 2.6 || Math.hypot(lx - 12, lz - 34) < 2.6) return { k: 'airAct', label: '🛂 내 여권 보기', fn: showPassport };
  if (Math.hypot(lx + 12, lz - 38) < 2.6 || Math.hypot(lx + 12, lz - 34) < 2.6) return { k: 'airAct', label: '☕ 따뜻한 차 한 잔', fn: () => { doEmote(me, 'heart'); say(me, '출발 전엔 역시 따뜻한 차 ☕', 3000); } };
  if (!AIRP.pass && Math.abs(lx) < 4.5 && lz > -4.6 && lz < -1) return { k: 'airAct', label: '✈ 출국장 (탑승권이 필요해요)', fn: () => toast('먼저 체크인 카운터(A~L)에서 탑승권을 받아요 🎫', 3000) };
  const sh = AIR_SHOPS.find(s2 => Math.abs(lx - s2.x) < 6.5 && lz > -34 && lz < -27);
  if (sh) return { k: 'airAct', label: `🛍️ ${sh.n} 구경하기`, fn: () => { const o = airNPC.find(q => q.sh === sh); if (o) say(o.p, sh.line, 4000); doEmote(me, 'heart'); toast('지금은 구경만 할 수 있어요. 면세점 쇼핑은 곧 열려요!', 2800); } };
  if (Math.hypot(lx - AIR_MY_GATE.x, lz + 57) < 3) return { k: 'airAct', label: '✈ 별빛 해변행 탑승하기', fn: () => { annUnlock(); if (airFx.crew) say(airFx.crew, `${AIRP.pass ? AIRP.pass.seat : ''} 좌석이시네요. 즐거운 비행 되세요 ✈`, 2500); setTimeout(boardPlane, 900); } };
  return null;
}
function showBoardingPass(fresh) {
  if (fresh) { AIRP.pass = { seat: `${12 + Math.floor(Math.random() * 20)}${'ABCDEF'[Math.floor(Math.random() * 6)]}`, at: Date.now() }; airSave(); hearts(me.g.position, 8); }
  const P = AIRP.pass, nm = clean((me && me.name) || myName || '여행자');
  const ov = document.createElement('div'); ov.id = 'bpass';
  ov.innerHTML = `<div class="bp"><div class="bpTop"><b>★ 콩알항공</b><span>BOARDING PASS · 탑승권</span></div><div class="bpRow"><div><small>이름</small><p></p></div><div><small>편명</small><p>KB 0412</p></div></div><div class="bpRoute"><div><b>ICN</b><small>콩알 국제공항</small></div><i>✈</i><div><b>SBH</b><small>별빛 해변</small></div></div><div class="bpRow"><div><small>게이트</small><p>${AIR_MY_GATE.n}</p></div><div><small>좌석</small><p>${P.seat}</p></div><div><small>탑승</small><p>지금</p></div></div><p class="bpTip">${fresh ? '체크인 완료! 뒤쪽 2번 출국장으로 들어가 보안 검색과 출국 심사를 받아요.' : '2번 출국장 → 보안 검색 → 출국 심사 → 14번 게이트'}</p><button type="button">확인</button></div>`;
  ov.querySelector('.bpRow p').textContent = nm; document.body.appendChild(ov); ov.querySelector('button').onclick = () => ov.remove(); ov.onclick = e => { if (e.target === ov) ov.remove(); };
}
function stampPassport() {
  AIRP.stamps = AIRP.stamps || []; const today = new Date().toISOString().slice(0, 10);
  AIRP.stamps.push({ k: 'out', d: today }); if (AIRP.stamps.length > 30) AIRP.stamps.shift(); airSave();
  const o = airNPC.find(q => q.p.el.textContent.includes('출국심사관')); if (o) say(o.p, '즐거운 여행 되세요! 쾅 ✨', 3000);
  showPassport(true);
}
function showPassport(justStamped) {
  const st = (AIRP.stamps || []).slice(-12), nm = clean((me && me.name) || myName || '여행자');
  const ov = document.createElement('div'); ov.id = 'bpass';
  ov.innerHTML = `<div class="bp pp"><div class="bpTop"><b>여권 PASSPORT</b><span>콩알집</span></div><div class="bpRow"><div><small>이름</small><p></p></div><div><small>여행 도장</small><p>${(AIRP.stamps || []).length}개</p></div></div><div class="stamps">${st.length ? st.map((s, i) => `<span class="${justStamped && i === st.length - 1 ? 'new' : ''}">${s.k === 'out' ? '출국<br>ICN' : s.k}<br><small>${s.d.slice(5).replace('-', '.')}</small></span>`).join('') : '<em>아직 찍힌 도장이 없어요. 출국 심사를 받으면 도장이 찍혀요!</em>'}</div><p class="bpTip">${justStamped ? '출국 도장 쾅! 면세 구역을 지나 14번 게이트로 가요 ✈' : '여행을 다닐수록 도장이 쌓여요'}</p><button type="button">닫기</button></div>`;
  ov.querySelector('.bpRow p').textContent = nm; document.body.appendChild(ov); ov.querySelector('button').onclick = () => ov.remove(); ov.onclick = e => { if (e.target === ov) ov.remove(); };
}
function goAir() { ping('air'); fadeTo(async () => { leaveRoomNow(); if (me.ride) endRide(); buildAir(); AIR.g.visible = true; zone = 'air'; resetMove(); airNPCs(); if (airFx) airFx.lastZ = null; me.g.position.set(AIR.x + 2, 0, AIR.z + 51.5); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard(); pushMe(true); toast(AIRP.pass ? '콩알 국제공항이에요! 탑승권이 있으니 2번 출국장으로 바로 가요 ✈' : '콩알 국제공항이에요! 체크인 카운터(A~L)에서 탑승권부터 받아요 🎫', 4000); }); }
function leaveAir() { fadeTo(async () => { airNPC.forEach(o => dropPerson(o.p)); airNPC = []; if (AIR.g) AIR.g.visible = false; zone = 'plaza'; resetMove(); me.g.position.set(PLAZA.x - PLAZA.r + 9, 0, PLAZA.z + 1.5); me.g.rotation.y = Math.PI / 2; camYaw = -Math.PI / 2; refreshCard(); pushMe(true); }); }
/* ---------- ② 비행: 창가 좌석에서 이륙 → 구름 위 노을 → 바다와 섬 → 별빛 해변 착륙 ---------- */
const FLY = { x: 6000, z: 0, built: false, g: null, cabin: null, t: 0, dur: 58, on: false, path: [], hum: null };
// 속도표를 미리 적분해서 (시간 → 거리 · 높이)
(function flyPath() {
  const vAt = t => t < 9 ? 7 * t : t < 22 ? 63 + (t - 9) / 13 * 17 : t < 38 ? 80 : t < 50 ? 80 - (t - 38) / 12 * 25 : Math.max(0, 55 - (t - 50) / 7 * 55);
  const sm = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
  const yAt = t => t < 9 ? 0 : t < 22 ? 130 * sm((t - 9) / 13) : t < 38 ? 130 : t < 50 ? 130 * (1 - sm((t - 38) / 12)) : 0;
  let x = 0; for (let k = 0; k <= 60 / .05; k++) { const t = k * .05; FLY.path.push([x, yAt(t), vAt(t)]); x += vAt(t) * .05; }
})();
function flyAt(t) { const i = Math.max(0, Math.min(FLY.path.length - 2, Math.floor(t / .05))), f = t / .05 - i, a = FLY.path[i], b = FLY.path[i + 1]; return { x: a[0] + (b[0] - a[0]) * f, y: a[1] + (b[1] - a[1]) * f, v: a[2], vy: (b[1] - a[1]) / .05 }; }
const FLY_SEAT = { x: -.9, z: 1.6, h: 1.3 };
function flyDrop(p) { if (p.g.parent) p.g.parent.remove(p.g); p.el.remove(); }
function buildFly() {
  if (FLY.built) return; FLY.built = true;
  const g = new THREE.Group(); g.position.set(FLY.x, 0, FLY.z); scene.add(g); FLY.g = g;
  const flat = (w, d, c, x, y, z, rough = .9) => { const m = mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color: c, roughness: rough }), x, y, z, g); m.rotation.x = -Math.PI / 2; return m; };
  // 땅 · 바다 · 해안
  flat(1500, 2400, '#8fbf7a', 250, -.05, 0); flat(5200, 3400, '#3aa6c8', 2300, -.6, 0, .35); flat(60, 2400, '#efdcae', 1010, -.3, 0);
  flat(560, 40, '#4a4c54', 220, .02, 0); for (let x = -40; x < 480; x += 16) flat(8, .8, '#f6f2e8', x, .04, 0);
  // 출발 공항 (작게) · 세워진 비행기
  { const t = new THREE.Group(); TB(t, 0, 7, 0, 160, 14, 40, '#e9ebef'); TB(t, 0, 7, -20.2, 158, 13, .4, '#9fcfe8'); TB(t, 0, 14.5, 0, 166, 1.2, 46, '#f2f0ec'); const s = signMesh(['콩알 국제공항'], 8, 1, '#2f4a8a', '#ffffff'); s.scale.setScalar(5); s.position.set(0, 18, -20); s.rotation.y = Math.PI; t.add(s); t.position.set(140, 0, 120); g.add(t); }
  for (let k = 0; k < 6; k++) { const p = new THREE.Group(); TC2(p, 0, 3, 0, 2, 2, 26, '#f6f6f8', 12).rotation.x = Math.PI / 2; TB(p, 0, 2.4, 0, 26, .3, 5, '#e8eaee'); TB(p, 0, 7, -12, .3, 6, 4, ['#ff8fc8', '#2f4a8a', '#e2826b', '#8cc4af', '#f0c75a', '#b77bff'][k]); p.position.set(70 + k * 30, 0, 82); g.add(p); }
  // 마을 · 산 (인스턴스)
  { const N = 420, box = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: .9 }), N), roof = new THREE.InstancedMesh(new THREE.ConeGeometry(.8, .6, 4), new THREE.MeshStandardMaterial({ roughness: .9 }), N), o = new THREE.Object3D(), c = new THREE.Color();
    const wall = ['#fbf3e6', '#f3c7cf', '#c9e6d6', '#f6dc9e', '#c9b8f2', '#e8eaee'], rf = ['#e2826b', '#8a5e40', '#5a6a8a', '#c94a6a', '#2d6a5a'];
    for (let i = 0; i < N; i++) { let x, z; do { x = 330 + Math.random() * 640; z = (Math.random() - .5) * 1500; } while (Math.abs(z) < 60 && x < 560); const w = 6 + Math.random() * 8, h = 5 + Math.random() * (Math.random() < .12 ? 30 : 8); o.position.set(x, h / 2, z); o.rotation.y = Math.random() * 3; o.scale.set(w, h, w * (.7 + Math.random() * .6)); o.updateMatrix(); box.setMatrixAt(i, o.matrix); box.setColorAt(i, c.set(wall[i % 6])); o.position.y = h + w * .3; o.scale.set(w * .9, w, w * .9); o.rotation.y += Math.PI / 4; o.updateMatrix(); roof.setMatrixAt(i, o.matrix); roof.setColorAt(i, c.set(rf[i % 5])); }
    g.add(box, roof); }
  [[200, -500, 120], [420, -620, 160], [620, 560, 140], [860, -440, 100], [-120, 420, 110]].forEach(([x, z, h]) => { mesh(new THREE.ConeGeometry(h * 1.3, h, 7), M('#6f9a64'), x, h / 2, z, g); mesh(new THREE.ConeGeometry(h * .35, h * .3, 7), M('#f6f6f8'), x, h * .86, z, g); });
  // 섬 · 배
  const island = (x, z, r, palms) => { const i = new THREE.Group(); mesh(new THREE.CylinderGeometry(r * 1.15, r * 1.3, 2, 18), M('#f3e2b6'), 0, -.3, 0, i); mesh(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#5fa86a'), 0, .4, 0, i).scale.y = .45; mesh(new THREE.CylinderGeometry(r * 1.6, r * 1.6, .1, 22), new THREE.MeshBasicMaterial({ color: '#7fe0e0', transparent: true, opacity: .5 }), 0, -.5, 0, i); for (let k = 0; k < palms; k++) { const a = Math.random() * 6.28, rr = r * (.4 + Math.random() * .6); TC2(i, Math.cos(a) * rr, 4, Math.sin(a) * rr, .3, .45, 8, '#a07850', 6); mesh(new THREE.SphereGeometry(2.4, 7, 5), M('#3f8a4e'), Math.cos(a) * rr, 8.4, Math.sin(a) * rr, i).scale.y = .4; } i.position.set(x, 0, z); g.add(i); };
  [[1400, 300, 40], [1700, -380, 60], [2050, 520, 35], [2300, -200, 50], [2600, 360, 70], [2800, -520, 45], [3000, 160, 30], [3150, -260, 38], [1900, 120, 25]].forEach(([x, z, r]) => island(x, z, r, 6));
  for (let k = 0; k < 14; k++) { const b = new THREE.Group(); TB(b, 0, .4, 0, 8, 1.2, 3, '#ffffff'); TB(b, -1, 1.6, 0, 3, 1.4, 2.4, '#f4f1ea'); mesh(new THREE.PlaneGeometry(14, 3), new THREE.MeshBasicMaterial({ color: '#d8f4f8', transparent: true, opacity: .6 }), 10, -.4, 0, b).rotation.x = -Math.PI / 2; b.position.set(1200 + Math.random() * 2000, 0, (Math.random() - .5) * 1600); b.rotation.y = Math.random() * 6.28; g.add(b); }
  // 도착지: 별빛 해변 섬과 활주로
  { const i = new THREE.Group(); mesh(new THREE.CylinderGeometry(420, 470, 2, 40), M('#f3e2b6'), 0, -.2, 0, i); mesh(new THREE.CylinderGeometry(340, 400, 3, 40), M('#7fbf6a'), 0, .1, 0, i); mesh(new THREE.CylinderGeometry(560, 560, .1, 40), new THREE.MeshBasicMaterial({ color: '#6fe0d8', transparent: true, opacity: .55 }), 0, -.45, 0, i); i.position.set(3500, 0, 0); g.add(i);
    flat(620, 40, '#4a4c54', 3480, 1.8, 0); for (let x = 3180; x < 3790; x += 16) flat(8, .8, '#f6f2e8', x, 1.85, 0);
    const term = new THREE.Group(); TB(term, 0, 6, 0, 90, 12, 30, '#fbf3e6'); TB(term, 0, 6, -15.2, 88, 10, .4, '#9fe0ef'); TB(term, 0, 12.6, 0, 96, 1.2, 34, '#e2826b'); const s = signMesh(['별빛 해변 공항', 'STARLIGHT BEACH'], 6, 1, '#ffe14d', '#2b2a3a'); s.scale.setScalar(5); s.position.set(0, 16, -15.5); s.rotation.y = Math.PI; term.add(s); term.position.set(3560, 1.6, 110); g.add(term);
    for (let k = 0; k < 40; k++) { const a = k / 40 * 6.28, r = 400 + Math.random() * 30; const x = 3500 + Math.cos(a) * r, z = Math.sin(a) * r; TC2(g, x, 6, z, .4, .6, 12, '#a07850', 6); mesh(new THREE.SphereGeometry(3, 7, 5), M('#3f8a4e'), x, 12.5, z, g).scale.y = .4; }
    for (let k = 0; k < 10; k++) { const x = 3300 + k * 50, z = 380 + (k % 2) * 30; const u = new THREE.Group(); TC2(u, 0, 3, 0, .1, .1, 6, '#ffffff', 6); mesh(new THREE.ConeGeometry(4, 1.6, 10), M(['#ff8fc8', '#ffe14d', '#7fe8ff'][k % 3]), 0, 6, 0, u); u.position.set(x, 1.6, z); g.add(u); } }
  // 구름: 부드러운 스프라이트
  { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); for (let k = 0; k < 7; k++) { const cx = 30 + Math.random() * 68, cy = 40 + Math.random() * 40, r = 22 + Math.random() * 16, gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); }
    const tx = new THREE.CanvasTexture(cv); FLY.clouds = [];
    for (let k = 0; k < 85; k++) { const m = new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false, opacity: .9 }); const s = new THREE.Sprite(m); const hi = k > 70; s.position.set(650 + Math.random() * 2450, hi ? 175 + Math.random() * 30 : 92 + Math.random() * 22, (Math.random() - .5) * (k < 14 ? 220 : 1400)); const sc = hi ? 60 + Math.random() * 60 : 40 + Math.random() * 55; s.scale.set(sc * 1.6, sc, 1); g.add(s); FLY.clouds.push(s); } }
  // ── 창밖 경치 더하기 ──
  // 먼 산맥 (푸르스름하게)
  for (let k = 0; k < 34; k++) { const side = k % 2 ? 1 : -1, x = -300 + (k >> 1) * 90 + Math.random() * 40, z = side * (650 + Math.random() * 350), h = 110 + Math.random() * 170; mesh(new THREE.ConeGeometry(h * 1.5, h, 6), M(['#7f9fb8', '#8faac0', '#93a9b8'][k % 3]), x, h / 2 - 5, z, g); if (h > 210) mesh(new THREE.ConeGeometry(h * .42, h * .28, 6), M('#f4f6fa'), x, h * .87 - 5, z, g); }
  // 논밭 조각보 · 강 · 호수
  { const N = 360, f = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ roughness: 1 }), N), o = new THREE.Object3D(), c = new THREE.Color(), cols = ['#9cc47a', '#b8d07a', '#e0cf7a', '#7fb06a', '#c8dc94', '#a9c98a'];
    for (let i = 0; i < N; i++) { const x = -150 + Math.random() * 1100, z = (Math.random() < .5 ? -1 : 1) * (90 + Math.random() * 620); o.position.set(x, .01, z); o.rotation.set(-Math.PI / 2, 0, Math.random() * .3); const w = 18 + Math.random() * 26; o.scale.set(w, w * (.6 + Math.random() * .8), 1); o.updateMatrix(); f.setMatrixAt(i, o.matrix); f.setColorAt(i, c.set(cols[i % 6])); } g.add(f); }
  for (let k = 0; k < 60; k++) { const x0 = -100 + k * 18, z0 = 260 + Math.sin(k * .35) * 70, x1 = x0 + 18, z1 = 260 + Math.sin((k + 1) * .35) * 70, l = Math.hypot(x1 - x0, z1 - z0); const r = mesh(new THREE.PlaneGeometry(9, l + 2), new THREE.MeshStandardMaterial({ color: '#5fb0d0', roughness: .3 }), (x0 + x1) / 2, .03, (z0 + z1) / 2, g); r.rotation.set(-Math.PI / 2, 0, -Math.atan2(x1 - x0, z1 - z0)); }
  mesh(new THREE.CircleGeometry(60, 24), new THREE.MeshStandardMaterial({ color: '#5fb0d0', roughness: .3 }), 420, .03, -330, g).rotation.x = -Math.PI / 2;
  // 열기구
  [[480, 70, -160, '#ff8fc8'], [620, 95, 210, '#ffe14d'], [760, 60, -260, '#7fe8ff'], [880, 110, 140, '#b77bff']].forEach(([x, y, z, c]) => { const b = new THREE.Group(); mesh(new THREE.SphereGeometry(7, 14, 10), M(c), 0, 8, 0, b).scale.y = 1.2; mesh(new THREE.ConeGeometry(5, 6, 14), M(c), 0, 1.5, 0, b).rotation.x = Math.PI; TB(b, 0, -2.6, 0, 2, 1.6, 2, '#8a5e40'); b.position.set(x, y, z); g.add(b); (FLY.balloons = FLY.balloons || []).push(b); });
  // 구름 바다 (순항 고도 아래로 깔리는 솜이불)
  { const cv = document.createElement('canvas'); cv.width = cv.height = 512; const x = cv.getContext('2d'); for (let k = 0; k < 220; k++) { const cx = Math.random() * 512, cy = Math.random() * 512, r = 20 + Math.random() * 60, gr = x.createRadialGradient(cx, cy, 0, cx, cy, r); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; [0, 512].forEach(ox => [0, 512].forEach(oy => { x.save(); x.translate(ox ? (cx > 256 ? -512 : 512) * 0 : 0, 0); x.restore(); })); x.fillRect(cx - r, cy - r, r * 2, r * 2); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(5, 6); const sea = mesh(new THREE.PlaneGeometry(1500, 1800), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: .32, fog: true }), 1900, 86, 0, g); sea.rotation.x = -Math.PI / 2; FLY.cloudSea = sea; }
  // 뭉게구름 탑
  { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.6, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const tx = new THREE.CanvasTexture(cv);
    [[1300, -520], [1800, 480], [2350, -660], [2200, -900]].forEach(([cx, cz]) => { for (let k = 0; k < 16; k++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthWrite: false })); const h = k / 16; s.position.set(cx + (Math.random() - .5) * 90 * (1 - h * .5), 80 + h * 120, cz + (Math.random() - .5) * 90 * (1 - h * .5)); const sc = (70 - h * 30) * (.7 + Math.random() * .6); s.scale.set(sc, sc * .8, 1); g.add(s); } }); }
  // 지나가는 다른 비행기 · 새 떼 · 무지개
  { const p = new THREE.Group(); TC2(p, 0, 0, 0, 1.6, 1.6, 22, '#f6f6f8', 10).rotation.x = Math.PI / 2; TB(p, 0, -.4, 0, 22, .25, 4, '#e8eaee'); TB(p, 0, 3, -10, .25, 5, 3, '#2f4a8a'); p.rotation.y = Math.PI / 2; g.add(p); FLY.other = p; }
  { const bg = new THREE.Group(); for (let k = 0; k < 14; k++) { const b = new THREE.Group(); [-1, 1].forEach(sd => { const w = mesh(new THREE.BoxGeometry(1.4, .08, .4), M('#3a3048'), sd * .65, 0, 0, b); w.rotation.z = sd * .35; }); b.position.set((k % 5) * 4 - 8, Math.floor(k / 5) * 1.5, Math.abs(k % 5 - 2) * 3); bg.add(b); } g.add(bg); FLY.birds = bg; }
  { const rb = new THREE.Group(); ['#ff5f5f', '#ffa04d', '#ffe14d', '#6fe07a', '#5fb8ff', '#8a7bff', '#c77bff'].forEach((c, k) => { const t = mesh(new THREE.TorusGeometry(170 - k * 5, 2.6, 6, 48, Math.PI), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .32, depthWrite: false, fog: false }), 0, 0, 0, rb); }); rb.position.set(3150, -10, 380); rb.rotation.y = -.5; g.add(rb); }
  // 하늘 돔 (낮 → 노을)
  { const dome = (top, mid, bot) => { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, top); gr.addColorStop(.5, mid); gr.addColorStop(1, bot); x.fillStyle = gr; x.fillRect(0, 0, 4, 256); const m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), side: THREE.BackSide, fog: false, transparent: true, depthWrite: false }); const d = mesh(new THREE.SphereGeometry(1600, 24, 12), m, 0, 0, 0, scene); d.renderOrder = -2; d.visible = false; return d; };
    FLY.day = dome('#4f98e0', '#9fd3f0', '#e8f4fa'); FLY.dusk = dome('#5a4f9a', '#f39a7a', '#ffd9a0'); FLY.sun = glowSprite('rgba(255,236,190,1)', 260); FLY.sun.material.fog = false; scene.add(FLY.sun); FLY.sun.visible = false; }
  // 기내
  const cab = new THREE.Group(); g.add(cab); FLY.cabin = cab;
  const EM = {}, E = c => EM[c] || (EM[c] = new THREE.MeshStandardMaterial({ color: c, roughness: .8, emissive: c, emissiveIntensity: .42 })), C = (x, y, z, w, h, d, c) => mesh(new THREE.BoxGeometry(w, h, d), E(c), x, y, z, cab);
  C(0, -.05, 0, 26, .1, 4.4, '#5a6a8a'); C(0, -.03, 0, 26, .1, .9, '#8a5e7a'); C(0, 2.45, 0, 26, .12, 4.4, '#f4f1ea');
  for (let k = 0; k < 16; k++) { const x = -12 + k * 1.6; [-1, 1].forEach(s => { C(x, .475, s * 2.2, 1.62, .95, .12, '#e8e4dc'); C(x, 2.055, s * 2.2, 1.62, .61, .12, '#f2efe8'); C(x - .65, 1.35, s * 2.2, .3, .8, .12, '#e8e4dc'); C(x + .65, 1.35, s * 2.2, .3, .8, .12, '#e8e4dc'); C(x, .97, s * 2.07, 1, .05, .1, '#d8d2c8'); C(x, 2.15, s * 1.75, 1.55, .4, .8, '#f6f4ef'); C(x, 1.95, s * 1.75, 1.55, .04, .82, '#d8d2c8'); }); mesh(new THREE.PlaneGeometry(.9, .2), neonMat('#fff6e0'), x, 2.37, 0, cab).rotation.x = Math.PI / 2; }
  [-13, 13].forEach(x => C(x, 1.2, 0, .12, 2.5, 4.4, '#e8e4dc'));
  FLY.seats = [];
  for (let k = 1; k < 15; k++) { const x = -12 + k * 1.6 + .2; [[-1.55, -1], [-.95, -1], [.95, 1], [1.55, 1]].forEach(([z]) => { C(x, .45, z, .55, .1, .55, '#2f4a8a'); C(x - .28, .9, z, .1, .9, .55, '#2f4a8a'); C(x - .2, 1.3, z, .1, .22, .5, '#f6f6f8'); C(x - .345, .95, z, .01, .26, .34, '#1e2a4a'); FLY.seats.push({ x, z }); }); }
  { const cv = document.createElement('canvas'); cv.width = 320; cv.height = 200; const tx = new THREE.CanvasTexture(cv); const scr = mesh(new THREE.PlaneGeometry(.34, .22), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), FLY_SEAT.x + .3 + 1.6 - .36, 1.05, FLY_SEAT.z, cab); scr.rotation.y = -Math.PI / 2; FLY.scr = { cv, tx }; }
  { const sg = signMesh(['🔔 좌석벨트를 매 주세요'], 1.2, .25, '#1e2a4a', '#ffe14d'); sg.position.set(FLY_SEAT.x + 1.2, 2.25, .9); sg.rotation.y = -Math.PI / 2; cab.add(sg); FLY.belt = sg; }
  // 창밖 날개
  { const w = new THREE.Group(); TB(w, 0, 0, 0, 5, .3, 14, '#e8eaee'); TB(w, -1.5, .05, 7.4, 2, .35, 1, '#f6f6f8'); TB(w, -2.3, 1.4, 7.7, 1.4, 2.6, .2, '#ff8fc8'); mesh(new THREE.CylinderGeometry(.9, .9, 3.4, 14), M('#d3d6dc'), .3, -1, 4.6, w).rotation.z = Math.PI / 2; mesh(new THREE.CylinderGeometry(.6, .6, .1, 14), M('#2b2a33'), 2, -1, 4.6, w).rotation.z = Math.PI / 2; w.position.set(-6.5, -.75, 9.4); cab.add(w); }
  cab.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
}
function flyPeople() {
  (FLY.people || []).forEach(flyDrop); FLY.people = [];
  const looks = ['2220', '1300', '0130', '3020', '1140', '2310', '3220', '0430', '3410', '1300', '2220', '0130'];
  const seats = FLY.seats.filter(s => !(Math.abs(s.x - FLY_SEAT.x) < .45 && s.z > 0)).sort(() => Math.random() - .5).slice(0, 14);
  seats.forEach((s, k) => { const p = makePerson({ name: `${taeName()} ${k % 3 ? '엄마' : '아빠'}`, look: looks[k % looks.length], cls: 'fam' }); FLY.cabin.add(p.g); p.g.position.set(s.x, 0, s.z); p.g.rotation.y = Math.PI / 2; p.sitH = .55; p.el.style.display = 'none'; FLY.people.push(p); });
  const crew = makePerson({ name: '승무원', look: '3410', cls: 'fam' }); FLY.cabin.add(crew.g); crew.g.position.set(-10, 0, 0); crew.g.rotation.y = Math.PI / 2; FLY.crew = crew; FLY.people.push(crew); crew.dir = 1;
}
// 엔진 소리
function humStart() { const ac = getAC(); if (!ac || FLY.hum) return; const b = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = (l + .02 * (Math.random() * 2 - 1)) / 1.02; d[i] = l * 4; } const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; s.loop = true; f.type = 'lowpass'; f.frequency.value = 260; g.gain.value = 0; s.connect(f); f.connect(g); g.connect(ac.destination); s.start(); FLY.hum = { s, f, g }; }
function humStop() { if (!FLY.hum) return; const h = FLY.hum, ac = getAC(); FLY.hum = null; try { h.g.gain.setTargetAtTime(0, ac.currentTime, .2); } catch {} setTimeout(() => { try { h.s.stop(); } catch {} }, 900); }
function ding() { const ac = getAC(); if (!ac) return; [880, 660].forEach((f, k) => { const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime + k * .35; o.frequency.value = f; g.gain.setValueAtTime(.08, t); g.gain.exponentialRampToValueAtTime(.001, t + .8); o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + .85); }); }
const FLY_SAY = [
  [1, '🔔 콩알항공 KB 0412편 · 별빛 해변행', 1, '안녕하세요, 콩알항공입니다. 오늘 별빛 해변까지 함께하게 되어 반갑습니다.'],
  [8, '✈ 곧 이륙합니다', 2, '곧 이륙하겠습니다. 좌석벨트를 매 주세요.'],
  [16.5, '창밖을 보세요! 콩알집이 점점 작아져요 ☁'],
  [23, '🌅 구름 위를 날고 있어요', 3, '지금 구름 위를 날고 있어요. 창밖 노을, 정말 예쁘죠?'],
  [31, '🍹 따뜻한 차와 주스 드릴게요. 편하게 쉬세요'],
  [37.5, '🔔 곧 착륙합니다', 4, '잠시 후 별빛 해변에 착륙하겠습니다. 좌석벨트를 확인해 주세요.'],
  [44, '🌈 바다와 섬들이 보여요!'],
  [50.5, '🛬 별빛 해변 도착', 5, '별빛 해변에 도착했습니다. 즐거운 여행 되세요. 감사합니다.']];
// 기내 방송 목소리 (브라우저 음성 · 한국어)
const ANN = { voice: null };
function annVoice() { if (!window.speechSynthesis) return null; if (ANN.voice) return ANN.voice; const vs = speechSynthesis.getVoices().filter(v => /^ko/i.test(v.lang)); ANN.voice = vs.find(v => /natural|neural|premium|enhanced|프리미엄|고품질/i.test(v.name)) || vs.find(v => /google/i.test(v.name)) || vs.find(v => /yuna|sora|heami|sunhi|injoon/i.test(v.name)) || vs[0] || null; return ANN.voice; }
if (window.speechSynthesis) try { speechSynthesis.onvoiceschanged = () => { ANN.voice = null; annVoice(); }; } catch {}
// 사람 목소리 기내 방송 (미리 녹음한 파일 · 없으면 기기 음성으로)
ANN.buf = {}; ANN.playing = false;
function annLoad() { const ac = getAC(); if (!ac) return; for (let n = 1; n <= 5; n++) if (!ANN.buf[n]) { ANN.buf[n] = 'loading'; fetch(`audio/${n === 1 ? 'ann-v3-1' : 'ann-v2-' + n}.mp3`).then(r => r.arrayBuffer()).then(b => ac.decodeAudioData(b)).then(d => { ANN.buf[n] = d; }).catch(() => { ANN.buf[n] = null; }); } }
function annPlay(n, fallback) { const ac = getAC(), b = ANN.buf[n]; if (ac && b && b !== 'loading') { try { ac.resume(); const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = 1.1; s.connect(g); g.connect(ac.destination); ANN.playing = true; s.onended = () => { ANN.playing = false; }; s.start(); ANN.src = s; return; } catch {} } annSay(fallback); }
function annStop() { try { if (ANN.src) ANN.src.stop(); } catch {} ANN.playing = false; try { window.speechSynthesis && speechSynthesis.cancel(); } catch {} }
function annUnlock() { annLoad(); try { if (!window.speechSynthesis) return; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'ko-KR'; speechSynthesis.speak(u); } catch {} }
function annSay(text) { try { if (!window.speechSynthesis || !text) return; const v = annVoice(); text.split(/(?<=[.?!])\s+/).forEach(part => { const u = new SpeechSynthesisUtterance(part); u.lang = 'ko-KR'; if (v) u.voice = v; u.rate = 1; u.pitch = 1; u.volume = 1; speechSynthesis.speak(u); }); } catch {} }
function flyHud(on) {
  let h = document.getElementById('flyHud'); if (!on) { if (h) h.remove(); return; }
  if (!h) { h = document.createElement('div'); h.id = 'flyHud'; h.innerHTML = '<p id="flyCap"></p><div class="fbar"><i id="flyBar"></i></div><button type="button" id="flySkip">건너뛰기 ⏭</button>'; document.body.appendChild(h); h.querySelector('#flySkip').onclick = () => { FLY.t = Math.max(FLY.t, 50.4); FLY.said = Math.min(FLY.said, FLY_SAY.length - 2); }; }
}
function boardPlane() { ping('fly');
  fadeTo(async () => {
    airNPC.forEach(o => dropPerson(o.p)); airNPC = []; if (AIR.g) AIR.g.visible = false;
    annLoad(); buildFly(); FLY.g.visible = true; zone = 'fly'; resetMove(); flyPeople(); FLY.t = 0; FLY.said = -1; FLY.on = true; try { window.speechSynthesis && speechSynthesis.cancel(); } catch {}
    me.ride = { type: 'fly' }; me.g.visible = false; camYaw = -2.6; camTilt = 1.2; camSnap = true;
    bgm.hush = true; bgmPause(.6); humStart(); flyHud(true); refreshCard(); flyFrame(0); pushMe(true);
  });
}
function flyCleanup() { FLY.on = false; annStop(); humStop(); flyHud(false); (FLY.people || []).forEach(flyDrop); FLY.people = []; if (FLY.g) FLY.g.visible = false; [FLY.day, FLY.dusk, FLY.sun].forEach(o => o && (o.visible = false)); me.ride = null; me.g.visible = true; bgm.hush = false; hemi.intensity = .62; sun.color.set('#ffe7c4'); camera.far = 400; camera.near = .1; camera.updateProjectionMatrix(); scene.background.set(SKY); scene.fog.color.set(SKY); }
function flyArrive() {
  fadeTo(async () => {
    flyCleanup(); bgmPlay();
    if (typeof goBeachNow === 'function') { goBeachNow(); return; }
    buildAir(); AIR.g.visible = true; zone = 'air'; resetMove(); airNPCs(); if (airFx) airFx.lastZ = null; AIRP.stamps = AIRP.stamps || []; AIRP.stamps.push({ k: '별빛<br>해변', d: new Date().toISOString().slice(0, 10) }); airSave();
    me.g.position.set(AIR.x + AIR_MY_GATE.x, 0, AIR.z - 55); me.g.rotation.y = 0; camYaw = 0; camTilt = 1; refreshCard(); pushMe(true);
    toast('🛬 별빛 해변 도착 도장을 받았어요! 바닷가는 다음 단계에서 열려요. 지금은 공항으로 돌아왔어요', 5200);
  });
}
const lerpC = (a, b, f) => new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, f)));
function flyFrame(dt) {
  if (!FLY.on) return;
  FLY.t += dt; const t = FLY.t, P = flyAt(t), cab = FLY.cabin;
  cab.position.set(P.x, P.y + 1.6, 0); cab.rotation.z = Math.max(-.14, Math.min(.14, Math.atan2(P.vy, Math.max(20, P.v)) * .8)); cab.position.y += Math.sin(t * 7) * .015 * (P.v > 20 ? 1 : 0) + (t > 15 && t < 20 || t > 41 && t < 46 ? Math.sin(t * 23) * .03 : 0);
  // 내 자리 (월드 좌표)
  cab.updateMatrixWorld(true); const seat = new THREE.Vector3(FLY_SEAT.x + .1, FLY_SEAT.h, FLY_SEAT.z + .15); cab.localToWorld(seat); me.g.position.set(seat.x, 0, seat.z);
  FLY.head = seat;
  // 하늘색: 낮 → 구름 위 → 노을 → 도착
  const dusk = t < 22 ? 0 : t < 28 ? (t - 22) / 6 : t < 38 ? 1 : t < 46 ? 1 - (t - 38) / 8 : 0;
  const skyC = lerpC('#9fd3f0', '#f6b38f', dusk), fogC = lerpC('#cfe8f5', '#f9cfa8', dusk);
  scene.background.copy(skyC); scene.fog.color.copy(fogC); scene.fog.near = 260; scene.fog.far = 1500;
  if (camera.far !== 2200) { camera.far = 2200; camera.near = .2; camera.updateProjectionMatrix(); }
  [FLY.day, FLY.dusk].forEach(d => { d.visible = true; d.position.copy(camera.position); }); FLY.day.material.opacity = 1; FLY.dusk.material.opacity = dusk;
  FLY.sun.visible = true; FLY.sun.position.set(camera.position.x + 900, camera.position.y + 60 + (1 - dusk) * 300, camera.position.z + 700);
  hemi.intensity = .62 + dusk * .1; sun.color.copy(lerpC('#ffe7c4', '#ffb27a', dusk));
  if (FLY.other) { const k = (t - 24) / 14; FLY.other.visible = k > 0 && k < 1; FLY.other.position.set(P.x + 700 - k * 1500, 150, 260); }
  if (FLY.birds) { FLY.birds.position.set(160 + t * 9, 26 + Math.sin(t) * 2, 70); FLY.birds.children.forEach((b, i) => { b.children.forEach((w, j) => { w.rotation.z = (j ? 1 : -1) * (.35 + Math.sin(t * 8 + i) * .5); }); }); }
  (FLY.balloons || []).forEach((b, i) => { b.position.y += Math.sin(t * .5 + i) * .02; b.rotation.y += .002; });
  // 승무원: 통로를 오가요
  const cr = FLY.crew; if (cr) { cr.g.position.x += cr.dir * dt * .9; if (cr.g.position.x > 10) { cr.dir = -1; cr.g.rotation.y = -Math.PI / 2; } if (cr.g.position.x < -10) { cr.dir = 1; cr.g.rotation.y = Math.PI / 2; } animPerson(cr, dt, true); const w = new THREE.Vector3(); cr.g.getWorldPosition(w); placeLabel(cr.el, w.x, w.y + 2.05, w.z, 14); }
  (FLY.people || []).forEach(p => { if (p !== cr) animPerson(p, dt, false); });
  // 안내 방송
  const nx = FLY.said + 1; if (nx < FLY_SAY.length && t >= FLY_SAY[nx][0]) { FLY.said = nx; const line = FLY_SAY[nx][1]; const voiceN = FLY_SAY[nx][2], spoken = FLY_SAY[nx][3]; if (voiceN) { ding(); setTimeout(() => { if (FLY.on) annPlay(voiceN, spoken); }, 900); } document.getElementById('flyCap').textContent = line; if (cr && nx === 4) say(cr, '차 한 잔 드릴까요? ☕', 3500); }
  FLY.belt.visible = t < 22 || t > 38; { const b = document.getElementById('flyBar'); if (b) b.style.width = Math.min(100, t / 52 * 100) + '%'; }
  // 엔진 소리 크기
  if (FLY.hum) { const ac = getAC(); FLY.hum.g.gain.setTargetAtTime(.05 + Math.min(1, P.v / 70) * .18, ac.currentTime, .3); FLY.hum.f.frequency.setTargetAtTime(180 + P.v * 3, ac.currentTime, .3); }
  // 좌석 화면: 비행 지도
  if (FLY.scr && Math.floor(t * 4) !== FLY.scrT) { FLY.scrT = Math.floor(t * 4); const x = FLY.scr.cv.getContext('2d'); x.fillStyle = '#1e3a5a'; x.fillRect(0, 0, 320, 200); x.fillStyle = '#2f6a8a'; x.beginPath(); x.ellipse(250, 130, 60, 40, 0, 0, 7); x.fill(); x.fillStyle = '#5fa86a'; x.fillRect(0, 120, 90, 80); x.strokeStyle = '#ffe14d'; x.setLineDash([6, 6]); x.lineWidth = 3; x.beginPath(); x.moveTo(50, 150); x.quadraticCurveTo(150, 30, 260, 130); x.stroke(); x.setLineDash([]); const f = Math.min(1, P.x / 3500), qx = (1 - f) * (1 - f) * 50 + 2 * (1 - f) * f * 150 + f * f * 260, qy = (1 - f) * (1 - f) * 150 + 2 * (1 - f) * f * 30 + f * f * 130; x.font = '28px sans-serif'; x.fillText('✈', qx - 14, qy + 10); x.fillStyle = '#ffffff'; x.font = '18px "Jua", sans-serif'; x.fillText(`고도 ${Math.round(P.y * 80)}m · ${Math.round(P.v * 11)}km/h`, 12, 26); x.fillText(`남은 시간 ${Math.max(0, Math.round(52 - t))}초`, 12, 50); FLY.scr.tx.needsUpdate = true; }
  if (t >= FLY.dur && FLY.on) { const talking = ANN.playing || (window.speechSynthesis && (speechSynthesis.speaking || speechSynthesis.pending)); if (!talking || t > FLY.dur + 12) { FLY.on = false; flyArrive(); } }
}
function flyCamera() {
  if (!FLY.head) return null; const pitch = (1 - camTilt) * .75, yaw = camYaw;
  const dx = -Math.sin(yaw) * Math.cos(pitch), dy = Math.sin(pitch), dz = -Math.cos(yaw) * Math.cos(pitch);
  camPos.copy(FLY.head); camSnap = true; return [FLY.head.x + dx * 20, FLY.head.y + dy * 20, FLY.head.z + dz * 20];
}
/* ---------- ③ 별빛 해변: 노을 지는 섬 (길리섬 느낌) · 말 마차 · 바다 그네 · 거북이 · 선셋 바 · 풍등 ---------- */
const BEACH = { x: -4000, z: 0, built: false, g: null, mood: false };
const beachR = a => 112 + 9 * Math.sin(3 * a) + 5 * Math.cos(5 * a + 1);
let beachBlocks = [], beachSolids = [], beachSeats = [], beachNPC = [], BFX = null;
const BEACH_PIER = { x0: -170, x1: -96, z: 30, w: 1.8 };
const BEACH_SHOPS = [
  { x: 36, z: -12, n: '와룽 식당', c: '#e2826b', line: '나시고렝 한 접시 어때요? 🍛', staff: '사장님' }, { x: 16, z: -12, n: '코코넛 주스', c: '#8cc4af', line: '시원한 코코넛 하나 따 드릴게요 🥥', staff: '주스 언니' },
  { x: -4, z: -12, n: '사롱 가게', c: '#ff8fc8', line: '알록달록 사롱 한 장 둘러 봐요', staff: '직원' }, { x: -24, z: -12, n: '젤라또', c: '#f0c75a', line: '망고 젤라또가 제일 인기예요 🍨', staff: '직원' },
  { x: 36, z: 12, n: '스노클 투어', c: '#5fb8d8', line: '거북이 보러 가요! 🐢', staff: '가이드' }, { x: 16, z: 12, n: '해변 마사지', c: '#b77bff', line: '바닷바람 맞으며 쉬어 가요', staff: '관리사' },
  { x: -4, z: 12, n: '기념품', c: '#e8b04a', line: '별빛 해변 엽서 한 장 보내 봐요 💌', staff: '직원' }, { x: -24, z: 12, n: '서핑 숍', c: '#4a8acf', line: '오늘 파도 좋아요 🏄', staff: '서퍼' }];
function beachIn(lx, lz) { const r = Math.hypot(lx, lz), a = Math.atan2(lz, lx); return r < beachR(a) + 12; }
function beachWalkable(lx, lz) {
  const onPier = lx > BEACH_PIER.x0 - 4 && lx < BEACH_PIER.x1 && Math.abs(lz - BEACH_PIER.z) < BEACH_PIER.w + (lx < BEACH_PIER.x0 + 2 ? 3 : 0);
  if (!onPier && !beachIn(lx, lz)) return false;
  for (const b of beachBlocks) if (lx > b[0] - .3 && lx < b[1] + .3 && lz > b[2] - .3 && lz < b[3] + .3) return false;
  for (const q of beachSolids) if (Math.abs(lx - q[0]) < q[2] + .4 && Math.abs(lz - q[1]) < q[2] + .4 && Math.hypot(lx - q[0], lz - q[1]) < q[2]) return false;
  return true;
}
function islandShape(off, n = 96) { const sh = new THREE.Shape(); for (let k = 0; k <= n; k++) { const a = k / n * Math.PI * 2, r = beachR(a) + off; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (k) sh.lineTo(x, -z); else sh.moveTo(x, -z); } return sh; }
function buildBeach() {
  if (BEACH.built) return; BEACH.built = true;
  const g = new THREE.Group(); g.position.set(BEACH.x, 0, BEACH.z); scene.add(g); BEACH.g = g;
  const B = (x, y, z, w, h, d, c, solid) => { const o = TB(g, x, y, z, w, h, d, c); if (solid) beachBlocks.push([x - w / 2, x + w / 2, z - d / 2, z + d / 2]); return o; };
  const flatShape = (sh, c, y, mat) => { const m = mesh(new THREE.ShapeGeometry(sh), mat || new THREE.MeshStandardMaterial({ color: c, roughness: .95 }), 0, y, 0, g); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; return m; };
  // 바다 · 얕은 바다 · 모래 · 풀밭
  { const m = mesh(new THREE.CircleGeometry(1400, 48), new THREE.MeshStandardMaterial({ color: '#2f7fae', roughness: .25, metalness: .1 }), 0, -.35, 0, g); m.rotation.x = -Math.PI / 2; }
  flatShape(islandShape(30), '#3fb3c4', -.2, new THREE.MeshStandardMaterial({ color: '#3fb3c4', roughness: .2 }));
  flatShape(islandShape(14), '#6fdcd2', -.1, new THREE.MeshStandardMaterial({ color: '#7fe2d6', roughness: .2, transparent: true, opacity: .95 }));
  flatShape(islandShape(0), '#f6e7c4', .02); flatShape(islandShape(-20), '#8fbf6a', .05);
  // 파도 거품 (출렁)
  BFX = { t: 0, foam: [], turtles: [], carts: [], lanterns: [], swings: [], shells: [], cartRide: null };
  [1.5, 5].forEach((o, k) => { const pts = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2, r = beachR(a) + o; pts.push(new THREE.Vector3(Math.cos(a) * r, .04 + k * .01, Math.sin(a) * r)); } const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8 })); g.add(l); BFX.foam.push(l); });
  // 하늘 돔 (노을) · 해 · 물 위 햇빛 길
  { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#2c2f6e'); gr.addColorStop(.32, '#6a4f9a'); gr.addColorStop(.47, '#e5779a'); gr.addColorStop(.5, '#ffa36a'); gr.addColorStop(.56, '#ffcf8a'); gr.addColorStop(1, '#f3b48a'); x.fillStyle = gr; x.fillRect(0, 0, 4, 256);
    BEACH.dome = mesh(new THREE.SphereGeometry(1300, 32, 16), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), side: THREE.BackSide, fog: false, depthWrite: false }), 0, 0, 0, scene); BEACH.dome.renderOrder = -3; BEACH.dome.visible = false;
    const sun = new THREE.Group(); { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, '#fffbe8'); gr.addColorStop(.72, '#ffe6a8'); gr.addColorStop(.8, 'rgba(255,200,130,.6)'); gr.addColorStop(1, 'rgba(255,170,110,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128); const d = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, transparent: true, depthWrite: false, toneMapped: false })); d.scale.set(150, 150, 1); sun.add(d); } const gl = glowSprite('rgba(255,190,120,1)', 520); gl.material.fog = false; sun.add(gl); const gl2 = glowSprite('rgba(255,120,120,.9)', 900); gl2.material.fog = false; sun.add(gl2); sun.position.set(-1150, 62, 30); g.add(sun); BEACH.sun = sun;
    const sc = document.createElement('canvas'); sc.width = 64; sc.height = 512; const sx = sc.getContext('2d'); for (let k = 0; k < 900; k++) { const y = Math.random() * 512, w = 3 + Math.random() * 26 * (1 - y / 600), xx = 32 + (Math.random() - .5) * (6 + y * .1); sx.fillStyle = `rgba(255,${190 + Math.random() * 60 | 0},140,${.25 + Math.random() * .6})`; sx.fillRect(xx - w / 2, y, w, 1.6); }
    const path = mesh(new THREE.PlaneGeometry(90, 1050), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), -640, -.15, 30, g); path.rotation.set(-Math.PI / 2, 0, Math.PI / 2); BEACH.glitter = path;
    // 하늘의 첫 별들
    const sp = new Float32Array(240 * 3); for (let k = 0; k < 240; k++) { const a = Math.random() * 6.28, e = .5 + Math.random() * 1; sp[k * 3] = Math.cos(a) * Math.cos(e) * 1200; sp[k * 3 + 1] = Math.sin(e) * 1200; sp[k * 3 + 2] = Math.sin(a) * Math.cos(e) * 1200; } const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3)); BEACH.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#fff6dc', size: 2.2, fog: false, transparent: true, opacity: .8 })); scene.add(BEACH.stars); BEACH.stars.visible = false; }
  // 야자수 (살짝 기울어진)
  const palm = (x, z, h = 9, lean = .25) => { const p = new THREE.Group(), dir = Math.random() * 6.28; let px = 0, py = 0; for (let k = 0; k < 5; k++) { const seg = mesh(new THREE.CylinderGeometry(.26 - k * .03, .32 - k * .03, h / 5 + .1, 7), M(k % 2 ? '#a07850' : '#8f6a46'), 0, 0, 0, p); const ang = lean * (k / 5); seg.position.set(Math.cos(dir) * px, py + h / 10, Math.sin(dir) * px); seg.rotation.set(Math.sin(dir) * ang, 0, -Math.cos(dir) * ang); px += Math.sin(ang) * h / 5; py += Math.cos(ang) * h / 5; }
    const top = new THREE.Group(); top.position.set(Math.cos(dir) * px, py, Math.sin(dir) * px); p.add(top); for (let k = 0; k < 7; k++) { const lf = mesh(new THREE.BoxGeometry(.9, .06, 4.2), M(k % 2 ? '#3f8a4e' : '#4f9a5a'), 0, 0, 2, null); const arm = new THREE.Group(); arm.add(lf); arm.rotation.set(.45, k / 7 * 6.28, 0); top.add(arm); } [0, 1, 2].forEach(k => mesh(new THREE.SphereGeometry(.28, 7, 5), M('#6a4a2a'), Math.cos(k * 2) * .35, -.3, Math.sin(k * 2) * .35, top));
    p.position.set(x, 0, z); g.add(p); beachSolids.push([x, z, .5]); return p; };
  for (let k = 0; k < 70; k++) { const a = k / 70 * Math.PI * 2 + Math.random() * .05, r = beachR(a) - 6 - Math.random() * 14; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(z - BEACH_PIER.z) < 8 && x < -80) continue; if (Math.abs(z) < 9 && (x > 50 || x < -70)) continue; palm(x, z, 8 + Math.random() * 4, .2 + Math.random() * .35); }
  for (let k = 0; k < 26; k++) { const a = Math.random() * 6.28, r = 40 + Math.random() * 50; const x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(z) < 20 && x > -60 && x < 60) continue; if (Math.abs(Math.hypot(x, z) - (beachR(a) - 26)) < 4) continue; palm(x, z, 9 + Math.random() * 4, .1); }
  // 링 모래길 (마차 길) · 큰길
  { const pts = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2, r = beachR(a) - 26; pts.push([Math.cos(a) * r, Math.sin(a) * r]); } for (let i = 0; i < 120; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], l = Math.hypot(x1 - x0, z1 - z0); const r = mesh(new THREE.PlaneGeometry(4.4, l + .6), M('#e9d7ae'), (x0 + x1) / 2, .07, (z0 + z1) / 2, g); r.rotation.set(-Math.PI / 2, 0, -Math.atan2(x1 - x0, z1 - z0)); } }
  { const r = mesh(new THREE.PlaneGeometry(160, 8), M('#e9d7ae'), -10, .08, 0, g); r.rotation.x = -Math.PI / 2; }
  // 발리 대문 (짠디 븐타르) · 환영 간판
  [-1, 1].forEach(sd => { const t = new THREE.Group(); for (let k = 0; k < 6; k++) { const w = 3.4 - k * .45, hh = 1.5; TB(t, 0, .75 + k * hh, 0, w, hh, w * .8, k % 2 ? '#a8553a' : '#6b5f55'); TB(t, 0, 1.45 + k * hh, 0, w + .25, .16, w * .8 + .25, '#c9b48a'); } TB(t, 0, 9.6, 0, .5, 1.2, .5, '#6b5f55'); t.position.set(58, 0, sd * 4.6); g.add(t); beachBlocks.push([56.3, 59.7, sd * 4.6 - 1.4, sd * 4.6 + 1.4]); });
  { const s = signMesh(['🌺 별빛 해변', 'SELAMAT DATANG · 어서 와요'], 4.6, 1.2, '#8a5e40', '#ffe9a8'); s.position.set(56, 3.6, -8.6); s.rotation.y = Math.PI / 2; g.add(s); TB(g, 56.2, 1.6, -8.6, .2, 3.2, .2, '#6a4a2a'); }
  // 도착 정자 (별빛 해변 공항) · 물 위 경비행기
  const thatch = (w, h, c = '#b8874f') => { const m = mesh(new THREE.ConeGeometry(w, h, 4), M(c)); m.rotation.y = Math.PI / 4; return m; };
  { const p = new THREE.Group(); [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([x, z]) => TC2(p, x, 2, z, .25, .25, 4, '#8a5e40', 8)); const r = thatch(7.6, 4.4); r.position.y = 6.1; p.add(r); TB(p, 0, .15, 0, 10, .3, 10, '#c9a878'); const s = signMesh(['✈ 별빛 해변 공항', '돌아가는 비행기 타는 곳'], 4, 1, '#2f4a8a', '#ffffff'); s.position.set(-5.2, 3.6, 0); s.rotation.y = -Math.PI / 2; p.add(s); p.position.set(101, 0, 0); g.add(p); [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([x, z]) => beachSolids.push([101 + x, z, .5])); }
  { const sp = new THREE.Group(); TC2(sp, 0, 1.8, 0, .9, .9, 9, '#f6f6f8', 12).rotation.z = Math.PI / 2; TB(sp, .5, 2.3, 0, 1.2, .2, 11, '#f6f6f8'); TB(sp, -4.2, 3.2, 0, .9, 1.8, .2, '#ff8fc8'); [-2, 2].forEach(z => TB(sp, 0, .2, z * 1.5, 7, .5, .6, '#e8eaee')); sp.position.set(152, 0, 14); sp.rotation.y = .4; g.add(sp); BFX.plane = sp; }
  // 큰길 가게 (와룽 · 열린 오두막)
  BEACH_SHOPS.forEach(sh => { const h = new THREE.Group(), front = sh.z < 0 ? 1 : -1; [[-3.6, -2.6], [3.6, -2.6], [-3.6, 2.6], [3.6, 2.6]].forEach(([x, z]) => TC2(h, x, 1.6, z, .18, .18, 3.2, '#8a5e40', 6)); const r = thatch(6.4, 3); r.position.y = 4.6; h.add(r); TB(h, 0, .1, 0, 8, .2, 6, '#c9a878'); TB(h, 0, .6, front * 1.2, 5.4, 1.2, .9, sh.c); TB(h, 0, 1.25, front * 1.2, 5.6, .1, 1, '#f4f1ea'); TB(h, 0, 1.4, -front * 2.6, 7, 2.6, .15, '#d8c8a8');
    for (let k = 0; k < 4; k++) TS(h, -1.8 + k * 1.2, 1.45, front * 1.2, .2, ['#ffe14d', '#ff8fc8', '#8cc4af', '#f0c75a'][k]);
    const s = signMesh([sh.n], 3.6, .7, sh.c, '#ffffff'); s.position.set(0, 3.5, front * 3.05); if (front < 0) s.rotation.y = Math.PI; h.add(s); h.position.set(sh.x, 0, sh.z); g.add(h); beachBlocks.push([sh.x - 4, sh.x + 4, sh.z - 3, sh.z + 3]); sh.staffAt = { x: sh.x, z: sh.z - front * .3 }; sh.front = front; });
  // 줄전구 (큰길 위)
  for (let x = 50; x > -70; x -= 12) { [-6.5, 6.5].forEach(z => { TC2(g, x, 3.8, z, .1, .1, 7.6, '#6a4a2a', 6); beachSolids.push([x, z, .3]); }); for (let k = 0; k <= 8; k++) { const f = k / 8, z = -6.5 + f * 13, y = 7.5 - Math.sin(f * Math.PI) * 1; mesh(new THREE.SphereGeometry(.12, 6, 4), neonMat(['#ffe9a8', '#ffcf8a', '#fff3c8'][k % 3]), x, y, z, g); } }
  // 룸붕 방갈로
  [[-40, 34], [-20, 40], [0, 34], [20, 40], [-40, -34], [-20, -40], [0, -34], [20, -40]].forEach(([x, z], k) => { const b = new THREE.Group(); [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([a, c]) => TC2(b, a, 1, c, .15, .15, 2, '#6a4a2a', 6)); TB(b, 0, 2.1, 0, 4, .2, 4, '#8a5e40'); TB(b, 0, 3, 0, 3.2, 1.6, 3.2, '#c9a878'); const r = mesh(new THREE.ConeGeometry(3.4, 5, 4), M('#a8783f'), 0, 6, 0, b); r.rotation.y = Math.PI / 4; r.scale.x = .8; TB(b, 0, 2.9, z > 0 ? -1.62 : 1.62, .9, 1.3, .05, '#5a3e2e'); b.position.set(x, 0, z); g.add(b); beachBlocks.push([x - 2.2, x + 2.2, z - 2.2, z + 2.2]); });
  // 사원 (작은 발리 사원) · 프랑지파니
  { const t = new THREE.Group(); TB(t, 0, .4, 0, 8, .8, 8, '#6b5f55'); for (let k = 0; k < 4; k++) { const w = 3.4 - k * .6; TB(t, 0, 1.4 + k * 1.1, 0, w, 1, w, k % 2 ? '#a8553a' : '#6b5f55'); } const r = mesh(new THREE.ConeGeometry(2, 3, 4), M('#2b2a33'), 0, 7, 0, t); r.rotation.y = Math.PI / 4; [[-3, 3], [3, 3]].forEach(([x, z]) => { TB(t, x, 1, z, 1, 1.2, 1, '#6b5f55'); mesh(new THREE.SphereGeometry(.3, 8, 6), M('#ffe14d'), x, 1.8, z, t); }); for (let k = 0; k < 6; k++) TS(t, -2 + k * .8, .9, 3.6, .14, ['#ff8fc8', '#ffe14d', '#ffffff'][k % 3]); t.position.set(5, 0, -62); g.add(t); beachBlocks.push([1, 9, -66, -58]); const s = signMesh(['🛕 작은 사원', '조용히 소원을 빌어요'], 3, .8, '#6b5f55', '#ffe9a8'); s.position.set(5, 2.4, -57.6); g.add(s); }
  for (let k = 0; k < 14; k++) { const a = Math.random() * 6.28, r = 30 + Math.random() * 40, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(z) < 18 && Math.abs(x) < 60) continue; const t = new THREE.Group(); TC2(t, 0, 1, 0, .15, .2, 2, '#8a6a4a', 6); for (let i = 0; i < 6; i++) { mesh(new THREE.SphereGeometry(.7, 7, 5), M('#5f9a5a'), Math.cos(i) * .8, 2.3 + (i % 2) * .4, Math.sin(i) * .8, t); TS(t, Math.cos(i) * 1.1, 2.6 + (i % 2) * .4, Math.sin(i) * 1.1, .16, i % 2 ? '#ffffff' : '#ffe9a8'); } t.position.set(x, 0, z); g.add(t); beachSolids.push([x, z, .5]); }
  // 서쪽 선셋 비치: 바 · 빈백 · 횃불 · 글자 간판 · 바다 그네 · 나무 부두
  { const bar = new THREE.Group(); TB(bar, 0, .1, 0, 12, .2, 7, '#a07850'); [[-5.6, -3.2], [5.6, -3.2], [-5.6, 3.2], [5.6, 3.2]].forEach(([x, z]) => TC2(bar, x, 1.8, z, .2, .2, 3.6, '#6a4a2a', 6)); const r = mesh(new THREE.BoxGeometry(13.5, .4, 8.5), M('#b8874f'), 0, 3.9, 0, bar); TB(bar, 1.8, .7, 0, 1.2, 1.4, 5, '#6a4a2a'); TB(bar, 1.8, 1.45, 0, 1.6, .12, 5.4, '#e8d2a8'); for (let k = 0; k < 8; k++) TC2(bar, 3.4, 1.6 + (k % 2) * .5, -2.4 + k * .65, .08, .1, .35, ['#ff8fc8', '#ffe14d', '#7fe8ff', '#ffa04d'][k % 4], 6);
    for (let k = 0; k <= 12; k++) mesh(new THREE.SphereGeometry(.12, 6, 4), neonMat(['#ffe9a8', '#ff8fc8', '#7fe8ff'][k % 3]), -6 + k, 3.5, -3.6, bar);
    const s = signMesh(['🍹 선셋 비치바', '무알콜 칵테일 · 코코넛'], 4.4, 1.1, '#ff8a5a', '#ffffff'); s.position.set(-6.9, 3, 0); s.rotation.y = -Math.PI / 2; bar.add(s); bar.position.set(-80, 0, -16); g.add(bar); beachBlocks.push([-79, -76.2, -18.6, -13.4]); BEACH.bar = { x: -80.6, z: -16 }; }
  for (let k = 0; k < 14; k++) { const x = -92 - (k % 3) * 5 - Math.random(), z = -30 + Math.floor(k / 3) * 12 + Math.random() * 3; if (Math.abs(z - BEACH_PIER.z) < 4) continue; const bb = mesh(new THREE.SphereGeometry(.85, 10, 8), M(['#ff8fc8', '#ffe14d', '#7fe8ff', '#ff8a5a', '#b77bff'][k % 5]), x, .45, z, g); bb.scale.set(1, .55, 1.15); beachSeats.push({ x: BEACH.x + x + .5, z: BEACH.z + z, ry: -Math.PI / 2, h: .5 }); }
  BFX.torches = []; [[-86, -32], [-86, -6], [-86, 12], [-104, 22], [-104, -8], [-70, 6]].forEach(([x, z]) => { TC2(g, x, 1.2, z, .08, .1, 2.4, '#6a4a2a', 6); const f = mesh(new THREE.ConeGeometry(.22, .6, 8), neonMat('#ffb347'), x, 2.6, z, g); BFX.torches.push(f); beachSolids.push([x, z, .3]); });
  { const txt = new THREE.Group(); const s = signMesh(['별빛 해변 ♥'], 7, 1.6, '#ffffff', '#ff6f91'); s.position.set(0, 1.6, 0); txt.add(s); TB(txt, -3.3, .7, 0, .2, 1.4, .2, '#8a5e40'); TB(txt, 3.3, .7, 0, .2, 1.4, .2, '#8a5e40'); txt.position.set(-102, 0, -22); txt.rotation.y = Math.PI / 2; g.add(txt); beachBlocks.push([-102.4, -101.6, -25.6, -18.4]); }
  { const r0 = beachR(Math.PI); [-14, -2, 10].forEach((z, k) => { const x = -(r0 + 6); const sw = new THREE.Group(); [-1.5, 1.5].forEach(o => TC2(sw, o, 2.4, 0, .16, .2, 4.8, '#6a4a2a', 6)); TB(sw, 0, 4.8, 0, 3.6, .25, .3, '#6a4a2a'); const seat = new THREE.Group(); [-.55, .55].forEach(o => TC2(seat, o, -1.6, 0, .02, .02, 3.2, '#e8d2a8', 4)); TB(seat, 0, -3.25, 0, 1.4, .1, .5, '#8a5e40'); seat.position.y = 4.7; sw.add(seat); sw.position.set(x, 0, z); sw.rotation.y = Math.PI / 2; g.add(sw); beachSolids.push([x, z - 1.5, .3], [x, z + 1.5, .3]); BFX.swings.push(seat); beachSeats.push({ x: BEACH.x + x, z: BEACH.z + z, ry: -Math.PI / 2, h: 1.5, swing: seat }); }); const s = signMesh(['🌊 바다 그네'], 2.4, .55, '#ffffff', '#2f7fae'); s.position.set(-(r0 - 2), 1.8, -18); s.rotation.y = -Math.PI / 2; g.add(s); TB(g, -(r0 - 2), .9, -18, .15, 1.8, .15, '#6a4a2a'); }
  { const P = BEACH_PIER, len = P.x1 - P.x0; TB(g, (P.x0 + P.x1) / 2, .45, P.z, len, .2, P.w * 2, '#a07850'); for (let x = P.x0; x <= P.x1; x += 4) [-1, 1].forEach(sd => TC2(g, x, 0, P.z + sd * P.w, .14, .14, 1.4, '#6a4a2a', 6)); for (let x = P.x0; x < P.x1; x += 2) TB(g, x, .56, P.z, .08, .02, P.w * 2, '#8a6440');
    const gz = new THREE.Group(); TB(gz, 0, .45, 0, 7, .2, 7, '#a07850'); [[-3, -3], [3, -3], [-3, 3], [3, 3]].forEach(([x, z]) => TC2(gz, x, 2, z, .14, .14, 3.4, '#6a4a2a', 6)); const r = thatch(5.4, 2.6); r.position.y = 4.9; gz.add(r); const s = signMesh(['🏮 소원 풍등 날리는 곳'], 3.2, .6, '#c94a4a', '#ffe9a8'); s.position.set(3.55, 3.2, 0); s.rotation.y = Math.PI / 2; gz.add(s); gz.position.set(P.x0 - 1, 0, P.z); g.add(gz); BEACH.pierEnd = { x: P.x0 + 1, z: P.z }; }
  // 북쪽 해변: 선베드 · 파라솔 · 서핑보드 · 스노클 보트
  for (let k = 0; k < 10; k++) { const a = 1.15 + k * .08, r = beachR(a) - 6; const x = Math.cos(a) * r, z = Math.sin(a) * r, ry = Math.atan2(-x, -z) + Math.PI; const l = new THREE.Group(); TB(l, 0, .35, 0, .9, .12, 2.2, '#ffffff'); const back = TB(l, 0, .7, -.9, .9, .1, .9, '#ffffff'); back.rotation.x = .9; [[-0.38, -.9], [.38, -.9], [-.38, .9], [.38, .9]].forEach(([a2, c]) => TB(l, a2, .15, c, .08, .3, .08, '#c9b48a')); if (k % 2) { TC2(l, 1, 1.5, 0, .05, .05, 3, '#ffffff', 6); mesh(new THREE.ConeGeometry(1.8, .7, 10), M(['#ff8a5a', '#7fe8ff', '#ffe14d'][k % 3]), 1, 3, 0, l); } l.position.set(x, 0, z); l.rotation.y = ry; g.add(l); beachSeats.push({ x: BEACH.x + x, z: BEACH.z + z, ry, h: .5 }); }
  for (let k = 0; k < 5; k++) { const a = 1.9 + k * .06, r = beachR(a) - 9; const sb = mesh(new THREE.BoxGeometry(.7, 2.6, .12), M(['#ff8fc8', '#7fe8ff', '#ffe14d', '#ff8a5a', '#8cc4af'][k]), Math.cos(a) * r, 1.2, Math.sin(a) * r, g); sb.rotation.set(.1, a, .1); }
  for (let k = 0; k < 4; k++) { const a = .9 + k * .35, r = beachR(a) + 26; const bt = new THREE.Group(); TB(bt, 0, .3, 0, 2, .8, 7, ['#ffffff', '#ff8fc8', '#ffe14d', '#7fe8ff'][k]); TB(bt, 0, .75, 0, 1.8, .1, 6.6, '#a07850'); [-1, 1].forEach(sd => TC2(bt, sd * 2.6, .1, 0, .06, .06, 5.4, '#6a4a2a', 6).rotation.x = Math.PI / 2); TC2(bt, 0, 1.6, -1.5, .06, .06, 1.8, '#ffffff', 6); TB(bt, 0, 2.4, -1.5, 2.2, .1, 3, '#f4f1ea'); bt.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); bt.rotation.y = -a; g.add(bt); (BFX.boats = BFX.boats || []).push(bt); }
  // 해먹 (남쪽 야자수 사이)
  [[-.5, 1], [-1, .8], [-2.2, 1]].forEach(([a0], k) => { const a = -1.3 - k * .25, r = beachR(a) - 12, x = Math.cos(a) * r, z = Math.sin(a) * r; const hm = new THREE.Group(); [-2, 2].forEach(o => TC2(hm, o, 1.4, 0, .12, .15, 2.8, '#6a4a2a', 6)); const net = mesh(new THREE.CylinderGeometry(.6, .6, 4, 10, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: ['#ff8a5a', '#7fe8ff', '#ffe14d'][k], side: THREE.DoubleSide }), 0, 1.4, 0, hm); net.rotation.set(0, 0, Math.PI / 2); net.rotation.x = Math.PI; hm.position.set(x, 0, z); hm.rotation.y = -a; g.add(hm); beachSolids.push([x, z, 1.2]); beachSeats.push({ x: BEACH.x + x, z: BEACH.z + z, ry: -a + Math.PI / 2, h: 1.05 }); });
  // 마차 타는 곳 (말 · 건초)
  { const st = new THREE.Group(); TB(st, 0, 1.6, 0, .2, 3.2, .2, '#6a4a2a'); const s = signMesh(['🐴 마차 타는 곳', '섬 한 바퀴 · 치도모'], 3, 1, '#8a5e40', '#ffe9a8'); s.position.set(0, 3.4, .12); st.add(s); [[-1.5, .8], [1.4, 1]].forEach(([x, z]) => { const hb = TB(st, x, .45, z, 1.2, .9, .8, '#e8c86a'); }); st.position.set(82, 0, 13); g.add(st); BEACH.cartStop = { x: 84, z: 9.5 }; }
  // 마차 3대 (링 길을 빙빙)
  const horse = () => { const h = new THREE.Group(); TB(h, 0, 1.25, 0, .7, .75, 1.9, '#8a5e40'); const neck = TB(h, 0, 1.75, .9, .4, .9, .45, '#8a5e40'); neck.rotation.x = -.5; TB(h, 0, 2.15, 1.3, .38, .45, .8, '#8a5e40'); TB(h, 0, 2.05, .75, .12, .7, .5, '#3a2a20'); [[-.22, .7], [.22, .7], [-.22, -.7], [.22, -.7]].forEach(([x, z]) => TB(h, x, .45, z, .16, .9, .16, '#6a4a2a')); TB(h, 0, 1.25, -1.05, .08, .7, .12, '#3a2a20'); TS(h, 0, 2.5, 1.45, .14, '#ff8fc8'); h.userData.legs = h.children.slice(4, 8); return h; };
  for (let k = 0; k < 3; k++) { const c = new THREE.Group(); const hr = horse(); hr.position.z = 2.6; c.add(hr); TB(c, 0, 1, -.6, 1.9, .2, 2.6, '#8a5e40'); TB(c, 0, 1.35, -1.85, 1.9, .6, .12, '#c94a4a'); TB(c, 0, 1.25, -.6, 1.7, .3, 1.2, '#e8d2a8'); [-1, 1].forEach(sd => { const w = mesh(new THREE.CylinderGeometry(.75, .75, .12, 14), M('#6a4a2a'), sd * 1.05, .75, -.6, c); w.rotation.z = Math.PI / 2; }); const top = new THREE.Group(); c.add(top); [-1, 1].forEach(sd => TC2(top, sd * .9, 2.2, -.6, .05, .05, 2.4, '#8a5e40', 6)); TB(top, 0, 3.4, -.6, 2.2, .12, 2.8, ['#ffe14d', '#7fe8ff', '#ff8fc8'][k]); for (let i = 0; i < 6; i++) TS(top, -1 + i * .4, 3.3, .8, .08, ['#ff8fc8', '#ffe14d', '#7fe8ff'][i % 3]); g.add(shadows(c)); BFX.carts.push({ g: c, top, horse: hr, a: k / 3 * Math.PI * 2, sp: .055 }); }
  // 거북이 (얕은 바다에서 헤엄)
  for (let k = 0; k < 7; k++) { const t = new THREE.Group(); const sh = mesh(new THREE.SphereGeometry(.8, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M('#5f8a4a'), 0, 0, 0, t); sh.scale.set(1, .5, 1.25); TS(t, 0, 0, 1.1, .3, '#8aa86a'); [[-.7, .5], [.7, .5], [-.6, -.6], [.6, -.6]].forEach(([x, z]) => { const f = TB(t, x, 0, z, .5, .08, .25, '#8aa86a'); f.rotation.y = x * .6; }); const a = Math.random() * 6.28; g.add(t); BFX.turtles.push({ g: t, a, sp: (Math.random() < .5 ? 1 : -1) * (.0045 + Math.random() * .003), off: 4 + Math.random() * 8 }); }
  // 조개 (모래사장 곳곳)
  for (let k = 0; k < 24; k++) { const a = Math.random() * 6.28, r = beachR(a) - 2 - Math.random() * 6; const sh = mesh(new THREE.SphereGeometry(.22, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), M(['#ffe0e8', '#fff3d6', '#ffd2b8', '#f6e7ff'][k % 4]), Math.cos(a) * r, .06, Math.sin(a) * r, g); sh.scale.set(1, .5, 1); BFX.shells.push({ m: sh, x: Math.cos(a) * r, z: Math.sin(a) * r, t: 0 }); }
  // 반딧불이 같은 반짝이
  { const n = 160, pos = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const a = Math.random() * 6.28, r = Math.random() * 100; pos[k * 3] = Math.cos(a) * r; pos[k * 3 + 1] = 1 + Math.random() * 6; pos[k * 3 + 2] = Math.sin(a) * r; } const ge = new THREE.BufferGeometry(); ge.setAttribute('position', new THREE.BufferAttribute(pos, 3)); BFX.flies = new THREE.Points(ge, new THREE.PointsMaterial({ color: '#fff1a8', size: .28, transparent: true, opacity: .85 })); g.add(BFX.flies); }
  { const cv = document.createElement('canvas'); cv.width = 512; cv.height = 384; const tx = new THREE.CanvasTexture(cv); const bd = new THREE.Group(); TB(bd, -1.7, 1.3, 0, .18, 2.6, .18, '#6a4a2a'); TB(bd, 1.7, 1.3, 0, .18, 2.6, .18, '#6a4a2a'); mesh(new THREE.PlaneGeometry(3.6, 2.7), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), 0, 2.1, .1, bd); TB(bd, 0, 3.55, 0, 4, .25, .5, '#a8553a'); bd.position.set(13, 0, -58.5); g.add(bd); beachSolids.push([11.3, -58.5, .4], [14.7, -58.5, .4]); BEACH.tboard = { cv, tx }; setTimeout(templeBoard, 400); }
  { const a = 1.55, r = beachR(a) + 2, x = Math.cos(a) * r, z = Math.sin(a) * r; mesh(new THREE.SphereGeometry(.7, 12, 8), M('#ffe14d'), x, .2, z, g); TC2(g, x, 1.3, z, .06, .06, 2.4, '#ff5f5f', 6); const s = signMesh(['🤿 스노클링 포인트', '바닷속 산호초로 가요'], 2.8, .9, '#2f7fae', '#ffffff'); s.position.set(x, 2.8, z - .1); s.rotation.y = Math.PI; g.add(s); const s2 = s.clone(); s2.rotation.y = 0; s2.position.z = z + .1; g.add(s2); }
  g.traverse(o => { if (o.isMesh && o.castShadow === false && o.position.y > 0) o.castShadow = true; });
}
function beachNPCs() {
  beachNPC.forEach(o => dropPerson(o.p)); beachNPC = [];
  const add = (name, look, x, z, ry, kind, extra) => { const p = makePerson({ name, look, cls: 'fam' }); p.g.position.set(BEACH.x + x, 0, BEACH.z + z); p.g.rotation.y = ry || 0; const o = { p, kind, ...extra }; beachNPC.push(o); return o; };
  BEACH_SHOPS.forEach((sh, k) => add(sh.staff, ['1140', '3220', '2310', '0430', '1300', '3410', '2220', '0130'][k], sh.staffAt.x, sh.staffAt.z, sh.front > 0 ? 0 : Math.PI, 'shop', { sh }));
  add('바텐더', '3410', -76.8, -16, -Math.PI / 2, 'shop', { bar: true });
  add('마부', '0430', 80.5, 10.5, Math.PI / 2, 'shop', { cart: true });
  const looks = ['2220', '1300', '0130', '3020', '1140', '2310', '3220'];
  [[[-60, 0], [40, 0]], [[-95, -28], [-95, 26]], [[30, 3], [-50, 3]], [[-100, 12], [-88, 12], [-88, -12], [-100, -12]]].forEach((r, k) => add(`${taeName()} ${k % 2 ? '아빠' : '엄마'}`, looks[k], r[0][0], r[0][1], 0, 'walk', { route: r, i: 1, speed: 1.6 + Math.random() * .6 }));
  [[-94, -24, 'dance'], [-96, 4, 'heart'], [-92, 16, 'wave']].forEach(([x, z, e], k) => { const o = add(`${taeName()} ${k === 1 ? '아빠' : '엄마'}`, looks[k + 3], x, z, -Math.PI / 2, 'idle', { emo: e }); o.kind = 'shop'; });
}
// 파도 소리
const WAVE = { src: null, g: null };
function waveStart() { const ac = getAC(); if (!ac || WAVE.g) return; const b = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { l = (l + .05 * (Math.random() * 2 - 1)) / 1.05; d[i] = l * 2.6; } const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain(); s.buffer = b; s.loop = true; f.type = 'lowpass'; f.frequency.value = 900; g.gain.value = .12; lfo.frequency.value = .11; lg.gain.value = .1; lfo.connect(lg); lg.connect(g.gain); s.connect(f); f.connect(g); g.connect(ac.destination); s.start(); lfo.start(); WAVE.src = [s, lfo]; WAVE.g = g; }
function waveStop() { if (!WAVE.g) return; const ac = getAC(), g = WAVE.g, src = WAVE.src; WAVE.g = null; try { g.gain.cancelScheduledValues(ac.currentTime); g.gain.setValueAtTime(g.gain.value, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + .8); } catch {} setTimeout(() => src.forEach(x => { try { x.stop(); } catch {} }), 900); }
function beachMood(on) {
  if (BEACH.mood === on) return; BEACH.mood = on;
  [BEACH.dome, BEACH.stars].forEach(o => o && (o.visible = on));
  if (on) { scene.background.set('#f3b48a'); scene.fog.color.set('#f2a98a'); hemi.color.set('#ffd9b8'); hemi.groundColor.set('#a07a6a'); hemi.intensity = .72; sun.color.set('#ffb27a'); sun.intensity = .85; camera.far = 1500; camera.updateProjectionMatrix(); waveStart(); }
  else { scene.background.set(SKY); scene.fog.color.set(SKY); hemi.color.set('#f3ead8'); hemi.groundColor.set('#58744c'); hemi.intensity = .62; sun.color.set('#ffe7c4'); sun.intensity = .78; camera.far = 400; camera.updateProjectionMatrix(); waveStop(); }
}
function beachFrame(dt) {
  if (!BFX) return; const F = BFX; F.t += dt; const t = F.t;
  if (BEACH.dome) { BEACH.dome.position.copy(camera.position); BEACH.stars.position.copy(camera.position); }
  F.foam.forEach((l, k) => { const s = 1 + Math.sin(t * .9 + k * 1.6) * .012; l.scale.set(s, 1, s); l.material.opacity = .45 + Math.sin(t * .9 + k * 1.6) * .35; });
  if (BEACH.glitter) BEACH.glitter.material.opacity = .75 + Math.sin(t * 3) * .2;
  F.torches.forEach((f, k) => { f.scale.set(1 + Math.sin(t * 13 + k) * .15, 1 + Math.sin(t * 17 + k * 2) * .25, 1); });
  F.turtles.forEach(tt => { tt.a += tt.sp * dt; const r = beachR(tt.a) + tt.off; tt.g.position.set(Math.cos(tt.a) * r, -.05 + Math.sin(t * 2 + tt.off) * .04, Math.sin(tt.a) * r); tt.g.rotation.y = -tt.a + (tt.sp > 0 ? 0 : Math.PI); });
  (F.boats || []).forEach((b, k) => { b.position.y = Math.sin(t * 1.2 + k) * .12; b.rotation.z = Math.sin(t + k) * .04; });
  if (F.plane) F.plane.position.y = Math.sin(t * 1.1) * .1;
  F.swings.forEach((s, k) => { const mine = me && me.seat && me.seat.swing === s; s.rotation.x = Math.sin(t * (mine ? 1.9 : 1.2) + k) * (mine ? .45 : .12); });
  if (me && me.seat && me.seat.swing) { const s = me.seat.swing, a = s.rotation.x; me.g.position.set(me.seat.x + Math.sin(a) * 3 * 0, 0, me.seat.z); me.g.position.x = me.seat.x - Math.sin(a) * 3.2; me.sitH = 1.5 - (1 - Math.cos(a)) * 3.2 + 0; }
  if (F.flies) F.flies.rotation.y += dt * .02;
  F.shells.forEach(sh => { if (sh.t > 0) { sh.t -= dt; if (sh.t <= 0) sh.m.visible = true; } });
  // 마차
  F.carts.forEach((c, k) => { const ride = me && me.ride && me.ride.type === 'cart' && me.ride.c === c; c.top.visible = !ride; c.g.children[1].visible = !ride || true; if (ride || !c.wait || c.wait <= 0) c.a += c.sp * dt; else c.wait -= dt; const r = beachR(c.a) - 26, x = Math.cos(c.a) * r, z = Math.sin(c.a) * r, a2 = c.a + .01, r2 = beachR(a2) - 26; c.g.position.set(x, 0, z); c.g.rotation.y = Math.atan2(Math.cos(a2) * r2 - x, Math.sin(a2) * r2 - z); c.horse.userData.legs.forEach((l, i) => l.rotation.x = Math.sin(t * 9 + i * 1.6) * .5);
    if (ride) { const q = new THREE.Vector3(0, 0, -.9); c.g.localToWorld(q); me.g.position.set(q.x, 0, q.z); me.g.rotation.y = c.g.rotation.y; me.sitH = 1.35; if (c.a - me.ride.a0 > Math.PI * 2) { const p0 = BEACH.cartStop; me.ride = null; me.sitH = 0; me.g.visible = true; me.g.position.y = 0; me.g.position.set(BEACH.x + p0.x, 0, BEACH.z + p0.z); camSnap = true; pushMe(true); toast('🐴 섬 한 바퀴 끝! 또 타러 와요', 2600); } } });
  // 풍등
  for (let i = F.lanterns.length - 1; i >= 0; i--) { const L = F.lanterns[i]; L.t += dt; L.g.position.y += dt * 1.6; L.g.position.x += dt * -.8 + Math.sin(L.t) * .02; L.g.position.z += Math.cos(L.t * .7) * .02; if (L.t > 40) { BEACH.g.remove(L.g); F.lanterns.splice(i, 1); } }
  // NPC
  beachNPC.forEach(o => { const p = o.p; let moving = false; if (o.kind === 'walk') { const r = o.route, [tx, tz] = [BEACH.x + r[o.i % r.length][0], BEACH.z + r[o.i % r.length][1]], dx = tx - p.g.position.x, dz = tz - p.g.position.z, d = Math.hypot(dx, dz); if (d < .4) o.i = (o.i + 1) % r.length; else { p.g.position.x += dx / d * o.speed * dt; p.g.position.z += dz / d * o.speed * dt; p.g.rotation.y = Math.atan2(dx, dz); moving = true; } } if (o.emo && !p.emote && Math.random() < dt * .3) doEmote(p, o.emo); animPerson(p, dt, moving); placeLabel(p.el, p.g.position.x, 2.05, p.g.position.z, 30); });
}
function beachNear(p) {
  const lx = p.x - BEACH.x, lz = p.z - BEACH.z;
  if (BEACH.under) return Math.hypot(lx - REEF.x, lz - REEF.z - 58) < 4 ? { k: 'bAct', label: '🏝 줄 잡고 물 밖으로', fn: () => leaveReef() } : null;
  { const a = 1.55, r = beachR(a) + 2; if (Math.hypot(lx - Math.cos(a) * r, lz - Math.sin(a) * r) < 5) return { k: 'bAct', label: '🤿 스노클링 하러 들어가기', fn: goReef }; }
  if (Math.hypot(lx - 100, lz) < 6.5) return { k: 'bAct', label: '✈ 콩알 국제공항으로 돌아가기', fn: leaveBeach };
  if (Math.hypot(lx - BEACH.cartStop.x, lz - BEACH.cartStop.z) < 3.4) return { k: 'bAct', label: '🐴 마차 타고 섬 한 바퀴', fn: boardCart };
  if (BEACH.pierEnd && Math.hypot(lx - BEACH.pierEnd.x, lz - BEACH.pierEnd.z) < 4.5) return { k: 'bAct', label: '🏮 소원 풍등 날리기', fn: releaseLantern };
  if (Math.hypot(lx - BEACH.bar.x, lz - BEACH.bar.z) < 3.4) return { k: 'bAct', label: '🍹 선셋 칵테일 주문 (무알콜)', fn: () => { const o = beachNPC.find(q => q.bar); if (o) say(o.p, ['망고 선셋 에이드 나왔어요 🥭', '코코넛 라임 쿨러 한 잔 🥥', '패션프루트 모히토(무알콜) 🍹'][Math.floor(Math.random() * 3)], 3500); doEmote(me, 'heart'); } };
  const sh = BEACH_SHOPS.find(s2 => Math.abs(lx - s2.x) < 4.5 && Math.abs(lz - (s2.z + s2.front * 4)) < 2.4);
  if (sh) { const sells = ['사롱 가게', '기념품', '서핑 숍'].includes(sh.n), snork = sh.n === '스노클 투어'; return { k: 'bAct', label: sells ? `🧺 ${sh.n} · 한정 소품 담기` : snork ? '🤿 스노클링 하러 가기' : `🌺 ${sh.n} 둘러보기`, fn: () => { const o = beachNPC.find(q => q.sh === sh); if (o) say(o.p, sh.line, 3800); if (sells) openBeachShop(sh.n); else if (snork) goReef(); else doEmote(me, 'heart'); } }; }
  const shell = BFX && BFX.shells.find(s2 => s2.m.visible && Math.hypot(lx - s2.x, lz - s2.z) < 1.8);
  if (shell) return { k: 'bAct', label: '🐚 조개 줍기', fn: () => { shell.m.visible = false; shell.t = 90; const n = +(store.get('bvShell') || 0) + 1; store.set('bvShell', String(n)); hearts(me.g.position, 6); toast(`🐚 예쁜 조개를 주웠어요! 지금까지 ${n}개`, 2400); } };
  if (Math.hypot(lx - 5, lz + 56) < 3.2 || Math.hypot(lx - 13, lz + 56.5) < 3) return { k: 'bAct', label: '🙏 모두의 소원 게시판', fn: openTemple };
  return null;
}
function boardCart() {
  const st = BEACH.cartStop; let best = null, bd = 1e9; BFX.carts.forEach(c => { const d = Math.hypot(c.g.position.x - st.x, c.g.position.z - st.z); if (d < bd) { bd = d; best = c; } });
  if (!best) return; stopWalk(); standUp(); if (me.riding) toggleBike(false);
  const a = Math.atan2(st.z, st.x); best.a = a + Math.round((best.a - a) / (Math.PI * 2)) * Math.PI * 2; best.wait = 0;
  me.ride = { type: 'cart', c: best, a0: best.a }; camTilt = 1.05; { const r = beachR(best.a) - 26, a2 = best.a + .01, r2 = beachR(a2) - 26; camYaw = Math.atan2(Math.cos(a2) * r2 - Math.cos(best.a) * r, Math.sin(a2) * r2 - Math.sin(best.a) * r) + Math.PI; } const o = beachNPC.find(q => q.cart); if (o) say(o.p, '출발합니다~ 히이잉! 🐴', 2500); toast('🐴 딸깍딸깍! 섬을 한 바퀴 돌아요. 화면을 끌어 구경해 보세요', 3200);
}
function releaseLantern() {
  const L = new THREE.Group(); const body = mesh(new THREE.CylinderGeometry(.42, .32, .9, 10, 1, true), new THREE.MeshBasicMaterial({ color: '#ffcf7a', side: THREE.DoubleSide, transparent: true, opacity: .92 }), 0, 0, 0, L); const glow = glowSprite('rgba(255,190,90,.9)', 3.2); L.add(glow); mesh(new THREE.SphereGeometry(.12, 6, 4), neonMat('#fff3c8'), 0, -.3, 0, L);
  L.position.set(BEACH.pierEnd.x - 1, 2.4, BEACH.pierEnd.z); BEACH.g.add(L); BFX.lanterns.push({ g: L, t: 0 }); doEmote(me, 'heart'); say(me, '우리 아기, 건강하게 만나자 🏮', 3800); toast('🏮 소원 풍등이 노을 속으로 날아가요', 2800);
}
function goBeachNow() { ping('beach');
  buildBeach(); BEACH.g.visible = true; zone = 'beach'; resetMove(); beachNPCs(); beachMood(true);
  AIRP.stamps = AIRP.stamps || []; AIRP.stamps.push({ k: '별빛<br>해변', d: new Date().toISOString().slice(0, 10) }); if (AIRP.stamps.length > 30) AIRP.stamps.shift(); airSave();
  me.g.position.set(BEACH.x + 92, 0, BEACH.z); me.g.rotation.y = -Math.PI / 2; camYaw = Math.PI / 2; camTilt = .85; camSnap = true; refreshCard(); pushMe(true);
  toastOnce('beach', '🌺 별빛 해변에 왔어요! 노을 지는 서쪽 바닷가로 걸어가 보세요. 여권에 도장도 쾅!', 4600);
}
function beachCleanup() { if (BEACH.under) leaveReef(true); beachNPC.forEach(o => dropPerson(o.p)); beachNPC = []; if (BEACH.g) BEACH.g.visible = false; beachMood(false); if (me.ride && me.ride.type === 'cart') { me.ride = null; me.sitH = 0; me.g.visible = true; } }
function leaveBeach() { fadeTo(async () => { beachCleanup(); buildAir(); AIR.g.visible = true; zone = 'air'; resetMove(); airNPCs(); if (airFx) airFx.lastZ = null; me.g.position.set(AIR.x + AIR_MY_GATE.x, 0, AIR.z - 54); me.g.rotation.y = 0; camYaw = 0; camTilt = 1; refreshCard(); pushMe(true); toast('✈ 콩알 국제공항에 돌아왔어요. 또 놀러 가요!', 3400); }); }
/* ---------- 별빛 해변 한정 소품 가게 · 사원 소원 게시판 · 스노클링 ---------- */
const bstar = (r1, r2, d) => { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? r2 : r1, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: false }); };
const BEACH_GOODS = ['b_lantern', 'b_dream', 'b_surf', 'b_palm', 'b_turtle', 'b_beanbag', 'b_shelllamp', 'b_hammock'];
let beachBag = {};
async function loadBag() { if (!sb || !myUid) return beachBag; const { data } = await sb.from('bv_bag').select('kind,qty'); beachBag = {}; (data || []).forEach(r => beachBag[r.kind] = r.qty); return beachBag; }
function popup(id, html) { const old = document.getElementById(id); if (old) old.remove(); const ov = document.createElement('div'); ov.id = id; ov.className = 'bpop'; ov.innerHTML = `<div class="bp2">${html}</div>`; document.body.appendChild(ov); ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); }); const x = ov.querySelector('[data-x]'); if (x) x.onclick = () => ov.remove(); return ov; }
async function openBeachShop(shopName) {
  const ov = popup('bshop', `<header><b>🌺 ${clean(shopName)} · 해변 한정 소품</b><button type="button" data-x>닫기</button></header><p class="sub">여기서만 담을 수 있는 소품이에요. <b>무료</b>로 담고, 종류마다 한 사람당 <b>3개까지</b>(집에 놓은 것 포함) 가질 수 있어요. 담은 소품은 우리 집 <b>꾸미기</b>에서 꺼내 놓아요.</p><div class="goods" id="bshopList"></div>`);
  const draw = () => { const L = ov.querySelector('#bshopList'); L.innerHTML = BEACH_GOODS.map(k => `<div class="good"><i class="th" data-th="${k}" style="background-color:${ITEMS[k].c}"></i><b>${ITEMS[k].n}</b><small>${ITEMS[k].d}</small><span>가방 ${beachBag[k] || 0}개</span><button type="button" data-buy="${k}">🧺 담기 (무료)</button></div>`).join(''); fillThumbs(L); };
  try { await ensureAuth(); } catch {}
  await loadBag(); draw();
  ov.querySelector('#bshopList').onclick = async e => { const bt = e.target.closest('[data-buy]'); if (!bt) return; const k = bt.dataset.buy; bt.disabled = true;
    const { data, error } = await sb.rpc('bv_buy_beach', { p_kind: k }); bt.disabled = false; if (error) { toast(errText(error, '담지 못했어요')); return; }
    beachBag[k] = data; draw(); hearts(me.g.position, 6); toast(`🧺 ${ITEMS[k].n}${josa(ITEMS[k].n, '을', '를')} 가방에 담았어요! 집 꾸미기에서 꺼내 놓아요`, 3000); };
}
// 사원 소원 게시판
async function openTemple() {
  const ov = popup('btemple', `<header><b>🛕 모두의 소원 게시판 · 누구나 봐요</b><button type="button" data-x>닫기</button></header><p class="sub">조용히 소원을 적어 걸어 두세요. 모든 엄마 아빠가 함께 읽어요.</p><form id="tForm"><textarea id="tBody" maxlength="80" rows="2" placeholder="우리 아기 건강하게 만나게 해 주세요"></textarea><button class="primary" type="submit">🙏 소원 걸기</button></form><div class="wishes" id="tList"><p class="sub">소원을 불러오는 중…</p></div>`);
  const list = async () => { const { data } = await sb.from('bv_temple').select('id,uid,name,body,created_at').order('created_at', { ascending: false }).limit(60); const L = ov.querySelector('#tList'); L.innerHTML = ''; if (!data || !data.length) { L.innerHTML = '<p class="sub">아직 걸린 소원이 없어요. 첫 소원을 걸어 보세요.</p>'; return; }
    data.forEach(r => { const d = document.createElement('div'); d.className = 'wish'; const p = document.createElement('p'); p.textContent = clean(r.body); const s = document.createElement('small'); s.textContent = `${clean(r.name)} · ${new Date(r.created_at).toLocaleDateString('ko-KR', { month: 'long', day: 'numeric' })}`; d.append(p, s); if (r.uid === myUid) { const x = document.createElement('button'); x.type = 'button'; x.textContent = '내리기'; x.onclick = async () => { await sb.from('bv_temple').delete().eq('id', r.id); list(); templeBoard(); }; d.appendChild(x); } L.appendChild(d); }); };
  try { await ensureAuth(); } catch {} list();
  ov.querySelector('#tForm').onsubmit = async e => { e.preventDefault(); const body = clean(ov.querySelector('#tBody').value.trim()); if (!body) return; const bt = ov.querySelector('#tForm button'); bt.disabled = true;
    const { error } = await sb.rpc('bv_temple_wish', { p_name: myName, p_body: body }); bt.disabled = false; if (error) { toast(errText(error, '소원을 걸지 못했어요')); return; }
    ov.querySelector('#tBody').value = ''; doEmote(me, 'heart'); toast('🙏 소원을 걸었어요. 꼭 이루어질 거예요', 2800); list(); templeBoard(); };
}
// 사원 옆 소원 판 (최근 소원 6개)
async function templeBoard() {
  if (!BEACH.tboard || !sb) return; const { data } = await sb.from('bv_temple').select('name,body').order('created_at', { ascending: false }).limit(6);
  const { cv, tx } = BEACH.tboard, x = cv.getContext('2d'); x.fillStyle = '#6a4a2a'; x.fillRect(0, 0, 512, 384); x.fillStyle = '#f4e6c8'; x.fillRect(12, 12, 488, 360); x.fillStyle = '#7a3048'; x.font = '30px "Jua", sans-serif'; x.textAlign = 'center'; x.fillText('🙏 소원 게시판', 256, 52);
  x.font = '21px "Gowun Dodum", "Jua", sans-serif'; x.textAlign = 'left'; (data || []).forEach((r, i) => { const col = i % 2, row = Math.floor(i / 2), bx = 24 + col * 244, by = 76 + row * 98; x.fillStyle = ['#ffe9a8', '#ffd2dc', '#d6f0e4'][i % 3]; x.fillRect(bx, by, 232, 88); x.fillStyle = '#3a3048'; const t = clean(r.body); x.fillText(t.slice(0, 11), bx + 10, by + 30); if (t.length > 11) x.fillText(t.slice(11, 22) + (t.length > 22 ? '…' : ''), bx + 10, by + 56); x.fillStyle = '#8a7a8a'; x.font = '16px "Jua", sans-serif'; x.fillText('- ' + clean(r.name), bx + 10, by + 80); x.font = '21px "Gowun Dodum", "Jua", sans-serif'; });
  if (!data || !data.length) { x.fillStyle = '#8a7a8a'; x.textAlign = 'center'; x.fillText('첫 소원을 걸어 주세요', 256, 200); } tx.needsUpdate = true;
}
// 스노클링: 바닷속 산호초
const REEF = { x: 0, z: 760, r: 62 };
function buildReef() {
  if (BEACH.reef) return; const g = new THREE.Group(); g.position.set(REEF.x, 0, REEF.z); BEACH.g.add(g); BEACH.reef = g; g.visible = false;
  const R = { fish: [], turtles: [], weeds: [], jelly: [], bubbles: [], t: 0 }; BEACH.reefFx = R;
  { const m = mesh(new THREE.CircleGeometry(95, 40), M('#e8dcb8'), 0, 0, 0, g); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; }
  // 물결 빛무늬
  { const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'); x.strokeStyle = 'rgba(255,255,255,.55)'; x.lineWidth = 3; for (let k = 0; k < 70; k++) { x.beginPath(); const cx = Math.random() * 256, cy = Math.random() * 256, r = 10 + Math.random() * 26; for (let a = 0; a < 6.3; a += .5) { const rr = r * (.7 + Math.random() * .5); a ? x.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : x.moveTo(cx + rr, cy); } x.closePath(); x.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(14, 14); const c = mesh(new THREE.CircleGeometry(95, 40), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: .45, blending: THREE.AdditiveBlending, depthWrite: false }), 0, .05, 0, g); c.rotation.x = -Math.PI / 2; R.caustic = t; }
  // 수면 (아래에서 올려다본 반짝이는 물결)
  { const s = mesh(new THREE.PlaneGeometry(220, 220, 20, 20), new THREE.MeshBasicMaterial({ color: '#9fe8f4', transparent: true, opacity: .55, side: THREE.DoubleSide, depthWrite: false }), 0, 15, 0, g); s.rotation.x = -Math.PI / 2; R.surf = s; }
  // 빛줄기
  for (let k = 0; k < 9; k++) { const b = mesh(new THREE.CylinderGeometry(1.5, 4.5, 16, 10, 1, true), new THREE.MeshBasicMaterial({ color: '#dffaff', transparent: true, opacity: .07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), (Math.random() - .5) * 90, 7.5, (Math.random() - .5) * 90, g); b.rotation.z = .25; }
  // 산호 · 해초 · 바위 · 대왕조개 · 불가사리
  const CC = ['#ff6f91', '#ffa04d', '#ffe14d', '#b77bff', '#5fd6d0', '#ff8fc8', '#7fe8ff', '#ff5f5f'];
  const coral = (x, z) => { const t = Math.floor(Math.random() * 5), c = CC[Math.floor(Math.random() * CC.length)], q = new THREE.Group();
    if (t === 0) { for (let i = 0; i < 6; i++) { const b = TC2(q, 0, .7, 0, .08, .14, 1.4, c, 6); b.rotation.set((Math.random() - .5) * 1.1, Math.random() * 6, (Math.random() - .5) * 1.1); b.position.set((Math.random() - .5) * .6, .6, (Math.random() - .5) * .6); } }
    if (t === 1) { const s = mesh(new THREE.SphereGeometry(.9, 12, 8), S(c, { roughness: 1 }), 0, .4, 0, q); s.scale.y = .6; }
    if (t === 2) { const f = mesh(new THREE.CircleGeometry(1.2, 14, 0, Math.PI), new THREE.MeshStandardMaterial({ color: c, side: THREE.DoubleSide, roughness: 1 }), 0, 0, 0, q); f.position.y = .1; }
    if (t === 3) { for (let i = 0; i < 5; i++) TC2(q, (Math.random() - .5) * .8, .5 + Math.random() * .4, (Math.random() - .5) * .8, .18, .2, 1 + Math.random() * .8, c, 8); }
    if (t === 4) { for (let i = 0; i < 9; i++) { const a = mesh(new THREE.CylinderGeometry(.03, .05, .8, 5), S(c, { emissive: c, emissiveIntensity: .25 }), 0, .4, 0, q); a.rotation.set(Math.cos(i) * .5, 0, Math.sin(i) * .5); } }
    q.position.set(x, 0, z); q.rotation.y = Math.random() * 6; q.scale.setScalar(.8 + Math.random() * 1.2); g.add(q); };
  for (let k = 0; k < 150; k++) { const a = Math.random() * 6.28, r = 8 + Math.random() * 70; coral(Math.cos(a) * r, Math.sin(a) * r); }
  for (let k = 0; k < 60; k++) { const a = Math.random() * 6.28, r = 6 + Math.random() * 75, w = new THREE.Group(); for (let i = 0; i < 5; i++) { const s = TB(w, (i - 2) * .12, .8 + i * .1, 0, .08, 1.6 + Math.random(), .02, ['#3f8a4e', '#5fa86a', '#7fbf6a'][i % 3]); s.position.y = s.geometry.parameters.height / 2; } w.position.set(Math.cos(a) * r, 0, Math.sin(a) * r); g.add(w); R.weeds.push(w); }
  for (let k = 0; k < 22; k++) { const a = Math.random() * 6.28, r = 15 + Math.random() * 70, rk = mesh(new THREE.DodecahedronGeometry(1 + Math.random() * 2, 0), M(['#8a8490', '#a09aa0', '#7a7480'][k % 3]), Math.cos(a) * r, .4, Math.sin(a) * r, g); rk.scale.y = .6; }
  { const cl = new THREE.Group(); const sh = mesh(new THREE.SphereGeometry(1.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#8fa6dc'), 0, 0, 0, cl); sh.scale.y = .5; const top = mesh(new THREE.SphereGeometry(1.4, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M('#8fa6dc'), 0, .1, -.6, cl); top.scale.y = .5; top.rotation.x = -.7; TS(cl, 0, .35, .1, .35, '#fff6e8', true); cl.position.set(10, 0, -14); g.add(cl); R.clam = top; }
  for (let k = 0; k < 14; k++) { const a = Math.random() * 6.28, r = 5 + Math.random() * 60, st = mesh(bstar(.4, .18, .08), M(['#ff8a5a', '#ff5f8a', '#ffd25a'][k % 3]), Math.cos(a) * r, .06, Math.sin(a) * r, g); st.rotation.x = -Math.PI / 2; }
  // 물고기 떼
  const fish = (c1, c2, s) => { const f = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.3, 10, 6), S(c1, { emissive: c1, emissiveIntensity: .15 }), 0, 0, 0, f); b.scale.set(.45, .8, 1.2); const tl = mesh(new THREE.ConeGeometry(.22, .35, 4), S(c2), 0, 0, -.42, f); tl.rotation.x = -Math.PI / 2; tl.scale.x = .3; if (c2 !== c1) mesh(new THREE.BoxGeometry(.15, .5, .06), S(c2), 0, 0, .05, f); TS(f, .1, .06, .25, .04, '#1a1a1a'); TS(f, -.1, .06, .25, .04, '#1a1a1a'); f.scale.setScalar(s); f.userData.tail = tl; return f; };
  const kinds = [['#ff7a2a', '#ffffff', 1], ['#2f6fe0', '#ffe14d', 1.3], ['#ffe14d', '#ffe14d', 1.1], ['#b77bff', '#ffe14d', 1.2], ['#ff6f91', '#ffffff', .9], ['#5fd6d0', '#2f4a8a', 1], ['#ffffff', '#2b2a33', 1.4]];
  for (let s = 0; s < 14; s++) { const kd = kinds[s % kinds.length], cx = (Math.random() - .5) * 90, cz = (Math.random() - .5) * 90, n = 6 + Math.floor(Math.random() * 8); for (let i = 0; i < n; i++) { const f = fish(kd[0], kd[1], kd[2]); g.add(f); R.fish.push({ g: f, cx, cz, r: 4 + Math.random() * 10 + (s % 3) * 4, a: Math.random() * 6.28, y: 1 + Math.random() * 6, sp: (.35 + Math.random() * .3) * (s % 2 ? 1 : -1), ph: Math.random() * 6 }); } }
  // 바다거북 · 가오리 · 해파리
  const turtle = s => { const t = new THREE.Group(); const sh = mesh(new THREE.SphereGeometry(1, 12, 8), M('#6f8a4a'), 0, 0, 0, t); sh.scale.set(.85, .35, 1.1); TS(t, 0, .05, 1.2, .32, '#9ab07a'); const fl = []; [[-1, .4], [1, .4], [-.7, -.7], [.7, -.7]].forEach(([x, z], i) => { const f = TB(t, x * .9, 0, z, .9, .07, .32, '#9ab07a'); fl.push(f); }); t.userData.fl = fl; t.scale.setScalar(s); return t; };
  for (let k = 0; k < 6; k++) { const tt = turtle(1 + Math.random() * .6); g.add(tt); R.turtles.push({ g: tt, a: Math.random() * 6.28, r: 15 + Math.random() * 40, y: 2.5 + Math.random() * 5, sp: (.025 + Math.random() * .02) * (k % 2 ? 1 : -1) }); }
  { const ray = new THREE.Group(); const b = mesh(new THREE.ConeGeometry(2.4, .5, 4), M('#4a5a7a'), 0, 0, 0, ray); b.rotation.set(Math.PI / 2, 0, Math.PI / 4); b.scale.set(1.6, 1, .25); TC2(ray, 0, 0, -3, .05, .12, 3, '#4a5a7a', 5).rotation.x = Math.PI / 2; g.add(ray); R.ray = ray; }
  for (let k = 0; k < 7; k++) { const j = new THREE.Group(); mesh(new THREE.SphereGeometry(.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffb3e0', transparent: true, opacity: .55, emissive: '#ff8fc8', emissiveIntensity: .4 }), 0, 0, 0, j); for (let i = 0; i < 6; i++) TC2(j, Math.cos(i) * .3, -.6, Math.sin(i) * .3, .015, .015, 1.2, '#ffd2ee', 4); j.position.set((Math.random() - .5) * 80, 5 + Math.random() * 6, (Math.random() - .5) * 80); g.add(j); R.jelly.push(j); }
  // 출구 (물 위로 올라가는 줄 · 부표)
  TC2(g, 0, 7.5, 58, .06, .06, 15, '#ffe14d', 6); mesh(new THREE.SphereGeometry(.6, 10, 8), M('#ff5f5f'), 0, 14.6, 58, g); { const s = signMesh(['🏝 물 밖으로'], 2.2, .55, '#ffe14d', '#2b2a3a'); s.position.set(0, 2.4, 58.3); g.add(s); }
  // 공기방울 (내 머리 위로)
  for (let k = 0; k < 18; k++) { const b = mesh(new THREE.SphereGeometry(.06 + Math.random() * .06, 6, 4), new THREE.MeshBasicMaterial({ color: '#eaffff', transparent: true, opacity: .7 }), 0, -99, 0, g); R.bubbles.push({ m: b, t: Math.random() * 3 }); }
}
function reefWalkable(lx, lz) { return Math.hypot(lx - REEF.x, lz - REEF.z) < REEF.r; }
function goReef() {
  fadeTo(async () => {
    buildReef(); BEACH.under = true; BEACH.reef.visible = true; resetMove(); waveStop();
    [BEACH.dome, BEACH.stars].forEach(o => o && (o.visible = false)); if (BEACH.sun) BEACH.sun.visible = false; if (BEACH.glitter) BEACH.glitter.visible = false;
    scene.background.set('#1d6f98'); scene.fog.color.set('#2b8ab4'); hemi.color.set('#bff0ff'); hemi.groundColor.set('#2a6a8a'); hemi.intensity = .85; sun.color.set('#d6f6ff');
    me.g.position.set(BEACH.x + REEF.x, 0, BEACH.z + REEF.z + 52); me.g.rotation.y = Math.PI; camYaw = 0; camTilt = .8; camSnap = true;
    if (me.head && !me.mask) { const mk = new THREE.Group(); mesh(new THREE.BoxGeometry(.62, .22, .1), new THREE.MeshStandardMaterial({ color: '#9fe8f4', transparent: true, opacity: .7 }), 0, .05, .36, mk); TB(mk, 0, .05, 0, .7, .06, .72, '#ff8fc8'); TC2(mk, .3, .35, .25, .04, .04, .6, '#ffe14d', 6); me.head.add(mk); me.mask = mk; }
    reefHud(true); pushMe(true); toastOnce('reef', '🤿 바닷속이에요! 알록달록 물고기와 거북이를 만나 봐요. 노란 줄 쪽에서 물 밖으로 나가요', 4200);
  });
}
function leaveReef(now) {
  const go = async () => { BEACH.under = false; if (BEACH.reef) BEACH.reef.visible = false; if (me.mask) { me.mask.parent && me.mask.parent.remove(me.mask); me.mask = null; } reefHud(false); me.g.position.y = 0; BEACH.mood = false; if (BEACH.sun) BEACH.sun.visible = true; if (BEACH.glitter) BEACH.glitter.visible = true; beachMood(true); resetMove(); const a = 1.55, r = beachR(a) - 6; me.g.position.set(BEACH.x + Math.cos(a) * r, 0, BEACH.z + Math.sin(a) * r); camYaw = 0; camSnap = true; pushMe(true); };
  if (now) go(); else fadeTo(go);
}
function reefHud(on) { let b = document.getElementById('reefOut'); if (!on) { if (b) b.remove(); return; } if (!b) { b = document.createElement('button'); b.id = 'reefOut'; b.type = 'button'; b.textContent = '🏝 물 밖으로'; b.onclick = () => leaveReef(); document.body.appendChild(b); } }
function reefFrame(dt) {
  const R = BEACH.reefFx; if (!R) return; R.t += dt; const t = R.t;
  if (R.caustic) { R.caustic.offset.x = Math.sin(t * .2) * .3; R.caustic.offset.y = t * .02; }
  R.weeds.forEach((w, i) => { w.rotation.z = Math.sin(t * 1.2 + i) * .18; w.rotation.x = Math.cos(t + i * .7) * .1; });
  R.fish.forEach(f => { f.a += f.sp * dt; const x = f.cx + Math.cos(f.a) * f.r, z = f.cz + Math.sin(f.a) * f.r * .7, y = f.y + Math.sin(t + f.ph) * .6; f.g.position.set(x, y, z); f.g.rotation.y = Math.atan2(-Math.sin(f.a) * f.sp, Math.cos(f.a) * .7 * f.sp); f.g.userData.tail.rotation.y = Math.sin(t * 12 + f.ph) * .5; });
  R.turtles.forEach(tt => { tt.a += tt.sp * dt; const x = Math.cos(tt.a) * tt.r, z = Math.sin(tt.a) * tt.r; tt.g.position.set(x, tt.y + Math.sin(t * .5 + tt.r) * .8, z); tt.g.rotation.y = Math.atan2(-Math.sin(tt.a) * tt.sp, Math.cos(tt.a) * tt.sp); tt.g.userData.fl.forEach((f, i) => f.rotation.z = Math.sin(t * 2 + i) * .4); });
  if (R.ray) { const a = t * .05; R.ray.position.set(Math.cos(a) * 35, 7 + Math.sin(t * .4) * 1.5, Math.sin(a) * 35); R.ray.rotation.y = -a; R.ray.rotation.z = Math.sin(t * 1.4) * .25; }
  R.jelly.forEach((j, i) => { j.position.y += Math.sin(t * 1.3 + i) * .01; j.scale.y = 1 + Math.sin(t * 2.5 + i) * .15; });
  if (R.clam) R.clam.rotation.x = -.4 - Math.max(0, Math.sin(t * .6)) * .5;
  if (R.surf) R.surf.material.opacity = .45 + Math.sin(t * 1.5) * .1;
  // 나는 물속에 둥둥
  if (me && BEACH.under) { me.g.position.y = 1.4 + Math.sin(t * 2) * .15; const lx = me.g.position.x - BEACH.x - REEF.x, lz = me.g.position.z - BEACH.z - REEF.z; R.bubbles.forEach(b => { b.t += dt; if (b.t > 3) { b.t = 0; b.m.position.set(lx + (Math.random() - .5) * .4, 3.2, lz + (Math.random() - .5) * .4); } b.m.position.y += dt * 1.6; b.m.position.x += Math.sin(t * 4 + b.t) * .004; }); }
}

const SANTA = { p: null, a: 0, t: 6 };
const SANTA_LINES = ['호호호! 메리 크리스마스! 🎅', '착한 아기들에게 선물을 주러 왔단다', '트리 앞에서 가족사진 찍어 보렴 📸', '올해 태어날 아기들 모두 건강하렴 🎁'];
function santaFrame(dt) {
  if (SEASON !== 'xmas') return;
  if (zone !== 'plaza') { if (SANTA.p) { dropPerson(SANTA.p); SANTA.p = null; } return; }
  if (!SANTA.p) SANTA.p = makeSanta();
  const p = SANTA.p; SANTA.a += dt * .12; const x = PLAZA.x + XMAS.x + Math.cos(SANTA.a) * 6, z = PLAZA.z + XMAS.z + Math.sin(SANTA.a) * 6;
  p.g.position.set(x, 0, z); p.g.rotation.y = Math.atan2(-Math.sin(SANTA.a), Math.cos(SANTA.a)); animPerson(p, dt, true); placeLabel(p.el, x, 2.05, z, 50);
  SANTA.t -= dt; if (SANTA.t < 0) { SANTA.t = 12 + Math.random() * 8; say(p, SANTA_LINES[Math.floor(Math.random() * SANTA_LINES.length)], 4500); }
}
function makeSanta() {
  const p = makePerson({ name: '산타 할아버지', look: '3101', cls: 'fam' }), red = TN('#d8332e'), white = TN('#ffffff'), black = TN('#2b2a33');
  p.g.children.forEach(m => { if (m.isMesh && m.geometry.type === 'CylinderGeometry') m.material = red; });
  p.arms.forEach(a => { a.children[0].material = red; if (a.children[1]) a.children[1].material = white; });
  p.legs.forEach(l => { l.children[0].material = red; if (l.children[1]) l.children[1].material = black; });
  const belly = mesh(new THREE.SphereGeometry(.3, 16, 12), red, 0, .7, .12, p.g); belly.scale.set(1.05, 1, .95);
  const belt = mesh(new THREE.CylinderGeometry(.31, .31, .09, 18), black, 0, .62, .05, p.g); mesh(new THREE.BoxGeometry(.14, .11, .04), TN('#f0c75a'), 0, .62, .37, p.g);
  mesh(new THREE.BoxGeometry(.07, .5, .04), white, 0, .78, .33, p.g); mesh(new THREE.TorusGeometry(.27, .05, 6, 18), white, 0, .48, 0, p.g).rotation.x = Math.PI / 2;
  const h = p.head; h.children.forEach(m => { if (m.isMesh && m.material !== red && m.geometry.type === 'SphereGeometry' && m.position.y > .02 && m.position.z < .3) m.material = white; });
  const beard = mesh(new THREE.SphereGeometry(.3, 14, 10), white, 0, -.22, .2, h); beard.scale.set(1.15, 1.25, .7); mesh(new THREE.ConeGeometry(.22, .35, 12), white, 0, -.5, .2, h).rotation.x = Math.PI;
  [-1, 1].forEach(sx => { const mu = mesh(new THREE.SphereGeometry(.09, 10, 8), white, .08 * sx, -.1, .37, h); mu.scale.set(1.4, .7, .7); });
  mesh(new THREE.SphereGeometry(.06, 8, 6), TN('#f2a3a3'), 0, -.04, .4, h);
  p.g.scale.setScalar(1.15); p.g.traverse(m => { if (m.isMesh) m.castShadow = true; });
  // 선물 자루
  const sack = mesh(new THREE.SphereGeometry(.32, 12, 10), TN('#b07e57'), -.28, .95, -.3, p.g); sack.scale.set(1, 1.2, 1);
  return p;
}
function santaHello() { const r = mainRec(), nick = r ? r.data.nick : ''; say(me, '산타 할아버지 안녕하세요!', 2500); setTimeout(() => { if (SANTA.p) { say(SANTA.p, nick ? `호호호! ${nick}${josa(nick, '아', '야')}, 메리 크리스마스! 건강하게 만나자 🎁` : '호호호! 메리 크리스마스! 🎁', 5000); doEmote(SANTA.p, 'heart'); hearts(SANTA.p.g.position, 10); } }, 900); }
function plazaFunFrame(dt) { rideFrame(dt); districtFrame(dt); trainFrame(dt, 'plaza'); santaFrame(dt); if (zone !== 'plaza' && zone !== 'hroom') return; stageFrame(dt); castFrame(dt); boardFrame(dt); starFrame(); }
function enterPlazaFun() { layStars(); skyVisit(); loadBoard(); }


/* ---------- 집 ---------- */
const STYLES = { mushroom: { wall: '#f3e2d2', roof: '#e2826b' }, cloud: { wall: '#e3e6f2', roof: '#eef0f6' }, star: { wall: '#f3e8cc', roof: '#7482c8' }, forest: { wall: '#e0eedf', roof: '#5a8f64' } };
const houses = new Map();
const D = 5, H = 3.2;
function makeHouseMesh(h) {
  const st = STYLES[h.style] || STYLES.mushroom, g = new THREE.Group(), W = 6;
  mesh(new THREE.BoxGeometry(W, H, D), M(st.wall), 0, H / 2, 0, g);
  if (h.style === 'mushroom') {
    const cap = mesh(new THREE.SphereGeometry(4.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), S(st.roof), 0, H, 0, g); cap.scale.set(1, .7, .95);
    [[1.6, 2.2, 1.8], [-1.8, 2.6, .6], [.2, 3.1, -.8], [-.6, 1.6, 3], [2.4, 1.2, -2.2], [-2.8, 1.4, -1.9]].forEach(([x, y, z]) => mesh(new THREE.SphereGeometry(.42, 10, 8), S('#f6ecdf'), x, H + y * .72, z * .95, g));
  } else if (h.style === 'cloud') {
    [[0, .9, 0, 2.2], [-1.9, .5, .3, 1.6], [1.9, .5, .2, 1.7], [-.9, 1.6, -.3, 1.4], [1, 1.5, .2, 1.3]].forEach(([x, y, z, r]) => mesh(new THREE.SphereGeometry(r, 14, 10), S(st.roof), x, H + y, z, g));
  } else {
    const roof = mesh(new THREE.ConeGeometry(4.3, 2.4, 4), M(st.roof), 0, H + 1.2, 0, g); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, .8);
    if (h.style === 'star') {
      const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .45 : 1, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const s = mesh(new THREE.ExtrudeGeometry(sh, { depth: .25, bevelEnabled: false }), S('#f0c75a', { emissive: '#c98a20', emissiveIntensity: .3 }), 0, H + 3.2, 0, g); s.rotation.z = Math.PI; g.userData.star = s;
    } else mesh(new THREE.BoxGeometry(.6, 1.4, .6), M('#9a6e52'), 1.6, H + 1.8, -.8, g);
  }
  mesh(new THREE.BoxGeometry(1.2, 2, .12), M('#9a6748'), 0, 1, D / 2 + .04, g);
  mesh(new THREE.SphereGeometry(.07, 8, 6), S('#f0c75a'), .4, 1, D / 2 + .13, g);
  [-1.9, 1.9].forEach(x => { mesh(new THREE.PlaneGeometry(1, 1), S('#f6d896', { emissive: '#d9a65a', emissiveIntensity: .35 }), x, 1.8, D / 2 + .01, g); mesh(new THREE.BoxGeometry(1.2, 1.2, .06), M('#efe6d6'), x, 1.8, D / 2 - .02, g); });
  mesh(new THREE.BoxGeometry(1.8, .16, .8), M('#cbbda8'), 0, .08, D / 2 + .4, g);
  const fence = M('#e9dfcd'), post = new THREE.BoxGeometry(.14, .8, .1), postS = new THREE.BoxGeometry(.1, .8, .14);
  for (let x = -5.6; x <= 5.61; x += .7) { if (Math.abs(x) < 1.1) continue; mesh(post, fence, x, .4, D / 2 + 7, g); }
  [-5.7, 5.7].forEach(x => { for (let z = D / 2 + .6; z <= D / 2 + 7; z += .7) mesh(postS, fence, x, .4, z, g); });
  [-1, 1].forEach(sd => mesh(new THREE.BoxGeometry(4.6, .08, .08), fence, sd * 3.4, .62, D / 2 + 7, g));
  [-5.7, 5.7].forEach(x => mesh(new THREE.BoxGeometry(.08, .08, 6.4), fence, x, .62, D / 2 + 3.8, g));
  mesh(new THREE.BoxGeometry(1.6, .04, 6.6), M('#d8c7a8'), 0, .03, D / 2 + 3.7, g);
  const mb = new THREE.Group(); mesh(new THREE.BoxGeometry(.12, 1, .12), M('#6a4e3e'), 0, .5, 0, mb); mesh(new THREE.BoxGeometry(.5, .4, .7), M(st.roof === '#eef0f6' ? '#8fa6dc' : st.roof), 0, 1.15, 0, mb); mesh(new THREE.BoxGeometry(.04, .3, .14), M('#f0c75a'), .28, 1.3, .1, mb);
  mb.position.set(-1.6, 0, D / 2 + 7.4); g.add(mb);
  mesh(new THREE.BoxGeometry(.12, 1.3, .12), M('#6a4e3e'), 2.6, .65, D / 2 + 6.6, g);
  const sign = mesh(new THREE.PlaneGeometry(2.6, 1.1), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), 2.6, 1.6, D / 2 + 6.68, g);
  const tg = new THREE.Group(); mesh(new THREE.CylinderGeometry(.22, .3, 2.6, 6), M('#8a6044'), 0, 1.3, 0, tg); mesh(new THREE.BoxGeometry(1.8, .16, .16), M('#8a6044'), -.8, 2.5, 0, tg);
  [[0, 3.2, 0, 1.3], [-.9, 3, .3, 1], [.7, 3.4, -.2, .9]].forEach(([a, b, c, r]) => mesh(new THREE.IcosahedronGeometry(r, 0), M('#6aa866'), a, b, c, tg));
  const swing = new THREE.Group(); swing.position.set(-1.2, 2.45, 0);
  [-.32, .32].forEach(x => mesh(new THREE.CylinderGeometry(.02, .02, 1.6, 4), M('#e7d9c2'), x, -.8, 0, swing));
  mesh(new THREE.BoxGeometry(.8, .08, .36), M('#e2826b'), 0, -1.6, 0, swing); tg.add(swing);
  tg.position.set(4.3, 0, D / 2 + 3.6); g.add(tg);
  if (SEASON === 'xmas') { const wr = mesh(new THREE.TorusGeometry(.32, .1, 8, 18), M('#3f7a4e'), 0, 1.75, D / 2 + .14, g); [0, 1.2, 2.4, 3.6, 4.8].forEach(a => mesh(new THREE.SphereGeometry(.06, 6, 4), S('#e2423a'), Math.cos(a) * .32, 1.75 + Math.sin(a) * .32, D / 2 + .22, g)); mesh(new THREE.BoxGeometry(.22, .14, .06), S('#e2423a'), 0, 1.45, D / 2 + .2, g); for (let k = 0; k < 14; k++) mesh(new THREE.SphereGeometry(.07, 6, 4), neonMat(['#ffe14d', '#ff5fa2', '#4de8ff', '#5dffa8'][k % 4]), -3 + k * 6 / 13, H - .05, D / 2 + .05, g); }
  return { g: shadows(g), sign, swing };
}
function signFor(h) {
  const wi = weekInfo(h.due), fam = myHouses.has(h.id);
  const bi = h.born_on && typeof bornInfo === 'function' ? bornInfo(h) : null;
  const sub = bi ? (fam ? `D+${bi.days}` : '태어났어요 🎉') : h.is_demo ? `예시 · ${wi.w}주` : fam ? ddayText(h.due) : wi.left < 0 ? '곧 만나요' : `${wi.w}주`;
  return textTex([h.nick + '네', sub], 520, 220, fam ? '#f8e7bd' : '#fbf3e6', '#5a3e4e', 64);
}
function addHouse(h) {
  if (houses.has(h.id)) return houses.get(h.id);
  const m = makeHouseMesh(h), pos = housePos(h);
  m.g.position.set(pos.x, 0, pos.z); scene.add(m.g);
  m.sign.material.map = signFor(h); m.sign.material.needsUpdate = true;
  const rec = { data: h, ...m, pos, items: [] };
  houses.set(h.id, rec); return rec;
}
function removeHouse(id) { const r = houses.get(id); if (!r) return; scene.remove(r.g); r.items.forEach(dropItemObj); houses.delete(id); }
const local = (rec, p) => ({ x: p.x - rec.pos.x, z: p.z - rec.pos.z });
const inYard = (rec, p) => { const l = local(rec, p); return Math.abs(l.x) < 5.5 && l.z > D / 2 + .3 && l.z < D / 2 + 6.9; };
function houseAt(p, r = 0) { for (const rec of houses.values()) { const l = local(rec, p); if (Math.abs(l.x) < 6 + r && l.z > -D / 2 - r && l.z < D / 2 + 8.5 + r) return rec; } return null; }

/* ---------- 집 안: 넓은 아기방. 들어가면 정면 벽 전체가 추억 극장 대형 스크린이에요 ---------- */
const ROOM = { x: 600, z: 0 }, RW = 9.5, RD = 7;
const WALLS = { cream: '#f2e2d6', mint: '#d6eadf', sky: '#d7e1f2', peach: '#f3d6c8', lilac: '#e2daf2', butter: '#f3e7c2' };
const FLOORS = { oak: '#c09a72', walnut: '#8c6346', white: '#ddd3c4', mint: '#b3cdbd', pink: '#dfbcb5' };
const room = new THREE.Group(); room.position.set(ROOM.x, 0, ROOM.z); scene.add(room);
const RU = { walls: [], boxes: [], frames: [] };
const FRAME_SLOTS = [   // 왼쪽 벽 액자 갤러리: [z, y, 너비, 높이, 테두리색]
  [-4.6, 2.4, 1.2, 1.45, '#b08a6c'], [-2.9, 2.75, 1.5, 1.15, '#f1e9de'], [-2.9, 1.55, 1.0, .9, '#e8a7b6'],
  [-1.2, 2.2, 1.05, 1.35, '#8cc4af'], [.4, 2.6, 1.0, 1.0, '#f0c75a']
];
function framePlaceholder(w, h, label) {
  const c = document.createElement('canvas'); c.width = Math.round(w * 200); c.height = Math.round(h * 200); const g = c.getContext('2d');
  g.fillStyle = '#f7efe4'; g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = '#d8c7b0'; g.setLineDash([10, 8]); g.lineWidth = 4; g.strokeRect(14, 14, c.width - 28, c.height - 28);
  g.fillStyle = '#c3ad92'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `${Math.round(c.height * .28)}px "Jua", sans-serif`; g.fillText('+', c.width / 2, c.height * .42);
  g.font = `${Math.round(c.height * .11)}px "Jua", sans-serif`; g.fillText(label, c.width / 2, c.height * .72);
  return new THREE.CanvasTexture(c);
}
function ultrasoundTex() {
  const c = document.createElement('canvas'); c.width = 220; c.height = 260; const g = c.getContext('2d'); g.fillStyle = '#16161c'; g.fillRect(0, 0, 220, 260);
  const r = g.createRadialGradient(110, 140, 8, 110, 140, 100); r.addColorStop(0, 'rgba(220,220,230,.9)'); r.addColorStop(1, 'rgba(40,40,50,0)'); g.fillStyle = r; g.beginPath(); g.ellipse(110, 140, 84, 68, 0, 0, 7); g.fill();
  g.fillStyle = 'rgba(30,30,40,.92)'; g.beginPath(); g.ellipse(116, 144, 36, 26, .4, 0, 7); g.fill(); g.fillStyle = '#bbb'; g.font = '16px sans-serif'; g.fillText('BABY', 14, 26);
  return new THREE.CanvasTexture(c);
}
{
  RU.wallMat = new THREE.MeshStandardMaterial({ color: WALLS.cream, roughness: .95 });
  RU.floorMat = new THREE.MeshStandardMaterial({ color: FLOORS.oak, roughness: .85 });
  mesh(new THREE.BoxGeometry(RW * 2 + .4, .3, RD * 2 + .4), RU.floorMat, 0, -.15, 0, room);
  mesh(new THREE.BoxGeometry(RW * 2 + 6, .1, RD * 2 + 6), M('#6d9a59'), 0, -.32, 0, room);
  const WH = 5.6;
  const wall = (w, d, x, z, nx, nz, h = WH) => { const m = mesh(new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0), RU.wallMat, x, 0, z, room); m.userData = { nx, nz, x, z }; return m; };
  const back = wall(RW * 2 + .4, .2, 0, -RD - .1, 0, -1); RU.walls.push(back);
  const left = wall(.2, RD * 2, -RW - .1, 0, -1, 0); RU.walls.push(left);
  const right = wall(.2, RD * 2, RW + .1, 0, 1, 0); RU.walls.push(right);
  RU.walls.push(wall(RW - .8, .2, -(RW + .8) / 2, RD + .1, 0, 1, 3.2));
  RU.walls.push(wall(RW - .8, .2, (RW + .8) / 2, RD + .1, 0, 1, 3.2));
  const door = mesh(new THREE.BoxGeometry(1.5, 2.2, .08).translate(0, 1.1, 0), M('#9a6748'), 0, 0, RD + .12, room); door.userData = { nx: 0, nz: 1, x: 0, z: RD, door: true }; RU.walls.push(door);
  RU.back = back; RU.left = left; RU.right = right;
  // 벽 아래 판넬 (세 벽)
  mesh(new THREE.BoxGeometry(RW * 2 + .4, 1, .06).translate(0, .5, 0), M('#f6efe4'), 0, 0, .13, back);
  mesh(new THREE.BoxGeometry(.06, 1, RD * 2).translate(0, .5, 0), M('#f6efe4'), .13, 0, 0, left);
  mesh(new THREE.BoxGeometry(.06, 1, RD * 2).translate(0, .5, 0), M('#f6efe4'), -.13, 0, 0, right);
  // 뒷벽: 스크린 양옆 별·달 스티커와 위쪽 가랜드 (스크린은 추억 극장 코드에서 걸어요)
  const moon = new THREE.Shape(); moon.absarc(0, 0, .45, Math.PI * .3, Math.PI * 1.7, false); moon.absarc(.2, 0, .36, Math.PI * 1.55, Math.PI * .45, true);
  mesh(new THREE.ShapeGeometry(moon), new THREE.MeshBasicMaterial({ color: '#f0c75a', toneMapped: false }), 7.6, 4.4, .12, back);
  const starG = (r1, r2) => { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? r2 : r1, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ShapeGeometry(sh); };
  [[6.8, 3.4, .16], [8.3, 3.0, .12], [-6.9, 4.3, .15], [-8.2, 3.5, .11], [-7.4, 2.6, .09], [7.9, 1.9, .1]].forEach(([x, y, r]) => mesh(starG(r, r * .45), new THREE.MeshBasicMaterial({ color: '#f6e2a6', toneMapped: false }), x, y, .12, back));
  for (let k = 0; k < 22; k++) { const x = -8.6 + k * .82, y = 5.3 - Math.sin(k / 21 * Math.PI) * .45; const f = mesh(new THREE.ConeGeometry(.2, .36, 3), M(['#e8a7b6', '#f0c75a', '#8cc4af', '#86a0de', '#b3a0e0'][k % 5]), x, y, .16, back); f.rotation.z = Math.PI; f.scale.z = .2; }
  // 왼쪽 벽: 액자 갤러리
  const galLbl = signMesh(['우리 가족 갤러리'], 2, .45, '#fbf3e6', '#8a6a5a'); galLbl.position.set(.16, 3.75, -2.1); galLbl.rotation.y = Math.PI / 2; left.add(galLbl);
  FRAME_SLOTS.forEach(([z, y, w, h, fc], i) => {
    mesh(new THREE.BoxGeometry(.06, h + .14, w + .14), M(fc), .14, y, z, left);
    const pic = mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: i === 0 ? ultrasoundTex() : framePlaceholder(w, h, '사진 넣기'), toneMapped: false }), .18, y, z, left);
    pic.rotation.y = Math.PI / 2; pic.userData.slot = i; RU.frames.push({ slot: i, pic, w, h, defTex: pic.material.map });
  });
  // 오른쪽 벽: 커튼 창문과 D-day 달력
  RU.winC = document.createElement('canvas'); RU.winC.width = 128; RU.winC.height = 160; RU.winT = new THREE.CanvasTexture(RU.winC);
  const win = mesh(new THREE.PlaneGeometry(2, 1.9), new THREE.MeshBasicMaterial({ map: RU.winT, toneMapped: false }), -.13, 2.2, -2.6, right); win.rotation.y = -Math.PI / 2;
  mesh(new THREE.BoxGeometry(.06, 2.1, 2.2), M('#f1e9de'), -.11, 2.2, -2.6, right);
  [-3.9, -1.3].forEach(z => mesh(new THREE.BoxGeometry(.08, 2.4, .55), M('#f3c7cf'), -.2, 2.2, z, right));
  mesh(new THREE.CylinderGeometry(.03, .03, 3.2, 6), M('#b08a6c'), -.22, 3.45, -2.6, right).rotation.x = Math.PI / 2;
  RU.calC = document.createElement('canvas'); RU.calC.width = 200; RU.calC.height = 220; RU.calT = new THREE.CanvasTexture(RU.calC);
  const cal = mesh(new THREE.PlaneGeometry(1, 1.1), new THREE.MeshBasicMaterial({ map: RU.calT, toneMapped: false }), -.14, 2.3, .4, right); cal.rotation.y = -Math.PI / 2;
  // ── 가구와 소품 ──
  const crib = new THREE.Group();
  mesh(new THREE.BoxGeometry(2.2, .45, 1.2), M('#f1e9de'), 0, .55, 0, crib); mesh(new THREE.BoxGeometry(2, .14, 1), M('#c5ddd2'), 0, .84, 0, crib);
  for (let x = -1.05; x <= 1.06; x += .21) [-.55, .55].forEach(z => mesh(new THREE.BoxGeometry(.05, .6, .05), M('#f1e9de'), x, 1.1, z, crib));
  [-1.1, 1.1].forEach(x => mesh(new THREE.BoxGeometry(.1, 1.5, 1.2), M('#f1e9de'), x, .75, 0, crib));
  mesh(new THREE.BoxGeometry(.9, .1, .8), M('#eab3a6'), .4, .95, 0, crib); mesh(new THREE.SphereGeometry(.18, 10, 8), M('#f6f0e6'), -.6, .98, 0, crib);
  mesh(new THREE.ConeGeometry(.9, 1.6, 16, 1, true), S('#f6e6ee', { side: THREE.DoubleSide, transparent: true, opacity: .85 }), 0, 2.55, -.1, crib);
  mesh(new THREE.TorusGeometry(.18, .04, 8, 16), M('#e8a7b6'), 0, 3.35, -.1, crib);
  crib.position.set(-7.2, 0, -5.8); room.add(crib); RU.crib = crib; RU.boxes.push({ x: -7.2, z: -5.8, hx: 1.25, hz: .75, crib: true });
  const mobile = new THREE.Group(); mobile.position.set(-7.2, 2.3, -5.8);
  const spin = new THREE.Group(); mobile.add(spin);
  ['#f0c75a', '#e8907c', '#8cc4af', '#b3a0e0', '#86a0de'].forEach((c, i) => { const a = i / 5 * Math.PI * 2; mesh(new THREE.CylinderGeometry(.005, .005, .4, 3), M('#b08a6c'), Math.cos(a) * .45, -.2, Math.sin(a) * .45, spin); mesh(i % 2 ? new THREE.SphereGeometry(.11, 8, 6) : new THREE.OctahedronGeometry(.13, 0), S(c), Math.cos(a) * .45, -.45, Math.sin(a) * .45, spin); });
  room.add(mobile); RU.mobile = mobile; RU.spin = spin;
  const lampf = new THREE.Group(); mesh(new THREE.CylinderGeometry(.22, .25, .5, 12), M('#f1e9de'), 0, .25, 0, lampf); mesh(new THREE.SphereGeometry(.26, 16, 12), S('#fff3c8', { emissive: '#f6c770', emissiveIntensity: .9 }), 0, .72, 0, lampf);
  lampf.position.set(-5.5, 0, -6.3); room.add(lampf); kkSwap(lampf, ['lamp_standing', 1.8, 0, 'h']);
  // 기저귀 갈이대 (오른쪽 뒤)
  const ch = new THREE.Group(); mesh(new THREE.BoxGeometry(1.5, .95, .7), M('#f1e9de'), 0, .48, 0, ch); mesh(new THREE.BoxGeometry(1.4, .12, .62), M('#b3cdbd'), 0, 1.02, 0, ch);
  [-.4, -.15, .1].forEach(x => mesh(new THREE.BoxGeometry(.2, .14, .3), M('#f6efe4'), x, 1.15, -.1, ch));
  mesh(new THREE.CylinderGeometry(.08, .08, .22, 10), M('#86a0de'), .5, 1.19, -.12, ch); mesh(new THREE.SphereGeometry(.1, 8, 6), M('#f0c75a'), .45, 1.14, .15, ch);
  ch.position.set(7.2, 0, -6.3); room.add(ch); RU.boxes.push({ x: 7.2, z: -6.3, hx: .8, hz: .4 });
  // 장난감 선반과 인형들 (오른쪽 벽 앞쪽)
  const sh2 = new THREE.Group(); mesh(new THREE.BoxGeometry(1.8, 1.3, .45), M('#e3d4c0'), 0, .65, 0, sh2); [.45, .9].forEach(y => mesh(new THREE.BoxGeometry(1.7, .05, .4), M('#cbb79c'), 0, y, .02, sh2));
  const plush = (x, y, c) => { mesh(new THREE.SphereGeometry(.15, 10, 8), M(c), x, y + .15, .05, sh2); mesh(new THREE.SphereGeometry(.11, 10, 8), M(c), x, y + .36, .05, sh2); [-1, 1].forEach(s => mesh(new THREE.SphereGeometry(.045, 6, 4), M(c), x + .08 * s, y + .46, .05, sh2)); };
  plush(-.55, .47, '#cf9a70'); plush(0, .47, '#efe8de'); plush(.55, .47, '#e8a7b6'); plush(-.3, .92, '#b3a0e0');
  [['#e8907c', .2], ['#86a0de', .4], ['#f0c75a', .6]].forEach(([c, x]) => mesh(new THREE.BoxGeometry(.16, .16, .16), M(c), x, 1.0, .05, sh2));
  sh2.position.set(RW - .4, 0, 3.2); sh2.rotation.y = -Math.PI / 2; room.add(shadows(sh2)); RU.boxes.push({ x: RW - .4, z: 3.2, hx: .3, hz: .95 });
  // 가족 소파 (스크린을 바라봐요) + 흔들의자
  const sofa = new THREE.Group(), sc2 = '#e3c7b8';
  mesh(new THREE.BoxGeometry(3, .45, 1.05), M(sc2), 0, .3, 0, sofa); mesh(new THREE.BoxGeometry(3, .75, .3), M(sc2), 0, .7, .4, sofa);
  [-1.5, 1.5].forEach(x => mesh(new THREE.BoxGeometry(.3, .62, 1.05), M(sc2), x, .45, 0, sofa));
  [-.7, .7].forEach(x => mesh(new THREE.BoxGeometry(1.25, .14, .85), M('#efd9cc'), x, .58, -.05, sofa));
  mesh(new THREE.BoxGeometry(.45, .42, .14), M('#f0c75a'), -.95, .82, .2, sofa); mesh(new THREE.BoxGeometry(.45, .42, .14), M('#a9c9e8'), .95, .82, .2, sofa);
  sofa.position.set(0, 0, 2.4); room.add(sofa); kkSwap(sofa, ['couch_pillows', 3.2, Math.PI]); RU.boxes.push({ x: 0, z: 2.4, hx: 1.65, hz: .6 });
  const rk = itemMesh('rocking'); rk.scale.setScalar(1.25); rk.position.set(4.6, 0, 2.2); rk.rotation.y = Math.PI * .88; room.add(rk); RU.boxes.push({ x: 4.6, z: 2.2, hx: .45, hz: .45 });
  mesh(new THREE.BoxGeometry(.5, .15, .45), M('#e8a7b6'), 4.6, .66, 2.2, room).rotation.y = Math.PI * .88;
  // 구름 러그, 큰 곰인형, 기린 키재기, 신발, 블록, 쿠션
  [[0, 0, 1.9], [1.4, .3, 1.4], [-1.4, .25, 1.45], [.3, -.9, 1.3]].forEach(([x, z, r]) => mesh(new THREE.CylinderGeometry(r, r, .03, 28), M('#f4f0ea'), x, .02, -.6 + z, room));
  const bigBear = itemMesh('bear'); bigBear.scale.setScalar(2.2); bigBear.position.set(-8.4, 0, 4.6); bigBear.rotation.y = Math.PI * .7; room.add(bigBear); RU.boxes.push({ x: -8.4, z: 4.6, hx: .55, hz: .55 });
  const gir = new THREE.Group(); mesh(new THREE.BoxGeometry(.5, 2.4, .04), M('#f0c75a'), 0, 1.2, 0, gir); for (let k = 0; k < 7; k++) mesh(new THREE.BoxGeometry(.12, .1, .02), M('#c9946c'), (k % 2 ? .1 : -.12), .3 + k * .3, .03, gir); mesh(new THREE.SphereGeometry(.2, 10, 8), M('#f0c75a'), 0, 2.5, 0, gir);
  gir.position.set(-RW + .12, 0, 2.6); gir.rotation.y = Math.PI / 2; room.add(gir);
  const sh3 = itemMesh('shoe'); sh3.position.set(2.2, 0, .4); room.add(sh3);
  ['#e8907c', '#86a0de', '#8cc4af', '#f0c75a'].forEach((c, i) => { const b = mesh(new THREE.BoxGeometry(.26, .26, .26), M(c), -2.4 + (i % 2) * .3, .13 + Math.floor(i / 2) * .26, .2, room); b.rotation.y = i * .3; });
  mesh(new THREE.CylinderGeometry(.42, .45, .32, 20), M('#b3a0e0'), -3.2, .16, 2.6, room);
  // 열기구 모빌
  const hb = new THREE.Group(); mesh(new THREE.SphereGeometry(.45, 14, 12), S('#e8a7b6'), 0, 0, 0, hb); mesh(new THREE.BoxGeometry(.24, .2, .24), M('#b08a6c'), 0, -.68, 0, hb); [-1, 1].forEach(s => mesh(new THREE.CylinderGeometry(.008, .008, .38, 3), M('#6a4e3e'), .1 * s, -.46, 0, hb));
  hb.position.set(6.2, 4.2, -2); room.add(hb); RU.balloon = hb;
  // 출산 가방 (막달)
  const bag = new THREE.Group(); mesh(new THREE.BoxGeometry(1, .7, .5), M('#e8907c'), 0, .35, 0, bag); mesh(new THREE.TorusGeometry(.25, .04, 6, 12, Math.PI), M('#b8644f'), 0, .7, 0, bag);
  bag.position.set(2.4, 0, RD - .9); room.add(bag); RU.bag = bag;
  mesh(new THREE.BoxGeometry(1.6, .03, .9), M('#c9b8f2'), 0, .02, RD - .6, room);
  [[-5, 3.6, -2], [5, 3.6, -2], [0, 3.6, 3.5]].forEach(([x, y, z]) => { const l = new THREE.PointLight('#ffdcae', .5, 13, 2); l.position.set(x, y, z); room.add(l); });
  shadows(room);
  RU.frames.forEach(f => { f.pic.castShadow = false; });
}
const ROOM_DOOR = { x: ROOM.x, z: ROOM.z + RD - .9 };
let inRoom = null;
function dressRoom(rec) {
  try { refreshWeekBook(rec); } catch { }
  const h = rec.data, { w, left } = weekInfo(h.due);
  RU.wallMat.color.set(WALLS[h.wall] || WALLS.cream); RU.floorMat.color.set(FLOORS[h.floor] || FLOORS.oak);
  RU.crib.visible = true; RU.mobile.visible = w >= 20; RU.bag.visible = w >= 37;
  const g = RU.winC.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 160), p = Math.min(1, Math.max(0, (w - 12) / 28));
  gr.addColorStop(0, `hsl(${230 - p * 30},${40 + p * 20}%,${28 + p * 40}%)`); gr.addColorStop(1, `hsl(${20 + p * 15},75%,${55 + p * 15}%)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 160); g.fillStyle = '#f0c75a'; g.beginPath(); g.arc(70, 150 - p * 110, 18, 0, 7); g.fill(); RU.winT.needsUpdate = true;
  const c = RU.calC.getContext('2d'); c.fillStyle = '#fbf6ee'; c.fillRect(0, 0, 200, 220); c.fillStyle = '#e2826b'; c.fillRect(0, 0, 200, 56);
  c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = '30px "Jua", sans-serif'; const bi = bornInfo(h); c.fillText(bi ? `${h.nick} 태어난 지` : `${h.nick} 만나는 날`, 100, 40);
  c.fillStyle = '#3a2f45'; c.font = '62px "Jua", sans-serif'; c.fillText(bi ? `D+${bi.days}` : ddayText(h.due), 100, 135); c.font = '26px "Jua", sans-serif'; c.fillStyle = '#7a6e80'; c.fillText(bi ? (bi.next ? `${bi.next[1]}까지 ${bi.next[0] - bi.days}일` : '사랑해') : left >= 0 ? `${w}주 · ${sizeOf(w)}만큼` : '곧 만나요', 100, 190); RU.calT.needsUpdate = true;
  RU.frames.forEach(f => { f.pic.material.map = f.defTex; f.pic.material.needsUpdate = true; f.photo = null; });
  loadPhotos(rec); memBuild(rec);
}

/* ---------- 입점 가게 안: 진열대 · 상품 카드 · 가족 선물 추천 · 아기방에 걸기 · 쿠폰 ----------
   브랜드가 들어오면 SHOP_DATA에 상품만 채우면 돼요. url은 브랜드 스토어 상품 주소, 사진은 /shops/<id>/ 폴더에 넣어요. */
// 동네 가게들도 들어갈 수 있어요 (메뉴판이 상품 카드예요)
const PLACE = (id, name, theme, color, greet, items) => ({ id, brand: name, place: true, label: '동네 가게', tier: 'standard', theme, color, greet, products: items.map(([n, pr, shape, c], k) => ({ key: id + k, name: n, price: pr, shape, color: c, desc: '' })) });
Object.assign(SHOP_DATA, {
  '카페 별빛': PLACE('pl-cafe', '카페 별빛', 'cafe', '#c9946c', '어서 오세요! 디카페인도 있어요 ☕', [['디카페인 라떼', '5,500원', 'bottle', '#e8d2b8'], ['생강차', '5,000원', 'bowl', '#f0c75a'], ['딸기우유', '5,800원', 'bottle', '#f3c7cf'], ['당근 케이크', '6,500원', 'cake', '#e8b878']]),
  '구름빵 베이커리': PLACE('pl-bakery', '구름빵 베이커리', 'bakery', '#e8c26e', '갓 구운 구름빵 나왔어요! 🍞', [['구름빵', '3,000원', 'cake', '#f6efe4'], ['우유 식빵', '4,500원', 'box', '#e8c27a'], ['딸기 케이크', '28,000원', 'cake', '#f3c7cf'], ['소금빵', '2,800원', 'bowl', '#d9a05a']]),
  '꽃집 봄': PLACE('pl-flower', '꽃집 봄', 'flower', '#ec9fb6', '아기방에 놓을 꽃 골라 드릴게요 🌷', [['튤립 한 다발', '18,000원', 'gift', '#e88aa0'], ['안개꽃', '15,000원', 'heart', '#f6f1ea'], ['미니 화분', '9,000원', 'bowl', '#8cc4af'], ['출산 축하 꽃바구니', '45,000원', 'gift', '#f0c75a']]),
  '아이스크림 가게': PLACE('pl-ice', '아이스크림 가게', 'icecream', '#f0b8c8', '오늘의 맛은 딸기 요거트예요 🍦', [['딸기 요거트', '4,000원', 'cake', '#f3c7cf'], ['바닐라', '3,500원', 'cake', '#fff3c8'], ['민트 초코', '4,000원', 'cake', '#c9e6d6'], ['과일 셔벗', '4,500원', 'cake', '#ff9a8a']]),
  '그림책 도서관': PLACE('pl-lib', '그림책 도서관', 'library', '#8fa6dc', '쉿, 조용히 읽어요. 태교 동화는 왼쪽에 있어요 📚', [['태교 동화', '열람', 'book', '#8fa6dc'], ['첫 그림책', '열람', 'book', '#f0c75a'], ['자장가 동요집', '열람', 'book', '#e8a7b6']]),
  '키즈카페 뭉게': PLACE('pl-kids', '키즈카페 뭉게', 'kidscafe', '#a9c9e8', '백일 지나면 꼭 놀러 오세요! 🎈', [['자유 이용권', '12,000원', 'star', '#a9c9e8'], ['생일 파티룸', '80,000원', 'gift', '#f3c7cf'], ['부모 음료', '3,000원', 'bottle', '#e8d2b8']]),
  '동네 약국': PLACE('pl-pharm', '동네 약국', 'pharmacy', '#7cc2a8', '임산부 영양제 상담해 드려요 💊', [['엽산', '18,000원', 'bottle', '#7cc2a8'], ['철분제', '22,000원', 'box', '#e8a7b6'], ['아기 체온계', '35,000원', 'bottle', '#f6efe4'], ['튼살 크림', '24,000원', 'bowl', '#f3e7d4']]),
  '반찬가게': PLACE('pl-banchan', '반찬가게', 'banchan', '#e8c26e', '오늘 미역국 끓였어요. 산모님들 꼭 드세요 🍲', [['산모 미역국', '9,000원', 'bowl', '#5a8f4a'], ['소고기 장조림', '12,000원', 'bowl', '#8a5e40'], ['이유식 재료 세트', '15,000원', 'box', '#e8b878']]),
  '거리 안내소': PLACE('pl-info', '거리 안내소', 'info', '#8fa6dc', '무엇을 도와드릴까요? 입점 문의도 받아요 😊', [['거리 안내도', '무료', 'card', '#8fa6dc'], ['입점 안내서', '무료', 'card', '#f0c75a']]),
  '빈 가게': PLACE('vacant', '빈 가게', 'vacant', '#d8cbb8', '여기 새 가게 자리예요. 입점 문의 환영해요!', [])
});
SHOP_DATA['콩알 옷가게'] = PLACE('pl-closet', '콩알 옷가게', 'closet', '#f3a6c0', '어서 오세요! 마음에 드는 옷을 골라 입어 보세요 👗', []); SHOP_DATA['콩알 옷가게'].staff = '옷가게 언니';
Object.entries({ '육아용품 플래그십': 'stroller', '유아 가구 쇼룸': 'crib', '산후조리원 홍보관': 'postnatal', '사진관': 'studio', '키즈 헤어': 'salon', '돌잔치 홀': 'banquet', '수유·이유식': 'kitchen', '문구·선물': 'cards', '장난감 가게': 'toys', '손뜨개 공방': 'yarn' }).forEach(([n, t]) => { SHOP_DATA[n].theme = t; });
// 아직 실제 입점한 가게가 없어요: 예시 가게의 가격·쿠폰은 숨겨서 진짜 판매로 오해하지 않게 (입점하면 real: true)
for (const sd of Object.values(SHOP_DATA)) if (!sd.real) { delete sd.coupon; (sd.products || []).forEach(p => { p.price = ''; }); }
const productIndex = {};   // 'sample:p1' -> { shop, p }
for (const [shopName, sd] of Object.entries(SHOP_DATA)) { sd.name = shopName; sd.products.forEach(p => { productIndex[sd.id + ':' + p.key] = { shop: sd, p }; }); }
// 상품 그림 (가게마다 다른 모양)
const rr = (g, x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
const SHAPES = {
  stroller(g, cx, top, bw, bh, c) { g.fillStyle = c; g.beginPath(); g.arc(cx - bw * .05, top + bh * .45, bw * .55, Math.PI, Math.PI * 1.85); g.lineTo(cx - bw * .05, top + bh * .45); g.closePath(); g.fill(); g.stroke(); rr(g, cx - bw * .6, top + bh * .45, bw * 1.1, bh * .22, 14); g.fill(); g.stroke(); g.strokeStyle = '#4a4450'; g.lineWidth = 6; g.beginPath(); g.moveTo(cx + bw * .5, top + bh * .5); g.lineTo(cx + bw * .75, top + bh * .1); g.stroke(); g.fillStyle = '#3a3440'; [-.4, .35].forEach(d => { g.beginPath(); g.arc(cx + d * bw, top + bh * .85, bw * .14, 0, 7); g.fill(); }); },
  seat(g, cx, top, bw, bh, c) { g.fillStyle = c; rr(g, cx - bw * .45, top + bh * .05, bw * .9, bh * .55, 30); g.fill(); g.stroke(); rr(g, cx - bw * .55, top + bh * .5, bw * 1.1, bh * .35, 24); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.5)'; rr(g, cx - bw * .28, top + bh * .18, bw * .56, bh * .45, 20); g.fill(); },
  bottle(g, cx, top, bw, bh, c) { g.fillStyle = '#f3e7d4'; rr(g, cx - bw * .12, top, bw * .24, bh * .14, 10); g.fill(); g.stroke(); g.fillStyle = c; rr(g, cx - bw * .25, top + bh * .12, bw * .5, bh * .12, 8); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.9)'; rr(g, cx - bw * .3, top + bh * .24, bw * .6, bh * .72, 20); g.fill(); g.stroke(); g.fillStyle = c; g.globalAlpha = .45; rr(g, cx - bw * .3, top + bh * .55, bw * .6, bh * .41, 18); g.fill(); g.globalAlpha = 1; },
  box(g, cx, top, bw, bh, c) { g.fillStyle = c; rr(g, cx - bw * .55, top + bh * .2, bw * 1.1, bh * .75, 16); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(cx - bw * .55, top + bh * .42, bw * 1.1, bh * .06); rr(g, cx - bw * .15, top + bh * .5, bw * .3, bh * .08, 6); g.fill(); },
  bowl(g, cx, top, bw, bh, c) { g.fillStyle = c; g.beginPath(); g.ellipse(cx, top + bh * .5, bw * .65, bh * .14, 0, 0, 7); g.fill(); g.stroke(); g.beginPath(); g.moveTo(cx - bw * .65, top + bh * .5); g.quadraticCurveTo(cx, top + bh * 1.15, cx + bw * .65, top + bh * .5); g.fill(); g.stroke(); g.fillStyle = 'rgba(255,255,255,.6)'; g.beginPath(); g.ellipse(cx, top + bh * .5, bw * .5, bh * .08, 0, 0, 7); g.fill(); },
  crib(g, cx, top, bw, bh, c) { g.fillStyle = c; g.fillRect(cx - bw * .75, top + bh * .15, bw * .1, bh * .8); g.fillRect(cx + bw * .65, top + bh * .15, bw * .1, bh * .8); g.fillRect(cx - bw * .7, top + bh * .3, bw * 1.4, bh * .07); g.fillRect(cx - bw * .7, top + bh * .72, bw * 1.4, bh * .1); for (let k = 1; k < 9; k++) g.fillRect(cx - bw * .7 + k * bw * 1.4 / 9 - 3, top + bh * .3, 6, bh * .45); g.fillStyle = '#fbe3ea'; g.fillRect(cx - bw * .65, top + bh * .62, bw * 1.3, bh * .1); },
  room(g, cx, top, bw, bh, c) { g.fillStyle = c; rr(g, cx - bw * .7, top + bh * .05, bw * 1.4, bh * .9, 18); g.fill(); g.stroke(); g.fillStyle = '#fbf6ee'; rr(g, cx - bw * .55, top + bh * .5, bw * .8, bh * .3, 10); g.fill(); g.fillStyle = '#f3c7cf'; rr(g, cx - bw * .55, top + bh * .45, bw * .25, bh * .12, 8); g.fill(); g.fillStyle = '#cfe3ef'; rr(g, cx + bw * .1, top + bh * .15, bw * .45, bh * .3, 8); g.fill(); },
  heart(g, cx, top, bw, bh, c) { g.fillStyle = c; const y = top + bh * .3, r = bw * .32; g.beginPath(); g.moveTo(cx, y + bh * .62); g.bezierCurveTo(cx - r * 2.6, y + bh * .1, cx - r * 1.3, y - r * 1.3, cx, y); g.bezierCurveTo(cx + r * 1.3, y - r * 1.3, cx + r * 2.6, y + bh * .1, cx, y + bh * .62); g.fill(); g.stroke(); },
  camera(g, cx, top, bw, bh, c) { g.fillStyle = c; rr(g, cx - bw * .7, top + bh * .25, bw * 1.4, bh * .62, 18); g.fill(); g.stroke(); rr(g, cx - bw * .25, top + bh * .12, bw * .5, bh * .16, 8); g.fill(); g.stroke(); g.fillStyle = '#3a3440'; g.beginPath(); g.arc(cx, top + bh * .56, bw * .3, 0, 7); g.fill(); g.fillStyle = '#8fa6dc'; g.beginPath(); g.arc(cx, top + bh * .56, bw * .18, 0, 7); g.fill(); },
  card(g, cx, top, bw, bh, c) { g.fillStyle = c; rr(g, cx - bw * .6, top + bh * .1, bw * 1.2, bh * .85, 12); g.fill(); g.stroke(); g.fillStyle = '#fbf6ee'; rr(g, cx - bw * .45, top + bh * .22, bw * .9, bh * .6, 8); g.fill(); g.fillStyle = '#e8907c'; g.font = `${Math.round(bh * .16)}px "Jua", sans-serif`; g.textAlign = 'center'; g.fillText('♡', cx, top + bh * .6); },
  scissors(g, cx, top, bw, bh, c) { g.strokeStyle = '#4a4450'; g.lineWidth = 8; g.beginPath(); g.moveTo(cx - bw * .4, top + bh * .1); g.lineTo(cx + bw * .25, top + bh * .62); g.moveTo(cx + bw * .4, top + bh * .1); g.lineTo(cx - bw * .25, top + bh * .62); g.stroke(); g.fillStyle = c; g.lineWidth = 3; [-.3, .3].forEach(d => { g.beginPath(); g.arc(cx + d * bw, top + bh * .78, bw * .17, 0, 7); g.fill(); g.stroke(); }); },
  brush(g, cx, top, bw, bh, c) { g.fillStyle = c; rr(g, cx - bw * .1, top, bw * .2, bh * .65, 10); g.fill(); g.stroke(); g.fillStyle = '#5a4436'; g.beginPath(); g.moveTo(cx - bw * .16, top + bh * .65); g.quadraticCurveTo(cx, top + bh * 1.05, cx + bw * .16, top + bh * .65); g.fill(); },
  cake(g, cx, top, bw, bh, c) { g.fillStyle = '#fbf6ee'; rr(g, cx - bw * .6, top + bh * .55, bw * 1.2, bh * .38, 12); g.fill(); g.stroke(); g.fillStyle = c; rr(g, cx - bw * .42, top + bh * .28, bw * .84, bh * .3, 10); g.fill(); g.stroke(); g.fillStyle = '#f0c75a'; g.fillRect(cx - 4, top + bh * .1, 8, bh * .18); g.fillStyle = '#e8907c'; g.beginPath(); g.arc(cx, top + bh * .08, 8, 0, 7); g.fill(); },
  spoon(g, cx, top, bw, bh, c) { g.fillStyle = c; g.beginPath(); g.ellipse(cx, top + bh * .2, bw * .22, bh * .17, 0, 0, 7); g.fill(); g.stroke(); rr(g, cx - bw * .06, top + bh * .35, bw * .12, bh * .6, 8); g.fill(); g.stroke(); },
  gift(g, cx, top, bw, bh, c) { g.fillStyle = c; g.fillRect(cx - bw * .55, top + bh * .3, bw * 1.1, bh * .65); g.strokeRect(cx - bw * .55, top + bh * .3, bw * 1.1, bh * .65); g.fillStyle = '#e8907c'; g.fillRect(cx - bw * .08, top + bh * .3, bw * .16, bh * .65); g.beginPath(); g.ellipse(cx - bw * .2, top + bh * .22, bw * .2, bh * .09, -.4, 0, 7); g.ellipse(cx + bw * .2, top + bh * .22, bw * .2, bh * .09, .4, 0, 7); g.fill(); }
};
const prodTexCache = {};
function productCanvas(p, w = 256, h = 300) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = '#fbf6ee'; g.fillRect(0, 0, w, h);
  const cx = w / 2, top = h * .16, bw = w * .52, bh = h * .58;
  g.fillStyle = p.color; g.strokeStyle = 'rgba(90,70,60,.35)'; g.lineWidth = 3;
  if (p.shape === 'bear') { [[0, .42, .3], [-.3, .18, .12], [.3, .18, .12]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(cx + dx * w * .6, top + dy * h, r * w * .6, 0, 7); g.fill(); g.stroke(); }); g.fillStyle = '#3a2f3a'; [-.1, .1].forEach(d => { g.beginPath(); g.arc(cx + d * w * .6, top + .38 * h, 5, 0, 7); g.fill(); }); g.beginPath(); g.arc(cx, top + .47 * h, 6, 0, 7); g.fill(); }
  else if (p.shape === 'rattle') { g.beginPath(); g.arc(cx, top + bh * .3, bw * .38, 0, 7); g.fill(); g.stroke(); g.fillRect(cx - 9, top + bh * .55, 18, bh * .45); g.strokeRect(cx - 9, top + bh * .55, 18, bh * .45); }
  else if (p.shape === 'book') { g.fillRect(cx - bw * .55, top + bh * .1, bw * 1.1, bh * .85); g.strokeRect(cx - bw * .55, top + bh * .1, bw * 1.1, bh * .85); g.fillStyle = '#2b2a33'; for (let k = 0; k < 4; k++) g.fillRect(cx - bw * .4 + k * bw * .22, top + bh * .3, bw * .12, bh * .45); }
  else if (p.shape && SHAPES[p.shape]) { g.save(); SHAPES[p.shape](g, cx, top, bw, bh, p.color); g.restore(); }
  else if (p.shape === 'star') { g.beginPath(); for (let i = 0; i < 10; i++) { const r = (i % 2 ? .45 : 1) * bw * .7, a = i / 10 * Math.PI * 2 - Math.PI / 2; const x = cx + Math.cos(a) * r, y = top + bh * .5 + Math.sin(a) * r; i ? g.lineTo(x, y) : g.moveTo(x, y); } g.closePath(); g.fill(); g.stroke(); }
  else {
    g.beginPath(); g.moveTo(cx - bw * .22, top); g.lineTo(cx - bw * .55, top + bh * .12); g.lineTo(cx - bw * .78, top + bh * .32); g.lineTo(cx - bw * .5, top + bh * .42); g.lineTo(cx - bw * .45, top + bh); g.lineTo(cx + bw * .45, top + bh); g.lineTo(cx + bw * .5, top + bh * .42); g.lineTo(cx + bw * .78, top + bh * .32); g.lineTo(cx + bw * .55, top + bh * .12); g.lineTo(cx + bw * .22, top);
    g.quadraticCurveTo(cx, top + bh * .16, cx - bw * .22, top); g.closePath(); g.fill(); g.stroke();
    g.save(); g.clip();
    if (p.pat === 'dot') { g.fillStyle = 'rgba(232,130,120,.55)'; for (let y = top; y < top + bh; y += 22) for (let x = cx - bw; x < cx + bw; x += 22) { g.beginPath(); g.arc(x + (y / 22 % 2) * 11, y, 4, 0, 7); g.fill(); } }
    if (p.pat === 'stripe') { g.fillStyle = 'rgba(255,255,255,.6)'; for (let y = top; y < top + bh; y += 18) g.fillRect(0, y, w, 7); }
    if (p.pat === 'cloud') { g.fillStyle = 'rgba(255,255,255,.85)'; [[-.2, .45], [.2, .7], [-.05, .85]].forEach(([dx, dy]) => { const x = cx + dx * bw, y = top + dy * bh; [[0, 0, 12], [12, -5, 14], [26, 0, 11]].forEach(([a, b, r]) => { g.beginPath(); g.arc(x + a - 13, y + b, r, 0, 7); g.fill(); }); }); }
    g.restore();
  }
  g.fillStyle = '#3a2f45'; g.textAlign = 'center'; g.font = `${Math.round(h * .075)}px "Jua", sans-serif`; g.fillText(p.name, cx, h * .86);
  g.fillStyle = '#c9614a'; g.font = `${Math.round(h * .065)}px "Jua", sans-serif`; g.fillText(p.price || '', cx, h * .95);
  return c;
}
const productTex = p => { const k = p.key + p.color + (p.shape || ''); if (!prodTexCache[k]) prodTexCache[k] = new THREE.CanvasTexture(productCanvas(p)); return prodTexCache[k]; };
// 옷걸이에 걸린 옷 (가게 진열 · 아기방 브랜드 소품 공용)
function onesieMesh(p) {
  const g = new THREE.Group(), c = productCanvas({ ...p, name: '', price: '' }, 200, 200);
  const cloth = mesh(new THREE.PlaneGeometry(.75, .75), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), transparent: true, alphaTest: .1, side: THREE.DoubleSide, roughness: .9 }), 0, 1.25, 0, g);
  mesh(new THREE.TorusGeometry(.17, .02, 6, 12, Math.PI), M('#b08a6c'), 0, 1.55, 0, g);
  mesh(new THREE.CylinderGeometry(.015, .015, .14, 4), M('#b08a6c'), 0, 1.68, 0, g);
  g.userData.cloth = cloth; return g;
}
const SHOP = { x: 1000, z: 0, w: 8, d: 6 };
const shopRoom = new THREE.Group(); shopRoom.position.set(SHOP.x, 0, SHOP.z); scene.add(shopRoom);
const SU = { walls: [], boards: [], boxes: [], seats: [], anim: [], npc: null, screen: null, hero: null, photo: null };
const SHOP_DOOR = { x: SHOP.x, z: SHOP.z + SHOP.d - .9 };
let curShop = null, curShopDoor = null;
function rack(x, z, len, parent) { mesh(new THREE.CylinderGeometry(.03, .03, len, 6), M('#b08a6c'), x, 1.75, z, parent).rotation.z = Math.PI / 2; [-len / 2 + .1, len / 2 - .1].forEach(o => mesh(new THREE.CylinderGeometry(.04, .05, 1.75, 6), M('#b08a6c'), x + o, .88, z, parent)); mesh(new THREE.BoxGeometry(len + .2, .06, .5), M('#b08a6c'), x, .03, z, parent); SU.boxes.push({ x, z, hx: len / 2 + .15, hz: .35 }); }
function wallSlots(n, W, Dd) {
  // 뒷벽 → 왼쪽 벽 → 오른쪽 벽 순서로 고르게
  const back = Math.min(n, Math.max(1, Math.floor(W * 2 / 3.4))), sides = n - back, perSide = Math.ceil(sides / 2), out = [];
  for (let i = 0; i < back; i++) out.push([-W + (i + .5) * (W * 2 / back), -Dd + .03, 0]);
  for (let i = 0; i < perSide && out.length < n; i++) out.push([-W + .03, -Dd + 1.6 + i * ((Dd * 2 - 4) / Math.max(1, perSide - 1 || 1)), Math.PI / 2]);
  for (let i = 0; i < perSide && out.length < n; i++) out.push([W - .03, -Dd + 1.6 + i * ((Dd * 2 - 4) / Math.max(1, perSide - 1 || 1)), -Math.PI / 2]);
  return out;
}
/* ---------- 가게마다 다른 분위기: 벽·바닥 색과 그 가게다운 소품 ---------- */
const TB = (R, x, y, z, w, h, d, c) => { const o = mesh(new THREE.BoxGeometry(w, h, d), M(c), x, y, z, R); return o; };
const TC2 = (R, x, y, z, rt, rb, h, c, seg = 14) => mesh(new THREE.CylinderGeometry(rt, rb, h, seg), M(c), x, y, z, R);
const TS = (R, x, y, z, r, c, lit) => mesh(new THREE.SphereGeometry(r, 10, 8), lit ? S(c, { emissive: c, emissiveIntensity: .5 }) : S(c), x, y, z, R);
const block = (x, z, hx, hz) => SU.boxes.push({ x, z, hx, hz });
function themeChair(R, x, z, ry, col = '#c99a7a') { const ch = new THREE.Group(); TB(ch, 0, .47, 0, .48, .06, .48, col); TB(ch, 0, .74, -.21, .48, .5, .06, col); [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2]].forEach(([a, b]) => TB(ch, a, .23, b, .05, .46, .05, '#8a5e40')); ch.position.set(x, 0, z); ch.rotation.y = ry; R.add(ch); SU.seats.push({ x: SHOP.x + x, z: SHOP.z + z, ry: ry + Math.PI, h: .5 }); }
function roundTable(R, x, z, top = '#fbf6ee', chairs = 2, col) { TC2(R, x, .76, z, .55, .55, .06, top, 18); TC2(R, x, .38, z, .06, .18, .76, '#8a5e40', 8); block(x, z, .5, .5); if (chairs > 0) themeChair(R, x, z - 1, 0, col); if (chairs > 1) themeChair(R, x, z + 1, Math.PI, col); }
function shelfUnit(R, x, z, w, h, ry, col, fill) {
  const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; R.add(g);
  TB(g, 0, h / 2, -.2, w, h, .06, col); [-w / 2, w / 2].forEach(a => TB(g, a, h / 2, 0, .06, h, .45, col));
  const rows = Math.max(2, Math.round(h / .55)); for (let k = 0; k <= rows; k++) TB(g, 0, .1 + k * (h - .15) / rows, 0, w, .05, .45, col);
  for (let k = 0; k < rows; k++) fill(g, .13 + k * (h - .15) / rows, w);
  return g;
}
const THEMES = {
  // 동네 가게들
  cafe: { wall: '#efe0cc', floor: '#9a6a48', own: true, sign: true, build(R, W, Dd) {
    TB(R, -W + 3.5, .55, -Dd + 1.4, 5, 1.1, .9, '#7a5038'); TB(R, -W + 3.5, 1.12, -Dd + 1.4, 5.2, .07, 1, '#efe4d4'); block(-W + 3.5, -Dd + 1.4, 2.6, .5);
    TB(R, -W + 2, 1.5, -Dd + 1.3, .8, .7, .5, '#c9cdd6'); for (let k = 0; k < 4; k++) TC2(R, -W + 3.2 + k * .4, 1.24, -Dd + 1.6, .09, .07, .18, ['#fbf6ee', '#f3c7cf', '#b9cdee', '#f6dc9e'][k], 10);
    const mb = signMesh(['☕ 오늘의 커피', '디카페인 라떼 · 바닐라 라떼 · 생강차'], 4.4, 1.3, '#3a3440', '#fbf3e6'); mb.position.set(-W + 3.5, 2.9, -Dd + .05); R.add(mb);
    [[-1.5, 1], [1.8, -1.5], [2.2, 2.4], [-3.8, 3]].forEach(([x, z]) => roundTable(R, x, z));
    for (let k = 0; k < 4; k++) { TC2(R, -4 + k * 3, 2.9, -.5 + (k % 2) * 2, .25, .05, .3, '#e2826b'); TS(R, -4 + k * 3, 2.72, -.5 + (k % 2) * 2, .09, '#fff0c8', true); }
  } },
  bakery: { wall: '#f6e6c8', floor: '#e8d8b8', own: true, build(R, W, Dd) {
    [-4.5, 0, 4.5].forEach(x => shelfUnit(R, x, -Dd + .4, 3.6, 2, 0, '#b07e57', (g, y, w) => { for (let k = 0; k < 6; k++) { const b = mesh(new THREE.SphereGeometry(.18, 10, 8), M(['#d9a05a', '#c98a40', '#e8c27a'][k % 3]), -w / 2 + .35 + k * (w - .5) / 5, y + .16, .02, g); b.scale.set(1.6, .8, 1); } }));
    TB(R, -W + 1.4, 1, 0, 1.6, 2, 2.4, '#8a5e40'); TB(R, -W + 2.22, 1, 0, .04, 1, 1.4, '#ff9a4d'); mesh(new THREE.PlaneGeometry(1.3, .8), new THREE.MeshBasicMaterial({ color: '#ffb060', toneMapped: false }), -W + 2.24, 1, 0, R).rotation.y = Math.PI / 2; block(-W + 1.4, 0, .9, 1.3);
    const gl = new THREE.MeshStandardMaterial({ color: '#dff0ff', transparent: true, opacity: .35 }); mesh(new THREE.BoxGeometry(3.4, .8, 1), gl, -1, 1.3, 1.2, R); TB(R, -1, .45, 1.2, 3.4, .9, 1, '#f1e9de'); block(-1, 1.2, 1.8, .6);
    for (let k = 0; k < 6; k++) { TC2(R, -2.4 + k * .55, 1.02, 1.2, .2, .22, .12, '#fbf6ee'); TS(R, -2.4 + k * .55, 1.16, 1.2, .14, ['#f3c7cf', '#e8c27a', '#c98a40'][k % 3]); }
    roundTable(R, 3.5, 2.4, '#fbf6ee', 2, '#e8c27a');
  } },
  closet: { wall: '#fbe6ec', floor: '#efe2d6', own: true, sign: true, build(R, W, Dd) {
    // 뒤쪽 벽: 큰 금테 거울 + 간판
    TB(R, 0, 2.0, -Dd + .12, 3.4, 3.4, .1, '#e8c35a'); mesh(new THREE.PlaneGeometry(3.0, 3.0), S('#dfeef6', { metalness: .6, roughness: .08 }), 0, 2.0, -Dd + .18, R);
    const sg = signMesh(['👗 콩알 옷가게', '입어 보고 마음에 들면 담아 가세요 · 모두 무료'], 4.6, .9, '#fff6f0', '#c2456e'); sg.position.set(-W + 3.2, 2.9, -Dd + .06); R.add(sg);
    // 양쪽 벽: 옷걸이 봉에 걸린 옷들
    const C = ['#f7b6c8', '#9edbc8', '#f6d26b', '#c9b4f0', '#a9cdf0', '#e8d2b0', '#f08aa0', '#ffffff', '#6f93c6', '#d9534f'];
    [-1, 1].forEach(sd => { const x = sd * (W - .5); TB(R, x, 2.1, 0, .06, .06, Dd * 1.5, '#c9a24a'); [-Dd * .75, Dd * .75].forEach(z => TB(R, x, 1.05, z, .06, 2.1, .06, '#c9a24a'));
      for (let k = 0; k < 13; k++) { const z = -Dd * .7 + k * Dd * 1.4 / 12, c = C[(k + (sd > 0 ? 3 : 0)) % C.length]; const t = TC2(R, x, 1.55, z, .1, .2, .9, c, 8); t.scale.set(.35, 1, 1); TB(R, x, 2.02, z, .02, .12, .02, '#9a9aa8'); }
      block(x, 0, .4, Dd * .78); });
    // 가운데: 둥근 단 위 마네킹 3명
    TC2(R, 0, .15, .6, 2.2, 2.3, .3, '#ffffff', 28); block(0, .6, 2.2, 2.2);
    ['2110k0ba', '0320' + '4d97', '1240' + 'e3' + '1' + '5'].forEach((look, i) => { const q = new THREE.Group(); buildBody({ look }, q); q.position.set(-1.2 + i * 1.2, .3, .6 + (i === 1 ? -.5 : 0)); q.rotation.y = (1 - i) * .4; R.add(q); });
    // 탈의실 2칸 (커튼)
    [-1, 1].forEach(sd => { const x = sd * (W - 2.6), z = -Dd + 1.2; TB(R, x, 1.4, z + 1.05, 1.6, 2.8, .05, sd > 0 ? '#e8789a' : '#9edbc8'); TB(R, x, 2.85, z + .5, 1.8, .1, 1.2, '#c9a24a'); TB(R, x - .85, 1.4, z + .5, .06, 2.8, 1.1, '#fff6f0'); TB(R, x + .85, 1.4, z + .5, .06, 2.8, 1.1, '#fff6f0'); block(x, z + .5, .95, .65); });
    // 소파 · 신발 진열대 · 모자 진열대
    TB(R, W - 2.6, .45, Dd - 2.4, 2.2, .5, .9, '#f6c1cf'); TB(R, W - 2.6, .9, Dd - 2.0, 2.2, .6, .2, '#f6c1cf'); block(W - 2.6, Dd - 2.3, 1.2, .6);
    TB(R, -W + 2.4, .5, Dd - 2.6, 2.4, 1, .7, '#fff6f0'); for (let k = 0; k < 5; k++) { const sh = mesh(new THREE.SphereGeometry(.16, 8, 6), M(['#ffffff', '#e8534a', '#ffd43b', '#8a5a3c', '#f6a6c0'][k]), -W + 1.5 + k * .45, 1.08, Dd - 2.6, R); sh.scale.set(.8, .55, 1.4); } block(-W + 2.4, Dd - 2.6, 1.3, .45);
    for (let k = 0; k < 4; k++) { TC2(R, -W + 1.3 + k * .75, .7, -1.2, .05, .08, 1.4, '#c9a24a', 6); const h = mesh(new THREE.SphereGeometry(.24, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(['#e8789a', '#f6d26b', '#3e5a9a', '#d9534f'][k]), -W + 1.3 + k * .75, 1.42, -1.2, R); }
    block(-W + 2.4, -1.2, 1.6, .3);
  }, enter() { setTimeout(() => { if (curShop && curShop.theme === 'closet') openCloset('shop'); }, 900); } },
  flower: { wall: '#e6efe0', floor: '#c9c2b4', own: true, build(R, W, Dd) {
    for (let r = 0; r < 2; r++) for (let k = 0; k < 7; k++) { const x = -5.4 + k * 1.8, z = -Dd + 1 + r * 1.3; TC2(R, x, .35 + r * .25, z, .35, .28, .7 + r * .5, '#8a9aa8'); for (let f = 0; f < 6; f++) { const a = f / 6 * 6.28; TC2(R, x + Math.cos(a) * .15, .9 + r * .5, z + Math.sin(a) * .15, .02, .02, .7, '#5a8f4a', 4); TS(R, x + Math.cos(a) * .18, 1.28 + r * .5, z + Math.sin(a) * .18, .13, ['#e88aa0', '#f0c75a', '#f6f1ea', '#b6a6e0', '#ff9a4d'][(k + f) % 5]); } }
    block(0, -Dd + 1.6, 6.6, 1.1);
    [[-4, 1.8], [-1.5, 3], [1.5, .8]].forEach(([x, z], i) => { TB(R, x, .4, z, 1.6, .8, .9, '#b07e57'); block(x, z, .85, .5); for (let k = 0; k < 4; k++) { const bq = itemMesh(i % 2 ? 'flower' : 'tulip'); bq.scale.setScalar(.7); bq.position.set(x - .55 + k * .37, .8, z); R.add(bq); } });
    for (let k = 0; k < 5; k++) { TC2(R, -4 + k * 2, 3.1, 2, .01, .01, .8, '#6a5a4a', 4); TC2(R, -4 + k * 2, 2.6, 2, .25, .18, .3, '#c9946c'); TS(R, -4 + k * 2, 2.45, 2, .32, '#5a9a5a'); }
  } },
  icecream: { wall: '#fde4ec', floor: '#cfeee0', own: true, build(R, W, Dd) {
    const gl = new THREE.MeshStandardMaterial({ color: '#e8f6ff', transparent: true, opacity: .4 });
    TB(R, -1, .5, -Dd + 1.6, 6, 1, 1.2, '#ffffff'); mesh(new THREE.BoxGeometry(6, .5, 1.2), gl, -1, 1.25, -Dd + 1.6, R); block(-1, -Dd + 1.6, 3.1, .7);
    for (let k = 0; k < 8; k++) { TC2(R, -3.6 + k * .75, 1.08, -Dd + 1.6, .28, .26, .16, '#b0a090'); TS(R, -3.6 + k * .75, 1.16, -Dd + 1.6, .27, ['#f3c7cf', '#fff3c8', '#c9e6d6', '#8a5e40', '#c9b8f2', '#ff9a8a', '#f6efe4', '#a9c9e8'][k]); }
    const cone = new THREE.Group(); mesh(new THREE.ConeGeometry(.6, 1.8, 16), M('#e8b878'), 0, 1.4, 0, cone).rotation.x = Math.PI; TS(cone, 0, 2.5, 0, .7, '#f3c7cf'); TS(cone, 0, 3.1, 0, .55, '#c9e6d6'); TS(cone, 0, 3.6, 0, .18, '#e2826b'); cone.position.set(-W + 1.5, 0, 2); R.add(cone); block(-W + 1.5, 2, .7, .7);
    [[1.5, 1.8], [4.5, .2], [-2.5, 3]].forEach(([x, z]) => roundTable(R, x, z, '#ffd8e4', 2, '#f3c7cf'));
    for (let k = 0; k < 10; k++) TB(R, -W + .8 + k * 1.6, 3.4, -Dd + .03, .8, .5, .02, k % 2 ? '#ffd0dc' : '#ffffff');
  } },
  library: { wall: '#e8dcc8', floor: '#b9a68a', own: true, sign: true, build(R, W, Dd) {
    const books = (g, y, w) => { let x = -w / 2 + .12; while (x < w / 2 - .12) { const bw = .08 + Math.random() * .08, bh = .32 + Math.random() * .12; TB(g, x + bw / 2, y + bh / 2, 0, bw, bh, .28, ['#e2826b', '#8fa6dc', '#f0c75a', '#8cc4af', '#c9b8f2', '#e8a7b6', '#5a6a8a'][Math.floor(Math.random() * 7)]); x += bw + .01; } };
    [-5, -1.6, 1.8, 5.2].forEach(x => shelfUnit(R, x, -Dd + .4, 3, 2.8, 0, '#8a5e40', books)); block(0, -Dd + .4, W, .4);
    shelfUnit(R, -W + .4, 0, 4, 2.4, Math.PI / 2, '#8a5e40', books); block(-W + .4, 0, .4, 2.1);
    TC2(R, 0, .012, 1.5, 3, 3, .02, '#c9b8e8', 32);
    [[-1.4, .6], [1.4, .6], [-1, 2.6], [1.2, 2.6], [0, 1.5]].forEach(([x, z], k) => { TC2(R, x, .2, z, .45, .5, .4, ['#f6dc9e', '#f3c7cf', '#c9e6d6', '#b9cdee', '#e8c9b0'][k]); SU.seats.push({ x: SHOP.x + x, z: SHOP.z + z, ry: Math.atan2(-x, 1.5 - z), h: .42 }); block(x, z, .3, .3); });
    const sg = signMesh(['📚 조용히 읽어요', '태교 동화 · 첫 그림책'], 3.4, 1, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 3.4, -Dd + .1); R.add(sg);
  } },
  kidscafe: { wall: '#dfeefa', floor: '#b8e0c8', own: true, build(R, W, Dd) {
    TB(R, -3, .3, -2, 5, .6, 4, '#f6efe4'); for (let k = 0; k < 150; k++) TS(R, -5.2 + Math.random() * 4.4, .55 + Math.random() * .15, -3.7 + Math.random() * 3.4, .16, ['#e88aa0', '#f0c75a', '#8fa6dc', '#8cc4af', '#ff9a4d'][k % 5]); block(-3, -2, 2.6, 2.1);
    const sl = new THREE.Group(); TB(sl, 0, 1.4, 0, 1.4, .1, 1.4, '#e8907c'); [[-.6, -.6], [.6, -.6], [-.6, .6], [.6, .6]].forEach(([a, b]) => TC2(sl, a, .7, b, .06, .06, 1.4, '#f0c75a', 6)); const rp = TB(sl, 0, .75, 1.8, .9, .08, 2.4, '#86a0de'); rp.rotation.x = .55; sl.position.set(3, 0, -3); R.add(sl); block(3, -3, .8, .8);
    [[1.5, 1.5, '#e88aa0'], [2.3, 1.5, '#f0c75a'], [1.9, 2.3, '#8fa6dc'], [1.9, 1.9, '#8cc4af']].forEach(([x, z, c], k) => TB(R, x, .3 + (k === 3 ? .6 : 0), z, .7, .6, .7, c)); block(1.9, 1.9, .9, .9);
    for (let k = 0; k < 8; k++) TB(R, -W + .03, 2.5, -Dd + 1 + k * 1.4, .02, .6, .6, ['#e88aa0', '#f0c75a', '#8fa6dc', '#8cc4af'][k % 4]);
    roundTable(R, -2.5, 3, '#fbf6ee', 2, '#8cc4af');
  } },
  pharmacy: { wall: '#f7f9fa', floor: '#e6ecee', own: true, sign: true, build(R, W, Dd) {
    const boxes = (g, y, w) => { for (let k = 0; k < 7; k++) TB(g, -w / 2 + .3 + k * (w - .5) / 6, y + .14, 0, .28, .28, .22, ['#ffffff', '#c9e6d6', '#f3c7cf', '#b9cdee'][k % 4]); };
    [-4.4, -1, 2.4].forEach(x => shelfUnit(R, x, -Dd + .4, 3, 2.4, 0, '#e8ecef', boxes)); block(-1, -Dd + .4, 5, .4);
    shelfUnit(R, -W + .4, 1, 4, 1.6, Math.PI / 2, '#e8ecef', boxes); block(-W + .4, 1, .4, 2.1);
    const cr = new THREE.Group(); TB(cr, 0, 0, 0, .9, .3, .08, '#3cbf6a'); TB(cr, 0, 0, 0, .3, .9, .08, '#3cbf6a'); cr.position.set(4.8, 3, -Dd + .08); R.add(cr);
    const sg = signMesh(['💊 임산부 상담 가능', '아기 상비약 · 영양제'], 3, .9, '#e8f6ee', '#2b5a3a'); sg.position.set(4.8, 2.1, -Dd + .1); R.add(sg);
  } },
  banchan: { wall: '#f3ead8', floor: '#d8ccb4', own: true, sign: true, build(R, W, Dd) {
    const gl = new THREE.MeshStandardMaterial({ color: '#e8f6ff', transparent: true, opacity: .35 });
    TB(R, -1.5, .55, -Dd + 1.5, 7, 1.1, 1.3, '#f6f6f2'); mesh(new THREE.BoxGeometry(7, .7, 1.3), gl, -1.5, 1.45, -Dd + 1.5, R); block(-1.5, -Dd + 1.5, 3.6, .7);
    for (let k = 0; k < 10; k++) { TB(R, -4.6 + k * .7, 1.17, -Dd + 1.5, .55, .12, .9, '#fbf6ee'); TB(R, -4.6 + k * .7, 1.25, -Dd + 1.5, .48, .06, .8, ['#c94a3a', '#5a8f4a', '#e8b878', '#8a5e40', '#f0c75a'][k % 5]); }
    shelfUnit(R, -W + .4, 1.5, 3.6, 1.8, Math.PI / 2, '#b07e57', (g, y, w) => { for (let k = 0; k < 5; k++) TC2(g, -w / 2 + .4 + k * (w - .6) / 4, y + .2, 0, .14, .14, .36, ['#8a5e40', '#e8c27a', '#c94a3a'][k % 3], 10); }); block(-W + .4, 1.5, .4, 1.9);
    const sg = signMesh(['🍚 엄마 반찬', '오늘 만든 반찬 · 이유식 재료'], 3.4, 1, '#fbf3e6', '#5a3e4e'); sg.position.set(-1.5, 3, -Dd + .1); R.add(sg);
  } },
  info: { wall: '#e6ecf2', floor: '#c9c2b4', own: true, build(R, W, Dd) {
    TB(R, 0, .55, -1, 4, 1.1, 1, '#8fa6dc'); TB(R, 0, 1.12, -1, 4.2, .07, 1.1, '#fbf6ee'); block(0, -1, 2.1, .6);
    const mp = document.createElement('canvas'); mp.width = 512; mp.height = 320; const g = mp.getContext('2d'); g.fillStyle = '#86b471'; g.fillRect(0, 0, 512, 320); g.fillStyle = '#e2d6c2'; g.fillRect(236, 0, 40, 320); g.fillRect(0, 140, 512, 40); g.fillStyle = '#2b2a3a'; g.font = '28px "Jua", sans-serif'; g.textAlign = 'center'; g.fillText('콩알 거리 안내도', 256, 40); g.font = '20px "Jua", sans-serif'; [['관람차', 420, 230], ['회전목마', 330, 290], ['분수', 256, 166], ['무대', 380, 300], ['카페', 160, 120]].forEach(([t, x, y]) => g.fillText(t, x, y));
    mesh(new THREE.PlaneGeometry(4.4, 2.75), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(mp), toneMapped: false }), 0, 2.4, -Dd + .05, R);
    [[-4.5, 1.5], [4.5, 1.5]].forEach(([x, z]) => { TC2(R, x, .7, z, .06, .3, 1.4, '#5a6a8a', 8); for (let k = 0; k < 3; k++) TB(R, x, .9 + k * .3, z + .2, .5, .25, .04, ['#f3c7cf', '#f6dc9e', '#c9e6d6'][k]); block(x, z, .3, .3); });
    const sg = signMesh(['입점 · 제휴 문의', '이 거리에 가게를 열어 보세요'], 3.6, 1, '#fff3c8', '#5a3e4e'); sg.position.set(0, 1.6, -.48); R.add(sg);
  } },
  vacant: { wall: '#e4e0da', floor: '#cfc8bc', own: true, sign: true, build(R, W, Dd) {
    [[-4, -3, 1], [-3.2, -3.4, .7], [-4.2, -2.2, .6], [3.6, 1.5, .8]].forEach(([x, z, s2]) => { TB(R, x, s2 / 2, z, s2, s2, s2, '#c9a27a'); block(x, z, s2 / 2, s2 / 2); });
    const ld = new THREE.Group(); [-.25, .25].forEach(a => TB(ld, a, 1.2, 0, .06, 2.4, .06, '#b0b8c0')); for (let k = 0; k < 6; k++) TB(ld, 0, .3 + k * .38, 0, .5, .04, .06, '#b0b8c0'); ld.position.set(2, 0, -Dd + .6); ld.rotation.x = -.18; R.add(ld);
    const sg = signMesh(['이 자리에 입점하세요', '거리 안내소에 문의해 주세요'], 4.4, 1.4, '#fff3c8', '#5a3e4e'); sg.position.set(0, 2.2, -Dd + .05); R.add(sg);
  } },
  // 입점 가게 소품 (기본 매장에 더해요)
  stroller: { build(R, W, Dd) { [[-5, 4], [-3, 4.6]].forEach(([x, z], k) => { const st = new THREE.Group(); TB(st, 0, .3, 0, 1.3, .12, .5, '#5a6a8a'); mesh(new THREE.SphereGeometry(.5, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), M(k ? '#c9b8f2' : '#8fa6dc'), -.2, .75, 0, st).rotation.z = .4; TB(st, .2, .62, 0, .8, .4, .5, k ? '#c9b8f2' : '#8fa6dc'); [[-.45, -.25], [.45, -.25], [-.45, .25], [.45, .25]].forEach(([a, b]) => { const w2 = TC2(st, a, .15, b, .15, .15, .06, '#3a3440'); w2.rotation.x = Math.PI / 2; }); TC2(st, .7, .9, 0, .03, .03, 1, '#3a3440', 6).rotation.z = -.5; st.position.set(x, 0, z); st.rotation.y = .5; R.add(st); block(x, z, .7, .5); }); } },
  crib: { build(R, W, Dd) { const c = new THREE.Group(); TB(c, 0, .5, 0, 2, .12, 1.1, '#e8d2b8'); TB(c, 0, .62, 0, 1.9, .14, 1, '#fbf3e6'); [-1, 1].forEach(a => TB(c, a, .7, 0, .08, 1.4, 1.1, '#c99a6a')); [-.55, .55].forEach(b => { TB(c, 0, 1.2, b, 2, .06, .06, '#c99a6a'); for (let k = 0; k < 9; k++) TB(c, -.85 + k * .21, .85, b, .04, .7, .04, '#c99a6a'); }); TC2(c, .3, 1.9, 0, .02, .02, .9, '#c99a6a', 4); TS(c, .3, 1.5, 0, .14, '#f0c75a'); c.position.set(-4.6, 0, 4.4); c.rotation.y = .3; R.add(c); block(-4.6, 4.4, 1.1, .7); } },
  postnatal: { build(R, W, Dd) { const b = new THREE.Group(); TB(b, 0, .35, 0, 2, .5, 2.6, '#f6efe4'); TB(b, 0, .62, .3, 1.9, .12, 1.9, '#c9b8e8'); TB(b, 0, .7, -1, 1.5, .2, .4, '#fbf6ee'); TB(b, 0, 1, -1.32, 2, 1.4, .1, '#e8d2b8'); b.position.set(-4.6, 0, 4.4); R.add(b); block(-4.6, 4.4, 1.1, 1.4); const sg = signMesh(['객실 미리 보기'], 2, .5, '#fbf3e6', '#5a3e4e'); sg.position.set(-4.6, 2, 3); R.add(sg); } },
  studio: { build(R, W, Dd) { mesh(new THREE.PlaneGeometry(3.2, 2.8), M('#e8e2f0'), -4.6, 1.4, 4.9, R); [-6.2, -3].forEach(x => { TC2(R, x, 1, 3.4, .03, .03, 2, '#3a3440', 6); TB(R, x, 2.1, 3.4, .7, .7, .4, '#f6f6f2').rotation.y = x < -4 ? .5 : -.5; }); const tp = new THREE.Group(); [0, 2.1, 4.2].forEach(a => { const l = TC2(tp, Math.cos(a) * .25, .55, Math.sin(a) * .25, .02, .02, 1.1, '#3a3440', 4); l.rotation.z = Math.cos(a) * .25; }); TB(tp, 0, 1.15, 0, .3, .2, .2, '#3a3440'); tp.position.set(-4.6, 0, 1.6); R.add(tp); block(-4.6, 1.6, .3, .3); block(-4.6, 4.6, 1.6, .3); } },
  salon: { build(R, W, Dd) { [-5.5, -3.5].forEach(x => { TC2(R, x, .25, 3.8, .3, .35, .5, '#5a6a8a'); TB(R, x, .6, 3.8, .7, .2, .7, '#7cc2a8'); TB(R, x, .95, 4.1, .7, .7, .12, '#7cc2a8'); mesh(new THREE.PlaneGeometry(.8, 1.1), S('#dff0ff', { metalness: .5, roughness: .1 }), x, 1.7, 5.9, R).rotation.y = Math.PI; SU.seats.push({ x: SHOP.x + x, z: SHOP.z + 3.8, ry: Math.PI, h: .7 }); block(x, 3.8, .2, .2); }); } },
  banquet: { build(R, W, Dd) { TB(R, -4.5, .4, 4, 3, .8, 1.4, '#fbf6ee'); TB(R, -4.5, .82, 4, 3.1, .04, 1.5, '#f3c7cf'); [.7, .5, .32].forEach((r, k) => TC2(R, -4.5, .95 + k * .22, 4, r, r, .22, k % 2 ? '#fff3c8' : '#f6efe4', 20)); TS(R, -4.5, 1.7, 4, .08, '#e2826b'); block(-4.5, 4, 1.6, .8); [[-6, 5.2], [-3, 5.2]].forEach(([x, z], k) => { TC2(R, x, 1.2, z, .01, .01, 2.4, '#e7d9c2', 4); TS(R, x, 2.5, z, .32, k ? '#f3c7cf' : '#f6dc9e'); }); } },
  kitchen: { build(R, W, Dd) { TB(R, -4.6, .45, 4.6, 3, .9, .8, '#e8ecef'); TB(R, -4.6, .92, 4.6, 3.1, .05, .9, '#c9cdd6'); TC2(R, -5.4, 1.1, 4.6, .25, .25, .3, '#8a5e40'); TC2(R, -4.4, 1.05, 4.6, .3, .2, .2, '#e8ecef'); TS(R, -4.4, 1.14, 4.6, .2, '#f0c75a'); block(-4.6, 4.6, 1.6, .45); } },
  cards: { build(R, W, Dd) { [-5, -3.2].forEach((x, i) => { TC2(R, x, .9, 4.2, .04, .04, 1.8, '#8a5e40', 6); for (let k = 0; k < 4; k++) { const a = k / 4 * 6.28; const cd = TB(R, x + Math.cos(a) * .25, 1.2 + (k % 2) * .4, 4.2 + Math.sin(a) * .25, .3, .4, .02, ['#f3c7cf', '#a9c9e8', '#f6dc9e', '#c9b8f2'][(k + i) % 4]); cd.rotation.y = -a; } block(x, 4.2, .35, .35); }); } },
  toys: { build(R, W, Dd) { [[-5.4, 4], [-4.7, 4], [-5.05, 4], [-4.3, 4.6], [-5, 4.6]].forEach(([x, z], k) => TB(R, x, .3 + (k === 2 ? .6 : 0), z, .6, .6, .6, ['#e88aa0', '#f0c75a', '#8fa6dc', '#8cc4af', '#ff9a4d'][k])); const tr = new THREE.Group(); TB(tr, 0, .35, 0, .7, .5, .5, '#e2826b'); TB(tr, .2, .75, 0, .3, .3, .4, '#e2826b'); TC2(tr, -.15, .8, 0, .08, .08, .3, '#3a3440', 8); [-.8, -1.6].forEach(o => TB(tr, o, .3, 0, .65, .4, .45, ['#f0c75a', '#8fa6dc'][o < -1 ? 1 : 0])); tr.position.set(-2.4, 0, 4.8); R.add(tr); block(-5, 4.3, .8, .7); block(-3.2, 4.8, 1.3, .35); } },
  yarn: { build(R, W, Dd) { [[-2.6, 2.2], [2.6, -2]].forEach(([x, z]) => { TC2(R, x, .25, z, .4, .32, .5, '#b07e57'); for (let k = 0; k < 4; k++) TS(R, x - .18 + (k % 2) * .36, .58, z - .12 + Math.floor(k / 2) * .24, .17, ['#c9b8f2', '#f3c7cf', '#f6dc9e', '#c9e6d6'][k]); block(x, z, .4, .4); }); } }
};

/* ---------- 놀거리 가게 안 (입점 없이 그냥 노는 곳) ---------- */
function getAC() { try { const C = window.AudioContext || window.webkitAudioContext; audioCtx = audioCtx || new C(); if (audioCtx.state !== 'running') audioCtx.resume(); return audioCtx; } catch { return null; } }
// 음악 트랙 (힐링 · 클럽): WebAudio로 반복 재생, 부드럽게 커지고 작아져요
const TRK = { k: '', src: null, g: null, buf: {} };
async function trackPlay(k, vol) {
  if (TRK.k === k) return; trackStop(); TRK.k = k; const ac = getAC(); if (!ac) return;
  try { if (!TRK.buf[k]) TRK.buf[k] = await (await fetch(`audio/${k}.mp3`)).arrayBuffer().then(b => new Promise((ok, no) => ac.decodeAudioData(b, ok, no))); } catch { TRK.k = ''; return; }
  if (TRK.k !== k) return; const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = TRK.buf[k]; s.loop = true; g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(vol, ac.currentTime + 2); s.connect(g); g.connect(ac.destination); s.start(); TRK.src = s; TRK.g = g;
}
function trackStop() { const ac = getAC(), s = TRK.src, g = TRK.g; TRK.k = ''; TRK.src = TRK.g = null; if (!s || !ac) return; try { g.gain.cancelScheduledValues(ac.currentTime); g.gain.setValueAtTime(g.gain.value, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + .8); s.stop(ac.currentTime + .9); } catch { } }
function healMusic() { bgm.hush = true; bgmPause(.4); trackPlay('heal1', .5); }
// 클럽 비트 (직접 만든 소리)
const BEAT = { on: false, timer: 0, next: 0, step: 0, out: null };
function beatStart() {
  const ac = getAC(); if (!ac || BEAT.on) return; BEAT.on = true;
  if (!BEAT.out) { BEAT.out = ac.createGain(); BEAT.out.connect(ac.destination); }
  BEAT.out.gain.value = .5; BEAT.next = ac.currentTime + .1; BEAT.step = 0;
  const noise = ac.createBuffer(1, ac.sampleRate * .2, ac.sampleRate); const nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const bass = [45, 45, 52, 45, 48, 48, 43, 47], sp = 60 / 122 / 2;
  BEAT.timer = setInterval(() => {
    while (BEAT.next < ac.currentTime + .3) {
      const t = BEAT.next, s = BEAT.step % 16;
      if (s % 4 === 0) { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + .18); g.gain.setValueAtTime(.9, t); g.gain.exponentialRampToValueAtTime(.001, t + .3); o.connect(g); g.connect(BEAT.out); o.start(t); o.stop(t + .32); }
      if (s % 2 === 1) { const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = noise; f.type = 'highpass'; f.frequency.value = 7000; g.gain.setValueAtTime(.22, t); g.gain.exponentialRampToValueAtTime(.001, t + .06); n.connect(f); f.connect(g); g.connect(BEAT.out); n.start(t); n.stop(t + .07); }
      if (s % 8 === 4) { const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = noise; f.type = 'bandpass'; f.frequency.value = 1800; g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(.001, t + .15); n.connect(f); f.connect(g); g.connect(BEAT.out); n.start(t); n.stop(t + .16); }
      if (s % 2 === 0) { const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 440 * Math.pow(2, (bass[Math.floor(BEAT.step / 2) % 8] - 69) / 12); f.type = 'lowpass'; f.frequency.value = 600; g.gain.setValueAtTime(.12, t); g.gain.exponentialRampToValueAtTime(.001, t + sp * 1.8); o.connect(f); f.connect(g); g.connect(BEAT.out); o.start(t); o.stop(t + sp * 2); }
      BEAT.next += sp; BEAT.step++;
    }
  }, 60);
}
function beatStop() { if (!BEAT.on) return; BEAT.on = false; clearInterval(BEAT.timer); }
// 숲 소리 (낮잠 캡슐): 잔잔한 바람 + 시냇물 + 가끔 새소리
const RAIN = { src: [], g: null, timer: 0 };
function rainStart() {
  const ac = getAC(); if (!ac || RAIN.g) return;
  const out = ac.createGain(); out.gain.setValueAtTime(0, ac.currentTime); out.gain.linearRampToValueAtTime(.55, ac.currentTime + 2.5); out.connect(ac.destination); RAIN.g = out;
  const pink = sec => { const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = .997 * b0 + w * .029; b1 = .985 * b1 + w * .032; b2 = .95 * b2 + w * .048; d[i] = (b0 + b1 + b2) * .5; } return b; };
  // 바람: 아주 낮은 소리가 천천히 커졌다 작아졌다
  { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain(); s.buffer = pink(6); s.loop = true; f.type = 'lowpass'; f.frequency.value = 380; g.gain.value = .35; lfo.frequency.value = .07; lg.gain.value = .2; lfo.connect(lg); lg.connect(g.gain); s.connect(f); f.connect(g); g.connect(out); s.start(); lfo.start(); RAIN.src.push(s, lfo); }
  // 시냇물: 부드럽게 졸졸
  { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain(); s.buffer = pink(4); s.loop = true; f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = .7; g.gain.value = .06; lfo.frequency.value = 2.3; lg.gain.value = .025; lfo.connect(lg); lg.connect(g.gain); s.connect(f); f.connect(g); g.connect(out); s.start(); lfo.start(); RAIN.src.push(s, lfo); }
  // 새소리: 3~9초마다 멀리서 짹짹
  const bird = () => { if (!RAIN.g) return; const t = ac.currentTime + .05, base = 2400 + Math.random() * 1600, n = 2 + Math.floor(Math.random() * 3); for (let k = 0; k < n; k++) { const o = ac.createOscillator(), g = ac.createGain(), t0 = t + k * (.13 + Math.random() * .06); o.type = 'sine'; o.frequency.setValueAtTime(base, t0); o.frequency.exponentialRampToValueAtTime(base * (1.25 + Math.random() * .3), t0 + .07); o.frequency.exponentialRampToValueAtTime(base * .9, t0 + .11); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.035, t0 + .015); g.gain.exponentialRampToValueAtTime(.0005, t0 + .12); o.connect(g); g.connect(out); o.start(t0); o.stop(t0 + .13); } RAIN.timer = setTimeout(bird, 3000 + Math.random() * 6000); };
  RAIN.timer = setTimeout(bird, 1500);
}
function rainStop() { clearTimeout(RAIN.timer); const ac = getAC(), g = RAIN.g; if (!g) return; RAIN.g = null; const src = RAIN.src; RAIN.src = []; try { g.gain.cancelScheduledValues(ac.currentTime); g.gain.setValueAtTime(g.gain.value, ac.currentTime); g.gain.linearRampToValueAtTime(0, ac.currentTime + .6); } catch {} setTimeout(() => { src.forEach(x => { try { x.stop(); } catch {} }); g.disconnect(); }, 700); }
// 가게 안 손님 NPC
function crowd(list) { SU.crowd = SU.crowd || []; list.forEach(([n, look, x, z, ry, emo]) => { const p = makePerson({ name: n, look, cls: 'fam' }); p.g.position.set(SHOP.x + x, 0, SHOP.z + z); p.g.rotation.y = ry || 0; p.loopEmo = emo; SU.crowd.push(p); }); }
function crowdDrop() { (SU.crowd || []).forEach(dropPerson); SU.crowd = []; }
function crowdFrame(dt) { (SU.crowd || []).forEach((p, k) => { if (p.loopEmo && !p.emote) doEmote(p, p.loopEmo); animPerson(p, dt, false); placeLabel(p.el, p.g.position.x, p.g.position.y + 2.05, p.g.position.z, 30); }); }
function dimRoom(h, s2, exp) { hemi.intensity = h; sun.intensity = s2; renderer.toneMappingExposure = exp; }
let towelHat = null;
THEMES.studio.enter = () => setTimeout(() => { if (curShop && curShop.theme === 'studio') openStudio(); }, 900);
const VENUE_THEMES = {
  club: { wall: '#16121f', floor: '#0e0b16', own: true, sign: true, noLights: true, build(R, W, Dd) {
    const tiles = []; for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) { const t = mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ color: '#333' }), -5 + i * 2, .02, -3.5 + j * 2, R); t.rotation.x = -Math.PI / 2; tiles.push(t); }
    const booth = new THREE.Group(); TB(booth, 0, .6, 0, 4, 1.2, 1.2, '#2b2a33'); TB(booth, 0, 1.25, .1, 4.2, .1, 1.3, '#5a4a6a'); [-1, 1].forEach(x => TC2(booth, x, 1.35, 0, .35, .35, .08, '#111', 20)); booth.position.set(0, 0, -Dd + 1.4); R.add(booth); block(0, -Dd + 1.4, 2.1, .7);
    [-W + 1, W - 1].forEach(x => { TB(R, x, 1.2, -Dd + 1, 1.2, 2.4, 1, '#1e1a28'); [.7, 1.6].forEach(y => TC2(R, x, y, -Dd + 1.52, .35, .35, .05, '#444', 20).rotation.x = Math.PI / 2); block(x, -Dd + 1, .7, .6); });
    const ball = new THREE.Group(); mesh(new THREE.SphereGeometry(.6, 16, 12), S('#e8e8f0', { metalness: .9, roughness: .15, flatShading: true }), 0, 0, 0, ball); ball.position.set(0, 4.3, 0); R.add(ball);
    const lasers = []; for (let k = 0; k < 6; k++) { const l = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, 14, 6), new THREE.MeshBasicMaterial({ color: ['#ff2f8a', '#2fe8ff', '#7dff4d'][k % 3], transparent: true, opacity: .7, blending: THREE.AdditiveBlending, depthWrite: false })); l.geometry.translate(0, -7, 0); l.position.set(-4 + k * 1.6, 4.8, -Dd + .4); R.add(l); lasers.push(l); }
    const ns = signMesh(['CLUB 별빛'], 5, 1.2, '#16121f', '#ff5fa2'); ns.position.set(0, 3.6, -Dd + .05); R.add(ns);
    mesh(new THREE.BoxGeometry(5.2, .1, .1), neonMat('#ff5fa2'), 0, 4.25, -Dd + .1, R); mesh(new THREE.BoxGeometry(5.2, .1, .1), neonMat('#2fe8ff'), 0, 2.95, -Dd + .1, R);
    [[-6, 4, -3, '#ff2f8a'], [6, 4, -3, '#2fe8ff'], [0, 4, 3, '#b77bff']].forEach(([x, y, z, c]) => { const l = new THREE.PointLight(c, 1.2, 14, 2); l.position.set(x, y, z); R.add(l); });
    SU.fx = { tiles, ball, lasers, t: 0 };
  }, after() { crowd([['DJ 별', '3410', 0, -Dd2() + 2.2, 0, 'wave'], ['춤꾼', '2220', -2.5, 0, .6, 'dance'], ['춤꾼', '1300', 2.6, -1, -.6, 'dance'], ['춤꾼', '0130', -1, 2, 2.6, 'dance'], ['춤꾼', '3020', 3, 2.2, 3.4, 'jump']]); },
  enter() { dimRoom(.22, .05, .85); bgm.hush = true; bgmPause(.4); trackPlay('club1', .7); }, leave() { trackStop(); }, frame(dt) { const F = SU.fx; if (!F) return; F.t += dt; const b = Math.floor(F.t * 2.033); F.tiles.forEach((t, i) => t.material.color.setHSL(((i * 37 + b * 53) % 360) / 360, .9, (i + b) % 3 ? .45 : .12)); F.ball.rotation.y += dt * 1.2; F.lasers.forEach((l, k) => { l.rotation.z = Math.sin(F.t * 1.5 + k) * .7; l.rotation.x = Math.cos(F.t * 1.1 + k * 2) * .5; }); crowdFrame(dt); },
  near(p) { return { label: '🪩 같이 춤추기', fn: () => { doEmote(me, Math.random() < .5 ? 'dance' : 'jump'); myEmote = 'dance'; emoteSeq++; pushMe(true); } }; } },
  bar: { wall: '#2a1e1a', floor: '#3a2a22', own: true, sign: true, noLights: true, build(R, W, Dd) {
    TB(R, 0, .55, -Dd + 2.4, 9, 1.1, 1, '#5a3a2a'); TB(R, 0, 1.12, -Dd + 2.4, 9.2, .08, 1.15, '#c9a27a'); block(0, -Dd + 2.4, 4.6, .6);
    for (let r = 0; r < 3; r++) { TB(R, 0, 1.6 + r * .7, -Dd + .25, 9, .06, .4, '#5a3a2a'); for (let k = 0; k < 14; k++) { const c = ['#ff9a4d', '#4de8ff', '#ff5fa2', '#ffe14d', '#5dffa8'][(k + r) % 5]; TC2(R, -4.2 + k * .65, 1.82 + r * .7, -Dd + .25, .1, .12, .36, c).material = new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: .6, transparent: true, opacity: .85 }); } }
    for (let k = 0; k < 6; k++) { const x = -3.75 + k * 1.5; TC2(R, x, .4, -Dd + 3.4, .05, .05, .8, '#2b2a33', 6); TC2(R, x, .82, -Dd + 3.4, .25, .25, .08, '#c94a6a', 14); SU.seats.push({ x: SHOP.x + x, z: SHOP.z - Dd + 3.4, ry: Math.PI, h: .85 }); }
    const sg = signMesh(['🌙 달빛 바', '무알콜 칵테일 · 목테일'], 4.6, 1.2, '#1e1a28', '#ffe9a8'); sg.position.set(0, 4.2, -Dd + .1); R.add(sg);
    [[-W + 2, 2], [W - 2.5, 1.5]].forEach(([x, z]) => roundTable(R, x, z, '#c9a27a', 2, '#c94a6a'));
    [[-4, 3.4, -2, '#ff9a4d'], [4, 3.4, -2, '#ff5fa2'], [0, 3.4, 3, '#ffd8a0']].forEach(([x, y, z, c]) => { const l = new THREE.PointLight(c, .9, 12, 2); l.position.set(x, y, z); R.add(l); });
  }, after() { crowd([['바텐더', '1140', 0, -Dd2() + 1.4, 0, '']]); }, enter() { dimRoom(.35, .1, .9); }, frame: dt => crowdFrame(dt),
  near(p) { const L = ['🍹 버진 모히토', '🍓 딸기 목테일', '🍋 레몬 에이드', '🥥 피나 콜라다(무알콜)', '🍑 복숭아 스파클링']; return Math.abs(p.z - (SHOP.z - Dd2() + 3.4)) < 1.4 ? { label: '🍹 목테일 주문하기', fn: () => { const d = L[Math.floor(Math.random() * L.length)]; say(me, `${d} 한 잔이요!`, 2500); setTimeout(() => { const b = SU.crowd && SU.crowd[0]; if (b) { say(b, `${d} 나왔습니다. 오늘 하루도 고생 많았어요 🌙`, 4500); doEmote(b, 'heart'); } }, 1200); } } : null; } },
  karaoke: { wall: '#2a1e4a', floor: '#3a2a5a', own: true, sign: true, noLights: true, build(R, W, Dd) {
    const cv = document.createElement('canvas'); cv.width = 768; cv.height = 432; const tx = new THREE.CanvasTexture(cv); TB(R, 0, 2.6, -Dd + .1, 7.4, 4.3, .15, '#111'); mesh(new THREE.PlaneGeometry(7, 3.9), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), 0, 2.6, -Dd + .2, R);
    const so = (x, z, ry, len) => { const g = new THREE.Group(); TB(g, 0, .3, 0, len, .45, .9, '#c94a8a'); TB(g, 0, .7, -.38, len, .7, .2, '#c94a8a'); g.position.set(x, 0, z); g.rotation.y = ry; R.add(g); for (let k = 0; k < Math.floor(len / .9); k++) { const o = -len / 2 + .45 + k * .9; SU.seats.push({ x: SHOP.x + x + Math.cos(ry) * o, z: SHOP.z + z - Math.sin(ry) * o, ry, h: .55 }); } };
    so(-3.4, Dd - 1.2, Math.PI, 3.6); so(3.4, Dd - 1.2, Math.PI, 3.6); so(-W + .7, .5, Math.PI / 2, 5); so(W - .7, .5, -Math.PI / 2, 5); block(-3.4, Dd - 1.2, 1.9, .5); block(3.4, Dd - 1.2, 1.9, .5); block(-W + .7, .5, .5, 2.6); block(W - .7, .5, .5, 2.6);
    TB(R, 0, .35, 1.2, 3, .7, 1.2, '#1e1a28'); block(0, 1.2, 1.6, .7); TC2(R, -.6, .8, 1.2, .2, .2, .2, '#ffe14d'); TC2(R, 3, .7, -Dd + 2, .03, .03, 1.4, '#999', 6); TS(R, 3, 1.45, -Dd + 2, .09, '#2b2a33');
    const ball = new THREE.Group(); mesh(new THREE.SphereGeometry(.45, 14, 10), S('#e8e8f0', { metalness: .9, roughness: .15, flatShading: true }), 0, 0, 0, ball); ball.position.set(0, 3.2, 1); R.add(ball);
    [[-4, 3, 0, '#ff5fa2'], [4, 3, 0, '#4de8ff'], [0, 3, 3, '#b77bff']].forEach(([x, y, z, c]) => { const l = new THREE.PointLight(c, 1, 12, 2); l.position.set(x, y, z); R.add(l); });
    SU.fx = { cv, tx, ball, t: 0, sing: false };
  }, enter() { dimRoom(.32, .08, .9); bgm.hush = true; bgmPause(.4); }, leave() { bgm.hush = false; if (SU.fx && SU.fx.sing) { SU.fx.sing = false; thT.pause(.3); } },
  frame(dt) { const F = SU.fx; if (!F) return; F.t += dt; F.ball.rotation.y += dt; if ((F.t * 10 | 0) % 2) return; const x = F.cv.getContext('2d'); const gr = x.createLinearGradient(0, 0, 768, 432); gr.addColorStop(0, `hsl(${(F.t * 30) % 360},55%,25%)`); gr.addColorStop(1, '#1e1a3a'); x.fillStyle = gr; x.fillRect(0, 0, 768, 432); x.textAlign = 'center'; x.fillStyle = '#ffe9a8'; x.font = '44px "Jua", sans-serif'; x.fillText(F.sing ? '🎤 곧 만나요 우리' : '🎤 노래방 반짝', 384, 120); x.fillStyle = '#ffffff'; x.font = '34px "Jua", sans-serif'; x.fillText(F.sing ? '♪ 다 같이 따라 불러요 ♪' : '마이크 앞에서 노래를 시작해요', 384, 230); if (F.sing) { const bx = 160 + ((F.t * 120) % 450); x.fillStyle = '#ff5fa2'; x.beginPath(); x.arc(bx, 290 - Math.abs(Math.sin(F.t * 6)) * 30, 14, 0, 7); x.fill(); x.fillStyle = '#c8e8ff'; x.font = '28px "Jua", sans-serif'; x.fillText(`점수 ${80 + Math.floor(Math.abs(Math.sin(F.t)) * 20)}점`, 384, 380); } F.tx.needsUpdate = true; },
  near(p) { const F = SU.fx; if (!F || Math.hypot(p.x - SHOP.x, p.z - (SHOP.z + 1.2)) > 4.2) return null; return { label: F.sing ? '🎤 노래 그만하기' : '🎤 노래 부르기', fn: () => { F.sing = !F.sing; if (F.sing) { thT.play(.9, true); doEmote(me, 'dance'); say(me, '♪ 곧 만나요 우리 ♪', 4000); } else { thT.pause(.6); toast(`노래 점수 ${88 + Math.floor(Math.random() * 12)}점! 🎉`); hearts(me.g.position, 8); } } }; } },
  arcade: { wall: '#141028', floor: '#1e1a3a', own: true, sign: true, build(R, W, Dd) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 96; const tx = new THREE.CanvasTexture(cv);
    const cab = (x, z, ry, c) => { const g = new THREE.Group(); TB(g, 0, 1, 0, 1.1, 2, .9, c); const sc = mesh(new THREE.PlaneGeometry(.85, .65), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), 0, 1.45, .46, g); sc.rotation.x = -.15; TB(g, 0, .95, .5, 1, .1, .4, '#2b2a33'); TS(g, -.2, 1.02, .55, .06, '#ff5fa2', true); TS(g, .2, 1.02, .55, .06, '#4de8ff', true); mesh(new THREE.BoxGeometry(1.15, .25, .95), neonMat(c), 0, 2.1, 0, g); g.position.set(x, 0, z); g.rotation.y = ry; R.add(g); block(x, z, .6, .55); };
    for (let k = 0; k < 6; k++) cab(-5 + k * 2, -Dd + .7, 0, ['#ff5fa2', '#4de8ff', '#ffe14d', '#b77bff', '#5dffa8', '#ff9a4d'][k]);
    for (let k = 0; k < 3; k++) cab(-W + .7, -1.5 + k * 1.6, Math.PI / 2, ['#4de8ff', '#ff5fa2', '#ffe14d'][k]);
    for (let k = 0; k < 8; k++) mesh(new THREE.BoxGeometry(W * 2, .02, .12), neonMat(k % 2 ? '#ff5fa2' : '#4de8ff'), 0, .02, -3 + k * 1.1, R);
    const sg = signMesh(['🕹️ 별빛 오락실'], 4, 1, '#141028', '#ffe14d'); sg.position.set(2, 3.4, -Dd + .05); R.add(sg);
    SU.fx = { cv, tx, t: 0 };
  }, enter() { dimRoom(.4, .1, .95); }, frame(dt) { const F = SU.fx; if (!F) return; F.t += dt; const x = F.cv.getContext('2d'); x.fillStyle = '#0a0a20'; x.fillRect(0, 0, 128, 96); for (let k = 0; k < 6; k++) { x.fillStyle = ['#ff5fa2', '#4de8ff', '#ffe14d'][k % 3]; x.fillRect((F.t * 40 + k * 30) % 128, 20 + (k * 13) % 60, 8, 8); } x.fillStyle = '#fff'; x.font = '12px monospace'; x.fillText('SCORE ' + (F.t * 100 | 0), 8, 14); F.tx.needsUpdate = true; },
  near(p) { return { label: '🔨 두더지 잡기 게임', fn: () => openMole() }; } },
  claw: { wall: '#fde4ec', floor: '#f3d0e0', own: true, sign: true, build(R, W, Dd) {
    const gl = new THREE.MeshStandardMaterial({ color: '#e8f6ff', transparent: true, opacity: .3, roughness: .1 });
    SU.claws = [];
    for (let k = 0; k < 4; k++) { const x = -4.5 + k * 3, z = -Dd + 1.4, g = new THREE.Group(); TB(g, 0, .5, 0, 1.6, 1, 1.6, ['#ff5fa2', '#4de8ff', '#ffe14d', '#b77bff'][k]); mesh(new THREE.BoxGeometry(1.5, 1.6, 1.5), gl, 0, 1.8, 0, g); TB(g, 0, 2.7, 0, 1.6, .2, 1.6, ['#ff5fa2', '#4de8ff', '#ffe14d', '#b77bff'][k]); for (let i = 0; i < 10; i++) TS(g, (Math.random() - .5) * 1.1, 1.15 + Math.random() * .25, (Math.random() - .5) * 1.1, .17, ['#f6efe4', '#f3c7cf', '#c9e6d6', '#f6dc9e', '#c9b8f2'][i % 5]); const claw = new THREE.Group(); TC2(claw, 0, .3, 0, .02, .02, .6, '#999', 4); [0, 2.1, 4.2].forEach(a => { const f = TB(claw, Math.cos(a) * .1, -.05, Math.sin(a) * .1, .04, .25, .04, '#bbb'); f.rotation.z = Math.cos(a) * .4; }); claw.position.set(0, 2.3, 0); g.add(claw); g.position.set(x, 0, z); R.add(g); block(x, z, .85, .85); SU.claws.push({ g, claw, x, z, anim: 0 }); }
    const sg = signMesh(['🧸 인형뽑기 왕국'], 4, 1, '#fff3c8', '#c94a6a'); sg.position.set(0, 3.4, -Dd + .05); R.add(sg);
  }, frame(dt) { (SU.claws || []).forEach(c => { if (c.anim > 0) { c.anim -= dt; const t = 3 - c.anim; c.claw.position.y = 2.3 - Math.sin(Math.min(1, t / 1.5) * Math.PI) * 1; } }); },
  near(p) { const c = (SU.claws || []).find(c2 => Math.hypot(p.x - (SHOP.x + c2.x), p.z - (SHOP.z + c2.z)) < 2.2); return c ? { label: '🧸 인형뽑기 한 판', fn: () => { if (c.anim > 0) return; c.anim = 3; say(me, '이번엔 꼭!', 1500); setTimeout(() => { if (Math.random() < .38) { const pr = mesh(new THREE.SphereGeometry(.22, 10, 8), S(['#f3c7cf', '#c9e6d6', '#f6dc9e'][Math.floor(Math.random() * 3)]), c.x, 1.2, c.z + 1.2, shopRoom); hearts(me.g.position, 10); doEmote(me, 'jump'); toast('🎉 인형을 뽑았어요! 오늘 운이 좋네요'); setTimeout(() => shopRoom.remove(pr), 4000); } else { toast('아깝다! 한 번만 더 해 볼까요?'); } }, 3000); } } : null; } },
  jjim: { wall: '#e8c9a0', floor: '#c98a5a', own: true, sign: true, build(R, W, Dd) {
    [[-4.5, -Dd + 2.2], [0, -Dd + 2.2]].forEach(([x, z], k) => { mesh(new THREE.SphereGeometry(2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), M(k ? '#b07e57' : '#8a5e40'), x, 0, z, R); TB(R, x, .7, z + 1.95, .9, 1.4, .1, '#3a2a22'); const sg = signMesh([k ? '숯가마' : '황토방'], 1.4, .45, '#fff3c8', '#5a3e4e'); sg.position.set(x, 1.7, z + 2); R.add(sg); block(x, z, 2, 2); });
    for (let k = 0; k < 6; k++) { const x = -5 + (k % 3) * 2.6, z = 1 + Math.floor(k / 3) * 2; TB(R, x, .04, z, 1.1, .08, 2, ['#e8a7b6', '#8fa6dc', '#f0c75a'][k % 3]); TB(R, x, .12, z - .8, .6, .1, .3, '#fbf6ee'); SU.seats.push({ x: SHOP.x + x, z: SHOP.z + z, ry: Math.PI, h: .2 }); }
    TB(R, 4.5, .5, -Dd + 1.6, 3, 1, .9, '#f1e9de'); block(4.5, -Dd + 1.6, 1.6, .5); for (let k = 0; k < 5; k++) { const e = mesh(new THREE.SphereGeometry(.1, 8, 6), M('#c98a5a'), 3.6 + k * .4, 1.08, -Dd + 1.6, R); e.scale.y = 1.25; } TC2(R, 5.6, 1.15, -Dd + 1.5, .12, .1, .3, '#f6efe4');
    const sg = signMesh(['♨ 별빛 찜질방', '바닥에 누워 쉬어 가요'], 4, 1.1, '#fff3c8', '#5a3e4e'); sg.position.set(4.5, 3, -Dd + .05); R.add(sg);
    const l = new THREE.PointLight('#ffb070', 1, 16, 2); l.position.set(0, 3, 0); R.add(l);
  }, enter() { if (!towelHat) { towelHat = new THREE.Group(); [-1, 1].forEach(s => { const r = mesh(new THREE.TorusGeometry(.16, .09, 8, 14), TN('#f3c7cf'), s * .25, .28, 0, towelHat); r.rotation.y = Math.PI / 2; }); mesh(new THREE.CylinderGeometry(.42, .42, .16, 18), TN('#f3c7cf'), 0, .2, 0, towelHat); } me.head.add(towelHat); },
  leave() { if (towelHat && towelHat.parent) towelHat.parent.remove(towelHat); },
  near(p) { return Math.hypot(p.x - (SHOP.x + 4.5), p.z - (SHOP.z - Dd2() + 2.6)) < 2 ? { label: '🥚 식혜와 구운 계란', fn: () => { say(me, '역시 찜질방엔 식혜랑 계란이지!', 3000); doEmote(me, 'heart'); toast('식혜 한 모금에 피로가 싹 🥚'); } } : null; } },
  massage: { wall: '#efe4f2', floor: '#d8c8b8', own: true, sign: true, build(R, W, Dd) {
    SU.beds = [];
    [-4, 0, 4].forEach((x, k) => { TB(R, x, .4, -1, 1.1, .8, 2.4, '#fbf6ee'); TB(R, x, .84, -1.9, .7, .1, .4, '#c9b8e8'); TB(R, x, .82, -.5, 1.12, .05, 1.2, '#c9b8e8'); block(x, -1, .6, 1.25); SU.beds.push({ x, z: -1 }); for (let c = 0; c < 2; c++) { TC2(R, x + .9, .3 + c * .12, 1.2 - c * .3, .06, .06, .2, '#fbf6ee', 8); TS(R, x + .9, .45 + c * .12, 1.2 - c * .3, .05, '#ffcf70', true); } });
    [[-W + .8, -Dd + .8], [W - .8, -Dd + .8], [W - .8, Dd - .8]].forEach(([x, z]) => { const pl = itemMesh('plant'); pl.scale.setScalar(2); pl.position.set(x, 0, z); R.add(pl); });
    const sg = signMesh(['💆 포근 마사지', '어깨 · 발 · 산전 마사지'], 4, 1.1, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 3, -Dd + .05); R.add(sg);
  }, enter() { dimRoom(.5, .3, .9); }, after() { crowd([['관리사', '2410', 6, 2, Math.PI, '']]); }, frame: dt => crowdFrame(dt),
  near(p) { const b = (SU.beds || []).find(b2 => Math.hypot(p.x - (SHOP.x + b2.x), p.z - (SHOP.z + b2.z)) < 2.2); return b ? { label: '💆 마사지 받기', fn: () => { sitOn({ x: SHOP.x + b.x, z: SHOP.z + b.z, ry: Math.PI, h: .9 }); const m = SU.crowd && SU.crowd[0]; if (m) { m.g.position.set(SHOP.x + b.x + 1.1, 0, SHOP.z + b.z); m.g.rotation.y = -Math.PI / 2; say(m, '힘 빼시고 편하게 누우세요. 어깨부터 풀어 드릴게요', 4000); } setTimeout(() => { toast('어깨가 사르르 풀렸어요. 오늘도 수고 많았어요 💜', 3500); hearts(me.g.position, 6); }, 7000); } } : null; } },
  nap: { wall: '#1e2a4a', floor: '#2a3a5a', own: true, sign: true, noLights: true, build(R, W, Dd) {
    SU.pods = [];
    for (let k = 0; k < 4; k++) { const x = -4.5 + k * 3, z = -Dd + 1.8, g = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(1, 16, 12), M('#f6f6f2'), 0, 1, 0, g); b.scale.set(1.2, .9, 1.6); mesh(new THREE.CircleGeometry(.6, 20), new THREE.MeshBasicMaterial({ color: '#9fd0ff', toneMapped: false }), 0, 1, 1.58, g); g.position.set(x, 0, z); R.add(g); block(x, z, 1.2, 1.6); SU.pods.push({ x, z }); }
    for (let k = 0; k < 30; k++) mesh(new THREE.SphereGeometry(.04, 6, 4), neonMat('#fff3c8'), (Math.random() - .5) * W * 2, 3.2, (Math.random() - .5) * Dd * 2, R);
    const sg = signMesh(['😴 꿀잠 캡슐', '10분만 눈 붙이고 가요'], 4, 1.1, '#1e2a4a', '#c8e8ff'); sg.position.set(0, 3.4, -Dd + .05); R.add(sg);
    const l = new THREE.PointLight('#8fb8ff', .9, 16, 2); l.position.set(0, 3, 0); R.add(l);
  }, enter() { dimRoom(.25, .05, .85); healMusic(); }, near(p) { const pd = (SU.pods || []).find(q => Math.hypot(p.x - (SHOP.x + q.x), p.z - (SHOP.z + q.z + 1.6)) < 2); return pd ? { label: '😴 낮잠 자기', fn: () => openNap() } : null; } },
  yoga: { wall: '#f3ece2', floor: '#c99a6a', own: true, sign: true, build(R, W, Dd) {
    for (let k = 0; k < 8; k++) { const x = -4.5 + (k % 4) * 3, z = -1.5 + Math.floor(k / 4) * 3; TB(R, x, .02, z, .8, .03, 2, ['#c9b8e8', '#8cc4af', '#f3c7cf', '#a9c9e8'][k % 4]); }
    mesh(new THREE.PlaneGeometry(W * 1.6, 2.6), S('#dff0ff', { metalness: .6, roughness: .1 }), 0, 1.6, -Dd + .05, R);
    [[-W + .8, Dd - .8], [W - .8, -Dd + .8], [-W + .8, -Dd + .8]].forEach(([x, z]) => { const pl = itemMesh('plant'); pl.scale.setScalar(2.2); pl.position.set(x, 0, z); R.add(pl); });
    const sg = signMesh(['🧘 숨 요가', '임산부 · 산후 요가'], 3.6, 1, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 3.3, -Dd + .08); R.add(sg);
  }, after() { crowd([['요가 선생님', '0410', 0, -Dd2() + 1.6, 0, '']]); }, frame: dt => crowdFrame(dt),
  near(p) { return { label: '🧘 따라 하기 (스트레칭)', fn: () => { const t = SU.crowd && SU.crowd[0]; const L2 = ['숨을 깊게 들이마시고… 천천히 내쉬어요', '어깨를 크게 돌려 볼까요?', '고양이 자세로 허리를 풀어 줘요', '아기에게 인사하듯 배를 쓰다듬어요 💜']; let i = 0; const step = () => { if (zone !== 'shop' || i >= L2.length) { toast('몸이 한결 가벼워졌어요 🧘'); return; } if (t) { say(t, L2[i], 3200); doEmote(t, i % 2 ? 'wave' : 'heart'); } doEmote(me, i % 2 ? 'wave' : 'heart'); i++; setTimeout(step, 3400); }; step(); } }; } }
};
const Dd2 = () => SHOP.d;
Object.assign(THEMES, VENUE_THEMES);
SHOP_TIERS.venue = { w: 9, d: 7, slots: 0, label: '' };

/* 두더지 잡기 (20초) */
function openMole() {
  const ov = document.createElement('div'); ov.id = 'mole'; ov.innerHTML = '<div class="mb"><h2>🔨 두더지 잡기</h2><p id="moleS">20초 동안 두더지를 잡아요!</p><div class="mg"></div><button type="button" id="moleX">그만하기</button></div>'; document.body.appendChild(ov);
  const grid = ov.querySelector('.mg'); const holes = []; for (let i = 0; i < 9; i++) { const b = document.createElement('button'); b.type = 'button'; b.className = 'mh'; grid.appendChild(b); holes.push(b); }
  let score = 0, left = 20, up = -1; const best = +(store.get('bvMole') || 0);
  holes.forEach((b, i) => b.onclick = () => { if (i === up) { score++; b.textContent = '💥'; up = -1; } });
  const tick = setInterval(() => { holes.forEach(h => h.textContent = ''); up = Math.floor(Math.random() * 9); holes[up].textContent = '🐹'; }, 650);
  const clock = setInterval(() => { left--; ov.querySelector('#moleS').textContent = `남은 시간 ${left}초 · 점수 ${score}`; if (left <= 0) end(); }, 1000);
  const end = () => { clearInterval(tick); clearInterval(clock); ov.remove(); const nb = score > best; if (nb) store.set('bvMole', String(score)); toast(`두더지 ${score}마리! ${nb ? '최고 기록이에요 🏆' : `최고 기록 ${best}마리`}`, 3200); if (score >= 10) hearts(me.g.position, 8); say(me, `두더지 ${score}마리 잡았다!`, 3000); };
  ov.querySelector('#moleX').onclick = end;
}
/* 낮잠 (숲 소리) */
function openNap() {
  bgm.hush = true; bgmPause(.6); if (!TRK.k) rainStart(); doEmote(me, 'heart');
  const ov = document.createElement('div'); ov.id = 'nap'; ov.innerHTML = '<div class="nb"><p class="z">z z z</p><h2>쉿… 잠깐 쉬어 가요</h2><p id="napT">숲속 바람 소리를 들으며 눈을 감아 보세요</p><button type="button">개운하게 일어나기</button></div>'; document.body.appendChild(ov);
  let s = 0; const t = setInterval(() => { s++; ov.querySelector('#napT').textContent = `${Math.floor(s / 60)}분 ${s % 60}초째 쉬는 중`; }, 1000);
  ov.querySelector('button').onclick = () => { clearInterval(t); ov.remove(); rainStop(); if (!TRK.k) { bgm.hush = false; bgmPlay(); } toast('푹 쉬었어요. 오늘도 고마워요 💙', 3000); };
}

/* ---------- 거리 뒤편 놀거리 구역 3곳: 밤마실 거리 · 힐링 거리 · 오락 거리 (입점 없이 그냥 노는 곳) ---------- */
const VENUE = (id, name, theme, color, greet, staff) => ({ ...PLACE(id, name, theme, color, greet, []), tier: 'venue', label: '놀거리', staff });
Object.assign(SHOP_DATA, {
  'CLUB 별빛': VENUE('v-club', 'CLUB 별빛', 'club', '#ff5fa2', '오늘 밤은 신나게! 🪩', '바텐더'),
  '달빛 바': VENUE('v-bar', '달빛 바', 'bar', '#ff9a4d', '어서 오세요. 무알콜 칵테일 한 잔 어때요? 🍹', '매니저'),
  '노래방 반짝': VENUE('v-karaoke', '노래방 반짝', 'karaoke', '#b77bff', '3번 방 비어 있어요! 🎤', '사장님'),
  '별빛 오락실': VENUE('v-arcade', '별빛 오락실', 'arcade', '#4de8ff', '두더지 잡기 최고 기록 도전해 보세요! 🕹️', '사장님'),
  '인형뽑기 왕국': VENUE('v-claw', '인형뽑기 왕국', 'claw', '#ff5fa2', '오늘은 잘 뽑힐 거예요! 🧸', '사장님'),
  '별빛 찜질방': VENUE('v-jjim', '별빛 찜질방', 'jjim', '#c98a5a', '어서 오세요~ 양머리 수건 드릴게요 ♨', '카운터'),
  '포근 마사지': VENUE('v-massage', '포근 마사지', 'massage', '#c9b8e8', '편하게 누우세요. 오늘 많이 피곤하셨죠?', '안내'),
  '꿀잠 캡슐': VENUE('v-nap', '꿀잠 캡슐', 'nap', '#8fb8ff', '쉿… 빈 캡슐에서 쉬어 가세요 😴', '안내'),
  '숨 요가': VENUE('v-yoga', '숨 요가', 'yoga', '#8cc4af', '매트에 앉아서 같이 숨 쉬어 봐요 🧘', '안내')
});
const DISTRICTS = [
  { key: 'night', name: '🌙 밤마실 거리', sub: '클럽 · 달빛 바 · 포장마차', sx: -1, sz: 1, color: '#ff5fa2', venues: [['CLUB 별빛', 'E', 12, 10, 12, '#2b2240'], ['달빛 바', 'S', 10, 8, 8, '#4a2a2a']] },
  { key: 'heal', name: '🌿 힐링 거리', sub: '찜질방 · 마사지 · 꿀잠 캡슐 · 요가', sx: -1, sz: -1, color: '#8cc4af', venues: [['별빛 찜질방', 'E', 12, 9, 7, '#c98a5a'], ['포근 마사지', 'S', 10, 8, 7, '#c9b8e8'], ['꿀잠 캡슐', 'W', 10, 8, 7, '#5a6a9a'], ['숨 요가', 'N', 10, 8, 7, '#8cc4af']] },
  { key: 'play', name: '🕹️ 오락 거리', sub: '오락실 · 노래방 · 인형뽑기', sx: 1, sz: 1, color: '#4de8ff', venues: [['별빛 오락실', 'W', 12, 9, 9, '#2a2250'], ['노래방 반짝', 'N', 10, 8, 9, '#4a2a6a'], ['인형뽑기 왕국', 'S', 10, 8, 7, '#e8a7b6']] }
];
(function buildDistricts() {
  const g = plazaGroup, solid = (x, z, r) => plazaSolids.push({ x: PLAZA.x + x, z: PLAZA.z + z, r });
  DISTRICTS.forEach(D => {
    const C = { x: D.sx * 64, z: D.sz * 64 }; D.C = C;
    // 바닥: 둥근 마당 + 들어오는 길
    mesh(new THREE.CylinderGeometry(15, 15, .06, 48), M(D.key === 'heal' ? '#c9d8b8' : D.key === 'night' ? '#4a3a5a' : '#3a3a6a'), C.x, .2, C.z, g);
    const gx = D.sx * 27, gz = D.sz * 27, len = Math.hypot(C.x - gx, C.z - gz), ang = Math.atan2(C.x - gx, C.z - gz);
    const road = mesh(new THREE.BoxGeometry(5, .05, len), M(D.key === 'heal' ? '#dccdb3' : '#5a4a6a'), (gx + C.x) / 2, .21, (gz + C.z) / 2, g); road.rotation.y = ang;
    for (let t = 1; t < len; t += 3) [-2.4, 2.4].forEach(o => mesh(new THREE.SphereGeometry(.1, 6, 4), neonMat(D.color), gx + Math.sin(ang) * t + Math.cos(ang) * o, .28, gz + Math.cos(ang) * t - Math.sin(ang) * o, g));
    // 입구 아치
    const ar = new THREE.Group(); [-3, 3].forEach(x => mesh(new THREE.BoxGeometry(.6, 5.4, .6), M('#2b2a33'), x, 2.7, 0, ar)); mesh(new THREE.BoxGeometry(7.2, 1.3, .6), M('#2b2a33'), 0, 5.6, 0, ar);
    const as = signMesh([D.name, D.sub], 6.6, 1.2, '#1e1a28', '#fff3c8'); as.position.set(0, 5.6, .32); ar.add(as); const as2 = as.clone(); as2.position.z = -.32; as2.rotation.y = Math.PI; ar.add(as2);
    mesh(new THREE.BoxGeometry(7.4, .12, .12), neonMat(D.color), 0, 6.3, .33, ar); mesh(new THREE.BoxGeometry(7.4, .12, .12), neonMat(D.color), 0, 4.9, .33, ar);
    ar.position.set(gx, 0, gz); ar.rotation.y = ang + Math.PI; g.add(shadows(ar)); solid(gx + Math.cos(ang) * 3, gz - Math.sin(ang) * 3, .5); solid(gx - Math.cos(ang) * 3, gz + Math.sin(ang) * 3, .5);
    plazaMarks.push({ n: D.name.replace(/^\S+\s/, ''), x: C.x, z: C.z, kind: 'fun' });
    // 가게 건물: 마당을 둘러싸고 문이 마당 쪽
    const dir = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
    D.venues.forEach(([name, side, w, d, h, col]) => {
      const [dx, dz] = dir[side], bx = C.x + dx * 24, bz = C.z + dz * 24, ry = Math.atan2(-dx, -dz);
      const b = new THREE.Group(); b.position.set(bx, 0, bz); b.rotation.y = ry; g.add(b);
      const vst = VENUE_STY[name], wc = vst ? vst.wall : '#5a5270';
      const tex = facadeTex(wc).clone(); tex.needsUpdate = true; tex.repeat.set(w / 4, Math.max(1, (h - 3.4) / 4)); const emi = winEmi[wc].clone(); emi.needsUpdate = true; emi.repeat.copy(tex.repeat);
      mesh(new THREE.BoxGeometry(w, h - 3.4, d), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: emi, emissive: '#ffffff', emissiveIntensity: 1, roughness: .8 }), 0, 3.4 + (h - 3.4) / 2, 0, b);
      mesh(new THREE.BoxGeometry(w, 3.4, d), M(vst ? vst.base : col), 0, 1.7, 0, b); mesh(new THREE.BoxGeometry(w + .3, .35, d + .3), M(vst ? vst.trim : '#3a3448'), 0, h + .17, 0, b);
      mesh(new THREE.PlaneGeometry(w * .6, 2.2), S('#f6dc9e', { emissive: '#d9a65a', emissiveIntensity: .5 }), -w * .12, 1.4, d / 2 + .02, b);
      mesh(new THREE.BoxGeometry(1.6, 2.6, .08), M('#2b2a33'), w * .3, 1.3, d / 2 + .05, b);
      const nc = neonMat(D.color); mesh(new THREE.BoxGeometry(w + .1, .14, .14), nc, 0, h - .1, d / 2 + .08, b); [-1, 1].forEach(k => mesh(new THREE.BoxGeometry(.14, h, .14), nc, k * w / 2, h / 2, d / 2 + .08, b));
      const sg = signMesh([name], Math.min(w * .9, 1.6 + name.length * .75), 1.4, '#1e1a28', '#ffe9a8'); sg.position.set(0, 4.2, d / 2 + .12); b.add(sg);
      if (name === 'CLUB 별빛') { for (let k = 0; k < 7; k++) mesh(new THREE.BoxGeometry(.08, .08, 1.6), neonMat(['#ff2f8a', '#2fe8ff', '#7dff4d'][k % 3]), -w / 2 + 1 + k * 1.6, h + .6, 0, b); [-1.6, 1.6].forEach(x => { mesh(new THREE.CylinderGeometry(.05, .05, .9, 6), M('#c9a27a'), w * .3 + x, .45, d / 2 + 2, b); }); mesh(new THREE.CylinderGeometry(.03, .03, 3.2, 6), M('#e2423a'), w * .3, .8, d / 2 + 2, b).rotation.z = Math.PI / 2; }
      if (vst) decoShop(b, vst, w, d, h, 'venue');
      shadows(b);
      const ww = side === 'E' || side === 'W' ? d : w, dd = side === 'E' || side === 'W' ? w : d;
      plazaMarks.push({ n: name, x: bx, z: bz, w: ww, d: dd, tier: 'venue', col: D.color });
      const fx = Math.sin(ry), fz = Math.cos(ry);
      shopDoors.push({ shop: { n: name, tier: 'venue', t: '' }, x: PLAZA.x + bx + fx * (d / 2 + 1.4) + Math.cos(ry) * w * .3, z: PLAZA.z + bz + fz * (d / 2 + 1.4) - Math.sin(ry) * w * .3 });
    });
    // 마당 꾸미기
    if (D.key === 'night') {
      [[-6, -4], [-6, 4], [0, 7]].forEach(([x, z], k) => { const t = new THREE.Group(); mesh(new THREE.ConeGeometry(3.2, 1.6, 4), M('#e8742a'), 0, 3, 0, t).rotation.y = Math.PI / 4; [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]].forEach(([a, c]) => mesh(new THREE.CylinderGeometry(.06, .06, 2.4, 6), M('#8a8f9a'), a, 1.2, c, t)); TB(t, 0, .7, 0, 1.8, .08, 1, '#c9b292'); TB(t, 0, .35, 0, .1, .7, .1, '#8a5e40'); t.position.set(C.x + x, 0, C.z + z); g.add(t); solid(C.x + x, C.z + z, .9);
        [[0, -1.1, 0], [0, 1.1, Math.PI]].forEach(([ox, oz, r]) => { mesh(new THREE.CylinderGeometry(.22, .22, .45, 10), M('#e2423a'), C.x + x + ox, .22, C.z + z + oz, g); plazaSeats.push({ x: PLAZA.x + C.x + x + ox, z: PLAZA.z + C.z + z + oz, ry: r, h: .45 }); });
        const ps = signMesh(['포장마차'], 1.6, .45, '#e8742a', '#fff3c8'); ps.position.set(C.x + x, 2.3, C.z + z + 1.65); g.add(ps); }
      );
      for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; mesh(new THREE.SphereGeometry(.3, 10, 8), S('#e2423a', { emissive: '#ff5030', emissiveIntensity: .9 }), C.x + Math.cos(a) * 13, 4.2, C.z + Math.sin(a) * 13, g); mesh(new THREE.CylinderGeometry(.04, .04, 4.2, 4), M('#2b2a33'), C.x + Math.cos(a) * 13, 2.1, C.z + Math.sin(a) * 13, g); }
      const l = new THREE.PointLight('#ff8a5a', 1.4, 34, 1.6); l.position.set(C.x, 6, C.z); g.add(l);
    }
    if (D.key === 'heal') {
      mesh(new THREE.CylinderGeometry(5, 5, .1, 32), S('#5fa6c9', { roughness: .15 }), C.x, .25, C.z, g); solid(C.x, C.z, 5.2);
      for (let k = 0; k < 7; k++) { const a = k / 7 * 6.28; mesh(new THREE.CircleGeometry(.6, 12), M('#6aa866'), C.x + Math.cos(a) * 3, .32, C.z + Math.sin(a) * 3, g).rotation.x = -Math.PI / 2; mesh(new THREE.SphereGeometry(.22, 8, 6), S('#f3c7cf'), C.x + Math.cos(a) * 3, .42, C.z + Math.sin(a) * 3, g); }
      for (let k = 0; k < 10; k++) { const a = k / 10 * 6.28 + .3; mesh(new THREE.CylinderGeometry(.5, .6, .14, 8), M('#cfc6b8'), C.x + Math.cos(a) * 8, .26, C.z + Math.sin(a) * 8, g); }
      [[-11, -6], [11, 6], [-6, 11], [6, -11]].forEach(([x, z]) => { for (let k = 0; k < 6; k++) mesh(new THREE.CylinderGeometry(.08, .1, 4 + k % 3, 6), M('#7cb05a'), C.x + x + (k % 3) * .4, 2.2, C.z + z + Math.floor(k / 3) * .4, g); solid(C.x + x + .4, C.z + z + .2, .8); });
      [[-9, 9], [9, -9]].forEach(([x, z]) => { const lt = new THREE.Group(); TB(lt, 0, .4, 0, .5, .8, .5, '#b3ada2'); TB(lt, 0, 1.1, 0, .7, .5, .7, '#b3ada2'); mesh(new THREE.BoxGeometry(.4, .3, .4), S('#ffcf70', { emissive: '#ffb040', emissiveIntensity: 1 }), 0, 1.1, 0, lt); TB(lt, 0, 1.5, 0, .9, .2, .9, '#9a948a'); lt.position.set(C.x + x, 0, C.z + z); g.add(lt); solid(C.x + x, C.z + z, .5); });
      [[0, -10, 0], [0, 10, Math.PI], [-10, 0, Math.PI / 2]].forEach(([x, z, r]) => { bench(C.x + x, C.z + z, r, g); solid(C.x + x, C.z + z, .6); [-.45, .45].forEach(o => plazaSeats.push({ x: PLAZA.x + C.x + x + Math.cos(r) * o, z: PLAZA.z + C.z + z - Math.sin(r) * o, ry: r, h: .55 })); });
      const sg = signMesh(['🍃 명상 정원', '잠깐 앉아서 숨 고르기'], 3.4, 1, '#fbf3e6', '#3a5a3a'); sg.position.set(C.x, 1.4, C.z + 6.3); g.add(sg);
      const l = new THREE.PointLight('#c8f0d0', 1.1, 34, 1.6); l.position.set(C.x, 7, C.z); g.add(l);
    }
    if (D.key === 'play') {
      for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) if (i * i + j * j <= 10) { const t = mesh(new THREE.PlaneGeometry(1.8, 1.8), new THREE.MeshBasicMaterial({ color: ['#ff5fa2', '#4de8ff', '#ffe14d', '#b77bff'][(i + j + 8) % 4], transparent: true, opacity: .55 }), C.x + i * 2, .25, C.z + j * 2, g); t.rotation.x = -Math.PI / 2; (D.tiles = D.tiles || []).push(t); }
      [[-9, -8], [9, 8]].forEach(([x, z], k) => { const cab = new THREE.Group(); TB(cab, 0, 1.1, 0, 1.2, 2.2, 1, ['#ff5fa2', '#4de8ff'][k]); mesh(new THREE.PlaneGeometry(.9, .7), new THREE.MeshBasicMaterial({ color: '#2fe8ff', toneMapped: false }), 0, 1.5, .51, cab); mesh(new THREE.BoxGeometry(1.25, .3, 1.05), neonMat(['#ffe14d', '#ff5fa2'][k]), 0, 2.3, 0, cab); cab.position.set(C.x + x, 0, C.z + z); cab.lookAt(PLAZA.x + C.x, 0, PLAZA.z + C.z); cab.position.set(C.x + x, 0, C.z + z); g.add(cab); solid(C.x + x, C.z + z, .8); });
      const big = signMesh(['GAME ZONE'], 6, 1.6, '#141028', '#4de8ff'); big.position.set(C.x, 7, C.z); g.add(big); const big2 = big.clone(); big2.rotation.y = Math.PI; g.add(big2); mesh(new THREE.CylinderGeometry(.15, .15, 6.2, 8), M('#2b2a33'), C.x, 3.1, C.z, g); solid(C.x, C.z, .4);
      const l = new THREE.PointLight('#8fd8ff', 1.2, 34, 1.6); l.position.set(C.x, 6, C.z); g.add(l);
    }
  });
})();
function districtFrame(dt) { const D = DISTRICTS[2]; if (D.tiles) { const b = Math.floor(T * 2); D.tiles.forEach((t, i) => t.material.color.set(['#ff5fa2', '#4de8ff', '#ffe14d', '#b77bff'][(i + b) % 4])); } }

function dressShop(sd) {
  const T = SHOP_TIERS[sd.tier] || SHOP_TIERS.standard, W = T.w, Dd = T.d;
  SHOP.w = W; SHOP.d = Dd; SHOP_DOOR.z = SHOP.z + Dd - .9;
  while (shopRoom.children.length) shopRoom.remove(shopRoom.children[0]);
  if (SU.npc) { dropPerson(SU.npc); SU.npc = null; }
  crowdDrop();
  Object.assign(SU, { walls: [], boards: [], boxes: [], seats: [], anim: [], chand: null, screen: null, hero: null, photo: null, fx: null, claws: [], beds: [], pods: [] });
  const premium = sd.tier === 'premium', small = sd.tier === 'small', TH = THEMES[sd.theme] || {};
  const wallMat = new THREE.MeshStandardMaterial({ color: TH.wall || (premium ? '#f6f1ea' : small ? '#efe4d4' : '#f4ece2'), roughness: .95 });
  mesh(new THREE.BoxGeometry(W * 2 + .4, .3, Dd * 2 + .4), TH.floor ? M(TH.floor) : premium ? S('#ece6de', { roughness: .35, metalness: .05 }) : M(small ? '#c9a27a' : '#d8c2a2'), 0, -.15, 0, shopRoom);
  mesh(new THREE.BoxGeometry(W * 2 + 6, .1, Dd * 2 + 6), M('#c9b292'), 0, -.32, 0, shopRoom);
  if (!premium && !TH.own) for (let x = -W + 1; x < W; x += 2) mesh(new THREE.BoxGeometry(.04, .02, Dd * 2), M('#c8b08e'), x, .01, 0, shopRoom);
  else { const rug = mesh(new THREE.CylinderGeometry(4.2, 4.2, .02, 48), M(sd.color), 0, .012, .5, shopRoom); }
  const WH = premium && !TH.own ? 7.2 : premium || sd.tier === 'venue' ? 5 : small ? 3 : 3.6;
  const wall = (w, d, x, z, nx, nz) => { const m = mesh(new THREE.BoxGeometry(w, WH, d).translate(0, WH / 2, 0), wallMat, x, 0, z, shopRoom); m.userData = { nx, nz, x, z }; SU.walls.push(m); return m; };
  wall(W * 2 + .4, .2, 0, -Dd - .1, 0, -1); wall(.2, Dd * 2, -W - .1, 0, -1, 0); wall(.2, Dd * 2, W + .1, 0, 1, 0);
  wall(W - .9, .2, -(W + .9) / 2, Dd + .1, 0, 1); wall(W - .9, .2, (W + .9) / 2, Dd + .1, 0, 1);
  // 현수막
  const banner = signMesh(sd.place ? [sd.name] : [sd.brand + (sd.sample ? ' (예시)' : ''), T.label + ' · ' + sd.name], small ? 3.4 : premium ? 8 : 6, small ? 1 : premium ? 1.8 : 1.5, sd.color, '#2b2a3a');
  banner.position.set(0, WH - (small ? .7 : 1), -Dd + .02); if (!TH.sign) shopRoom.add(banner);
  // 상품 액자
  const fw = small ? 1.3 : 1.9, fh = small ? 1.5 : 2.2;
  (TH.own ? [] : wallSlots(Math.min(T.slots, sd.products.length), W, Dd)).forEach(([x, z, ry], i) => {
    const p = sd.products[i], fr = new THREE.Group(); fr.position.set(x, 0, z); fr.rotation.y = ry; shopRoom.add(fr);
    mesh(new THREE.BoxGeometry(fw, fh, .06), M(sd.color), 0, 1.5, .03, fr);
    const pic = mesh(new THREE.PlaneGeometry(fw - .2, fh - .2), new THREE.MeshBasicMaterial({ map: productTex(p), toneMapped: false }), 0, 1.5, .07, fr); pic.userData.prod = p;
    mesh(new THREE.BoxGeometry(fw - .1, .1, .35), M('#e3d4c0'), 0, .4, .18, fr);
    SU.boards.push({ p, pic, x: SHOP.x + x + Math.sin(ry) * 1.3, z: SHOP.z + z + Math.cos(ry) * 1.3 });
  });
  // 옷걸이 + 걸린 상품
  const hang = sd.products.filter(p => p.decor || p.shape === undefined).slice(0, premium ? 8 : small ? 2 : 4);
  const racks = premium ? [[-5.5, -2.5], [5.5, -2.5]] : small ? [[0, -.6]] : [[-2.5, .5], [2, .5]];
  if (TH.own) { hang.length = 0; racks.length = 0; }
  if (hang.length) racks.forEach(([x, z]) => rack(x, z, small ? 1.8 : 2.6, shopRoom));
  else racks.forEach(([x, z], ri) => {
    // 옷이 아닌 가게는 진열 테이블 위에 상품 카드를 세워요
    mesh(new THREE.BoxGeometry(2.8, .8, 1.2), M('#f1e9de'), x, .4, z, shopRoom); mesh(new THREE.BoxGeometry(2.9, .06, 1.3), M('#b08a6c'), x, .83, z, shopRoom); SU.boxes.push({ x, z, hx: 1.45, hz: .65 });
    sd.products.slice(ri * 2, ri * 2 + 2).forEach((p, k) => { const card = mesh(new THREE.PlaneGeometry(1.05, 1.23), new THREE.MeshBasicMaterial({ map: productTex(p), toneMapped: false, side: THREE.DoubleSide }), x - .65 + k * 1.3, 1.5, z, shopRoom); card.rotation.x = -.12; card.userData.prod = p; SU.boards.push({ p, pic: card, x: SHOP.x + x - .65 + k * 1.3, z: SHOP.z + z + 1.1 }); });
  });
  hang.forEach((p, i) => { const r = racks[i % racks.length], o = onesieMesh(p), k = Math.floor(i / racks.length), n = Math.ceil(hang.length / racks.length); o.position.set(r[0] - (n - 1) * .45 + k * .9, -.05, r[1]); o.rotation.y = .15; o.userData.cloth.userData.prod = p; shopRoom.add(o); SU.boards.push({ p, pic: o.userData.cloth, x: SHOP.x + o.position.x, z: SHOP.z + r[1] + 1 }); });
  // 계산대
  const cx = small ? 2.6 : W - 3, cz = small ? 1.6 : Dd - 2.6;
  mesh(new THREE.BoxGeometry(small ? 1.6 : 2.6, 1, .8), M('#f1e9de'), cx, .5, cz, shopRoom); mesh(new THREE.BoxGeometry(small ? 1.7 : 2.7, .08, .9), M('#b08a6c'), cx, 1.04, cz, shopRoom);
  SU.boxes.push({ x: cx, z: cz, hx: small ? .85 : 1.35, hz: .45 });
  if (sd.coupon) { const cp = signMesh(['쿠폰 ' + sd.coupon.code, sd.coupon.text], small ? 1.5 : 2.4, .62, '#fff3c8', '#5a3e4e'); cp.position.set(cx, .55, cz + .42); shopRoom.add(cp); }
  if (premium) {
    // 대형 화면: 상품이 3초마다 바뀌어요
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 288; const st = new THREE.CanvasTexture(sc);
    const big = !TH.own, sw2 = big ? 8 : 5.1, sh2 = big ? 4.5 : 2.85, sx2 = big ? 9.3 : -W + 3.5, sy2 = big ? 4.6 : 3.2;
    mesh(new THREE.BoxGeometry(sw2 + .3, sh2 + .25, .12), M('#2b2a33'), sx2, sy2, -Dd + .08, shopRoom);
    mesh(new THREE.PlaneGeometry(sw2, sh2), new THREE.MeshBasicMaterial({ map: st, toneMapped: false }), sx2, sy2, -Dd + .15, shopRoom);
    SU.screen = { c: sc, t: st, i: 0, at: 0 };
    // 신상품 회전 단상
    const hero = sd.products.find(p => p.hero) || sd.products[0];
    mesh(new THREE.CylinderGeometry(1.3, 1.4, .5, 32), M('#f1e9de'), 0, .25, .5, shopRoom); mesh(new THREE.TorusGeometry(1.32, .05, 6, 40), S(sd.color, { emissive: sd.color, emissiveIntensity: .6 }), 0, .52, .5, shopRoom).rotation.x = Math.PI / 2;
    let hg; if (hero.shape) { hg = new THREE.Group(); const hc = mesh(new THREE.PlaneGeometry(1.5, 1.75), new THREE.MeshBasicMaterial({ map: productTex(hero), toneMapped: false, side: THREE.DoubleSide }), 0, 1.55, 0, hg); hg.userData.cloth = hc; hg.position.set(0, 0, .5); } else { hg = onesieMesh(hero); hg.scale.setScalar(1.9); hg.position.set(0, -.6, .5); }
    hg.userData.cloth.userData.prod = hero; shopRoom.add(hg); SU.hero = hg;
    const hs = signMesh(['신상품', hero.name], 2.2, .75, sd.color, '#2b2a3a'); hs.position.set(0, 3.6, .5); shopRoom.add(hs); SU.anim.push(hs);
    SU.boards.push({ p: hero, pic: hg.userData.cloth, x: SHOP.x, z: SHOP.z + 2.3 }); SU.boxes.push({ x: 0, z: .5, hx: 1.4, hz: 1.4 });
    // 엄마 라운지: 앉을 수 있는 소파 2개
    [[W - 3.2, -4.4, -Math.PI / 2], [W - 3.2, -1.6, -Math.PI / 2]].forEach(([x, z, ry]) => {
      const so = new THREE.Group(); mesh(new THREE.BoxGeometry(2.2, .45, .9), M('#e3c7b8'), 0, .3, 0, so); mesh(new THREE.BoxGeometry(2.2, .6, .25), M('#e3c7b8'), 0, .65, -.35, so); so.position.set(x, 0, z); so.rotation.y = ry + Math.PI; shopRoom.add(so);
      SU.boxes.push({ x, z, hx: .5, hz: 1.15 }); [-.55, .55].forEach(o => SU.seats.push({ x: SHOP.x + x - Math.sin(ry) * .05, z: SHOP.z + z + o, ry: ry + Math.PI, h: .55 }));
    });
    mesh(new THREE.CylinderGeometry(.5, .5, .5, 20), M('#f1e9de'), W - 4.6, .25, -3, shopRoom); SU.boxes.push({ x: W - 4.6, z: -3, hx: .5, hz: .5 });
    const ls = signMesh(['엄마 라운지'], 2, .55, '#fbf3e6', '#5a3e4e'); ls.position.set(W - .05, 2.6, -3); ls.rotation.y = -Math.PI / 2; shopRoom.add(ls);
    // 포토존
    const pz = new THREE.Group(); mesh(new THREE.BoxGeometry(3.4, 3, .2), M(sd.color), 0, 1.5, 0, pz);
    for (let k = 0; k < 9; k++) { const a = Math.PI * (k / 8); mesh(new THREE.SphereGeometry(.28, 12, 10), S(['#ffffff', '#f6e2a6', sd.color][k % 3]), Math.cos(a) * 1.9, 1.3 + Math.sin(a) * 1.9, .2, pz); }
    const ps = signMesh(['포토존', sd.brand], 2.2, .8, '#fbf3e6', '#5a3e4e'); ps.position.set(0, 1.8, .12); pz.add(ps);
    pz.position.set(-W + 2.6, 0, Dd - 2.2); pz.rotation.y = Math.PI / 2; shopRoom.add(pz); SU.boxes.push({ x: -W + 2.6, z: Dd - 2.2, hx: .3, hz: 1.8 });
    SU.photo = { x: SHOP.x - W + 4.2, z: SHOP.z + Dd - 2.2 };
    [[-6, 4, -4], [0, 4.2, 0], [6, 4, -4], [0, 4, 5]].forEach(([x, y, z]) => { const l = new THREE.PointLight('#fff4e0', .6, 16, 2); l.position.set(x, y, z); shopRoom.add(l); });
    [[-W + .8, Dd - .8], [W - .8, Dd - .8], [-W + .8, -Dd + .8]].forEach(([x, z]) => { const pl = itemMesh('plant'); pl.scale.setScalar(2.2); pl.position.set(x, 0, z); shopRoom.add(pl); });
  } else {
    [[-W + .6, Dd - .6]].forEach(([x, z]) => { const pl = itemMesh('plant'); pl.scale.setScalar(small ? 1.2 : 1.8); pl.position.set(x, 0, z); shopRoom.add(pl); });
    if (!TH.noLights) (small ? [[0, 2.4, 0]] : [[-4, 3, -2], [3, 3, -2], [0, 3, 3]]).forEach(([x, y, z]) => { const l = new THREE.PointLight('#fff0d8', .55, 13, 2); l.position.set(x, y, z); shopRoom.add(l); });
  }
  // ── 크기마다 다른 내부 구조 (브랜드 매장) ──
  if (!TH.own && !sd.place) {
    const R0 = shopRoom, B0 = (x, y, z, w, h, d, c, solid) => { const o = mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'string' ? M(c) : c, x, y, z, R0); if (solid) SU.boxes.push({ x, z, hx: w / 2, hz: d / 2 }); return o; };
    const glass = new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: .28, roughness: .05, metalness: .3, depthWrite: false }), gold = S('#d8b25a', { metalness: .7, roughness: .3 });
    if (premium) {
      // 2층 갤러리 (뒤쪽 메자닌) + 계단 + 유리 난간
      B0((-W + 3) / 2, 3.3, -Dd + 2, W + 3, .25, 4, '#f1e9de'); B0((-W + 3) / 2, 3.2, -Dd + 2, W + 3, .06, 4.1, gold);
      mesh(new THREE.BoxGeometry(W + 3, 1, .06), glass, (-W + 3) / 2, 3.95, -Dd + 4, R0); B0((-W + 3) / 2, 4.47, -Dd + 4, W + 3, .06, .1, gold);
      [-W + .5, (-W + 3) / 2, 2.8].forEach(x => B0(x, 1.6, -Dd + 3.8, .25, 3.2, .25, gold, true));
      for (let k = 0; k < 10; k++) B0(1.6, .16 + k * .32, -Dd + 4.4 + (9 - k) * .45, 2, .32, .45, '#e8e0d4'); SU.boxes.push({ x: 1.6, z: -Dd + 6.4, hx: 1, hz: 2.3 });
      const g2 = signMesh(['2F 갤러리 · 한정 컬렉션'], 3.4, .5, sd.color, '#2b2a3a'); g2.position.set((-W + 3) / 2, 4.85, -Dd + 4.06); R0.add(g2);
      for (let k = 0; k < 4; k++) { const st = new THREE.Group(); TC2(st, 0, .9, 0, .05, .05, 1.8, '#d8b25a', 8); const o = onesieMesh(sd.products[(k + 3) % sd.products.length] || { color: '#f6efe4', pat: 'dot' }); o.position.y = .4; st.add(o); st.position.set(-W + 2 + k * 3, 3.45, -Dd + 1.6); R0.add(st); }
      // 샹들리에
      { const ch = new THREE.Group(); TC2(ch, 0, .8, 0, .03, .03, 1.6, '#d8b25a', 6); [1.6, 1.1, .6].forEach((r, i) => { mesh(new THREE.TorusGeometry(r, .04, 6, 40), gold, 0, -i * .45, 0, ch).rotation.x = Math.PI / 2; for (let k = 0; k < 10 + i * 2; k++) { const a = k / (10 + i * 2) * 6.283; mesh(new THREE.SphereGeometry(.09, 8, 6), neonMat('#fff3d0'), Math.cos(a) * r, -i * .45 - .15, Math.sin(a) * r, ch); } }); ch.position.set(0, 6.3, 3); R0.add(ch); SU.chand = ch; const l = new THREE.PointLight('#fff1d8', 1, 20, 2); l.position.set(0, 5.4, 3); R0.add(l); }
      // 유리 진열장 (조명 받는 상품)
      [[-6.5, 4.5], [6.5, 4.5], [-6.5, .5], [6.5, .5]].forEach(([x, z], k) => { B0(x, .45, z, 1.6, .9, 1.1, '#2b2a33', true); mesh(new THREE.BoxGeometry(1.5, 1.1, 1), glass, x, 1.45, z, R0); B0(x, 2.02, z, 1.6, .06, 1.1, gold); const p = sd.products[k % sd.products.length]; if (p) { const c = mesh(new THREE.PlaneGeometry(.8, .95), new THREE.MeshBasicMaterial({ map: productTex(p), toneMapped: false, side: THREE.DoubleSide }), x, 1.4, z, R0); c.userData.prod = p; SU.boards.push({ p, pic: c, x: SHOP.x + x, z: SHOP.z + z + 1.2 }); } const sp = new THREE.SpotLight('#fff4e0', .8, 6, .5, .5); sp.position.set(x, 5, z); sp.target.position.set(x, 1, z); R0.add(sp, sp.target); });
      // VIP 피팅룸 · 디지털 키오스크 · 금색 테두리
      [[W - 6.5, -Dd + 1.4], [W - 3.5, -Dd + 1.4]].forEach(([x, z]) => { B0(x - 1.2, 1.3, z, .1, 2.6, 2, '#f1e9de', true); B0(x + 1.2, 1.3, z, .1, 2.6, 2, '#f1e9de', true); mesh(new THREE.BoxGeometry(2.3, 2.3, .05), M(sd.color), x, 1.25, z + 1, R0); B0(x, 2.65, z, 2.5, .1, 2.1, gold); });
      { const s2 = signMesh(['VIP 피팅룸'], 2.4, .45, '#2b2a33', '#d8b25a'); s2.position.set(W - 5, 2.95, -Dd + 2.45); R0.add(s2); }
      { const k = new THREE.Group(); TB(k, 0, .9, 0, .7, 1.8, .4, '#2b2a33'); mesh(new THREE.PlaneGeometry(.55, .9), neonMat(sd.color), 0, 1.25, .21, k); k.position.set(-3, 0, Dd - 1.6); R0.add(k); SU.boxes.push({ x: -3, z: Dd - 1.6, hx: .4, hz: .25 }); }
      [-Dd + .02].forEach(z => B0(0, WH - .15, z + .05, W * 2, .12, .06, gold)); [-W, W].forEach(x => B0(x + (x < 0 ? .12 : -.12), WH - .15, 0, .06, .12, Dd * 2, gold));
      const fl = signMesh([`${T.label} · ${(W * 2 * Dd * 2 / 3.3).toFixed(0)}평형`], 3.6, .5, '#2b2a33', '#d8b25a'); fl.position.set(0, 2.8, Dd - .12); fl.rotation.y = Math.PI; R0.add(fl);
    } else if (!small) {
      // 일반 매장: 가운데 원형 테이블 · 벽 선반 · 피팅룸 1칸 · 쇼윈도 · 트랙 조명
      { mesh(new THREE.CylinderGeometry(1, 1.05, .8, 24), M('#f1e9de'), 0, .4, -2.4, R0); mesh(new THREE.CylinderGeometry(1.05, 1.05, .06, 24), M('#b08a6c'), 0, .83, -2.4, R0); SU.boxes.push({ x: 0, z: -2.4, hx: 1, hz: 1 }); for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283; mesh(new THREE.BoxGeometry(.3, .22, .3), M([sd.color, '#f6efe4', '#c9e6d6'][k % 3]), Math.cos(a) * .6, .97, -2.4 + Math.sin(a) * .6, R0); } }
      [-W + .25, W - .25].forEach(x => [1.1, 1.8].forEach(y => { B0(x, y, Dd - 2.4, .45, .06, 2.4, '#b08a6c'); for (let k = 0; k < 4; k++) mesh(new THREE.BoxGeometry(.3, .32, .3), M([sd.color, '#f6efe4', '#e8c26e', '#c9b8f2'][(k + y * 3) % 4 | 0]), x, y + .19, Dd - 3.3 + k * .6, R0); }));
      { const x = -W + 1.4, z = -Dd + 1.3; B0(x + 1, 1.2, z, .1, 2.4, 1.8, '#f1e9de', true); mesh(new THREE.BoxGeometry(1.9, 2.1, .05), M(sd.color), x, 1.15, z + .9, R0); const fs = signMesh(['피팅룸'], 1.2, .35, '#fbf3e6', '#5a3e4e'); fs.position.set(x, 2.5, z + .93); R0.add(fs); }
      { const pd = mesh(new THREE.CylinderGeometry(.7, .75, .35, 20), M('#f1e9de'), W - 2.2, .18, Dd - 1.4, R0); SU.boxes.push({ x: W - 2.2, z: Dd - 1.4, hx: .7, hz: .7 }); const o = onesieMesh(sd.products[0] || { color: '#f6efe4', pat: 'dot' }); o.position.set(W - 2.2, .05, Dd - 1.4); o.rotation.y = Math.PI; R0.add(o); }
      for (let x = -W + 2.5; x < W - 1; x += 4) { B0(x, WH - .05, 0, .05, .05, Dd * 1.4, '#d8d2c8'); [-2.5, 2.5].forEach(z => mesh(new THREE.CylinderGeometry(.08, .11, .2, 10), M('#d8d2c8'), x, WH - .18, z, R0)); }
    } else {
      // 작은 가게: 칠판 입간판 · 전구 하나 · 벽 선반 · 동그란 러그
      { const ab = new THREE.Group(); const a1 = TB(ab, 0, .55, .15, .7, 1.1, .05, '#2b2a33'); a1.rotation.x = -.15; const a2 = TB(ab, 0, .55, -.15, .7, 1.1, .05, '#2b2a33'); a2.rotation.x = .15; const cs = signMesh(['오늘의 추천', sd.products[0] ? sd.products[0].name : '어서 오세요'], .6, .5, '#2b2a33', '#ffffff'); cs.position.set(0, .7, .19); cs.rotation.x = -.15; ab.add(cs); ab.position.set(-W + 1, 0, Dd - 1); R0.add(ab); SU.boxes.push({ x: -W + 1, z: Dd - 1, hx: .4, hz: .3 }); }
      { TC2(R0, 0, WH - .5, 0, .01, .01, 1, '#2b2a33', 4); const bl = mesh(new THREE.SphereGeometry(.15, 10, 8), neonMat('#fff1c8'), 0, WH - 1.05, 0, R0); const l = new THREE.PointLight('#ffe2b0', .5, 7, 2); l.position.set(0, WH - 1.1, 0); R0.add(l); }
      B0(-1.2, 1.6, -Dd + .25, 2, .06, .4, '#b08a6c'); for (let k = 0; k < 4; k++) mesh(new THREE.BoxGeometry(.3, .3, .3), M([sd.color, '#f6efe4', '#e8c26e', '#c9e6d6'][k]), -1.95 + k * .5, 1.79, -Dd + .25, R0);
      mesh(new THREE.CylinderGeometry(1.2, 1.2, .02, 28), M(sd.color), 0, .014, .6, R0);
    }
  }
  if (TH.build) TH.build(shopRoom, W, Dd, sd);
  // 동네 가게는 메뉴판을 계산대 옆 벽에 걸어요
  if (TH.own && sd.products.length) sd.products.slice(0, 4).forEach((p, i) => { const fr = new THREE.Group(); fr.position.set(W - .03, 0, -Dd + 1.6 + i * 1.5); fr.rotation.y = -Math.PI / 2; shopRoom.add(fr); mesh(new THREE.BoxGeometry(1.3, 1.5, .05), M(sd.color), 0, 1.7, .03, fr); const pic = mesh(new THREE.PlaneGeometry(1.15, 1.35), new THREE.MeshBasicMaterial({ map: productTex(p), toneMapped: false }), 0, 1.7, .07, fr); pic.userData.prod = p; SU.boards.push({ p, pic, x: SHOP.x + W - 1.3, z: SHOP.z - Dd + 1.6 + i * 1.5 }); });
  // 직원: 큰 가게는 매장 가운데에서, 일반·작은 가게는 계산대 뒤에서 맞아 줘요
  const staffLook = ['1140', '2310', '3220', '0430'][Math.abs([...sd.id].reduce((a, c) => a + c.charCodeAt(0), 0)) % 4];
  SU.npc = makePerson({ name: sd.staff || (sd.place ? (sd.theme === 'library' ? '사서' : sd.theme === 'pharmacy' ? '약사' : sd.theme === 'vacant' || sd.theme === 'info' ? '안내' : '사장님') : '직원'), look: staffLook, cls: 'fam' });
  if (premium) { SU.npc.g.position.set(SHOP.x + 2.4, 0, SHOP.z + Dd - 2); SU.npc.g.rotation.y = Math.PI; }
  else { SU.npc.g.position.set(SHOP.x + cx, 0, SHOP.z + cz - .95); SU.npc.g.rotation.y = 0; SU.boxes.push({ x: cx, z: cz - .95, hx: .3, hz: .3 }); }
  const hello = sd.greet || (small ? '어서 오세요, 천천히 구경하세요' : `어서 오세요, ${sd.brand}입니다!`);
  setTimeout(() => { if (SU.npc && curShop === sd) { say(SU.npc, hello, 4500); doEmote(SU.npc, 'wave'); } }, 900);
  if (TH.after) TH.after(sd);
  shadows(shopRoom);
}
function drawShopScreen(dt) {
  const S2 = SU.screen; if (!S2 || !curShop) return; S2.at -= dt; if (S2.at > 0) return; S2.at = 3;
  const ps = curShop.products, p = ps[S2.i++ % ps.length], g = S2.c.getContext('2d');
  const grd = g.createLinearGradient(0, 0, 512, 288); grd.addColorStop(0, curShop.color); grd.addColorStop(1, '#fbf6ee'); g.fillStyle = grd; g.fillRect(0, 0, 512, 288);
  g.drawImage(productCanvas(p, 220, 258), 270, 15);
  g.fillStyle = '#2b2a3a'; g.font = '34px "Jua", sans-serif'; g.textAlign = 'left'; g.fillText(curShop.brand, 28, 70); g.font = '28px "Jua", sans-serif'; g.fillText(p.name, 28, 150); g.fillStyle = '#c9614a'; g.fillText(p.price || '', 28, 195); g.fillStyle = '#5a4e5a'; g.font = '20px "Jua", sans-serif'; g.fillText('LOOKBOOK', 28, 250);
  S2.t.needsUpdate = true;
}
function enterShop(door) { ping('shop');
  const sd = SHOP_DATA[door.shop.n]; if (!sd) return false;
  fadeTo(async () => {
    if (me.riding) toggleBike(false); resetMove();
    curShop = sd; curShopDoor = door; zone = 'shop'; dressShop(sd); buildStairs(shopRoom, stairSpec(sd), 1, shopFloors(door)); { const TH = THEMES[sd.theme]; if (TH && TH.enter) TH.enter(); if (['jjim', 'massage', 'nap', 'yoga'].includes(sd.theme)) healMusic(); }
    me.g.position.set(SHOP_DOOR.x, 0, SHOP_DOOR.z - .6); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard();
    track('visit', '');
    const T = SHOP_TIERS[sd.tier] || SHOP_TIERS.standard;
    toast(sd.sample ? `${T.label} 입점 예시예요. 상품을 눌러 보세요` : `${sd.brand}에 오신 걸 환영해요`, 3000);
  });
  return true;
}
/* ---------- 엄마들 사랑방 안: 아늑한 카페. 사장님이 맞아 주고, 테이블에 앉아 이야기 나눠요 ---------- */
/* ---------- 🌸 꽃 온실 카페: 콩알 거리 큰길의 엄마들 사랑방 입구 ---------- */
/* 👗 콩알 옷가게 건물: 2칸짜리 부티크. 큰 쇼윈도에 마네킹 3명, 지붕 위 거대한 옷걸이 */
function buildClosetShop(g, x, z, ry, Lw, Dp) {
  const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = ry; g.add(b); const H = 9, fz = Dp / 2;
  const pink = M('#f6c9d6'), cream = M('#fff6f0'), rose = M('#e8789a'), gold = S('#e8c35a', { metalness: .5, roughness: .35 });
  mesh(new THREE.BoxGeometry(Lw, H, Dp), pink, 0, H / 2, 0, b);
  mesh(new THREE.BoxGeometry(Lw + .4, .5, Dp + .4), cream, 0, .25, 0, b);
  for (let i = 0; i < 2; i++) mesh(new THREE.BoxGeometry(Lw + .3, .25, .3), cream, 0, 3.5 + i * 5.3, fz + .1, b);
  // 쇼윈도 3칸: 아치 + 마네킹
  const looks = ['2110' + 'k' + '0' + 'b' + 'a', '0320' + '4' + 'd' + '9' + '7', '4410' + 'n' + '0' + '6' + 'g'];
  [-1, 0, 1].forEach((k, i) => {
    const cx = k * Lw * .3; if (k === 0) return;
    mesh(new THREE.PlaneGeometry(6.4, 3.0), S('#fff1e0', { emissive: '#ffd9b0', emissiveIntensity: .35 }), cx, 1.85, fz + .02, b);
    const arch = mesh(new THREE.CylinderGeometry(3.3, 3.3, .3, 24, 1, false, -Math.PI / 2, Math.PI), cream, cx, 3.35, fz + .05, b); arch.rotation.x = Math.PI / 2; arch.scale.set(1, 1, .45);
    mesh(new THREE.CircleGeometry(3.0, 24, 0, Math.PI), S('#fff1e0', { emissive: '#ffd9b0', emissiveIntensity: .3 }), cx, 3.35, fz + .2, b).scale.set(1, .42, 1);
    mesh(new THREE.BoxGeometry(6.6, .5, 1.5), cream, cx, .25, fz + .75, b);   // 쇼윈도 진열대 (유리 상자)
    const glass = mesh(new THREE.BoxGeometry(6.6, 2.9, 1.5), new THREE.MeshStandardMaterial({ color: '#dff2ff', transparent: true, opacity: .18, roughness: .05, depthWrite: false }), cx, 1.95, fz + .75, b); glass.renderOrder = 2;
    mesh(new THREE.BoxGeometry(6.7, .14, 1.6), gold, cx, 3.42, fz + .75, b);
    [-2, 0, 2].forEach((mx, j) => { mesh(new THREE.CylinderGeometry(.45, .5, .1, 16), gold, cx + mx, .55, fz + .75, b); Promise.resolve().then(() => { const mq = new THREE.Group(); buildBody({ look: looks[(i + j) % 3] }, mq); mq.scale.setScalar(1.25); mq.position.set(cx + mx, .6, fz + .75); mq.rotation.y = (j - 1) * -.3; mq.traverse(m => { if (m.isMesh) m.castShadow = true; }); b.add(mq); }); });   // 마네킹은 스크립트가 다 읽힌 뒤에
  });
  // 가운데 문 + 줄무늬 차양 + 간판
  mesh(new THREE.BoxGeometry(3.4, 3.2, .1), S('#f6dc9e', { emissive: '#d9a65a', emissiveIntensity: .45 }), 0, 1.6, fz + .04, b);
  mesh(new THREE.BoxGeometry(3.8, .25, .3), gold, 0, 3.3, fz + .12, b); [-1, 1].forEach(sd => mesh(new THREE.BoxGeometry(.25, 3.3, .3), gold, sd * 1.8, 1.65, fz + .12, b));
  for (let k = 0; k < 18; k++) { const aw = mesh(new THREE.BoxGeometry(Lw * .92 / 18, .12, 1.6), M(k % 2 ? '#ffffff' : '#e8789a'), -Lw * .46 + (k + .5) * Lw * .92 / 18, 4.25, fz + .7, b); aw.rotation.x = .35; }
  for (let k = 0; k < 36; k++) mesh(new THREE.SphereGeometry(.12, 8, 6), M(k % 2 ? '#ffffff' : '#e8789a'), -Lw * .46 + (k + .5) * Lw * .92 / 36, 3.98, fz + 1.45, b);
  const sign = signMesh(['콩알 옷가게', '엄마 아빠 옷 · 모두 무료'], 9, 1.8, '#fff6f0', '#c2456e'); sign.position.set(0, 6.2, fz + .06); b.add(sign);
  mesh(new THREE.BoxGeometry(9.4, 2.2, .2), rose, 0, 6.2, fz - .08, b);
  // 2층 창문
  for (let k = -3; k <= 3; k++) if (Math.abs(k) > 1 || true) { const wx = k * Lw * .13; mesh(new THREE.PlaneGeometry(1.4, 1.7), S('#fff1e0', { emissive: '#ffd9b0', emissiveIntensity: .25 }), wx, 7.9, fz + .02, b); mesh(new THREE.BoxGeometry(1.7, .14, .35), cream, wx, 7.0, fz + .15, b); for (let f = 0; f < 4; f++) mesh(new THREE.SphereGeometry(.12, 6, 4), M(['#ffffff', '#f7a1b8', '#ffd166', '#ffffff'][f]), wx - .45 + f * .3, 7.15, fz + .25, b); }
  // 지붕: 가리비 테두리 + 거대한 금색 옷걸이 + 원피스
  mesh(new THREE.BoxGeometry(Lw + .6, .4, Dp + .6), rose, 0, H + .2, 0, b);
  for (let k = 0; k < 28; k++) { const sc = mesh(new THREE.CylinderGeometry(.5, .5, .2, 12, 1, false, 0, Math.PI), cream, -Lw / 2 + (k + .5) * Lw / 28, H - .05, fz + .32, b); sc.rotation.x = Math.PI / 2; sc.rotation.y = Math.PI; }
  const hg = new THREE.Group(); hg.position.set(0, H + .4, fz - 1.4); b.add(hg);
  const hook = mesh(new THREE.TorusGeometry(.9, .16, 8, 20, Math.PI * 1.3), gold, 0, 6.9, 0, hg); hook.rotation.z = -.4;
  mesh(new THREE.CylinderGeometry(.14, .14, 1.0, 8), gold, 0, 5.7, 0, hg);
  [-1, 1].forEach(sd => { const arm = mesh(new THREE.CylinderGeometry(.16, .16, 5.2, 8), gold, sd * 2.3, 4.25, 0, hg); arm.rotation.z = sd * 1.05; });
  mesh(new THREE.CylinderGeometry(.16, .16, 9.0, 8), gold, 0, 2.95, 0, hg).rotation.z = Math.PI / 2;
  const dress = new THREE.Group(); dress.position.set(0, 0, 0); hg.add(dress);
  mesh(new THREE.CylinderGeometry(1.5, 1.8, 2.2, 20), M('#e8789a'), 0, 1.6, 0, dress); mesh(new THREE.CylinderGeometry(1.8, 3.2, 2.2, 24), M('#f7a1b8'), 0, -.4, 0, dress);
  for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; mesh(new THREE.SphereGeometry(.22, 8, 6), M('#ffffff'), Math.sin(a) * 3.1, -1.45, Math.cos(a) * 3.1, dress); }
  mesh(new THREE.TorusGeometry(1.55, .14, 6, 20), M('#ffffff'), 0, .55, 0, dress).rotation.x = Math.PI / 2;
  [-1, 1].forEach(sd => mesh(new THREE.SphereGeometry(.45, 10, 8), M('#ffffff'), sd * .45, .6, 1.5, dress).scale.set(1.2, .8, .5));
  dress.position.y = 0; dress.scale.setScalar(.8); dress.position.set(0, .8, 0);
  // 가게 앞: 화분 · 빨간 카펫 · 거울 간판
  mesh(new THREE.BoxGeometry(3.4, .04, 3.2), M('#c2456e'), 0, .2, fz + 1.7, b);
  [-1, 1].forEach(sd => { mesh(new THREE.CylinderGeometry(.4, .3, .7, 10), M('#ffffff'), sd * 2.3, .35, fz + .6, b); mesh(new THREE.SphereGeometry(.5, 8, 6), M('#7cbf6a'), sd * 2.3, 1.05, fz + .6, b); for (let f = 0; f < 5; f++) mesh(new THREE.SphereGeometry(.12, 6, 4), M('#f7a1b8'), sd * 2.3 + Math.sin(f * 1.3) * .4, 1.2 + (f % 2) * .2, fz + .6 + Math.cos(f * 1.3) * .4, b); });
  shadows(b);
  return H;
}
function buildGreenhouse(g, x, z, ry, W, Dp) {
  const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = ry; g.add(b);
  const glass = new THREE.MeshStandardMaterial({ color: '#dff3ee', transparent: true, opacity: .28, roughness: .05, metalness: .1, depthWrite: false });
  const frame = M('#fbf8f2'), gold = S('#e8c46a', { metalness: .5, roughness: .35 }), WH = 4.2, hx = W / 2, hz = Dp / 2;
  // 돌 바닥 · 하얀 테두리 · 유리 벽
  mesh(new THREE.BoxGeometry(W + .6, .45, Dp + .6), M('#efe6d8'), 0, .22, 0, b);
  mesh(new THREE.BoxGeometry(W - .2, .05, Dp - .2), M('#b9d4a8'), 0, .47, 0, b);
  [[W, .1, 0, hz], [W, .1, 0, -hz]].forEach(([w, d, px, pz]) => mesh(new THREE.BoxGeometry(w, WH, d), glass, px, .45 + WH / 2, pz, b));
  [hx, -hx].forEach(px => mesh(new THREE.BoxGeometry(.1, WH, Dp), glass, px, .45 + WH / 2, 0, b));
  for (let i = 0; i <= 8; i++) { const px = -hx + i * W / 8; [hz, -hz].forEach(pz => mesh(new THREE.BoxGeometry(.12, WH, .12), frame, px, .45 + WH / 2, pz, b)); }
  for (let i = 1; i < 6; i++) { const pz = -hz + i * Dp / 6; [hx, -hx].forEach(px => mesh(new THREE.BoxGeometry(.12, WH, .12), frame, px, .45 + WH / 2, pz, b)); }
  [1.6, WH + .45].forEach(y => { mesh(new THREE.BoxGeometry(W + .15, .14, .16), frame, 0, y, hz, b); mesh(new THREE.BoxGeometry(W + .15, .14, .16), frame, 0, y, -hz, b); [hx, -hx].forEach(px => mesh(new THREE.BoxGeometry(.16, .14, Dp + .15), frame, px, y, 0, b)); });
  // 유리 돔 지붕 + 갈비살 + 꼭대기 장식
  const top = .45 + WH, dome = mesh(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), glass, 0, top, 0, b); dome.scale.set(hx, 3.4, hz);
  for (let i = 0; i < 8; i++) { const rib = mesh(new THREE.TorusGeometry(1, .022, 5, 24, Math.PI), frame, 0, top, 0, b); rib.rotation.y = i * Math.PI / 8; rib.scale.set(Math.hypot(hx * Math.cos(i * Math.PI / 8), hz * Math.sin(i * Math.PI / 8)), 3.4, 1); }
  [.45, .8].forEach(t => { const ring = mesh(new THREE.TorusGeometry(1, .03, 5, 40), frame, 0, top + 3.4 * t, 0, b); ring.rotation.x = Math.PI / 2; const r = Math.sqrt(1 - t * t); ring.scale.set(hx * r, hz * r, 1); });
  mesh(new THREE.CylinderGeometry(.12, .2, .7, 10), gold, 0, top + 3.7, 0, b); mesh(new THREE.SphereGeometry(.28, 14, 10), gold, 0, top + 4.15, 0, b);
  // 안쪽: 꽃밭 · 작은 나무 · 테이블 (밖에서도 유리 너머로 보여요)
  const pet = ['#f6a8bd', '#f9d36b', '#c7a4f0', '#ffffff', '#ff8f8f', '#9fd2ff'].map(c => S(c, { emissive: c, emissiveIntensity: .12 })), leaf = M('#6fae6a'), leaf2 = M('#4f8f58');
  [[-hx + 1, 1], [hx - 1, 1]].forEach(([px]) => { mesh(new THREE.BoxGeometry(1.2, .45, Dp - 1.2), M('#a8765a'), px, .7, 0, b); for (let k = 0; k < 14; k++) { const pz = -hz + 1 + k * (Dp - 2) / 13; mesh(new THREE.SphereGeometry(.22, 8, 6), leaf, px + ((k % 2) - .5) * .5, 1.05, pz, b); mesh(new THREE.SphereGeometry(.13, 7, 5), pet[k % 6], px + ((k % 2) - .5) * .5, 1.25, pz, b); } });
  [[-2.4, -1.8], [2.4, -1.8], [0, -2.6]].forEach(([px, pz], k) => { mesh(new THREE.CylinderGeometry(.09, .13, 1.6, 7), M('#8a5e40'), px, 1.25, pz, b); mesh(new THREE.SphereGeometry(.85, 12, 9), k === 2 ? leaf2 : leaf, px, 2.4, pz, b); for (let j = 0; j < 6; j++) { const a = j * 1.05 + k; mesh(new THREE.SphereGeometry(.12, 6, 5), pet[(j + k) % 6], px + Math.cos(a) * .7, 2.4 + Math.sin(j * 2.1) * .35, pz + Math.sin(a) * .7, b); } });
  [[-1.6, 1.4], [1.6, 1.4]].forEach(([px, pz]) => { mesh(new THREE.CylinderGeometry(.5, .5, .05, 16), M('#fbf6ee'), px, 1.2, pz, b); mesh(new THREE.CylinderGeometry(.05, .12, .72, 8), gold, px, .83, pz, b); mesh(new THREE.CylinderGeometry(.06, .05, .12, 8), M('#f3c7cf'), px, 1.29, pz, b); });
  // 덩굴: 유리벽 위 테두리와 기둥을 타고 내려와요
  for (let i = 0; i <= 24; i++) { const px = -hx + i * W / 24; mesh(new THREE.SphereGeometry(.17 + (i % 3) * .04, 7, 5), i % 2 ? leaf : leaf2, px, top - .05, hz + .12, b); if (i % 4 === 0) mesh(new THREE.SphereGeometry(.1, 6, 5), pet[(i / 4) % 6], px, top + .12, hz + .2, b); }
  for (let i = 0; i <= 8; i += 2) { const px = -hx + i * W / 8, n = 3 + (i % 3); for (let j = 0; j < n; j++) mesh(new THREE.SphereGeometry(.13, 6, 5), j % 2 ? leaf : leaf2, px + Math.sin(j) * .08, top - .35 - j * .38, hz + .14, b); }
  // 반짝 전구줄: 앞 처마와 돔을 가로질러요
  for (let t = 0; t <= 22; t++) { const u = t / 22, px = -hx + u * W; mesh(new THREE.SphereGeometry(.085, 6, 4), new THREE.MeshBasicMaterial({ color: ['#ffe3a0', '#ffc8d0', '#fff6d8', '#ffd9a8'][t % 4], toneMapped: false }), px, top - .5 - Math.sin(u * Math.PI * 4) * .18, hz + .45, b); }
  for (let t = 0; t <= 18; t++) { const a = t / 18 * Math.PI; mesh(new THREE.SphereGeometry(.08, 6, 4), new THREE.MeshBasicMaterial({ color: ['#ffe3a0', '#ffc8d0', '#fff6d8'][t % 3], toneMapped: false }), -Math.cos(a) * hx * .98, top + Math.sin(a) * 3.33, .05, b); }
  const warm = new THREE.PointLight('#ffd9b0', .9, 16, 2); warm.position.set(0, 3.2, 0); b.add(warm);
  // 입구: 꽃 아치 · 화분 · 간판
  const arch = mesh(new THREE.TorusGeometry(1.5, .14, 8, 24, Math.PI), leaf2, 0, 1.6, hz + .7, b);
  for (let j = 0; j <= 14; j++) { const a = j / 14 * Math.PI; mesh(new THREE.SphereGeometry(.17, 7, 5), pet[j % 6], Math.cos(a) * 1.5, 1.6 + Math.sin(a) * 1.5, hz + .82, b); }
  [-1.5, 1.5].forEach(px => mesh(new THREE.BoxGeometry(.12, 1.6, .12), frame, px, .8, hz + .7, b));
  mesh(new THREE.PlaneGeometry(2.4, 2.9), S('#fff1d6', { emissive: '#f6c58a', emissiveIntensity: .55 }), 0, 1.9, hz + .07, b);
  [-2.6, 2.6, -4.4, 4.4].forEach((px, k) => { mesh(new THREE.CylinderGeometry(.42, .32, .6, 12), M(['#e8a7b6', '#f6dc9e', '#c9b8e8', '#a8d8c8'][k]), px, .3, hz + 1.1, b); mesh(new THREE.SphereGeometry(.45, 9, 7), leaf, px, .85, hz + 1.1, b); for (let j = 0; j < 5; j++) mesh(new THREE.SphereGeometry(.12, 6, 5), pet[(j + k) % 6], px + Math.cos(j * 1.3) * .35, 1.05 + (j % 2) * .12, hz + 1.1 + Math.sin(j * 1.3) * .35, b); });
  const sg = signMesh(['엄마들 사랑방', '꽃 온실 카페'], 4.6, 1.5, '#e2826b', '#fff8ec'); sg.position.set(0, top + .9, hz + .35); b.add(sg);
  mesh(new THREE.BoxGeometry(4.8, 1.7, .12), gold, 0, top + .9, hz + .26, b);
  const sg2 = signMesh(['엄마들 사랑방'], 3.4, .8, '#fff8ec', '#c9614a'); sg2.position.set(0, top + 4.9, 0); sg2.rotation.y = Math.PI / 2; b.add(sg2); const sg3 = sg2.clone(); sg3.rotation.y = -Math.PI / 2; b.add(sg3);
  shadows(b);
  const fx = Math.sin(ry), fz = Math.cos(ry), dd = hz + 1.6;
  GREEN.x = PLAZA.x + x + fx * dd; GREEN.z = PLAZA.z + z + fz * dd; GREEN.ry = ry;
}
function enterGreenCafe() { if (!villageMom()) { openMom(); return; } CAFE_FROM = 'plaza'; ping('greencafe'); enterCafe(true); }
const CAFE = { x: 1200, z: 0, w: 9, d: 7 };
const cafeRoom = new THREE.Group(); cafeRoom.position.set(CAFE.x, 0, CAFE.z); scene.add(cafeRoom);
const CU = { walls: [], boxes: [], seats: [], npc: null, chatT: 8 };
const CAFE_DOOR = { x: CAFE.x, z: CAFE.z + CAFE.d - .9 };
const CAFE_COUNTER = { x: -3.6, z: -CAFE.d + 2.2 };
(function buildCafe() {
  const W = CAFE.w, Dd = CAFE.d, WH = 4.2, R = cafeRoom;
  mesh(new THREE.BoxGeometry(W * 2 + .4, .3, Dd * 2 + .4), M('#b98a62'), 0, -.15, 0, R);
  for (let x = -W + .8; x < W; x += 1.6) mesh(new THREE.BoxGeometry(.04, .02, Dd * 2), M('#a27650'), x, .01, 0, R);
  mesh(new THREE.BoxGeometry(W * 2 + 8, .1, Dd * 2 + 8), M('#9a8a78'), 0, -.32, 0, R);
  const back = new THREE.MeshStandardMaterial({ color: '#f2d6cf', roughness: .95 }), side = new THREE.MeshStandardMaterial({ color: '#f6ead8', roughness: .95 });
  const wall = (w, d, x, z, nx, nz, m) => { const o = mesh(new THREE.BoxGeometry(w, WH, d).translate(0, WH / 2, 0), m, x, 0, z, R); o.userData = { nx, nz, x, z }; CU.walls.push(o); return o; };
  wall(W * 2 + .4, .2, 0, -Dd - .1, 0, -1, back); wall(.2, Dd * 2, -W - .1, 0, -1, 0, side); wall(.2, Dd * 2, W + .1, 0, 1, 0, side);
  wall(W - .9, .2, -(W + .9) / 2, Dd + .1, 0, 1, side); wall(W - .9, .2, (W + .9) / 2, Dd + .1, 0, 1, side);
  mesh(new THREE.BoxGeometry(W * 2, 1, .06), M('#c99a7a'), 0, .5, -Dd + .03, R);   // 벽 아래 나무판
  // 카운터 · 커피 머신 · 케이크 진열장
  const C = CAFE_COUNTER;
  mesh(new THREE.BoxGeometry(6, 1.05, 1), M('#8a5e40'), C.x, .52, C.z, R); mesh(new THREE.BoxGeometry(6.2, .08, 1.15), M('#efe4d4'), C.x, 1.08, C.z, R);
  CU.boxes.push({ x: C.x, z: C.z, hx: 3.05, hz: .55 });
  const mc = new THREE.Group(); mesh(new THREE.BoxGeometry(.9, .7, .55), S('#c9cdd6', { metalness: .4, roughness: .3 }), 0, .35, 0, mc); mesh(new THREE.CylinderGeometry(.08, .08, .3, 8), M('#3a3440'), -.2, .25, .3, mc); mesh(new THREE.CylinderGeometry(.08, .08, .3, 8), M('#3a3440'), .2, .25, .3, mc); mc.position.set(C.x - 1.8, 1.12, C.z - .1); R.add(mc);
  const glass = new THREE.MeshStandardMaterial({ color: '#dff0ff', transparent: true, opacity: .35, roughness: .1 });
  mesh(new THREE.BoxGeometry(1.6, .6, .7), glass, C.x + 1.6, 1.42, C.z, R);
  [['#f3c7cf', -.45], ['#f6dc9e', 0], ['#c9946c', .45]].forEach(([c, o]) => { mesh(new THREE.CylinderGeometry(.18, .18, .2, 14), M('#fbf6ee'), C.x + 1.6 + o, 1.22, C.z, R); mesh(new THREE.CylinderGeometry(.16, .16, .14, 14), M(c), C.x + 1.6 + o, 1.38, C.z, R); });
  for (let k = 0; k < 4; k++) { mesh(new THREE.CylinderGeometry(.09, .07, .16, 10), M(['#fbf6ee', '#f3c7cf', '#b9cdee', '#f6dc9e'][k]), C.x - .4 + k * .3, 1.2, C.z + .25, R); }
  // 뒷벽: 메뉴판 · 선반 · 이야기판
  const menu = signMesh(['오늘의 메뉴', '디카페인 라떼 · 루이보스 · 보리차 · 딸기우유'], 5, 1.5, '#3a3440', '#fbf3e6'); menu.position.set(C.x, 3.15, -Dd + .03); R.add(menu);
  mesh(new THREE.BoxGeometry(5, .08, .35), M('#8a5e40'), C.x, 2.1, -Dd + .2, R);
  for (let k = 0; k < 7; k++) mesh(new THREE.CylinderGeometry(.11, .09, .2, 10), M(['#fbf6ee', '#e8a7b6', '#8cc4af', '#f0c75a'][k % 4]), C.x - 2.1 + k * .7, 2.25, -Dd + .2, R);
  mesh(new THREE.BoxGeometry(4.2, 2.6, .1), M('#c99a6a'), 4.2, 2.3, -Dd + .06, R);
  mesh(new THREE.BoxGeometry(3.9, 2.3, .04), M('#d9b88c'), 4.2, 2.3, -Dd + .12, R);
  for (let k = 0; k < 9; k++) { const n = mesh(new THREE.PlaneGeometry(.62, .55), new THREE.MeshBasicMaterial({ color: ['#fff3a8', '#ffd3df', '#d3ecff', '#d8f5d0'][k % 4] }), 2.8 + (k % 3) * 1.25 + (k % 2) * .1, 1.6 + Math.floor(k / 3) * .7, -Dd + .15, R); n.rotation.z = ((k * 37) % 9 - 4) * .03; }
  const bs = signMesh(['사랑방 이야기판'], 2.8, .6, '#fbf3e6', '#5a3e4e'); bs.position.set(4.2, 3.95, -Dd + .12); R.add(bs);
  CU.board = { x: CAFE.x + 4.2, z: CAFE.z - Dd + 1.5 };
  // 동그란 테이블 + 의자 (앉을 수 있어요)
  const chair = (x, z, ry) => { const ch = new THREE.Group(); mesh(new THREE.BoxGeometry(.5, .07, .5), M('#e8c2a8'), 0, .47, 0, ch); mesh(new THREE.BoxGeometry(.5, .55, .07), M('#c99a7a'), 0, .76, -.22, ch); [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2]].forEach(([a, b]) => mesh(new THREE.BoxGeometry(.05, .46, .05), M('#8a5e40'), a, .23, b, ch)); ch.position.set(x, 0, z); ch.rotation.y = ry; R.add(ch); CU.seats.push({ x: CAFE.x + x, z: CAFE.z + z, ry: ry + Math.PI, h: .5 }); };
  [[-5.4, .2], [-1.4, 1.6], [2.6, .4], [5.8, 2.8]].forEach(([x, z], k) => {
    mesh(new THREE.CylinderGeometry(.62, .62, .06, 20), M('#fbf6ee'), x, .78, z, R); mesh(new THREE.CylinderGeometry(.06, .2, .76, 8), M('#8a5e40'), x, .38, z, R);
    mesh(new THREE.CylinderGeometry(.06, .05, .14, 8), M('#e8a7b6'), x + .15, .88, z, R); mesh(new THREE.SphereGeometry(.09, 8, 6), S(['#f6c8d4', '#f6dc9e', '#c8e0ff', '#d8f5d0'][k]), x + .15, 1, z, R);
    mesh(new THREE.CylinderGeometry(.07, .06, .1, 10), M('#fbf6ee'), x - .2, .86, z + .1, R);
    CU.boxes.push({ x, z, hx: .55, hz: .55 });
    chair(x, z - 1.05, 0); chair(x, z + 1.05, Math.PI); chair(x + 1.05, z, -Math.PI / 2);
  });
  // 소파 구석 (왼쪽 벽)
  const so = new THREE.Group(); mesh(new THREE.BoxGeometry(3, .45, .95), M('#c9b8e8'), 0, .3, 0, so); mesh(new THREE.BoxGeometry(3, .65, .25), M('#c9b8e8'), 0, .7, -.38, so); [-1.5, 1.5].forEach(a => mesh(new THREE.BoxGeometry(.22, .6, .95), M('#b9a6dc'), a, .45, 0, so));
  [-.8, .3].forEach((a, k) => { const cu = mesh(new THREE.BoxGeometry(.5, .45, .14), M(['#f6dc9e', '#f3c7cf'][k]), a, .72, -.18, so); cu.rotation.z = .15; });
  so.position.set(-W + .7, 0, 4); so.rotation.y = Math.PI / 2; R.add(so); CU.boxes.push({ x: -W + .7, z: 4, hx: .5, hz: 1.55 });
  [-.75, .25, 1.15].forEach(o => CU.seats.push({ x: CAFE.x - W + .75, z: CAFE.z + 4 + o, ry: Math.PI / 2, h: .55 }));
  mesh(new THREE.CylinderGeometry(.5, .5, .4, 16), M('#e8d2b8'), -W + 2.1, .2, 4.2, R); CU.boxes.push({ x: -W + 2.1, z: 4.2, hx: .5, hz: .5 });
  mesh(new THREE.CylinderGeometry(2.4, 2.4, .02, 32), M('#e8c9b0'), -W + 2.4, .012, 4, R);
  // 오른쪽 벽 창문 · 커튼
  mesh(new THREE.PlaneGeometry(3.4, 1.9), new THREE.MeshBasicMaterial({ color: '#cfe6f2' }), W - .02, 2.2, .5, R).rotation.y = -Math.PI / 2;
  [-1, 1].forEach(k => mesh(new THREE.BoxGeometry(.06, 2.4, .5), M('#f3c7cf'), W - .1, 2.1, .5 + k * 1.95, R));
  // 화분 · 펜던트 조명
  [[-W + .7, -Dd + .8], [W - .7, Dd - .8], [W - .7, -Dd + .8], [-W + .7, Dd - .8]].forEach(([x, z]) => { const pl = itemMesh('plant'); pl.scale.setScalar(2); pl.position.set(x, 0, z); R.add(pl); CU.boxes.push({ x, z, hx: .4, hz: .4 }); });
  [[-5.4, .2], [-1.4, 1.6], [2.6, .4], [5.8, 2.8], [C.x, C.z]].forEach(([x, z]) => { mesh(new THREE.CylinderGeometry(.01, .01, 1.2, 4), M('#4a4450'), x, WH - .6, z, R); mesh(new THREE.ConeGeometry(.32, .3, 14, 1, true), M('#e2826b'), x, WH - 1.25, z, R); mesh(new THREE.SphereGeometry(.1, 8, 6), S('#fff0c8', { emissive: '#f6c770', emissiveIntensity: 1.2 }), x, WH - 1.4, z, R); });
  [[-4, 2.8, -1], [2, 2.8, 1], [5, 2.8, -4]].forEach(([x, y, z]) => { const l = new THREE.PointLight('#ffe2b8', .6, 14, 2); l.position.set(x, y, z); R.add(l); });
  const ds = signMesh(['엄마들 사랑방'], 2.6, .55, '#e2826b', '#fbf3e6'); ds.position.set(0, 3.2, Dd - .02); ds.rotation.y = Math.PI; R.add(ds);
  // 🌸 꽃 온실 느낌: 덩굴 화환 · 전구줄 · 매달린 꽃바구니 · 벽 꽃상자
  const lf = [M('#6fae6a'), M('#4f8f58')], fl = ['#f6a8bd', '#f9d36b', '#c7a4f0', '#ffffff', '#ff8f8f', '#9fd2ff'].map(c => S(c, { emissive: c, emissiveIntensity: .12 }));
  for (let i = 0; i <= 36; i++) { const x = -W + i * W * 2 / 36, y = WH - .25 - Math.sin(i / 36 * Math.PI * 6) ** 2 * .35; mesh(new THREE.SphereGeometry(.16 + (i % 3) * .03, 7, 5), lf[i % 2], x, y, -Dd + .2, R); if (i % 3 === 0) mesh(new THREE.SphereGeometry(.1, 6, 5), fl[(i / 3) % 6], x, y + .1, -Dd + .32, R); }
  [-1, 1].forEach(sx => { for (let i = 0; i <= 20; i++) { const z = -Dd + i * Dd * 2 / 20; mesh(new THREE.SphereGeometry(.15, 7, 5), lf[i % 2], sx * (W - .15), WH - .25, z, R); if (i % 3 === 1) mesh(new THREE.SphereGeometry(.09, 6, 5), fl[i % 6], sx * (W - .28), WH - .2, z, R); } });
  for (let t = 0; t <= 26; t++) mesh(new THREE.SphereGeometry(.07, 6, 4), new THREE.MeshBasicMaterial({ color: ['#ffe3a0', '#ffc8d0', '#fff6d8'][t % 3], toneMapped: false }), -W + .3 + t * (W * 2 - .6) / 26, WH - .75 - Math.sin(t / 26 * Math.PI * 3) ** 2 * .3, -Dd + .35, R);
  [[-3, -2.2], [4.5, -1], [-.5, 4.2], [7, 5.2]].forEach(([x, z], k) => { mesh(new THREE.CylinderGeometry(.008, .008, 1, 4), M('#6a5040'), x, WH - .5, z, R); mesh(new THREE.SphereGeometry(.32, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M('#b98a5a'), x, WH - 1, z, R); mesh(new THREE.SphereGeometry(.34, 9, 7), lf[k % 2], x, WH - .95, z, R); for (let j = 0; j < 6; j++) { const a = j * 1.05; mesh(new THREE.SphereGeometry(.09, 6, 5), fl[(j + k) % 6], x + Math.cos(a) * .3, WH - .85, z + Math.sin(a) * .3, R); mesh(new THREE.SphereGeometry(.07, 5, 4), lf[j % 2], x + Math.cos(a) * .28, WH - 1.3 - (j % 3) * .2, z + Math.sin(a) * .28, R); } });
  [[W - .35, -3], [W - .35, 3.4]].forEach(([x, z]) => { mesh(new THREE.BoxGeometry(.5, .5, 2.6), M('#a8765a'), x, .25, z, R); CU.boxes.push({ x, z, hx: .3, hz: 1.35 }); for (let j = 0; j < 9; j++) { mesh(new THREE.SphereGeometry(.18, 7, 5), lf[j % 2], x, .62, z - 1.1 + j * .28, R); mesh(new THREE.SphereGeometry(.1, 6, 5), fl[j % 6], x + ((j % 2) - .5) * .15, .78, z - 1.1 + j * .28, R); } });
  const gs2 = signMesh(['🌸 꽃 온실 카페'], 2.4, .5, '#fff8ec', '#c9614a'); gs2.position.set(C.x, 3.75, -Dd + .05); R.add(gs2);
  shadows(R);
})();
const CAFE_LINES = ['따뜻한 보리차 한 잔 어떠세요?', '오늘은 디카페인 라떼가 인기예요', '편하게 앉아서 이야기 나누세요', '딸기우유 새로 들어왔어요', '배 많이 무거우시죠? 소파 쪽이 편해요'];
const DRINKS = ['디카페인 라떼', '루이보스 차', '따뜻한 보리차', '딸기우유', '자몽 에이드'];
function enterCafe(fromPlaza) {
  if (!villageMom()) { openMom(); return; }
  fadeTo(async () => {
    closeSheets(); if (me.riding) toggleBike(false); resetMove(); zone = 'cafe'; if (fromPlaza) joinChannel('bv-' + village); else CAFE_FROM = null;
    me.g.position.set(CAFE_DOOR.x, 0, CAFE_DOOR.z - .6); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard();
    if (CU.npc) dropPerson(CU.npc);
    CU.npc = makePerson({ name: '사장님', look: '2410', cls: 'fam' }); CU.npc.g.position.set(CAFE.x + CAFE_COUNTER.x + .6, 0, CAFE.z + CAFE_COUNTER.z - 1); CU.npc.g.rotation.y = 0; CU.chatT = 14;
    setTimeout(() => { if (CU.npc && zone === 'cafe') { say(CU.npc, '어서 오세요! 사랑방에 오신 걸 환영해요', 4500); doEmote(CU.npc, 'wave'); } }, 900);
    momListen(); toast('엄마들 사랑방이에요. 자리에 앉아 이야기 나눠 보세요', 3200);
  });
}
function cafeOut() { CU.walls.forEach(w => w.scale.y = 1); if (CU.npc) { dropPerson(CU.npc); CU.npc = null; } }
function leaveCafe() {
  fadeTo(async () => { closeSheets(); cafeOut(); resetMove(); momLeave(true);
    if (CAFE_FROM === 'plaza') { CAFE_FROM = null; zone = 'plaza'; me.g.position.set(GREEN.x + Math.sin(GREEN.ry) * 1.2, 0, GREEN.z + Math.cos(GREEN.ry) * 1.2); me.g.rotation.y = GREEN.ry; camYaw = GREEN.ry - Math.PI; camSnap = true; refreshCard(); joinChannel('bv-plaza'); return; }
    zone = 'village'; me.g.position.set(MOM.x + 5.2, 0, MOM.z); me.g.rotation.y = Math.PI / 2; camYaw = 0; refreshCard(); });
}
function orderDrink() {
  const d = DRINKS[Math.floor(Math.random() * DRINKS.length)];
  say(me, `${d} 한 잔 주세요`, 3000); mySay = `${d} 한 잔 주세요`; saySeq++; pushMe(true);
  setTimeout(() => { if (CU.npc) { say(CU.npc, `${d} 나왔어요. 맛있게 드세요 ☕`, 4000); doEmote(CU.npc, 'heart'); } }, 1400);
}
function cutWallsOf(walls, o) {
  const cx = camera.position.x - o.x, cz = camera.position.z - o.z;
  walls.forEach(w => { const u = w.userData, facing = u.nx * (cx - u.x) + u.nz * (cz - u.z) > 0; const t = facing ? .1 : 1; w.scale.y += (t - w.scale.y) * .25; });
}
function shopExitHooks() { const TH = curShop && THEMES[curShop.theme]; if (TH && TH.leave) TH.leave(); crowdDrop(); beatStop(); rainStop(); trackStop(); bgm.hush = false; { const nv = document.getElementById('nap'); if (nv) nv.remove(); } if (!$('memView').hidden || true) bgmPlay(); }
/* ---------- 건물 층수만큼 계단으로 올라가기 · 옥상 정원 ---------- */
function shopFloors(door) { const H = (door && door.shop && door.shop.H) || 6; return Math.max(2, Math.round((H - 3.4) / 3.6) + 1); }
function stairSpec(sd) {
  const T = SHOP_TIERS[sd.tier] || SHOP_TIERS.standard, W = T.w, Dd = T.d;
  if (sd.tier === 'premium' && !(THEMES[sd.theme] || {}).own) return { x: -W, z: 0, face: 1 };
  if (sd.tier === 'small') return { x: W, z: -Dd + 1.5, face: -1 };
  return { x: W, z: -Dd + 2.6, face: -1 };
}
// 엘리베이터 (금색 문 · 층 표시등 · 호출 버튼)
function buildStairs(R, st, f, nf) {
  const g = new THREE.Group(); g.position.set(st.x + st.face * .12, 0, st.z); g.rotation.y = st.face > 0 ? Math.PI / 2 : -Math.PI / 2; R.add(g);
  const gold = S('#e0bc68', { metalness: .35, roughness: .4, emissive: '#5a4010', emissiveIntensity: .25 }), steel = S('#dfe3ea', { metalness: .3, roughness: .35, emissive: '#30343c', emissiveIntensity: .2 });
  mesh(new THREE.BoxGeometry(2.9, 3.3, .14), gold, 0, 1.65, 0, g); mesh(new THREE.BoxGeometry(2.3, 2.75, .1), M('#2b2a33'), 0, 1.38, .04, g);
  const doors = [-1, 1].map(sd2 => mesh(new THREE.BoxGeometry(1.12, 2.7, .06), steel, sd2 * .57, 1.36, .1, g));
  doors.forEach(d => mesh(new THREE.BoxGeometry(.02, 2.5, .07), M('#9aa2b0'), 0, 0, 0, d));
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const tx = new THREE.CanvasTexture(cv); mesh(new THREE.PlaneGeometry(1.1, .4), new THREE.MeshBasicMaterial({ map: tx, toneMapped: false }), 0, 3.05, .09, g);
  const pan = new THREE.Group(); TB(pan, 0, 0, 0, .28, .5, .05, '#d8b25a'); [.1, -.1].forEach((y, i) => mesh(new THREE.CircleGeometry(.06, 14), neonMat(i ? '#ffe14d' : '#ffffff'), 0, y, .03, pan)); pan.position.set(1.7, 1.25, .08); g.add(pan);
  const s = signMesh(['🛗 엘리베이터', `1~${nf}층 · 옥상`], 2.2, .55, '#2f4a8a', '#ffffff'); s.position.set(0, 3.7, .1); g.add(s);
  const fl = new THREE.PointLight('#fff1d0', .5, 5, 2); fl.position.set(0, 3, 1); g.add(fl);
  SU.elev = { g, doors, cv, tx, open: 0, want: 0, front: { x: st.x + st.face * 1.6, z: st.z } };
  SU.boxes.push({ x: st.x + st.face * .2, z: st.z, hx: .35, hz: 1.6 });
  SU.stair = st; SU.floor = f; SU.nf = nf; SU.down = null; elevDisplay();
}
function elevDisplay(arrow) { const E = SU.elev; if (!E) return; const x = E.cv.getContext('2d'); x.fillStyle = '#12141c'; x.fillRect(0, 0, 256, 96); x.fillStyle = '#ffb347'; x.font = '700 60px "Jua", sans-serif'; x.textAlign = 'center'; x.fillText(`${arrow || ''}${SU.floor}F`, 128, 70); E.tx.needsUpdate = true; }
function openElevPicker(fromRoof) {
  const nf = fromRoof ? shopFloors(ROOF.door) : SU.nf, cur = fromRoof ? 'roof' : SU.floor;
  const btn = (v, label) => `<button type="button" data-f="${v}" ${v === cur ? 'disabled' : ''}>${label}</button>`;
  const list = [btn('roof', '🌿 옥상')]; for (let f = nf; f >= 1; f--) list.push(btn(f, `${f}층${f === 1 ? ' · 로비' : ''}`));
  const ov = popup('elevPick', `<header><b>🛗 몇 층으로 갈까요?</b><button type="button" data-x>닫기</button></header><p class="sub">지금 ${cur === 'roof' ? '옥상' : cur + '층'}이에요</p><div class="floors">${list.join('')}</div>`);
  ov.querySelector('.floors').onclick = e => { const b = e.target.closest('[data-f]'); if (!b || b.disabled) return; ov.remove(); const v = b.dataset.f; elevRide(v === 'roof' ? 'roof' : +v, fromRoof); };
}
function elevRide(target, fromRoof) {
  if (fromRoof) { roofToFloor(target); return; }
  if (!curShop || SU.climb) return; const E = SU.elev; SU.climb = { t: 0 }; resetMove(); ding();
  if (E) { E.want = 1; elevDisplay(target === 'roof' || target > SU.floor ? '▲' : '▼'); }
  const sd = curShop, nf = SU.nf;
  setTimeout(() => { if (curShop !== sd) { SU.climb = null; return; }
    if (target === 'roof') { SU.climb = null; goRoof(); return; }
    fadeTo(async () => { SU.climb = null; elevGoFloor(sd, target, nf); toast(`🛗 ${target}층이에요`, 1400); });
  }, 800);
}
function elevGoFloor(sd, f, nf) {
  me.g.position.y = 0;
  if (f === 1) { dressShop(sd); { const TH = THEMES[sd.theme]; if (TH && TH.enter) TH.enter(); if (['jjim', 'massage', 'nap', 'yoga'].includes(sd.theme)) healMusic(); } buildStairs(shopRoom, stairSpec(sd), 1, nf); }
  else dressUpper(sd, f, nf);
  const E = SU.elev; E.open = 1; E.want = 1; setTimeout(() => { if (SU.elev === E) E.want = 0; }, 1400);
  me.g.position.set(SHOP.x + E.front.x, 0, SHOP.z + E.front.z); me.g.rotation.y = SU.stair.face > 0 ? Math.PI / 2 : -Math.PI / 2; camYaw = SU.stair.face > 0 ? -Math.PI / 2 : Math.PI / 2; camSnap = true; refreshCard(); pushMe(true); ding();
}
function stairGo() { openElevPicker(false); }
function stairFrame(dt) { const E = SU.elev; if (!E) return; E.open += (E.want - E.open) * Math.min(1, dt * 5); E.doors.forEach((d, i) => d.position.x = (i ? 1 : -1) * (.57 + E.open * 1.05)); }
// 위층: 층마다 다른 공간 + 손님 NPC + 소품
const nm = r => `${taeName()} ${r}`;
const art = (R, x, y, z, ry, c) => { const f = new THREE.Group(); TB(f, 0, 0, 0, 1.4, 1, .06, '#d8b25a'); const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 64, 64); g.fillStyle = 'rgba(255,255,255,.55)'; g.beginPath(); g.arc(20 + Math.random() * 24, 24 + Math.random() * 16, 10 + Math.random() * 8, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.15)'; g.fillRect(0, 44, 64, 20); mesh(new THREE.PlaneGeometry(1.25, .85), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv) }), 0, 0, .035, f); f.position.set(x, y, z); f.rotation.y = ry; R.add(f); };
const pendant = (R, x, z, h, c) => { TC2(R, x, h - .4, z, .01, .01, .8, '#3a3440', 4); mesh(new THREE.ConeGeometry(.28, .3, 14, 1, true), S(c || '#f6efe4', { side: THREE.DoubleSide }), x, h - .9, z, R); mesh(new THREE.SphereGeometry(.08, 8, 6), neonMat('#fff3c8'), x, h - .98, z, R); };
const sitCrowd = list => { const n0 = (SU.crowd || []).length; crowd(list.map(([n, look, x, z, ry, emo]) => [n, look, x, z, ry, emo || ''])); list.forEach((q, i) => { if (q[6]) { const p = SU.crowd[n0 + i]; p.sitH = q[6]; } }); };
const UPPER = [
  { n: '쇼룸', c: '#f4ece2', build: (R, W, Dd, sd) => {
    for (let k = 0; k < 3; k++) { const x = -W + 3 + k * 4; mesh(new THREE.BoxGeometry(2.6, .8, 1.2), M('#f1e9de'), x, .4, 0, R); mesh(new THREE.BoxGeometry(2.7, .06, 1.3), M('#b08a6c'), x, .83, 0, R); SU.boxes.push({ x, z: 0, hx: 1.35, hz: .65 }); const p = sd.products && sd.products[(k + 2) % (sd.products.length || 1)]; if (p) { const c = mesh(new THREE.PlaneGeometry(1, 1.2), new THREE.MeshBasicMaterial({ map: productTex(p), toneMapped: false, side: THREE.DoubleSide }), x, 1.5, 0, R); c.userData.prod = p; SU.boards.push({ p, pic: c, x: SHOP.x + x, z: SHOP.z + 1.1 }); } pendant(R, x, 0, 3.6, sd.color); }
    mesh(new THREE.CylinderGeometry(3, 3, .02, 32), M(sd.color || '#e8a7b6'), -2, .012, 2.5, R);
    for (let k = 0; k < 2; k++) { const o = onesieMesh(sd.products[(k + 4) % sd.products.length] || { color: '#f6efe4', pat: 'dot' }); o.position.set(-W + 1.2, -.05, -Dd + 2 + k * 2.4); o.rotation.y = Math.PI / 2; R.add(o); }
    [-4, 0, 4].forEach((x, i) => art(R, x, 2.2, -Dd + .06, 0, ['#f3c7cf', '#c9e6d6', '#c9b8f2'][i]));
    crowd([[nm('엄마'), '2220', -W + 3, 1.3, Math.PI, 'heart'], [nm('아빠'), '1300', -W + 7, -1.2, 0, ''], [nm('엄마'), '3020', 1, 2.6, -.6, 'wave'], [`${sd.brand || ''} 직원`.trim(), '1140', -1.5, -2.5, .3, '']]); } },
  { n: '키즈 라운지', c: '#fdf0f4', build: (R, W, Dd) => {
    mesh(new THREE.BoxGeometry(W * 1.2, .08, Dd), M('#c9e6d6'), -1, .04, 0, R); for (let k = 0; k < 6; k++) TB(R, -W + 2 + k * 1.2, .3, -1, .9, .6, .9, ['#ff8fc8', '#ffe14d', '#7fe8ff', '#b77bff', '#8cc4af', '#ff8a5a'][k]);
    const sl = mesh(new THREE.BoxGeometry(.8, .1, 3), M('#ffe14d'), -2, 1, 2, R); sl.rotation.x = .5; TB(R, -2, 1, .7, 1, 2, 1, '#ff8fc8'); SU.boxes.push({ x: -2, z: 1.5, hx: .6, hz: 1.8 });
    { TB(R, 3, .3, 2, 3, .6, 2.4, '#7fe8ff'); for (let k = 0; k < 40; k++) mesh(new THREE.SphereGeometry(.14, 8, 6), M(['#ff8fc8', '#ffe14d', '#7fe8ff', '#b77bff', '#ff8a5a'][k % 5]), 3 + (Math.random() - .5) * 2.6, .62 + Math.random() * .12, 2 + (Math.random() - .5) * 2, R); SU.boxes.push({ x: 3, z: 2, hx: 1.5, hz: 1.2 }); const s = signMesh(['볼풀'], 1, .35, '#ffe14d', '#2b2a3a'); s.position.set(3, 1.1, 3.25); R.add(s); }
    [[-W + 2, 3], [-W + 4, 3.6]].forEach(([x, z]) => { const b = itemMesh('bear'); b.scale.setScalar(2); b.position.set(x, 0, z); R.add(b); });
    [[-W + 1, -2], [-W + 1, 0]].forEach(([x, z]) => { TB(R, x, .25, z, .8, .5, 1.6, '#f3c7cf'); });
    sitCrowd([[nm('엄마'), '2220', -W + 1.2, -2.4, Math.PI / 2, '', .55], [nm('아빠'), '1300', -W + 1.2, -.4, Math.PI / 2, '', .55], [nm('언니'), '3220', -1, -1.6, .4, 'jump'], [nm('형'), '0130', 2, 0, -.8, 'dance']]);
    (SU.crowd || []).slice(-2).forEach(p => p.g.scale.setScalar(.72)); } },
  { n: '엄마 카페', c: '#f6efe4', build: (R, W, Dd) => {
    TB(R, -W + 3, .55, -Dd + 1.2, 4, 1.1, .8, '#8a5e40'); TB(R, -W + 3, 1.13, -Dd + 1.2, 4.1, .08, .9, '#f1e9de'); SU.boxes.push({ x: -W + 3, z: -Dd + 1.2, hx: 2, hz: .45 });
    TB(R, -W + 1.8, 1.45, -Dd + 1.2, .6, .6, .5, '#3a3440'); for (let k = 0; k < 4; k++) mesh(new THREE.SphereGeometry(.12, 8, 6), M(['#e8c26e', '#f3c7cf', '#8a5e40', '#fff3d6'][k]), -W + 3.2 + k * .35, 1.25, -Dd + 1.3, R);
    { const mb = signMesh(['MENU', '디카페인 라떼 · 루이보스 · 딸기우유'], 2.6, .9, '#2b2a33', '#ffe9a8'); mb.position.set(-W + 3, 2.4, -Dd + .05); R.add(mb); }
    [[-3, 1], [0, 2.5], [-5, 3]].forEach(([x, z]) => { mesh(new THREE.CylinderGeometry(.6, .6, .06, 16), M('#f1e9de'), x, .75, z, R); mesh(new THREE.CylinderGeometry(.05, .05, .74, 6), M('#6a4e3e'), x, .37, z, R); TC2(R, x, .84, z, .07, .06, .14, '#ffffff', 8); SU.boxes.push({ x, z, hx: .6, hz: .6 }); [[-.9, 0, Math.PI / 2], [.9, 0, -Math.PI / 2]].forEach(([ox, oz, ry]) => { TB(R, x + ox, .45, z + oz, .5, .08, .5, '#c79a6e'); SU.seats.push({ x: SHOP.x + x + ox, z: SHOP.z + z + oz, ry, h: .5 }); }); pendant(R, x, z, 3.6, '#e8c26e'); });
    sitCrowd([['바리스타', '1140', -W + 3, -Dd + .4, 0, ''], [nm('엄마'), '2220', -3.9, 1, Math.PI / 2, '', .5], [nm('엄마'), '3020', -2.1, 1, -Math.PI / 2, 'heart', .5], [nm('아빠'), '0430', .9, 2.5, -Math.PI / 2, '', .5]]); } },
  { n: '브랜드 오피스', c: '#eef0f4', build: (R, W, Dd) => {
    const seated = [];
    for (let r = 0; r < 2; r++) for (let k = 0; k < 3; k++) { const x = -W + 2.5 + k * 3, z = -2 + r * 3; TB(R, x, .75, z, 2, .06, 1, '#f4f1ea'); [-.8, .8].forEach(o => TB(R, x + o, .37, z, .06, .74, .9, '#8a8f9a')); TB(R, x, 1.1, z - .3, .9, .55, .05, '#2b2a33'); mesh(new THREE.PlaneGeometry(.8, .45), neonMat(['#7fb3d0', '#c9e6d6', '#f3c7cf'][k]), x, 1.1, z - .27, R); TB(R, x, .45, z + .8, .5, .08, .5, '#2f4a8a'); SU.boxes.push({ x, z, hx: 1, hz: .5 }); if ((r + k) % 2 === 0) seated.push([nm(['엄마', '아빠'][k % 2]), ['1140', '2310', '3220', '0430'][(r + k) % 4], x, z + .8, Math.PI, '', .5]); else SU.seats.push({ x: SHOP.x + x, z: SHOP.z + z + .8, ry: Math.PI, h: .5 }); }
    const wb = signMesh(['이번 달 목표', '콩알집 가족 1만 명 ♡'], 3, 1.2, '#ffffff', '#2f4a8a'); wb.position.set(0, 2, -Dd + .05); R.add(wb);
    { TB(R, W - 4, .75, 3, 3, .06, 1.6, '#c9a27a'); SU.boxes.push({ x: W - 4, z: 3, hx: 1.5, hz: .8 }); } [[-W + .7, Dd - 2], [W - 2, -Dd + .7]].forEach(([x, z]) => { const pl = itemMesh('plant'); pl.scale.setScalar(1.8); pl.position.set(x, 0, z); R.add(pl); });
    sitCrowd(seated); } },
  { n: '갤러리', c: '#f7f4ef', build: (R, W, Dd, sd) => {
    for (let k = 0; k < 5; k++) { const x = -W + 2 + k * (W * 2 - 4) / 4; TB(R, x, .5, 0, .8, 1, .8, '#ffffff'); SU.boxes.push({ x, z: 0, hx: .4, hz: .4 }); mesh(new THREE.SphereGeometry(.3, 12, 8), S([sd.color || '#e8a7b6', '#f0c75a', '#8cc4af', '#b77bff', '#7fb3d0'][k], { metalness: .3, roughness: .3 }), x, 1.3, 0, R); const sp = new THREE.PointLight('#fff4e0', .35, 4, 2); sp.position.set(x, 2.6, 0); R.add(sp); }
    for (let k = 0; k < 5; k++) art(R, -W + 2 + k * (W * 2 - 4) / 4, 2, -Dd + .06, 0, ['#f3c7cf', '#c9e6d6', '#c9b8f2', '#f6dc9e', '#bfe3f5'][k]);
    [-W + .06].forEach(x => [-3, 0, 3].forEach((z, i) => art(R, x, 2, z, Math.PI / 2, ['#ffd2b8', '#d6f0e4', '#e6dcff'][i])));
    [[-2, 3], [2, 3]].forEach(([x, z]) => { TB(R, x, .4, z, 2, .1, .6, '#c79a6e'); SU.boxes.push({ x, z, hx: 1, hz: .3 }); [-.5, .5].forEach(o => SU.seats.push({ x: SHOP.x + x + o, z: SHOP.z + z, ry: Math.PI, h: .45 })); });
    crowd([[nm('엄마'), '2220', -W + 3, -Dd + 2, Math.PI, ''], [nm('아빠'), '1300', 1, -Dd + 2.2, Math.PI, ''], [nm('할머니'), '3410', -1, 1.4, 2.4, 'heart']]); } }];
function dressUpper(sd, f, nf) {
  const T = SHOP_TIERS[sd.tier] || SHOP_TIERS.standard, W = T.w, Dd = T.d, WH = 3.6;
  SHOP.w = W; SHOP.d = Dd; SHOP_DOOR.z = SHOP.z + Dd - .9;
  while (shopRoom.children.length) shopRoom.remove(shopRoom.children[0]);
  if (SU.npc) { dropPerson(SU.npc); SU.npc = null; } crowdDrop(); beatStop(); rainStop(); trackStop();
  Object.assign(SU, { walls: [], boards: [], boxes: [], seats: [], anim: [], chand: null, screen: null, hero: null, photo: null, fx: null, claws: [], beds: [], pods: [] });
  const kind = UPPER[(f - 2 + (sd.id || '').length) % UPPER.length], wallMat = new THREE.MeshStandardMaterial({ color: kind.c, roughness: .95 });
  mesh(new THREE.BoxGeometry(W * 2 + .4, .3, Dd * 2 + .4), M('#d8c8b0'), 0, -.15, 0, shopRoom);
  for (let x = -W + 1; x < W; x += 2) mesh(new THREE.BoxGeometry(.04, .02, Dd * 2), M('#c8b08e'), x, .01, 0, shopRoom);
  const wall = (w, d, x, z, nx, nz) => { const m = mesh(new THREE.BoxGeometry(w, WH, d).translate(0, WH / 2, 0), wallMat, x, 0, z, shopRoom); m.userData = { nx, nz, x, z }; SU.walls.push(m); return m; };
  wall(W * 2 + .4, .2, 0, -Dd - .1, 0, -1); wall(.2, Dd * 2, -W - .1, 0, -1, 0); wall(.2, Dd * 2, W + .1, 0, 1, 0); wall(W * 2 + .4, .2, 0, Dd + .1, 0, 1);
  for (let k = 0; k < Math.floor(W * 2 / 3); k++) mesh(new THREE.PlaneGeometry(2, 1.6), new THREE.MeshBasicMaterial({ color: '#2a3058' }), -W + 1.5 + k * 3, 1.8, Dd - .02, shopRoom).rotation.y = Math.PI;
  const s = signMesh([`${f}층 · ${kind.n}`, sd.brand || sd.name || ''], 3.6, .9, sd.color || '#e8a7b6', '#2b2a3a'); s.position.set(0, WH - .7, -Dd + .03); shopRoom.add(s);
  kind.build(shopRoom, W, Dd, sd);
  [[-W + .7, Dd - .7], [W - .7, Dd - .7]].forEach(([x, z]) => { const pl = itemMesh('plant'); pl.scale.setScalar(1.6); pl.position.set(x, 0, z); shopRoom.add(pl); SU.boxes.push({ x, z, hx: .4, hz: .4 }); });
  [[-W / 2, 3, 0], [W / 2, 3, 0]].forEach(([x, y, z]) => { const l = new THREE.PointLight('#fff0d8', .6, 14, 2); l.position.set(x, y, z); shopRoom.add(l); });
  buildStairs(shopRoom, stairSpec(sd), f, nf);
  shadows(shopRoom);
}
// 옥상: 실제 건물 꼭대기 (콩알 거리 위)
const ROOF = { on: false, y: 0, g: null, door: null };
function roofLocal(x, z) { const dx = x - ROOF.cx, dz = z - ROOF.cz, c = Math.cos(-ROOF.ry), s = Math.sin(-ROOF.ry); return [dx * c + dz * s, -dx * s + dz * c]; }
function roofWalkable(x, z) { const [lx, lz] = roofLocal(x, z); if (Math.abs(lx) > ROOF.W / 2 - .7 || Math.abs(lz) > ROOF.Dp / 2 - .7) return false; for (const b of ROOF.blocks) if (Math.abs(lx - b[0]) < b[2] && Math.abs(lz - b[1]) < b[3]) return false; return true; }
function goRoof() {
  const door = curShopDoor, sh = door && door.shop; if (!sh || sh.bx == null) return;
  fadeTo(async () => {
    shopExitHooks(); restoreShopWalls(); resetMove(); if (SU.npc) { dropPerson(SU.npc); SU.npc = null; }
    zone = 'plaza'; ROOF.door = door; ROOF.sd = curShop; curShop = null;
    const W = sh.W, Dp = sh.Dp, y = sh.H + .35; Object.assign(ROOF, { on: true, y, cx: PLAZA.x + sh.bx, cz: PLAZA.z + sh.bz, ry: sh.ry, W, Dp, blocks: [], seats: [] });
    const g = new THREE.Group(); g.position.set(ROOF.cx, y, ROOF.cz); g.rotation.y = sh.ry; scene.add(g); ROOF.g = g;
    const front = sh.tier === 'premium' ? Dp / 2 - 1.6 : Dp / 2 - .4;
    mesh(new THREE.BoxGeometry(W - .4, .06, Dp - .4), M('#b89a78'), 0, .03, 0, g); for (let x = -W / 2 + .6; x < W / 2; x += .6) mesh(new THREE.BoxGeometry(.04, .07, Dp - .5), M('#a08060'), x, .04, 0, g);
    const glass = new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: .3, depthWrite: false });
    [[0, -Dp / 2 + .2, W, .06], [0, Dp / 2 - .2, W, .06]].forEach(([x, z, w, d]) => { mesh(new THREE.BoxGeometry(w, 1, d), glass, x, .55, z, g); TB(g, x, 1.08, z, w, .07, .12, '#d8b25a'); }); [[-W / 2 + .2, 0], [W / 2 - .2, 0]].forEach(([x, z]) => { mesh(new THREE.BoxGeometry(.06, 1, Dp), glass, x, .55, z, g); TB(g, x, 1.08, z, .12, .07, Dp, '#d8b25a'); });
    // 계단 출입구 · 화단 · 벤치 · 줄전구 · 망원경
    TB(g, -W / 2 + 1.4, 1.3, -Dp / 2 + 1.2, 2.2, 2.6, 1.8, '#e8e0d4'); TB(g, -W / 2 + 1.4, 1.1, -Dp / 2 + 2.12, .9, 2.1, .05, '#8a6440'); ROOF.blocks.push([-W / 2 + 1.4, -Dp / 2 + 1.2, 1.3, 1.1]); { const s = signMesh(['🛗 엘리베이터'], 1.4, .35, '#2f4a8a', '#ffffff'); s.position.set(-W / 2 + 1.4, 2.35, -Dp / 2 + 2.14); g.add(s); }
    ROOF.exit = [-W / 2 + 1.4, -Dp / 2 + 3];
    [[W / 2 - 1.2, -Dp / 2 + 1.2], [W / 2 - 1.2, 0], [-W / 2 + 1.2, 1.5]].forEach(([x, z]) => { TB(g, x, .3, z, 1.6, .6, 1.6, '#8a6440'); for (let k = 0; k < 5; k++) mesh(new THREE.SphereGeometry(.3, 8, 6), M(['#ff8fc8', '#ffe14d', '#5fa86a', '#f3c7cf', '#5fa86a'][k]), x + (k % 3 - 1) * .4, .75, z + (k > 2 ? .3 : -.3), g); ROOF.blocks.push([x, z, .95, .95]); });
    [[-1.5, 0, 0], [1.5, 0, 0]].forEach(([x, z, ry]) => { TB(g, x, .45, z, 2, .1, .6, '#c79a6e'); TB(g, x, .75, z - .3, 2, .5, .08, '#c79a6e'); ROOF.blocks.push([x, z, 1.05, .4]); [-.45, .45].forEach(o => ROOF.seats.push({ lx: x + o, lz: z + .05, ry: 0 })); });
    for (let k = 0; k <= 10; k++) { const f = k / 10, x = -W / 2 + .4 + f * (W - .8); mesh(new THREE.SphereGeometry(.08, 6, 4), neonMat(['#ffe9a8', '#ff8fc8', '#7fe8ff'][k % 3]), x, 2.4 - Math.sin(f * Math.PI) * .5, Math.min(front, Dp / 2 - .5), g); }
    [-W / 2 + .3, W / 2 - .3].forEach(x => TC2(g, x, 1.25, Math.min(front, Dp / 2 - .5), .04, .04, 2.5, '#6a4a2a', 6));
    { const t = new THREE.Group(); TC2(t, 0, .6, 0, .04, .06, 1.2, '#4a4450', 6); const tb = TC2(t, 0, 1.25, 0, .1, .14, .7, '#d8b25a', 10); tb.rotation.x = Math.PI / 2 - .3; t.position.set(0, 0, Math.min(front, Dp / 2) - 1.2); g.add(t); ROOF.blocks.push([0, Math.min(front, Dp / 2) - 1.2, .35, .35]); ROOF.scope = [0, Math.min(front, Dp / 2) - 1.2]; }
    { const s = signMesh(['🌿 옥상 정원', `${sh.n} · ${shopFloors(door)}층 건물 꼭대기`], 3.2, .8, '#2f4a8a', '#ffffff'); s.position.set(0, 1.9, -Dp / 2 + .32); g.add(s); }
    shadows(g);
    const c = Math.cos(sh.ry), s2 = Math.sin(sh.ry), ex = ROOF.exit;
    me.g.position.set(ROOF.cx + ex[0] * c + ex[1] * s2, 0, ROOF.cz - ex[0] * s2 + ex[1] * c); me.g.rotation.y = sh.ry; camYaw = sh.ry + Math.PI; camTilt = .7; camSnap = true;
    refreshCard(); pushMe(true); toast(`🌿 ${sh.n} 옥상이에요! 콩알 거리가 한눈에 보여요`, 3600);
  });
}
function roofSeatsWorld() { const c = Math.cos(ROOF.ry), s = Math.sin(ROOF.ry); return ROOF.seats.map(q => ({ x: ROOF.cx + q.lx * c + q.lz * s, z: ROOF.cz - q.lx * s + q.lz * c, ry: ROOF.ry + q.ry, h: .55 })); }
function roofOff() { if (!ROOF.on) return; ROOF.on = false; if (ROOF.g) { scene.remove(ROOF.g); ROOF.g = null; } me.g.position.y = 0; }
function roofNear(p) {
  const [lx, lz] = roofLocal(p.x, p.z);
  if (Math.hypot(lx - ROOF.exit[0], lz - ROOF.exit[1]) < 1.8) return { k: 'bAct', label: '🛗 엘리베이터 타기', fn: () => openElevPicker(true) };
  if (Math.hypot(lx - ROOF.scope[0], lz - ROOF.scope[1]) < 1.6) return { k: 'bAct', label: '🔭 망원경으로 보기', fn: () => { camTilt = .25; zoom = 2.2; toast('🔭 멀리까지 보여요! 화면을 끌어 둘러보세요', 2600); } };
  return null;
}
function roofToFloor(f) {
  const door = ROOF.door, sd = ROOF.sd || SHOP_DATA[door.shop.n]; if (!sd) { roofOff(); return; }
  ding(); fadeTo(async () => { roofOff(); resetMove(); curShop = sd; curShopDoor = door; zone = 'shop'; elevGoFloor(sd, f, shopFloors(door)); toast(`🛗 ${f}층이에요`, 1400); });
}
function roofDown() { roofToFloor(shopFloors(ROOF.door)); }
/* ---------- 콩알 그랜드 호텔: 광장 북쪽 끝 40층 타워 · 로비 · 객실 복도 · 객실(창밖으로 진짜 거리) · 스카이 라운지 ---------- */
const HOTEL = { lx: 0, lz: -158, fz: -145, W: 34, D: 26, base: 12, fh: 3.2, floors: 40 };
const HI = { x: 1600, z: 0 };              // 로비 · 복도 (실내 공간)
const HT = { mode: null, g: null, walls: [], boxes: [], seats: [], npc: [], floor: 0, built: false };
const HR = { on: false, g: null, y: 0, cx: 0, cz: 0, boxes: [], seats: [], no: '', lounge: false };
const HOTEL_FLOORS = [5, 10, 15, 20, 25, 30, 35];
(function buildHotelTower() {
  const g0 = plazaGroup; if (!g0) return; const g = new THREE.Group(); g.position.set(HOTEL.lx, 0, HOTEL.lz); g0.add(g);
  const nf = { fog: false };
  const B = (x, y, z, w, h, d, m) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, g);
  // 바닥 · 진입로 (거리 끝에서 호텔 문까지)
  mesh(new THREE.BoxGeometry(90, 2, 70), M('#78a862'), 0, -1, 0, g);
  B(0, .04, 13 + 8, 14, .08, 30, M('#d8cfc0')); for (let z = -2; z < 36; z += 2) B(0, .09, z + 8, 14, .02, .06, M('#c4b8a4'));
  B(0, .1, 16.5, 3, .04, 10, M('#a8342e'));
  [[-6.2], [6.2]].forEach(([x]) => { for (let z = 16; z <= 36; z += 6) { TC2(g, x, 2.2, z, .08, .08, 4.4, '#3a3440', 6); mesh(new THREE.SphereGeometry(.22, 10, 8), neonMat('#fff1c8'), x, 4.5, z, g); TB(g, x + (x > 0 ? .5 : -.5), 3.6, z, .9, .05, .05, '#d8b25a'); const fl = mesh(new THREE.PlaneGeometry(.8, 1.3), new THREE.MeshBasicMaterial({ color: ['#ff8fc8', '#ffe14d', '#7fe8ff'][Math.abs(z) % 3], side: THREE.DoubleSide }), x + (x > 0 ? .5 : -.5), 3, z, g); fl.rotation.y = Math.PI / 2; } });
  // 저층부 (로비 3층 높이)
  const gold = S('#d8b25a', { metalness: .4, roughness: .35, emissive: '#5a4010', emissiveIntensity: .3, ...nf });
  B(0, 6, 0, 44, 12, 30, new THREE.MeshStandardMaterial({ color: '#2a3048', roughness: .4, metalness: .2, ...nf }));
  B(0, 4, 15.05, 40, 7, .1, new THREE.MeshStandardMaterial({ color: '#f6dc9e', emissive: '#d9a65a', emissiveIntensity: .55, ...nf }));
  for (let x = -20; x <= 20; x += 4) B(x, 4, 15.12, .25, 7.6, .12, gold);
  B(0, 7.9, 15.2, 44, .3, .3, gold); B(0, 12.1, 0, 44.4, .3, 30.4, gold);
  // 포치 (차양) · 회전문
  B(0, 5, 19, 16, .4, 8, new THREE.MeshStandardMaterial({ color: '#2b2a33', ...nf })); B(0, 4.75, 19, 16.2, .12, 8.2, gold);
  [[-7.5, 22.6], [7.5, 22.6]].forEach(([x, z]) => B(x, 2.4, z, .35, 4.8, .35, gold));
  for (let k = 0; k < 10; k++) mesh(new THREE.SphereGeometry(.12, 8, 6), neonMat('#fff3c8'), -6.75 + k * 1.5, 4.7, 22.9, g);
  { const r = new THREE.Group(); TC2(r, 0, 1.6, 0, 1.6, 1.6, 3.2, '#bfe3f5', 20).material = new THREE.MeshStandardMaterial({ color: '#bfe3f5', transparent: true, opacity: .45, ...nf }); TC2(r, 0, 3.25, 0, 1.7, 1.7, .15, '#d8b25a', 20); r.position.set(0, 0, 15.6); g.add(r); HOTEL.door = r; }
  { const s = signMesh(['콩알 그랜드 호텔', 'KONGAL GRAND HOTEL'], 6, 1, '#2b2a33', '#e8c66a'); s.scale.setScalar(2.6); s.position.set(0, 9.8, 15.25); g.add(s); s.material.fog = false; }
  // 타워 (40층): 밤에 창문이 하나씩 켜진 유리 외벽
  { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 512; const x = cv.getContext('2d'); x.fillStyle = '#25304e'; x.fillRect(0, 0, 256, 512); for (let r = 0; r < 32; r++) for (let c = 0; c < 8; c++) { const lit = Math.random() < .55; x.fillStyle = lit ? ['#ffe9b0', '#fff3d6', '#ffd89a'][(r + c) % 3] : '#3a4a6e'; x.fillRect(c * 32 + 4, r * 16 + 3, 24, 10); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2.5);
    const mat = new THREE.MeshStandardMaterial({ map: t, emissiveMap: t, emissive: '#ffffff', emissiveIntensity: .75, roughness: .3, metalness: .2, ...nf });
    const H = HOTEL.floors * HOTEL.fh - HOTEL.base; HOTEL.shell = [B(0, HOTEL.base + H / 2, 0, HOTEL.W, H, HOTEL.D, mat)];
    [-1, 1].forEach(sx => [-1, 1].forEach(sz => HOTEL.shell.push(B(sx * HOTEL.W / 2, HOTEL.base + H / 2, sz * HOTEL.D / 2, .5, H, .5, neonMat('#e8c66a')))));
    for (let y = HOTEL.base + 16; y < HOTEL.base + H; y += 16) HOTEL.shell.push(B(0, y, HOTEL.D / 2 + .05, HOTEL.W + .2, .25, .2, gold));
    const top = HOTEL.floors * HOTEL.fh; HOTEL.shell.push(B(0, top + 1.5, 0, HOTEL.W - 4, 3, HOTEL.D - 4, new THREE.MeshStandardMaterial({ color: '#2b2a33', ...nf })), B(0, top + 6, 0, 10, 6, 8, gold));
    TC2(g, 0, top + 18, 0, .3, .8, 18, '#d8b25a', 8).material = gold; mesh(new THREE.SphereGeometry(.7, 10, 8), neonMat('#ff3b5c'), 0, top + 27.5, 0, g); HOTEL.beacon = g.children[g.children.length - 1];
    { const s = signMesh(['KONGAL'], 6, 1, '#2b2a33', '#ffe9a8'); s.scale.setScalar(3); s.position.set(0, top + 1.5, HOTEL.D / 2 - 1.95); s.material.fog = false; g.add(s); HOTEL.shell.push(s); }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
  plazaMarks.push({ n: '콩알 그랜드 호텔', x: HOTEL.lx, z: -118, kind: 'fun' });
})();
function hotelLoungeY() { return HOTEL.floors * HOTEL.fh - 3; }
// 로비 · 복도 만들기
function buildHotelIn() {
  if (HT.built) return; HT.built = true; const g = new THREE.Group(); g.position.set(HI.x, 0, HI.z); scene.add(g); HT.g = g;
  const gold = S('#d8b25a', { metalness: .35, roughness: .4, emissive: '#5a4010', emissiveIntensity: .25 });
  // ── 로비 (x -16~16, z -11~11, 높이 8)
  const L = new THREE.Group(); g.add(L); HT.lobby = L;
  { const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d'); for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) { x.fillStyle = (r + c) % 2 ? '#efe9e0' : '#d9cfc2'; x.fillRect(c * 64, r * 64, 64, 64); } x.strokeStyle = '#c9b48a'; x.lineWidth = 2; x.strokeRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(16, 11); const f = mesh(new THREE.PlaneGeometry(32, 22), new THREE.MeshStandardMaterial({ map: t, roughness: .25, metalness: .05 }), 0, .01, 0, L); f.rotation.x = -Math.PI / 2; }
  const wm = M('#f1ebe2'); HT.cut = []; [[0, -11, 32, .3, 0, -1], [-16, 0, .3, 22, -1, 0], [16, 0, .3, 22, 1, 0]].forEach(([x, z, w, d, nx, nz]) => HT.cut.push({ m: mesh(new THREE.BoxGeometry(w, 8, d), wm, x, 4, z, L), x: HI.x + x, z: HI.z + z, nx, nz, hall: 0 }));
  [-12, -4, 4, 12].forEach(x => { mesh(new THREE.BoxGeometry(6.6, .3, .3), gold, x, 7.6, 10.9, L); mesh(new THREE.BoxGeometry(.3, 7.6, .3), gold, x - 4, 3.8, 10.9, L); });
  mesh(new THREE.PlaneGeometry(28, 6), new THREE.MeshStandardMaterial({ color: '#f6dc9e', emissive: '#d9a65a', emissiveIntensity: .4, transparent: true, opacity: .55 }), 0, 3.2, 11, L).rotation.y = Math.PI;
  [[-8, -5], [8, -5], [-8, 5], [8, 5]].forEach(([x, z]) => { mesh(new THREE.CylinderGeometry(.5, .5, 8, 16), M('#f6f1ea'), x, 4, z, L); mesh(new THREE.CylinderGeometry(.62, .62, .3, 16), gold, x, .15, z, L); mesh(new THREE.CylinderGeometry(.62, .62, .3, 16), gold, x, 7.85, z, L); HT.boxes.push(['l', x, z, .6, .6]); });
  { const ch = new THREE.Group(); [2.6, 1.9, 1.2].forEach((r, i) => { mesh(new THREE.TorusGeometry(r, .06, 6, 48), gold, 0, -i * .6, 0, ch).rotation.x = Math.PI / 2; for (let k = 0; k < 14 + i * 3; k++) { const a = k / (14 + i * 3) * 6.283; mesh(new THREE.SphereGeometry(.12, 8, 6), neonMat('#fff3d0'), Math.cos(a) * r, -i * .6 - .2, Math.sin(a) * r, ch); } }); TC2(ch, 0, 1, 0, .04, .04, 2, '#d8b25a', 6); ch.position.set(0, 6.6, 1); L.add(ch); HT.chand = ch; const l = new THREE.PointLight('#fff1d8', 1.2, 30, 2); l.position.set(0, 5.5, 1); L.add(l); }
  // 가운데 꽃 장식
  { mesh(new THREE.CylinderGeometry(1.6, 1.8, .9, 24), M('#f6f1ea'), 0, .45, 1, L); mesh(new THREE.CylinderGeometry(1.65, 1.65, .08, 24), gold, 0, .92, 1, L); for (let k = 0; k < 24; k++) { const a = Math.random() * 6.28, r = Math.random() * 1.2; mesh(new THREE.SphereGeometry(.22, 8, 6), M(['#ff8fc8', '#ffffff', '#f3c7cf', '#ffe9a8', '#c9b8f2'][k % 5]), Math.cos(a) * r, 1.15 + Math.random() * .6, 1 + Math.sin(a) * r, L); } HT.boxes.push(['l', 0, 1, 1.8, 1.8]); }
  // 프런트 데스크 (왼쪽)
  { mesh(new THREE.BoxGeometry(1.2, 1.15, 9), M('#3a3048'), -11.5, .58, -1, L); mesh(new THREE.BoxGeometry(1.35, .08, 9.2), gold, -11.5, 1.18, -1, L); mesh(new THREE.BoxGeometry(.1, 2.2, 7), M('#8a6440'), -15.8, 2.4, -1, L); const s = signMesh(['🛎 프런트 · RECEPTION'], 4, .7, '#2b2a33', '#e8c66a'); s.position.set(-15.75, 4.2, -1); s.rotation.y = Math.PI / 2; L.add(s); HT.boxes.push(['l', -11.5, -1, .7, 4.6], ['l', -14, -1, 1.8, 4.6]); }
  // 라운지 (오른쪽): 소파 · 피아노
  [[11, 3, -Math.PI / 2], [11, 7, -Math.PI / 2], [14.5, 5, Math.PI / 2]].forEach(([x, z, ry]) => { const so = new THREE.Group(); TB(so, 0, .3, 0, 2.4, .45, .9, '#a8342e'); TB(so, 0, .7, -.36, 2.4, .6, .2, '#a8342e'); so.position.set(x, 0, z); so.rotation.y = ry + Math.PI; L.add(so); HT.boxes.push(['l', x, z, .5, 1.25]); [-.6, .6].forEach(o => HT.seats.push(['l', x, z + o, ry + Math.PI, .55])); });
  { mesh(new THREE.CylinderGeometry(.7, .7, .45, 16), M('#3a3048'), 12.8, .22, 5, L); HT.boxes.push(['l', 12.8, 5, .7, .7]); const pi = new THREE.Group(); TB(pi, 0, .9, 0, 1.6, .5, 1.2, '#1a1a22'); TB(pi, 0, .62, .55, 1.5, .06, .3, '#ffffff'); [-.6, .6].forEach(x => TB(pi, x, .35, 0, .1, .7, .1, '#1a1a22')); pi.position.set(12, 0, -7); L.add(pi); HT.boxes.push(['l', 12, -7, .9, .7]); }
  // 엘리베이터 4대 (뒷벽)
  HT.elevs = [];
  [-9, -3, 3, 9].forEach(x => { const e = new THREE.Group(); TB(e, 0, 1.65, 0, 2.8, 3.3, .14, '#d8b25a').material = gold; TB(e, 0, 1.38, .05, 2.2, 2.75, .1, '#2b2a33'); [-1, 1].forEach(sd => TB(e, sd * .55, 1.36, .1, 1.08, 2.7, .06, '#dfe3ea')); const s = signMesh(['🛗'], .5, .4, '#12141c', '#ffb347'); s.position.set(0, 3.1, .1); e.add(s); e.position.set(x, 0, -10.8); L.add(e); HT.elevs.push({ x, z: -9 }); });
  { const s = signMesh(['🛗 객실 · 스카이 라운지 (40층)'], 6, .7, '#2b2a33', '#e8c66a'); s.position.set(0, 4.6, -10.8); L.add(s); }
  { const s = signMesh(['🚪 콩알 거리로 나가기'], 3, .5, '#2f4a8a', '#ffffff'); s.position.set(0, 2.8, 10.6); s.rotation.y = Math.PI; L.add(s); }
  // 여행가방 카트
  { const c = new THREE.Group(); TB(c, 0, .2, 0, 1.2, .1, .8, '#d8b25a'); [-.55, .55].forEach(x => TB(c, x, 1, 0, .06, 1.6, .06, '#d8b25a')); TB(c, 0, 1.8, 0, 1.2, .06, .06, '#d8b25a'); [['#e2826b', .5], ['#7fb3d0', .9], ['#f0c75a', 1.25]].forEach(([col, y], i) => TB(c, (i - 1) * .25, y, 0, .5, .5, .3, col)); c.position.set(4, 0, 8.5); L.add(c); HT.boxes.push(['l', 4, 8.5, .7, .5]); }
  HT.cut.push({ ms: L.children.filter(o => o.position.z > 10.4), x: HI.x, z: HI.z + 11, nx: 0, nz: 1 }, { ms: L.children.filter(o => o.position.z < -10.4), x: HI.x, z: HI.z - 11, nx: 0, nz: -1 });
  // ── 객실 복도 (x 100 ± 20, z ± 2.2, 높이 3)
  const C = new THREE.Group(); C.position.set(100, 0, 0); g.add(C); HT.hall = C; C.visible = false;
  { const f = mesh(new THREE.PlaneGeometry(44, 4.4), M('#7a3048'), 0, .01, 0, C); f.rotation.x = -Math.PI / 2; for (let x = -21; x <= 21; x += 3) { const d = mesh(new THREE.PlaneGeometry(1.2, 1.2), M('#d8b25a'), x, .02, 0, C); d.rotation.set(-Math.PI / 2, 0, Math.PI / 4); } }
  [[0, -2.3, 44, .2, 0, -1], [0, 2.3, 44, .2, 0, 1], [22, 0, .2, 4.8, 1, 0]].forEach(([x, z, w, d, nx, nz]) => HT.cut.push({ m: mesh(new THREE.BoxGeometry(w, 3.2, d), M('#efe4d4'), x, 1.6, z, C), x: HI.x + 100 + x, z: HI.z + z, nx, nz, hall: 1 }));
  HT.doors = [];
  [-15, -5, 5, 15].forEach((x, i) => [-1, 1].forEach(sd => { const d = new THREE.Group(); TB(d, 0, 1.2, 0, 1.3, 2.4, .08, '#6a4a2a'); TB(d, .45, 1.15, .06, .06, .2, .06, '#d8b25a'); const t = signMesh(['000'], .5, .22, '#d8b25a', '#2b2a33'); t.position.set(0, 2.6, .05); d.add(t); d.position.set(x, 0, sd * 2.18); d.rotation.y = sd > 0 ? Math.PI : 0; C.add(d); HT.doors.push({ x, z: sd * 1.4, i: i + (sd > 0 ? 4 : 0), sign: t }); mesh(new THREE.SphereGeometry(.12, 8, 6), neonMat('#fff1c8'), x + 1.3, 2.3, sd * 2.15, C); }));
  { const e = new THREE.Group(); TB(e, 0, 1.5, 0, 2.6, 3, .14, '#d8b25a').material = gold; [-1, 1].forEach(sd => TB(e, sd * .52, 1.3, .1, 1, 2.6, .06, '#dfe3ea')); e.position.set(-21.9, 0, 0); e.rotation.y = Math.PI / 2; C.add(e); }
  HT.hallSign = signMesh(['5층'], 1.6, .5, '#2b2a33', '#e8c66a'); HT.hallSign.position.set(-21.8, 3.6, 0); HT.hallSign.rotation.y = Math.PI / 2; C.add(HT.hallSign);
  g.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
}
function hotelNPCs() {
  HT.npc.forEach(p => dropPerson(p)); HT.npc = []; if (HT.mode !== 'lobby') return;
  const add = (n, look, x, z, ry, cap) => { const p = makePerson({ name: n, look, cls: 'fam' }); p.g.position.set(HI.x + x, 0, HI.z + z); p.g.rotation.y = ry; HT.npc.push(p); if (cap && p.head) { const h = new THREE.Group(); mesh(new THREE.CylinderGeometry(.3, .32, .18, 14), M(cap), 0, 0, 0, h); h.position.y = .42; p.head.add(h); } return p; };
  add('프런트 직원', '1140', -12.6, -3, Math.PI / 2, '#2b2a33'); add('프런트 직원', '3220', -12.6, 1, Math.PI / 2, '#2b2a33');
  add('벨보이', '0430', 5.5, 8.5, Math.PI, '#a8342e'); add('컨시어지', '2310', -6, 8, Math.PI, '#2b2a33');
  [[11, 3], [14.5, 5.6]].forEach(([x, z], k) => { const p = add(`${taeName()} ${k ? '아빠' : '엄마'}`, ['2220', '1300'][k], x, z, k ? -Math.PI / 2 : Math.PI / 2); p.sitH = .55; });
  [[-4, 4, 'walk'], [6, -2, 'walk'], [0, -8, 'walk']].forEach(([x, z], k) => { const p = add(`${taeName()} ${['엄마', '아빠', '엄마'][k]}`, ['3020', '0130', '2110'][k], x, z, 0); p.walkR = [[x, z], [x + (k % 2 ? -6 : 6), z + (k === 2 ? 6 : 0)]]; p.wi = 1; const bag = new THREE.Group(); TB(bag, 0, .45, 0, .5, .7, .3, ['#e2826b', '#7fb3d0', '#f0c75a'][k]); TB(bag, 0, 1, 0, .05, .5, .05, '#555'); bag.position.set(.5, 0, -.4); p.g.add(bag); });
  setTimeout(() => { const p = HT.npc[0]; if (p && HT.mode === 'lobby') { say(p, '콩알 그랜드 호텔에 오신 걸 환영합니다 🛎', 4000); doEmote(p, 'wave'); } }, 900);
}
function hotelShow(mode, floor) {
  buildHotelIn(); HT.mode = mode; HT.floor = floor || 0; HT.g.visible = true; HT.lobby.visible = mode === 'lobby'; HT.hall.visible = mode === 'hall';
  if (mode === 'hall') { HT.hallSign.material.map = textTex([`${floor}층`], 256, 80, '#2b2a33', '#e8c66a', 48); HT.doors.forEach(d => { d.no = `${floor}${String(d.i + 1).padStart(2, '0')}`; d.sign.material.map = textTex([d.no], 80, 35, '#d8b25a', '#2b2a33', 26); }); }
  hotelNPCs();
}
function hotelWalkable(x, z) {
  const lx = x - HI.x, lz = z - HI.z;
  if (HT.mode === 'lobby') { if (Math.abs(lx) > 15.5 || Math.abs(lz) > 10.6) return false; for (const b of HT.boxes) if (b[0] === 'l' && Math.abs(lx - b[1]) < b[3] + .3 && Math.abs(lz - b[2]) < b[4] + .3) return false; return true; }
  if (HT.mode === 'hall') { const hx = lx - 100; return Math.abs(hx) < 21.4 && Math.abs(lz) < 1.8; }
  return false;
}
function goHotel() { ping('hotel');
  fadeTo(async () => { leaveRoomNow(); if (me.ride) endRide(); resetMove(); zone = 'hotel'; hotelShow('lobby'); me.g.position.set(HI.x, 0, HI.z + 9.5); me.g.rotation.y = Math.PI; camYaw = 0; camTilt = .8; camSnap = true; refreshCard(); pushMe(true); toastOnce('hotel', '🏨 콩알 그랜드 호텔이에요! 뒤쪽 엘리베이터로 객실이나 40층 스카이 라운지에 올라가 보세요', 4200); });
}
function hotelCleanup() { HT.npc.forEach(p => dropPerson(p)); HT.npc = []; if (HT.g) HT.g.visible = false; HT.mode = null; hroomOff(); }
function leaveHotel() { fadeTo(async () => { hotelCleanup(); zone = 'plaza'; resetMove(); me.g.position.set(PLAZA.x + HOTEL.lx, 0, PLAZA.z + HOTEL.lz + HOTEL.D / 2 + 9); me.g.rotation.y = 0; camYaw = Math.PI; camTilt = .55; camSnap = true; refreshCard(); pushMe(true); toast('고개를 들어 보세요. 40층 타워가 보여요 ✨', 2600); }); }
function openHotelElev() {
  const cur = HR.on ? (HR.lounge ? 40 : HT.floor) : HT.mode === 'hall' ? HT.floor : 1;
  const btn = (v, label) => `<button type="button" data-f="${v}" ${v === cur ? 'disabled' : ''}>${label}</button>`;
  const ov = popup('elevPick', `<header><b>🛗 콩알 그랜드 호텔</b><button type="button" data-x>닫기</button></header><p class="sub">층이 높을수록 콩알 거리가 더 멀리 내려다보여요</p><div class="floors">${btn(40, '🍸 40층 스카이 라운지')}${HOTEL_FLOORS.slice().reverse().map(f => btn(f, `${f}층 객실`)).join('')}${btn(1, '1층 로비')}</div>`);
  ov.querySelector('.floors').onclick = e => { const b = e.target.closest('[data-f]'); if (!b || b.disabled) return; ov.remove(); hotelGo(+b.dataset.f); };
}
function hotelGo(f) {
  ding(); fadeTo(async () => { hroomOff(); resetMove(); zone = 'hotel';
    if (f === 40) { HT.mode = null; if (HT.g) HT.g.visible = false; HT.npc.forEach(p => dropPerson(p)); HT.npc = []; hroomOn(40, 0, true); toast('🍸 40층 스카이 라운지예요. 창가로 가 보세요!', 3200); return; }
    hotelShow(f === 1 ? 'lobby' : 'hall', f);
    if (f === 1) me.g.position.set(HI.x, 0, HI.z - 7.5); else me.g.position.set(HI.x + 100 - 19.5, 0, HI.z);
    me.g.rotation.y = f === 1 ? 0 : Math.PI / 2; camYaw = f === 1 ? Math.PI : Math.PI / 2; camSnap = true; refreshCard(); pushMe(true); if (f > 1) toast(`${f}층이에요. 객실 문 앞에서 들어가 보세요`, 2600);
  });
}
// 객실 · 스카이 라운지: 실제 타워 자리 · 실제 높이에 지어서 창밖으로 진짜 콩알 거리가 보여요
function hroomOn(f, doorI, lounge) {
  hroomOff(); const rx = lounge ? 0 : [-10.5, -3.5, 3.5, 10.5][doorI % 4], y = lounge ? hotelLoungeY() : HOTEL.base + (f - 4) * HOTEL.fh, W = lounge ? 15 : 5.2, Dd = lounge ? 6 : 5.4;
  const cx = PLAZA.x + HOTEL.lx + rx, cz = PLAZA.z + HOTEL.lz + HOTEL.D / 2 - Dd - .3;
  Object.assign(HR, { on: true, y, cx, cz, W, Dd, boxes: [], seats: [], lounge: !!lounge, no: lounge ? '스카이 라운지' : `${f}${String(doorI + 1).padStart(2, '0')}호`, f });
  zone = 'hroom'; (HOTEL.shell || []).forEach(o => o.visible = false); const g = new THREE.Group(); g.position.set(cx, y, cz); scene.add(g); HR.g = g;
  const B = (x, yy, z, w, h, d, c, solid) => { const o = TB(g, x, yy, z, w, h, d, c); if (solid) HR.boxes.push([x, z, w / 2, d / 2]); return o; };
  B(0, -.05, 0, W * 2, .1, Dd * 2, lounge ? '#2b2a33' : '#d8c8b0'); if (!lounge) mesh(new THREE.BoxGeometry(W * 1.4, .02, Dd * 1.2), M('#e8dcc8'), 0, .01, -.3, g);
  const wall = lounge ? '#1e1a28' : '#f1ebe2'; HR.cut = [{ m: B(0, 1.6, -Dd, W * 2, 3.2, .15, wall), x: cx, z: cz - Dd, nx: 0, nz: -1 }, { m: B(-W, 1.6, 0, .15, 3.2, Dd * 2, wall), x: cx - W, z: cz, nx: -1, nz: 0 }, { m: B(W, 1.6, 0, .15, 3.2, Dd * 2, wall), x: cx + W, z: cz, nx: 1, nz: 0 }]; HR.look = false;
  // 통유리 창 (앞쪽 = 콩알 거리 쪽)
  mesh(new THREE.BoxGeometry(W * 2, 3.1, .05), new THREE.MeshStandardMaterial({ color: '#cfe8ff', transparent: true, opacity: .12, depthWrite: false, roughness: .05 }), 0, 1.6, Dd, g);
  for (let x = -W; x <= W + .01; x += lounge ? 3 : 2.6) B(x, 1.6, Dd, .08, 3.1, .08, '#c9ced6'); B(0, .08, Dd, W * 2, .16, .1, '#c9ced6'); B(0, 3.12, Dd, W * 2, .16, .1, '#c9ced6');
  if (!lounge) {
    [-W + .3, W - .3].forEach(x => B(x, 1.6, Dd - .3, .5, 3, .3, '#c9b8a0'));
    // 킹베드 · 협탁 · 스탠드
    B(0, .3, -Dd + 1.3, 2.4, .5, 2.4, '#f6f1ea', true); B(0, .6, -Dd + 1.3, 2.3, .12, 2.3, '#ffffff'); B(0, .62, -Dd + .9, 2.3, .14, .9, '#e8d2c8'); B(0, 1.1, -Dd + .12, 2.6, 1.6, .12, '#8a6440');
    [[-.6], [.6]].forEach(([x]) => { const pl = mesh(new THREE.BoxGeometry(.7, .2, .35), M('#ffffff'), x, .75, -Dd + .5, g); pl.rotation.x = -.3; });
    [-1.6, 1.6].forEach(x => { B(x, .3, -Dd + .5, .55, .6, .5, '#8a6440', true); TC2(g, x, .85, -Dd + .5, .06, .1, .5, '#d8b25a', 8); mesh(new THREE.ConeGeometry(.22, .3, 14, 1, true), S('#fff3d6', { side: THREE.DoubleSide, emissive: '#ffd89a', emissiveIntensity: .6 }), x, 1.2, -Dd + .5, g); });
    HR.seats.push([-.5, -Dd + 2.3, Math.PI, .55], [.5, -Dd + 2.3, Math.PI, .55]);
    // 창가 소파 · 티테이블 (과일 · 꽃)
    B(-W + 1, .3, Dd - 1.6, .9, .45, 2, '#c9b8e8', true); B(-W + .65, .7, Dd - 1.6, .2, .6, 2, '#c9b8e8'); HR.seats.push([-W + 1, Dd - 2.1, -Math.PI / 2, .55], [-W + 1, Dd - 1.1, -Math.PI / 2, .55]);
    B(-W + 2.3, .25, Dd - 1.6, .8, .5, .8, '#f6f1ea', true); [0, 1, 2].forEach(k => mesh(new THREE.SphereGeometry(.09, 8, 6), M(['#ff5f5f', '#ffe14d', '#8cc4af'][k]), -W + 2.2 + k * .12, .56, Dd - 1.6, g));
    // 책상 · TV · 미니바 · 욕조
    B(W - .45, .75, -.4, .7, .06, 1.6, '#8a6440', true); B(W - .1, 1.6, -.4, .06, .7, 1.2, '#2b2a33'); mesh(new THREE.PlaneGeometry(1.1, .6), new THREE.MeshBasicMaterial({ color: '#2f4a8a' }), W - .14, 1.6, -.4, g).rotation.y = -Math.PI / 2;
    { const s = signMesh([`환영합니다 · ${HR.no}`, '콩알 그랜드 호텔'], 1.1, .4, '#fbf3e6', '#7a3048'); s.position.set(W - .5, .9, -.4); s.rotation.set(-Math.PI / 2, 0, Math.PI / 2); g.add(s); }
    B(W - .45, .45, 1.4, .7, .9, .6, '#3a3048', true); [0, 1, 2].forEach(k => TC2(g, W - .6 + k * .12, 1.02, 1.4, .04, .04, .16, ['#ffffff', '#7fe8ff', '#ffb347'][k], 6));
    mesh(new THREE.BoxGeometry(1.9, .55, .9), M('#ffffff'), W - 1.2, .28, -Dd + .6, g); mesh(new THREE.BoxGeometry(1.7, .05, .7), M('#9fd8ec'), W - 1.2, .5, -Dd + .6, g); mesh(new THREE.BoxGeometry(.04, 1.9, 1.2), new THREE.MeshStandardMaterial({ color: '#dff3ff', transparent: true, opacity: .3 }), W - 2.25, .95, -Dd + .6, g); HR.boxes.push([W - 1.2, -Dd + .6, 1, .5]);
    B(-W + .12, 1.6, -Dd + .7, .02, 2.2, .9, '#6a4a2a'); HR.exit = [-W + .7, -Dd + .7];
  } else {
    // 스카이 라운지: 바 · 창가 테이블 · 피아노
    B(0, .55, -Dd + 1, 8, 1.1, .8, '#3a3048', true); B(0, 1.13, -Dd + 1, 8.2, .08, .9, '#d8b25a'); for (let k = 0; k < 14; k++) TC2(g, -3.5 + k * .55, 1.6 + (k % 3) * .35, -Dd + .3, .05, .07, .3, ['#ff8fc8', '#ffe14d', '#7fe8ff', '#b77bff'][k % 4], 6);
    for (let k = 0; k < 6; k++) { const x = -3 + k * 1.2; B(x, .4, -Dd + 2, .35, .8, .35, '#d8b25a'); HR.seats.push([x, -Dd + 2.1, Math.PI, .82]); }
    [-10, -6, -2, 2, 6, 10].forEach((x, k) => { B(x, .38, Dd - 1.6, .9, .06, .9, '#f6f1ea', true); TC2(g, x, .2, Dd - 1.6, .05, .05, .4, '#d8b25a', 6); mesh(new THREE.SphereGeometry(.08, 8, 6), neonMat('#ffcf7a'), x, .48, Dd - 1.6, g); [-1, 1].forEach(sd => { B(x + sd * .9, .25, Dd - 1.6, .5, .5, .5, '#a8342e'); HR.seats.push([x + sd * .9, Dd - 1.6, sd > 0 ? -Math.PI / 2 : Math.PI / 2, .55]); }); });
    { const pi = new THREE.Group(); TB(pi, 0, .9, 0, 1.6, .5, 1.2, '#1a1a22'); TB(pi, 0, .62, .55, 1.5, .06, .3, '#ffffff'); pi.position.set(-W + 2, 0, -1); g.add(pi); HR.boxes.push([-W + 2, -1, .9, .7]); }
    for (let k = 0; k < 20; k++) mesh(new THREE.SphereGeometry(.06, 6, 4), neonMat('#fff3c8'), -W + 1 + k * 1.5, 3.05, Dd - .5, g);
    { const s = signMesh(['🍸 SKY LOUNGE 40F'], 3, .6, '#12141c', '#e8c66a'); s.position.set(0, 2.5, -Dd + .1); g.add(s); }
    HR.exit = [W - 1.2, -Dd + 1.2]; B(W - .12, 1.4, -Dd + 1.2, .02, 2.6, 1.4, '#d8b25a');
    HR.npc = []; [['바텐더', '1140', 0, -Dd + .4, 0, 0], [`${taeName()} 엄마`, '2220', -9.1, Dd - 1.6, Math.PI / 2, .55], [`${taeName()} 아빠`, '1300', -10.9, Dd - 1.6, -Math.PI / 2, .55], [`${taeName()} 엄마`, '3020', 5.1, Dd - 1.6, Math.PI / 2, .55], ['피아니스트', '0430', -W + 2, .2, Math.PI, .6]].forEach(([n, look, x, z, ry, sit]) => { const p = makePerson({ name: n, look, cls: 'fam' }); g.add(p.g); p.g.position.set(x, 0, z); p.g.rotation.y = ry; p.sitH = sit; HR.npc.push(p); });
  }
  shadows(g); g.traverse(o => { if (o.isMesh) o.castShadow = false; });
  const e = HR.exit; me.g.position.set(cx + e[0] + .8, 0, cz + e[1] + .6); me.g.rotation.y = 0; camYaw = Math.PI; camTilt = .9; camSnap = true; refreshCard(); pushMe(true);
}
let shadowTick = 0;
function hroomLook(on) {
  if (!on) { if (HR.look) { HR.look = false; me.g.visible = true; camTilt = .9; camSnap = true; refreshCard(); } return; }
  const p = me.g.position; HR.look = { x: p.x, z: p.z }; me.g.visible = false; camYaw = Math.PI; camTilt = 1.25; camSnap = true; refreshCard(); toast('화면을 끌면 위·아래·옆 어디든 둘러볼 수 있어요. 아래로 끌면 거리가 내려다보여요 ✨', 3200);
}
function hotelCut() {
  const cx = camera.position.x, cz = camera.position.z;
  const f = (c, on) => { const out = on && c.nx * (cx - c.x) + c.nz * (cz - c.z) > 0; if (c.m) c.m.visible = !out; if (c.ms) c.ms.forEach(o => o.visible = !out); };
  if (zone === 'hroom') (HR.cut || []).forEach(c => f(c, !HR.look)); else (HT.cut || []).forEach(c => f(c, true));
}
function hroomOff() { if (!HR.on) return; hroomLook(false); (HOTEL.shell || []).forEach(o => o.visible = true); (HR.npc || []).forEach(p => { if (p.g.parent) p.g.parent.remove(p.g); p.el.remove(); }); HR.npc = []; if (HR.g) scene.remove(HR.g); HR.g = null; HR.on = false; me.g.position.y = 0; }
function hroomWalkable(x, z) { const lx = x - HR.cx, lz = z - HR.cz; if (Math.abs(lx) > HR.W - .4 || Math.abs(lz) > HR.Dd - .4) return false; for (const b of HR.boxes) if (Math.abs(lx - b[0]) < b[2] + .25 && Math.abs(lz - b[1]) < b[3] + .25) return false; return true; }
function hotelNear(p) {
  if (zone === 'hroom') { const lx = p.x - HR.cx, lz = p.z - HR.cz; if (Math.hypot(lx - HR.exit[0], lz - HR.exit[1]) < 1.6) return HR.lounge ? { k: 'bAct', label: '🛗 엘리베이터 타기', fn: openHotelElev } : { k: 'bAct', label: '🚪 복도로 나가기', fn: () => { const f = HR.f; fadeTo(async () => { hroomOff(); resetMove(); zone = 'hotel'; hotelShow('hall', f); const d = HT.doors.find(q => q.no === HR.no.replace('호', '')) || HT.doors[0]; me.g.position.set(HI.x + 100 + d.x, 0, HI.z + d.z); camSnap = true; refreshCard(); pushMe(true); }); } }; if (HR.look) return { k: 'bAct', label: '🔙 창밖 그만 보기', fn: () => hroomLook(false) }; if (lz > HR.Dd - 1.6) return { k: 'bAct', label: '🌃 창밖 바라보기', fn: () => hroomLook(true) }; return null; }
  const lx = p.x - HI.x, lz = p.z - HI.z;
  if (HT.mode === 'lobby') {
    if (lz > 9.2 && Math.abs(lx) < 3) return { k: 'bAct', label: '🚪 콩알 거리로 나가기', fn: leaveHotel };
    if (lz < -8 && Math.abs(lx) < 11) return { k: 'bAct', label: '🛗 엘리베이터 타기', fn: openHotelElev };
    if (lx < -9.5 && Math.abs(lz + 1) < 4.6) return { k: 'bAct', label: '🛎 체크인 하기', fn: () => { const s = HT.npc[0]; if (s) say(s, `${myName}님, 환영합니다! 엘리베이터로 원하시는 층에 올라가세요 🔑`, 4200); toast('🔑 객실 키를 받았어요. 엘리베이터를 타고 올라가 보세요', 3000); } };
  }
  if (HT.mode === 'hall') {
    const hx = lx - 100; if (hx < -19) return { k: 'bAct', label: `🛗 엘리베이터 · 지금 ${HT.floor}층`, fn: openHotelElev };
    const d = HT.doors.find(q => Math.abs(hx - q.x) < 1.2 && Math.abs(lz - q.z) < 1.2); if (d) return { k: 'bAct', label: `🚪 ${d.no}호 들어가기`, fn: () => { const f = HT.floor; ding(); fadeTo(async () => { HT.npc.forEach(q => dropPerson(q)); HT.npc = []; if (HT.g) HT.g.visible = false; resetMove(); hroomOn(f, d.i, false); toast(`🛏 ${d.no}호예요. 창밖을 내다보세요!`, 2800); }); } };
  }
  return null;
}
function hotelFrame(dt) {
  if (HT.chand && HT.mode === 'lobby') HT.chand.rotation.y += dt * .1;
  HT.npc.forEach(p => { let moving = false; if (p.walkR) { const [tx, tz] = p.walkR[p.wi], dx = HI.x + tx - p.g.position.x, dz = HI.z + tz - p.g.position.z, d = Math.hypot(dx, dz); if (d < .3) p.wi = 1 - p.wi; else { p.g.position.x += dx / d * 1.4 * dt; p.g.position.z += dz / d * 1.4 * dt; p.g.rotation.y = Math.atan2(dx, dz); moving = true; } } animPerson(p, dt, moving); placeLabel(p.el, p.g.position.x, 2.05, p.g.position.z, 24); });
  if (HR.on) (HR.npc || []).forEach(p => { animPerson(p, dt, false); const w = new THREE.Vector3(); p.g.getWorldPosition(w); placeLabel(p.el, w.x, w.y + 2.05 - (p.sitH ? .5 : 0), w.z, 18); });
  if (HOTEL.beacon) HOTEL.beacon.visible = Math.sin(T * 3) > 0;
}
/* ---------- 콩알 아쿠아리움: 초대형 메인 수조 · 해저 터널 · 해파리관 · 산호관 · 펭귄관 · 물개 공연 ---------- */
const AQUA = { x: 2600, z: 0, built: false, g: null, mood: false };
const AQ_AREAS = [[-19.5, 19.5, -19.6, 9.6], [-11.6, -8.4, -61, -19], [-15.5, 15.5, -85.6, -59.5], [-21.5, 21.5, -118, -84.4]];
let AQB = [], AQS = [], AQN = [], AQF = null;
// 광장 동쪽 끝 입구 건물
(function buildAquaGate() {
  const g0 = plazaGroup; if (!g0) return; const g = new THREE.Group(); g.position.set(PLAZA.r - 10, 0, -17.5); g0.add(g);
  const blue = new THREE.MeshStandardMaterial({ color: '#2f7fae', roughness: .3, emissive: '#1a4a7a', emissiveIntensity: .4 });
  mesh(new THREE.BoxGeometry(6, 5, 6), blue, 0, 2.5, 0, g); const dome = mesh(new THREE.SphereGeometry(3.4, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#7fe8ff', transparent: true, opacity: .55, emissive: '#2fb8e8', emissiveIntensity: .5 }), 0, 5, 0, g);
  mesh(new THREE.BoxGeometry(3, 3, .1), new THREE.MeshStandardMaterial({ color: '#0a2a4a', emissive: '#2fb8e8', emissiveIntensity: .3 }), 0, 1.5, 3.05, g);
  { const s = signMesh(['🐋 콩알 아쿠아리움', 'AQUARIUM'], 4.6, 1.2, '#0a2a4a', '#7fe8ff'); s.position.set(0, 4.2, 3.1); g.add(s); }
  // 지붕 위 고래 조형
  { const w = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(1, 14, 10), M('#4a7ab0'), 0, 0, 0, w); b.scale.set(1, .8, 2.4); const t = mesh(new THREE.ConeGeometry(.9, 1.4, 4), M('#4a7ab0'), 0, .3, -2.6, w); t.rotation.set(-Math.PI / 2, 0, 0); t.scale.set(1.6, 1, .3); mesh(new THREE.SphereGeometry(.12, 8, 6), M('#ffffff'), .6, .2, 1.6, w); w.position.set(0, 9, 0); w.rotation.y = .5; g.add(w); FUN.whale = w; }
  plazaSolids.push({ x: PLAZA.x + PLAZA.r - 10, z: PLAZA.z - 17.5, r: 3.4 });
  plazaMarks.push({ n: '🐋 아쿠아리움', x: PLAZA.r - 10, z: -25, kind: 'fun' });
})();
function aqWalkable(x, z) { const lx = x - AQUA.x, lz = z - AQUA.z; if (!AQ_AREAS.some(r => lx > r[0] && lx < r[1] && lz > r[2] && lz < r[3])) return false; for (const b of AQB) if (Math.abs(lx - b[0]) < b[2] + .3 && Math.abs(lz - b[1]) < b[3] + .3) return false; return true; }
function aqFish(c1, c2, s) { const f = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.3, 10, 6), S(c1, { emissive: c1, emissiveIntensity: .2 }), 0, 0, 0, f); b.scale.set(.45, .8, 1.2); const tl = mesh(new THREE.ConeGeometry(.22, .35, 4), S(c2), 0, 0, -.42, f); tl.rotation.x = -Math.PI / 2; tl.scale.x = .3; if (c2 !== c1) mesh(new THREE.BoxGeometry(.15, .5, .06), S(c2), 0, 0, .05, f); TS(f, .1, .06, .25, .04, '#1a1a1a'); TS(f, -.1, .06, .25, .04, '#1a1a1a'); f.scale.setScalar(s); f.userData.tail = tl; return f; }
function buildAqua() {
  if (AQUA.built) return; AQUA.built = true; const g = new THREE.Group(); g.position.set(AQUA.x, 0, AQUA.z); scene.add(g); AQUA.g = g;
  AQF = { t: 0, swim: [], jel: [], jtanks: [], pen: [], seals: [], vortex: null, weeds: [] };
  const B = (x, y, z, w, h, d, c, solid) => { const o = mesh(new THREE.BoxGeometry(w, h, d), typeof c === 'string' ? M(c) : c, x, y, z, g); if (solid) AQB.push([x, z, w / 2, d / 2]); return o; };
  const dark = M('#1f3350'), floor = M('#3a5274'); AQUA.walls = [];
  // 바닥 · 벽 (어두운 실내)
  B(0, -.05, -50, 60, .1, 140, floor);
  const WB = (x, z, w, d) => AQUA.walls.push({ m: B(x, 2.5, z, w, 5, d, dark), x: AQUA.x + x, z: AQUA.z + z, hw: w / 2 + .3, hd: d / 2 + .3 });
  [[0, 10, 40, .4], [-20, -5, .4, 30], [20, -5, .4, 30], [-16, -72, .4, 26], [16, -72, .4, 26], [-22, -101, .4, 34], [22, -101, .4, 34], [0, -118.2, 44, .4]].forEach(([x, z, w, d]) => WB(x, z, w, d));
  [[-17.8, -60], [13.8, -60], [-18.8, -85], [18.8, -85]].forEach(([x, z]) => WB(x, z, 4, .4));
  // ── 메인 수조 (z -20 ~ -60, 폭 40, 높이 16)
  const T = new THREE.Group(); g.add(T); AQUA.tank = T;
  { const sand = mesh(new THREE.PlaneGeometry(40, 40), M('#d8c8a0'), 0, .02, -40, T); sand.rotation.x = -Math.PI / 2; }
  { const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#5fc8f0'); gr.addColorStop(.4, '#1f7fb8'); gr.addColorStop(1, '#0a3a6a'); x.fillStyle = gr; x.fillRect(0, 0, 4, 256); const bm = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), fog: false });
    mesh(new THREE.PlaneGeometry(40, 16), bm, 0, 8, -60, T); [-20, 20].forEach(x => mesh(new THREE.PlaneGeometry(40, 16), bm, x, 8, -40, T).rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2); { const c2 = document.createElement('canvas'); c2.width = c2.height = 256; const q = c2.getContext('2d'); const gr = q.createRadialGradient(128, 128, 10, 128, 128, 180); gr.addColorStop(0, '#d8fbff'); gr.addColorStop(1, '#3fb0dc'); q.fillStyle = gr; q.fillRect(0, 0, 256, 256); q.strokeStyle = 'rgba(255,255,255,.55)'; q.lineWidth = 3; for (let k = 0; k < 60; k++) { q.beginPath(); const x0 = Math.random() * 256, y0 = Math.random() * 256; q.moveTo(x0, y0); q.bezierCurveTo(x0 + 20, y0 - 15, x0 + 30, y0 + 15, x0 + 50, y0); q.stroke(); } const tx = new THREE.CanvasTexture(c2); tx.wrapS = tx.wrapT = THREE.RepeatWrapping; tx.repeat.set(3, 3); AQUA.caust = tx; mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshBasicMaterial({ map: tx, side: THREE.DoubleSide, fog: false }), 0, 16, -40, T).rotation.x = Math.PI / 2; } }
  // 관람창 (거대한 아크릴)
  { const gm = new THREE.MeshStandardMaterial({ color: '#7fd0ff', transparent: true, opacity: .14, roughness: .05, depthWrite: false }); mesh(new THREE.BoxGeometry(8, 16, .2), gm, -16, 8, -20, g); mesh(new THREE.BoxGeometry(28, 16, .2), gm, 6, 8, -20, g); mesh(new THREE.BoxGeometry(4, 12.8, .2), gm, -10, 9.6, -20, g); }
  B(0, 16.2, -20, 40.4, .4, .6, '#0a1a2a'); B(-16, .3, -19.6, 8, .6, .6, '#0a1a2a', true); B(6, .3, -19.6, 28, .6, .6, '#0a1a2a', true);
  { const ar = mesh(new THREE.TorusGeometry(3.1, .22, 8, 24, Math.PI), neonMat('#4de8ff'), -10, 0, -19.8, g); }
  // 들어온 문 = 나가는 문 (입구 벽)
  B(0, 1.6, 9.7, 4.4, 3.2, .2, '#c8a84a'); B(0, 1.5, 9.6, 3.6, 3, .1, new THREE.MeshStandardMaterial({ color: '#bfefff', emissive: '#7fe8ff', emissiveIntensity: .7 }));
  { const s = signMesh(['🚪 나가는 곳', '콩알 거리로'], 3.4, .9, '#0a2a4a', '#ffe9a8'); s.position.set(0, 3.8, 9.5); s.rotation.y = Math.PI; g.add(s); }
  { const s = signMesh(['🌊 바다의 품 · 메인 수조', '고래상어 · 쥐가오리 · 정어리 떼'], 6, 1, '#0a2a4a', '#7fe8ff'); s.position.set(10, 1.6, -19.2); g.add(s); }
  // 바위 · 산호 · 다시마
  const CC = ['#ff6f91', '#ffa04d', '#ffe14d', '#b77bff', '#5fd6d0', '#ff8fc8'];
  for (let k = 0; k < 26; k++) { const x = (Math.random() - .5) * 36, z = -24 - Math.random() * 34; if (Math.abs(x + 10) < 4.5) continue; const r = mesh(new THREE.DodecahedronGeometry(1 + Math.random() * 2.4, 0), M(['#5a6478', '#6a7488', '#4a5468'][k % 3]), x, .6, z, T); r.scale.y = .7; for (let i = 0; i < 4; i++) { const c = TC2(T, x + (Math.random() - .5) * 2, 1.6 + Math.random(), z + (Math.random() - .5) * 2, .1, .2, 1 + Math.random(), CC[(k + i) % 6], 6); c.rotation.z = (Math.random() - .5) * .6; } }
  for (let k = 0; k < 30; k++) { const x = (Math.random() - .5) * 36, z = -24 - Math.random() * 34; if (Math.abs(x + 10) < 4.5) continue; const w = new THREE.Group(); for (let i = 0; i < 4; i++) { const h = 4 + Math.random() * 7, s = TB(w, (i - 1.5) * .25, h / 2, 0, .15, h, .04, ['#3f8a4e', '#5fa86a', '#6f9a3a'][i % 3]); } w.position.set(x, 0, z); T.add(w); AQF.weeds.push(w); }
  // 고래상어
  { const ws = new THREE.Group(); const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x = cv.getContext('2d'); x.fillStyle = '#4a5a7a'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#e8eef8'; for (let k = 0; k < 90; k++) { x.beginPath(); x.arc(Math.random() * 128, Math.random() * 40, 1.5 + Math.random() * 1.5, 0, 7); x.fill(); } x.fillStyle = '#c8d2e2'; x.fillRect(0, 44, 128, 20);
    const body = mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(cv), roughness: .7 }), 0, 0, 0, ws); body.scale.set(1.6, 1.3, 5.5);
    const tail = new THREE.Group(); const tf = mesh(new THREE.ConeGeometry(1.4, 2.4, 4), M('#4a5a7a'), 0, 0, -1.2, tail); tf.rotation.x = -Math.PI / 2; tf.scale.set(.15, 1, 1.6); tail.position.z = -5.2; ws.add(tail);
    const df = mesh(new THREE.ConeGeometry(.7, 1.6, 4), M('#4a5a7a'), 0, 1.6, -.6, ws); df.scale.z = .2; [-1, 1].forEach(sd => { const pf = mesh(new THREE.BoxGeometry(2.4, .1, 1), M('#4a5a7a'), sd * 2, -.5, 1.2, ws); pf.rotation.z = sd * -.3; });
    mesh(new THREE.BoxGeometry(1.4, .1, .3), M('#1a1a22'), 0, -.2, 5.4, ws); [-1, 1].forEach(sd => mesh(new THREE.SphereGeometry(.1, 6, 4), M('#1a1a22'), sd * .9, .3, 4.6, ws));
    T.add(ws); AQF.whale = { g: ws, tail, a: 0 }; }
  // 쥐가오리 2
  for (let k = 0; k < 2; k++) { const r = new THREE.Group(); const b = mesh(new THREE.ConeGeometry(2.6, .5, 4), M('#2a3448'), 0, 0, 0, r); b.rotation.set(Math.PI / 2, 0, Math.PI / 4); b.scale.set(1.7, 1, .22); const bl = mesh(new THREE.ConeGeometry(2.4, .4, 4), M('#e8eef8'), 0, -.08, 0, r); bl.rotation.set(Math.PI / 2, 0, Math.PI / 4); bl.scale.set(1.5, .9, .1); TC2(r, 0, 0, -3.2, .04, .12, 3, '#2a3448', 5).rotation.x = Math.PI / 2; T.add(r); AQF.swim.push({ g: r, kind: 'ray', a: k * Math.PI, rx: 12, rz: 12, cx: 2, cz: -40, y: 5 + k * 4, sp: .12 }); }
  // 정어리 소용돌이
  { const N = 420, geo = new THREE.ConeGeometry(.12, .5, 4); geo.rotateX(Math.PI / 2); const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#c8d8e8', metalness: .6, roughness: .3, emissive: '#3a5a7a', emissiveIntensity: .3 }), N); T.add(im); AQF.vortex = { im, n: N, d: [...Array(N)].map(() => ({ r: 2 + Math.random() * 3.2, y: 3 + Math.random() * 9, a: Math.random() * 6.28, sp: .6 + Math.random() * .4 })), o: new THREE.Object3D(), cx: 9, cz: -42 }; }
  // 물고기 떼 · 상어 · 거북
  const kinds = [['#ff7a2a', '#ffffff', 1.2], ['#2f6fe0', '#ffe14d', 1.5], ['#ffe14d', '#ffe14d', 1.3], ['#b77bff', '#ffe14d', 1.4], ['#ff6f91', '#ffffff', 1.1], ['#5fd6d0', '#2f4a8a', 1.2]];
  for (let s2 = 0; s2 < 10; s2++) { const kd = kinds[s2 % kinds.length], cx = (Math.random() - .5) * 26, cz = -28 - Math.random() * 26, n = 6 + Math.floor(Math.random() * 6); for (let i = 0; i < n; i++) { const f = aqFish(...kd); T.add(f); AQF.swim.push({ g: f, kind: 'fish', a: Math.random() * 6.28, rx: 4 + Math.random() * 6, rz: 3 + Math.random() * 4, cx, cz, y: 2 + Math.random() * 11, sp: (.25 + Math.random() * .2) * (s2 % 2 ? 1 : -1), ph: Math.random() * 6 }); } }
  for (let k = 0; k < 2; k++) { const sh = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.6, 12, 8), M('#8a94a8'), 0, 0, 0, sh); b.scale.set(.8, .7, 3); mesh(new THREE.ConeGeometry(.4, 1, 4), M('#8a94a8'), 0, .7, 0, sh).scale.z = .2; const t = mesh(new THREE.ConeGeometry(.5, 1, 4), M('#8a94a8'), 0, .2, -2.1, sh); t.rotation.x = -Math.PI / 2; t.scale.x = .2; T.add(sh); AQF.swim.push({ g: sh, kind: 'fish', a: k * 3, rx: 14, rz: 15, cx: 0, cz: -40, y: 7 + k * 3, sp: .18 * (k ? 1 : -1), ph: k }); }
  for (let k = 0; k < 3; k++) { const t = new THREE.Group(); const sh = mesh(new THREE.SphereGeometry(1, 12, 8), M('#6f8a4a'), 0, 0, 0, t); sh.scale.set(.85, .35, 1.1); TS(t, 0, .05, 1.2, .32, '#9ab07a'); [[-1, .4], [1, .4], [-.7, -.7], [.7, -.7]].forEach(([x, z]) => TB(t, x * .9, 0, z, .9, .07, .32, '#9ab07a')); T.add(t); AQF.swim.push({ g: t, kind: 'turtle', a: k * 2, rx: 10, rz: 8, cx: -2, cz: -38, y: 3 + k * 3, sp: .1 }); }
  // ── 해저 터널 (x -10, z -20 ~ -60)
  { const tun = mesh(new THREE.CylinderGeometry(3, 3, 40, 24, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#cfeeff', transparent: true, opacity: .12, side: THREE.DoubleSide, depthWrite: false }), -10, 0, -40, g); tun.rotation.set(Math.PI / 2, 0, Math.PI / 2);
    for (let z = -20; z >= -60; z -= 4) { const ring = mesh(new THREE.TorusGeometry(3, .08, 6, 24, Math.PI), M('#3a4a62'), -10, 0, z, g); }
    B(-10, .05, -40, 3.2, .1, 40, '#2a3448'); [-1, 1].forEach(sd => mesh(new THREE.BoxGeometry(.06, .06, 40), neonMat('#4de8ff'), -10 + sd * 1.55, .15, -40, g));
    const s = signMesh(['🐠 해저 터널', '머리 위로 물고기가 지나가요'], 3.2, .8, '#0a2a4a', '#7fe8ff'); s.position.set(-10, 3.6, -19.4); g.add(s); }
  // ── 해파리관 · 산호관 (z -60 ~ -85)
  { const s = signMesh(['🪼 해파리관 · 산호관'], 3.6, .6, '#1a0a2a', '#e8b8ff'); s.position.set(0, 4.2, -60.4); s.rotation.y = Math.PI; g.add(s); }
  [[-13.5, -65], [-13.5, -71], [-13.5, -77], [13.5, -65], [13.5, -71], [13.5, -77], [-5, -82], [5, -82]].forEach(([x, z], k) => {
    const tk = new THREE.Group(); TC2(tk, 0, .3, 0, 1.3, 1.4, .6, '#12141c', 20); const w = mesh(new THREE.CylinderGeometry(1.2, 1.2, 3.4, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#b77bff', transparent: true, opacity: .35, emissive: '#b77bff', emissiveIntensity: .6, side: THREE.DoubleSide, depthWrite: false }), 0, 2.3, 0, tk); TC2(tk, 0, 4.1, 0, 1.3, 1.3, .3, '#12141c', 20);
    const l = null;
    for (let i = 0; i < 4; i++) { const j = new THREE.Group(); mesh(new THREE.SphereGeometry(.32, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffd2f0', transparent: true, opacity: .75, emissive: '#ff8fc8', emissiveIntensity: .8 }), 0, 0, 0, j); for (let q = 0; q < 6; q++) TC2(j, Math.cos(q) * .16, -.35, Math.sin(q) * .16, .01, .01, .7, '#ffe0f4', 4); j.position.set((Math.random() - .5) * 1.2, 1.2 + Math.random() * 2, (Math.random() - .5) * 1.2); tk.add(j); AQF.jel.push({ g: j, ph: Math.random() * 6, y0: j.position.y }); }
    tk.position.set(x, 0, z); g.add(tk); AQB.push([x, z, 1.4, 1.4]); AQF.jtanks.push({ w, l, k }); });
  [[-6, -61.2], [6, -61.2]].forEach(([x, z]) => { const ct = new THREE.Group(); TB(ct, 0, 1.6, 0, 6, 2.6, .2, '#12141c'); mesh(new THREE.PlaneGeometry(5.6, 2.2), new THREE.MeshBasicMaterial({ color: '#1f6fa8' }), 0, 1.6, .11, ct); for (let i = 0; i < 18; i++) TC2(ct, -2.6 + Math.random() * 5.2, .7 + Math.random() * .6, .2, .05, .12, .4 + Math.random() * .5, CC[i % 6], 5); for (let i = 0; i < 6; i++) { const f = aqFish(i % 2 ? '#ff7a2a' : '#2f6fe0', '#ffffff', .8); f.position.set(-2 + i * .8, 1.6 + (i % 3) * .3, .25); f.rotation.y = Math.PI / 2; ct.add(f); AQF.swim.push({ g: f, kind: 'nemo', a: i, x0: -2 + i * .8, sp: 1 }); } ct.position.set(x, 0, z); ct.rotation.y = Math.PI; g.add(ct); });
  // ── 펭귄관 · 물개 공연장 (z -85 ~ -118)
  { const s = signMesh(['🐧 펭귄 마을 · 🦭 물개 공연장'], 4.4, .6, '#0a2a4a', '#ffffff'); s.position.set(0, 4.2, -85.2); s.rotation.y = Math.PI; g.add(s); }
  { const ice = new THREE.Group(); TB(ice, 0, .3, 0, 16, .6, 12, '#eef6ff'); const pool = mesh(new THREE.BoxGeometry(8, .1, 5), new THREE.MeshStandardMaterial({ color: '#5fb8e0', roughness: .2 }), 2.5, .62, 2, ice); for (let k = 0; k < 6; k++) { const r = mesh(new THREE.DodecahedronGeometry(.8 + Math.random(), 0), M('#dfeaf6'), -5 + Math.random() * 3, .9, -4 + k * 1.5, ice); }
    mesh(new THREE.BoxGeometry(16, 1.2, .08), new THREE.MeshStandardMaterial({ color: '#cfeeff', transparent: true, opacity: .25 }), 0, 1.2, 6, ice);
    ice.position.set(-11, 0, -102); g.add(ice); AQB.push([-11, -102, 8, 6.1]);
    const penguin = () => { const p = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.35, 12, 10), M('#1a1a22'), 0, .45, 0, p); b.scale.set(.9, 1.3, .85); const w = mesh(new THREE.SphereGeometry(.28, 12, 10), M('#ffffff'), 0, .42, .1, p); w.scale.set(.8, 1.2, .7); TS(p, 0, .88, 0, .22, '#1a1a22'); const bk = mesh(new THREE.ConeGeometry(.06, .18, 6), M('#ffa04d'), 0, .86, .22, p); bk.rotation.x = Math.PI / 2; [-.12, .12].forEach(x => { TB(p, x, .03, .08, .12, .04, .2, '#ffa04d'); TS(p, x * .7, .95, .17, .03, '#ffffff'); }); [-1, 1].forEach(sd => { const f = TB(p, sd * .32, .5, 0, .06, .4, .18, '#1a1a22'); f.rotation.z = sd * .3; }); return p; };
    for (let k = 0; k < 12; k++) { const p = penguin(); const swim = k < 3; p.position.set(-11 + (swim ? 2.5 : -4) + (Math.random() - .5) * (swim ? 6 : 5), swim ? .35 : .6, -102 + (swim ? 2 : -2) + (Math.random() - .5) * (swim ? 3 : 6)); g.add(p); AQF.pen.push({ g: p, swim, a: Math.random() * 6, x0: p.position.x, z0: p.position.z, ph: Math.random() * 6 }); } }
  { const pl = new THREE.Group(); TB(pl, 0, .3, 0, 14, .6, 9, '#2a3448'); mesh(new THREE.BoxGeometry(12, .1, 6), new THREE.MeshStandardMaterial({ color: '#2f8ac8', roughness: .2 }), 0, .62, 0, pl); TB(pl, 0, .9, -3.6, 8, .6, 1.6, '#dfe3ea'); TC2(pl, 0, 3, 0, .05, .05, 1.4, '#ffe14d', 6).rotation.z = Math.PI / 2; const hoop = mesh(new THREE.TorusGeometry(.8, .08, 6, 20), M('#ff5f5f'), 0, 3.2, 0, pl); hoop.rotation.y = Math.PI / 2; AQF.hoop = hoop;
    for (let k = 0; k < 2; k++) { const se = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.45, 12, 8), M('#6a6a78'), 0, 0, 0, se); b.scale.set(.8, .8, 2.2); TS(se, 0, .25, .95, .32, '#6a6a78'); [-.1, .1].forEach(x => TS(se, x, .35, 1.2, .05, '#1a1a1a')); const tl = mesh(new THREE.ConeGeometry(.3, .5, 4), M('#6a6a78'), 0, 0, -1.1, se); tl.rotation.x = -Math.PI / 2; tl.scale.x = .2; pl.add(se); AQF.seals.push({ g: se, k }); }
    pl.position.set(9, 0, -100); g.add(pl); AQB.push([9, -100, 7, 4.6]);
    for (let r = 0; r < 3; r++) { B(9, .25 + r * .3, -92.6 + r * 1.2, 12, .5 + r * .6, 1, '#3a4a62', true); for (let k = 0; k < 8; k++) AQS.push({ x: AQUA.x + 9 - 5.25 + k * 1.5, z: AQUA.z - 92.6 + r * 1.2, ry: Math.PI, h: .55 + r * .6 }); }
    const s = signMesh(['🦭 물개 공연', '10분마다 시작해요'], 3, .8, '#0a2a4a', '#ffe14d'); s.position.set(9, 3.2, -104.4); g.add(s); }
  // 기념품 가게 · 출구
  { B(14, .6, -114, 5, 1.2, 1.4, '#3a4a62', true); const s = signMesh(['🎁 기념품 · 출구'], 3, .6, '#0a2a4a', '#ffe9a8'); s.position.set(14, 2.6, -117.8); g.add(s); for (let k = 0; k < 5; k++) TS(g, 12.2 + k * .9, 1.4, -114, .25, ['#4a7ab0', '#ff8fc8', '#ffe14d', '#7fe8ff', '#1a1a22'][k]); AQUA.exit = { x: 0, z: -115 }; B(0, 1.5, -118, 4, 3, .1, new THREE.MeshStandardMaterial({ color: '#ffe9a8', emissive: '#ffe9a8', emissiveIntensity: .6 })); }
  // 조명
}
function aquaNPCs() {
  AQN.forEach(o => dropPerson(o.p)); AQN = [];
  const add = (n, look, x, z, ry, route) => { const p = makePerson({ name: n, look, cls: 'fam' }); p.g.position.set(AQUA.x + x, 0, AQUA.z + z); p.g.rotation.y = ry; AQN.push({ p, route, i: 1 }); return p; };
  add('아쿠아리스트', '1140', 9, -104.6, 0); add('안내 직원', '2310', 4, 7, Math.PI); add('기념품 직원', '3220', 14, -115.2, 0);
  [[[-6, -14], [8, -14]], [[12, -10], [-14, -10]], [[-10, -24], [-10, -56]], [[0, -66], [0, -80], [-8, -74]], [[-4, -90], [4, -112]], [[16, -88], [16, -110]], [[-2, -5], [6, -17]]].forEach((r, k) => add(`${taeName()} ${['엄마', '아빠', '엄마', '할머니', '아빠', '엄마', '삼촌'][k]}`, ['2220', '1300', '3020', '3410', '0130', '2110', '0430'][k], r[0][0], r[0][1], 0, r));
}
function aquaMood(on) {
  if (AQUA.mood === on) return; AQUA.mood = on;
  if (on) { scene.background.set('#06142a'); scene.fog.color.set('#0a2a4a'); hemi.color.set('#9fd8ff'); hemi.groundColor.set('#1a2a4a'); hemi.intensity = .8; sun.intensity = .35; }
  else setNight(nightOn);
}
function goAqua() { ping('aqua'); fadeTo(async () => { leaveRoomNow(); if (me.ride) endRide(); resetMove(); buildAqua(); AQUA.g.visible = true; zone = 'aqua'; aquaMood(true); aquaNPCs(); me.g.position.set(AQUA.x, 0, AQUA.z + 7); me.g.rotation.y = Math.PI; camYaw = 0; camTilt = .75; camSnap = true; refreshCard(); pushMe(true); toastOnce('aqua', '🐋 콩알 아쿠아리움이에요! 메인 수조 → 해저 터널 → 해파리관 → 펭귄·물개 순서로 구경해요', 4600); }); }
function aquaCleanup() { AQN.forEach(o => dropPerson(o.p)); AQN = []; if (AQUA.g) AQUA.g.visible = false; aquaMood(false); }
function leaveAqua() { fadeTo(async () => { aquaCleanup(); zone = 'plaza'; resetMove(); me.g.position.set(PLAZA.x + PLAZA.r - 10, 0, PLAZA.z - 11.5); me.g.rotation.y = 0; camYaw = 0; camSnap = true; refreshCard(); pushMe(true); }); }
function aquaShow() { const m = new Date().getMinutes(), s = new Date().getSeconds(); return m % 10 < 2 ? { on: true, t: (m % 10) * 60 + s } : { on: false, next: 10 - (m % 10) }; }
function aquaNear(p) {
  const lx = p.x - AQUA.x, lz = p.z - AQUA.z;
  if (lz > 7.8 && Math.abs(lx) < 4) return { k: 'bAct', label: '🚪 콩알 거리로 나가기', fn: leaveAqua };
  if (lz < -113 && Math.abs(lx) < 4) return { k: 'bAct', label: '🚪 출구 · 콩알 거리로', fn: leaveAqua };
  if (lz > -19.4 && lz < -16 && Math.abs(lx) < 19) return { k: 'bAct', label: '🐋 수조 가까이 보기', fn: () => { camTilt = .3; zoom = 1.2; camYaw = 0; toast('고래상어가 지나가요! 화면을 끌어 위를 올려다보세요', 2600); } };
  if (Math.hypot(lx - 14, lz + 112.5) < 2.4) return { k: 'bAct', label: '🎁 기념품 구경하기', fn: () => { const o = AQN[2]; if (o) say(o.p, '고래상어 인형이 제일 인기예요 🐋', 3500); doEmote(me, 'heart'); } };
  if (Math.hypot(lx - 9, lz + 95.5) < 3) { const sh = aquaShow(); return { k: 'bAct', label: sh.on ? '🦭 물개 공연 보는 중!' : `🦭 물개 공연 · ${sh.next}분 뒤 시작`, fn: () => { const o = AQN[0]; if (o) say(o.p, sh.on ? '물개 친구들 박수 한 번 주세요! 👏' : `${sh.next}분 뒤에 공연해요. 앞자리에 앉아 기다려요`, 3500); } }; }
  return null;
}
function aquaFrame(dt) {
  if (!AQF) return; const F = AQF; F.t += dt; const t = F.t;
  { const c = camera.position, p = me.g.position; (AQUA.walls || []).forEach(w => { let hit = false; for (let k = 1; k < 10 && !hit; k++) { const u = k / 10 * .92, x = c.x + (p.x - c.x) * u, z = c.z + (p.z - c.z) * u; hit = Math.abs(x - w.x) < w.hw && Math.abs(z - w.z) < w.hd; } w.m.visible = !hit; }); }
  if (F.whale) { const W = F.whale; W.a += dt * .07; const x = Math.cos(W.a) * 11 + 2, z = -40 + Math.sin(W.a) * 13, y = 8 + Math.sin(t * .3) * 2; W.g.position.set(x, y, z); W.g.rotation.y = Math.atan2(-Math.sin(W.a), Math.cos(W.a)); W.tail.rotation.y = Math.sin(t * 2) * .35; }
  F.swim.forEach(f => { if (f.kind === 'nemo') { f.g.position.x = f.x0 + Math.sin(t * f.sp + f.a) * .8; f.g.rotation.y = Math.cos(t * f.sp + f.a) > 0 ? Math.PI / 2 : -Math.PI / 2; return; } f.a += f.sp * dt * (f.kind === 'fish' ? 1 : 1); const x = f.cx + Math.cos(f.a) * f.rx, z = f.cz + Math.sin(f.a) * f.rz, y = f.y + Math.sin(t * .8 + (f.ph || 0)) * .6; f.g.position.set(x, y, z); f.g.rotation.y = Math.atan2(-Math.sin(f.a) * f.rx * Math.sign(f.sp), Math.cos(f.a) * f.rz * Math.sign(f.sp)); if (f.kind === 'ray') f.g.rotation.z = Math.sin(t * 1.5) * .25; if (f.g.userData.tail) f.g.userData.tail.rotation.y = Math.sin(t * 10 + (f.ph || 0)) * .5; });
  if (F.vortex) { const V = F.vortex; V.d.forEach((d, i) => { d.a += d.sp * dt; V.o.position.set(V.cx + Math.cos(d.a) * d.r, d.y + Math.sin(t + i) * .2, V.cz + Math.sin(d.a) * d.r); V.o.rotation.set(0, -d.a, 0); V.o.updateMatrix(); V.im.setMatrixAt(i, V.o.matrix); }); V.im.instanceMatrix.needsUpdate = true; }
  F.weeds.forEach((w, i) => { w.rotation.z = Math.sin(t * .8 + i) * .12; }); if (AQUA.caust) { AQUA.caust.offset.x = t * .02; AQUA.caust.offset.y = Math.sin(t * .3) * .05; }
  F.jel.forEach(j => { j.g.position.y = j.y0 + Math.sin(t * .7 + j.ph) * .5; j.g.scale.y = 1 + Math.sin(t * 2.4 + j.ph) * .15; });
  F.jtanks.forEach(q => { const h = ((t * 20 + q.k * 45) % 360) / 360, c = new THREE.Color().setHSL(h, .7, .6); q.w.material.color.copy(c); q.w.material.emissive.copy(c); });
  F.pen.forEach(p => { if (p.swim) { p.a += dt * .6; p.g.position.set(p.x0 + Math.cos(p.a) * 2, .5, p.z0 + Math.sin(p.a) * 1); p.g.rotation.set(Math.PI / 2 * .9, -p.a, 0); } else { p.g.rotation.z = Math.sin(t * 5 + p.ph) * .12; p.g.position.x = p.x0 + Math.sin(t * .4 + p.ph) * .6; p.g.rotation.y = Math.cos(t * .4 + p.ph) > 0 ? Math.PI / 2 : -Math.PI / 2; } });
  const sh = aquaShow();
  F.seals.forEach(s => { if (sh.on) { const ph = (t * .5 + s.k * .5) % 1, x = -4 + ph * 8, y = .7 + Math.sin(ph * Math.PI) * 3.2; s.g.position.set(x, y, s.k ? -1 : 1); s.g.rotation.set(-Math.cos(ph * Math.PI) * .9, Math.PI / 2, 0); } else { s.g.position.set(-3 + s.k * 4, .9, -3.3); s.g.rotation.set(0, s.k ? -1 : 1, 0); s.g.position.y = .9 + Math.abs(Math.sin(t * 2 + s.k)) * .05; } });
  if (AQF.hoop) AQF.hoop.rotation.x = sh.on ? t : 0;
  if (sh.on && !F.showSaid) { F.showSaid = true; const o = AQN[0]; if (o) say(o.p, '🦭 물개 공연을 시작합니다! 다 같이 박수~', 4500); } if (!sh.on) F.showSaid = false;
  AQN.forEach(o => { const p = o.p; let moving = false; if (o.route) { const r = o.route, [tx, tz] = r[o.i % r.length], dx = AQUA.x + tx - p.g.position.x, dz = AQUA.z + tz - p.g.position.z, d = Math.hypot(dx, dz); if (d < .4) o.i = (o.i + 1) % r.length; else { p.g.position.x += dx / d * 1.3 * dt; p.g.position.z += dz / d * 1.3 * dt; p.g.rotation.y = Math.atan2(dx, dz); moving = true; } } animPerson(p, dt, moving); placeLabel(p.el, p.g.position.x, 2.05, p.g.position.z, 26); });
}

function leaveShop() {
  fadeTo(async () => { shopExitHooks(); restoreShopWalls(); resetMove(); if (SU.npc) { dropPerson(SU.npc); SU.npc = null; } zone = 'plaza'; const d = curShopDoor; curShop = null; if (d) me.g.position.set(d.x, 0, d.z); camYaw = 0; refreshCard(); });
}
function restoreShopWalls() { SU.walls.forEach(w => w.scale.y = 1); }
function cutShopWalls() {
  const cx = camera.position.x - SHOP.x, cz = camera.position.z - SHOP.z;
  SU.walls.forEach(w => { const u = w.userData, facing = u.nx * (cx - u.x) + u.nz * (cz - u.z) > 0; const t = facing ? .1 : 1; w.scale.y += (t - w.scale.y) * .25; });
}
function storeUrl(sd, p) { if (!p.url) return null; return p.url + (p.url.includes('?') ? '&' : '?') + `utm_source=babyvillage&utm_medium=shop&utm_campaign=${encodeURIComponent(sd.id)}&utm_content=${encodeURIComponent(p.key)}`; }
async function track(kind, product) { if (!sb || !curShop && !product) return; try { await sb.rpc('bv_track', { p_shop: (curShop || {}).id || String(product).split(':')[0], p_product: String(product || ''), p_kind: kind }); } catch {} }
let viewingProd = null;
/* ---------- 입점 문의: 연락처 안내 + 앱 안에서 바로 문의 남기기 ---------- */
const BIZ_MAIL = 'designlabs@kakao.com';
function openInquiry(shopName) { ping('inquiry');
  const ov = popup('inq', `<header><b>🏪 콩알 거리 입점 · 제휴 문의</b><button type="button" data-x>닫기</button></header>
  <p class="sub">예비 엄마 아빠와 가족이 매일 오가는 거리에 브랜드 가게를 열어 보세요. 자리 등급(프리미엄 · 일반 · 작은 가게)과 입점비는 문의 주시면 안내해 드려요.</p>
  <div class="inqm"><span>📧 ${BIZ_MAIL}</span><button type="button" id="inqCopy">복사</button></div>
  <form id="inqForm" class="inqf"><input id="iqCo" maxlength="60" placeholder="회사·브랜드 이름 *" required><input id="iqPe" maxlength="30" placeholder="담당자 이름"><input id="iqCt" maxlength="80" placeholder="연락처 (이메일 또는 전화) *" required>
  <select id="iqSp"><option value="">관심 있는 자리 (선택)</option><option>프리미엄 자리 (거리 모퉁이 높은 건물)</option><option>일반 가게</option><option>작은 가게</option><option>시즌 스폰서십 · 이벤트</option><option>아직 모르겠어요</option></select>
  <textarea id="iqMs" maxlength="1000" rows="4" placeholder="문의 내용 (브랜드 소개, 원하는 기간 등)"></textarea><button type="submit" class="go2">문의 보내기</button></form>`);
  ov.querySelector('#inqCopy').onclick = e => copyText(BIZ_MAIL, '메일 주소를 복사했어요', e.target);
  ov.querySelector('#inqForm').onsubmit = async e => {
    e.preventDefault(); const v = id => ov.querySelector(id).value.trim();
    const row = { company: v('#iqCo').slice(0, 60), person: v('#iqPe').slice(0, 30), contact: v('#iqCt').slice(0, 80), spot: v('#iqSp').slice(0, 30), message: v('#iqMs').slice(0, 1000), shop: String(shopName || '').slice(0, 40) };
    if (!row.company || row.contact.length < 3) { toast('회사 이름과 연락처를 적어 주세요'); return; }
    const btn = ov.querySelector('.go2'); btn.disabled = true; btn.textContent = '보내는 중…';
    try { await ensureAuth(); const { error } = await sb.from('bv_inquiries').insert(row); if (error) throw error;
      ov.querySelector('.bp2').innerHTML = `<header><b>🎉 문의가 접수됐어요</b><button type="button" data-x>닫기</button></header><p class="sub">빠르게 연락드릴게요. 급한 내용은 ${BIZ_MAIL} 로 메일 주세요.</p>`; ov.querySelector('[data-x]').onclick = () => ov.remove(); }
    catch (er) { btn.disabled = false; btn.textContent = '문의 보내기'; toast(errText(er, `보내지 못했어요. ${BIZ_MAIL} 로 메일 주세요`), 3600); }
  };
}
function openProduct(sd, p) {
  if (p && /입점 안내/.test(p.name || '')) { openInquiry(sd.brand); return; }
  viewingProd = { sd, p };
  const c = productCanvas(p, 512, 600); $('prodImg').src = c.toDataURL('image/png');
  $('prodBrand').textContent = sd.brand + (sd.sample ? ' · 예시 상품' : '');
  $('prodName').textContent = p.name; $('prodPrice').textContent = p.price || (sd.real ? '' : '구경용 예시예요 · 실제로 팔지 않아요'); $('prodDesc').textContent = p.desc || '';
  const url = storeUrl(sd, p), a = $('prodStore');
  if (url) { a.href = url; a.removeAttribute('aria-disabled'); a.textContent = '스토어에서 보기'; } else { a.removeAttribute('href'); a.setAttribute('aria-disabled', 'true'); a.textContent = sd.sample ? '스토어 링크 자리 (예시)' : '준비 중이에요'; }
  $('prodDecor').hidden = !p.decor;
  $('prodCoupon').hidden = !sd.coupon; if (sd.coupon) $('prodCoupon').textContent = `쿠폰 ${sd.coupon.code} · ${sd.coupon.text}`;
  $('prodView').hidden = false; track('view', sd.id + ':' + p.key);
}
$('prodClose').onclick = $('prodX').onclick = () => { $('prodView').hidden = true; viewingProd = null; };
$('prodView').addEventListener('click', e => { if (e.target === $('prodView')) { $('prodView').hidden = true; viewingProd = null; } });
$('prodStore').addEventListener('click', e => { if (!$('prodStore').href) { e.preventDefault(); toast('입점하면 이 버튼이 브랜드 스토어 상품으로 연결돼요'); return; } track('store', viewingProd.sd.id + ':' + viewingProd.p.key); });
$('prodCoupon').onclick = async () => { const cp = viewingProd && viewingProd.sd.coupon; if (!cp) return; try { await navigator.clipboard.writeText(cp.code); toast(`쿠폰 코드 ${cp.code}를 복사했어요`); } catch { toast(`쿠폰 코드: ${cp.code}`); } track('coupon', viewingProd.sd.id + ':' + viewingProd.p.key); };
$('prodGift').onclick = async () => {
  if (!viewingProd) return; const { sd, p } = viewingProd, url = storeUrl(sd, p);
  const r = mainRec();
  if (r && myHouses.has(r.data.id)) {
    const body = `[선물 추천] ${sd.brand} ${p.name}${p.price ? ' (' + p.price + ')' : ''}${url ? '\n' + url : ''}`.slice(0, 300);
    const { error } = await sb.from('bv_letters').insert({ house_id: r.data.id, name: (myHouses.get(r.data.id) || {}).name || myName, body, mom_only: false });
    if (error) { toast(errText(error, '추천을 남기지 못했어요')); return; }
    toast(`${r.data.nick}네 우편함에 선물 추천을 남겼어요`); broadcast('mail', { h: r.data.id });
  } else if (navigator.share && url) { navigator.share({ title: p.name, text: `${sd.brand} ${p.name}`, url }).catch(() => {}); }
  else { toast('가족으로 초대받으면 우편함에 선물 추천을 남길 수 있어요'); return; }
  track('share', sd.id + ':' + p.key);
};
$('prodDecor').onclick = async () => {
  if (!viewingProd) return; const { sd, p } = viewingProd, r = mainRec();
  if (!r || !myHouses.has(r.data.id)) { toast('우리 아기 집이 있어야 걸 수 있어요'); return; }
  const n = itemObjs.filter(o => o.row.kind === 'brand').length;
  const row = { house_id: r.data.id, kind: 'brand', x: -RW + .5, z: -3.2 + (n % 7) * 1, in_room: true, rot: Math.PI / 2, name: (sd.id + ':' + p.key).slice(0, 12) };
  const { error } = await sb.from('bv_gifts').insert(row);
  if (error) { toast(errText(error, '걸지 못했어요')); return; }
  toast(`${r.data.nick} 방 벽에 ${p.name}${josa(p.name, '을', '를')} 걸었어요`); broadcast('gift', { h: r.data.id }); track('decor', sd.id + ':' + p.key);
};

/* ---------- 액자 사진: 가족만 보고, 가족이 넣어요 (비공개 저장소) ---------- */
const photoCache = new Map();   // path -> { url, tex }
function coverTex(img, w, h) {
  const c = document.createElement('canvas'), cw = Math.round(w * 400), chh = Math.round(h * 400); c.width = cw; c.height = chh; const g = c.getContext('2d');
  const s2 = Math.max(cw / img.width, chh / img.height), dw = img.width * s2, dh = img.height * s2; g.drawImage(img, (cw - dw) / 2, (chh - dh) / 2, dw, dh);
  return new THREE.CanvasTexture(c);
}
async function signedUrl(path) { const c = photoCache.get(path); if (c && c.url && c.exp > Date.now()) return c.url; const { data } = await sb.storage.from('bv-photos').createSignedUrl(path, 3600); if (!data) return null; photoCache.set(path, { url: data.signedUrl, exp: Date.now() + 3500e3 }); return data.signedUrl; }
async function loadPhotos(rec) {
  if (!sb || !myUid) return; const n = RU.frames.length;
  const [a, f] = await Promise.all([sb.from('bv_album').select('path,caption,week').eq('house_id', rec.data.id).order('created_at', { ascending: false }).limit(n), sb.from('bv_photos').select('slot,path,caption,owner').eq('house_id', rec.data.id).order('slot')]);
  if (inRoom !== rec) return; const rows = [...(a.data || []).map(r => ({ ...r, album: true })), ...(f.data || [])].slice(0, n);
  RU.frames.forEach((fr, k) => { const row = rows[k]; fr.photo = row || null; if (!row) { fr.pic.material.map = fr.defTex; fr.pic.material.needsUpdate = true; return; }
    signedUrl(row.path).then(url => { if (!url || inRoom !== rec || fr.photo !== row) return; const img = new Image(); img.crossOrigin = 'anonymous'; img.onload = () => { if (inRoom !== rec || fr.photo !== row) return; fr.pic.material.map = coverTex(img, fr.w, fr.h); fr.pic.material.needsUpdate = true; }; img.src = url; }); });
}
let viewing = null;
async function openPhoto(slot) {
  const rec = inRoom; if (!rec) return; const f = RU.frames.find(x => x.slot === slot); if (!f) return;
  const member = myHouses.has(rec.data.id) && !myHouses.get(rec.data.id).is_friend; viewing = { rec, f };
  $('pvImg').hidden = true; $('pvEmpty').hidden = true; $('pvCap').textContent = '';
  if (f.photo) { const url = await signedUrl(f.photo.path); if (url) { $('pvImg').src = url; $('pvImg').hidden = false; } $('pvCap').textContent = (f.photo.week ? f.photo.week + '주 · ' : '') + (f.photo.caption || ''); }
  else { $('pvEmpty').textContent = member ? '사진을 올리면 액자에 자동으로 걸려요.' : '비어 있는 액자예요.'; $('pvEmpty').hidden = false; }
  $('pvPick').hidden = !member || !!f.photo; $('pvPick').textContent = '📷 사진 올리기'; $('pvRemove').hidden = true; $('pvCapIn').hidden = true;
  $('photoView').hidden = false;
}
function closePhoto() { $('photoView').hidden = true; viewing = null; }
$('pvClose').onclick = closePhoto;
$('photoView').addEventListener('click', e => { if (e.target === $('photoView')) closePhoto(); });
$('pvPick').onclick = () => { closePhoto(); openUpload(); };
async function shrink(file) {
  const url = URL.createObjectURL(file); try {
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
    const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85));
  } finally { URL.revokeObjectURL(url); }
}
$('pvFile').onchange = async e => {
  const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file || !viewing) return;
  const { rec, f } = viewing, btn = $('pvPick'); btn.disabled = true; btn.textContent = '올리는 중…';
  try {
    const blob = await shrink(file); if (!blob) throw new Error('이 사진은 열 수 없어요');
    const path = `${rec.data.id}/${f.slot}-${Date.now()}.jpg`;
    const up = await sb.storage.from('bv-photos').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) throw up.error;
    const caption = clean($('pvCapIn').value.trim()).slice(0, 40), old = f.photo && f.photo.path;
    const { error } = f.photo ? await sb.from('bv_photos').update({ path, caption }).eq('house_id', rec.data.id).eq('slot', f.slot) : await sb.from('bv_photos').insert({ house_id: rec.data.id, slot: f.slot, path, caption }); if (error) { await sb.storage.from('bv-photos').remove([path]); throw error; }
    if (old) sb.storage.from('bv-photos').remove([old]);
    toast('액자에 사진을 넣었어요'); broadcast('photo', { h: rec.data.id }); closePhoto(); dressRoom(rec);
  } catch (err) { toast(errText(err, '사진을 올리지 못했어요')); }
  finally { btn.disabled = false; btn.textContent = '사진 넣기'; }
};
$('pvCapIn').addEventListener('change', async () => { if (!viewing || !viewing.f.photo) return; const caption = clean($('pvCapIn').value.trim()).slice(0, 40); const { error } = await sb.from('bv_photos').update({ caption }).eq('house_id', viewing.rec.data.id).eq('slot', viewing.f.slot); if (!error) { viewing.f.photo.caption = caption; $('pvCap').textContent = caption; toast('설명을 바꿨어요'); } });
$('pvRemove').onclick = async () => {
  if (!viewing || !viewing.f.photo) return; const b = $('pvRemove'); if (b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '정말 내릴까요?'; return; } b.dataset.sure = ''; b.textContent = '사진 내리기';
  const { rec, f } = viewing, old = f.photo.path;
  const { error } = await sb.from('bv_photos').delete().eq('house_id', rec.data.id).eq('slot', f.slot); if (error) { toast('내리지 못했어요'); return; }
  sb.storage.from('bv-photos').remove([old]); toast('사진을 내렸어요'); broadcast('photo', { h: rec.data.id }); closePhoto(); dressRoom(rec);
};

/* ---------- 추억 극장: 아기방 벽 대형 스크린. 액자·앨범 사진과 가족 편지가 흐르고, 크게 보면 오르골 자장가가 나와요 ---------- */
const MEM = { c: document.createElement('canvas'), slides: [], t: 0, acc: 0, playing: true, rec: null, sparks: [] };
MEM.c.width = 960; MEM.c.height = 540; MEM.c.id = 'memC'; MEM.v = document.createElement('canvas'); MEM.v.id = 'memV';
MEM.tex = new THREE.CanvasTexture(MEM.c);
for (let i = 0; i < 60; i++) MEM.sparks.push({ x: Math.random(), y: Math.random(), r: .6 + Math.random() * 1.8, s: .2 + Math.random() * .6, ph: Math.random() * 6 });
// 뒷벽 한가운데 대형 스크린 (들어가자마자 정면에 보여요)
{
  const bw = RU.back, SW = 10.4, SH = SW * 9 / 16;
  mesh(new THREE.BoxGeometry(SW + .4, SH + .4, .14), M('#3a3440'), 0, .75 + SH / 2, .17, bw);
  const scr = mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: MEM.tex, toneMapped: false }), 0, .75 + SH / 2, .25, bw);
  mesh(new THREE.BoxGeometry(SW * .5, .14, .5), M('#b08a6c'), 0, .6, .4, bw);
  const lbl = signMesh(['추억 극장'], 1.6, .42, '#fbf3e6', '#c9614a'); lbl.position.set(0, .75 + SH + .45, .2); bw.add(lbl);
  const glow = new THREE.PointLight('#c8d4ff', .35, 9, 2); glow.position.set(0, 2.8, 1.5); bw.add(glow);
  MEM.screen = scr; MEM.spot = { x: ROOM.x, z: ROOM.z - RD + 3 };
}
let SLIDE = 3.5; const FADE = .8;   // 사진 한 장 3.5초 (노래 모드는 2.5~4.5초)
function wrapText(g, text, x, y, maxW, lh) {
  const words = String(text).split(''), lines = []; let line = '';
  for (const ch of words) { if (ch === '\n') { lines.push(line); line = ''; continue; } const t = line + ch; if (g.measureText(t).width > maxW && line) { lines.push(line); line = ch; } else line = t; }
  if (line) lines.push(line); lines.slice(0, 6).forEach((l, i) => g.fillText(l, x, y + i * lh)); return lines.length;
}
function fitFont(g, text, px, fam, maxW) { let f = px; g.font = `${f}px ${fam}`; while (f > 18 && g.measureText(text).width > maxW) { f -= 2; g.font = `${f}px ${fam}`; } return f; }
function drawSlide(g, s, p, a, W = 960, H = 540, big = false) {
  g.save(); g.globalAlpha = a;
  if (s.type === 'photo' && s.img) {
    const k = 1.04 + p * .08, iw = s.img.width, ih = s.img.height, sc = Math.max(W / iw, H / ih) * k;
    g.filter = 'blur(18px) brightness(.55)'; g.drawImage(s.img, (W - iw * sc) / 2, (H - ih * sc) / 2, iw * sc, ih * sc); g.filter = 'none';
    if (big) { const pad = 8, capH = s.caption ? 46 : pad, fit = Math.min((W - 24 - pad * 2) / iw, (H - 70 - pad - capH) / ih) * (1 + p * .025), dw = iw * fit, dh = ih * fit, cy = H / 2 + 8 - (capH - pad) / 2;
      g.save(); g.translate(W / 2, cy); g.fillStyle = '#fbf6ee'; g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 26; g.fillRect(-dw / 2 - pad, -dh / 2 - pad, dw + pad * 2, dh + pad + capH); g.shadowBlur = 0;
      g.drawImage(s.img, -dw / 2, -dh / 2, dw, dh); if (s.caption) { g.fillStyle = '#5a4a58'; g.textAlign = 'center'; g.font = '26px "Gowun Dodum", "Jua", sans-serif'; g.fillText(s.caption, 0, dh / 2 + 32); } g.restore(); }
    else { const fit = Math.min((W * .62) / iw, (H * .7) / ih) * (1 + p * .05), dw = iw * fit, dh = ih * fit, dx = W / 2 - dw / 2 + (s.dir || 1) * (p - .5) * 18, dy = H * .44 - dh / 2;
    g.save(); g.translate(dx + dw / 2, dy + dh / 2); g.rotate((s.tilt || 0) * .03); g.fillStyle = '#fbf6ee'; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 24; g.fillRect(-dw / 2 - 12, -dh / 2 - 12, dw + 24, dh + 58); g.shadowBlur = 0;
    g.drawImage(s.img, -dw / 2, -dh / 2, dw, dh);
    g.fillStyle = '#5a4a58'; g.textAlign = 'center'; g.font = '26px "Gowun Dodum", "Jua", sans-serif'; g.fillText(s.caption || '', 0, dh / 2 + 34); g.restore(); }
    { const lb = s.month != null ? (s.month ? `${s.month}개월` : '신생아') : s.week ? `${s.week}주` : ''; if (lb) { g.fillStyle = 'rgba(255,248,238,.9)'; g.font = '24px "Jua", sans-serif'; g.textAlign = 'left'; g.fillText(lb, 40, 52); } }
  } else {
    const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, '#2b2540'); grd.addColorStop(1, '#6a4a62'); g.fillStyle = grd; g.fillRect(0, 0, W, H);
    g.textAlign = 'center'; g.fillStyle = '#fbf3e6';
    if (s.type === 'title') { fitFont(g, s.sub, 30, '"Gowun Dodum", sans-serif', W * .9); g.globalAlpha = a * .8; g.fillText(s.sub, W / 2, H * .38); g.globalAlpha = a; fitFont(g, s.text, 68, '"Jua", sans-serif', W * .9); g.fillText(s.text, W / 2, H * .54 + (1 - p) * 6); }
    if (s.type === 'wish') { g.font = '24px "Jua", sans-serif'; g.fillStyle = '#9fd8ff'; g.fillText('✨ 별 분수에 빈 소원' + (s.week ? ` · ${s.week}주` : ''), W / 2, H * .22); g.fillStyle = '#fff6d8'; g.font = '40px "Gowun Dodum", sans-serif'; const n = wrapText(g, s.text, W / 2, H * .4, W * .72, 56); g.font = '28px "Jua", sans-serif'; g.fillStyle = '#f3c7cf'; g.fillText(s.from + '의 소원', W / 2, H * .4 + Math.min(6, n) * 56 + 30); }
    if (s.type === 'first') { g.font = '24px "Jua", sans-serif'; g.fillStyle = '#f0c75a'; g.fillText(`⭐ 처음 기록 · ${String(s.day).replace(/-/g, '.')}`, W / 2, H * .24); g.font = '90px "Jua", sans-serif'; g.fillText(s.e, W / 2, H * .44); g.fillStyle = '#fbf3e6'; fitFont(g, s.n, 56, '"Jua", sans-serif', W * .86); g.fillText(s.n, W / 2, H * .58); if (s.text) { g.font = '28px "Gowun Dodum", sans-serif'; wrapText(g, s.text, W / 2, H * .68, W * .72, 40); } g.font = '24px "Jua", sans-serif'; g.fillStyle = '#f3c7cf'; g.fillText(`${s.from}의 기록`, W / 2, H * .86); }
    if (s.type === 'letter') { g.font = '22px "Jua", sans-serif'; g.fillStyle = '#f0c75a'; g.fillText(s.week ? `${s.week}주에 온 편지` : '가족이 남긴 편지', W / 2, H * .22); g.fillStyle = '#fbf3e6'; g.font = '36px "Gowun Dodum", sans-serif'; const n = wrapText(g, '“' + s.text + '”', W / 2, H * .38, W * .72, 52); g.font = '28px "Jua", sans-serif'; g.fillStyle = '#f3c7cf'; g.fillText('From. ' + s.from, W / 2, H * .38 + Math.min(6, n) * 52 + 30); }
    if (s.type === 'end') { fitFont(g, s.sub, 30, '"Gowun Dodum", sans-serif', W * .9); g.fillText(s.sub, W / 2, H * .4); fitFont(g, s.text, 74, '"Jua", sans-serif', W * .9); g.fillStyle = '#f0c75a'; g.fillText(s.text, W / 2, H * .58); g.font = '28px "Gowun Dodum", sans-serif'; g.fillStyle = '#fbf3e6'; g.fillText(s.foot, W / 2, H * .74); }
    if (s.type === 'empty') { fitFont(g, s.text, 40, '"Jua", sans-serif', W * .9); g.fillText(s.text, W / 2, H * .46); fitFont(g, s.sub, 26, '"Gowun Dodum", sans-serif', W * .9); g.fillText(s.sub, W / 2, H * .58); }
  }
  g.restore();
}
function memDraw(dt) {
  const g = MEM.c.getContext('2d'), W = 960, H = 540, S2 = MEM.slides; if (!S2.length) return;
  if (MEM.playing) MEM.t += dt;
  if (music.mode === 'song' && thT.el && thT.el.duration > 0) { SLIDE = Math.min(4.5, Math.max(2.5, thT.el.duration / S2.length)); if (music.on && !thT.el.paused) MEM.t = thT.el.currentTime; }
  const total = S2.length * SLIDE, t = MEM.t % total, i = Math.floor(t / SLIDE), p = (t % SLIDE) / SLIDE;
  const paint = (g, W, H, big) => {
    g.fillStyle = '#1e1a28'; g.fillRect(0, 0, W, H);
    drawSlide(g, S2[i], p, 1, W, H, big);
    const rem = SLIDE - (t % SLIDE); if (rem < FADE) drawSlide(g, S2[(i + 1) % S2.length], 0, 1 - rem / FADE, W, H, big);
    const tt = performance.now() / 1000; g.fillStyle = '#fff3c8';
    MEM.sparks.forEach(sp => { const y = (sp.y - tt * sp.s * .03) % 1, yy = (y < 0 ? y + 1 : y) * H; g.globalAlpha = .25 + .35 * Math.abs(Math.sin(tt * 2 + sp.ph)); g.beginPath(); g.arc(sp.x * W, yy, sp.r, 0, 7); g.fill(); });
    g.globalAlpha = 1;
    g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(0, H - 4, W, 4); g.fillStyle = '#f0c75a'; g.fillRect(0, H - 4, W * (t / total), 4);
  };
  if (theaterOpen()) { const v = MEM.v, bw = v.clientWidth, bh = v.clientHeight; if (bw > 10 && bh > 10) { const dpr = Math.min(2, window.devicePixelRatio || 1), pw = Math.round(bw * dpr), ph = Math.round(bh * dpr); if (v.width !== pw || v.height !== ph) { v.width = pw; v.height = ph; } const L = bw >= bh ? 960 : 720, k = pw / L, vg = v.getContext('2d'); vg.setTransform(k, 0, 0, k, 0, 0); paint(vg, L, ph / k, true); } }
  else { paint(g, W, H, false); MEM.tex.needsUpdate = true; }
}
async function loadImg(url) { return new Promise(ok => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => ok(i); i.onerror = () => ok(null); i.src = url; }); }
async function memBuild(rec) {
  MEM.rec = rec; MEM.t = 0; const h = rec.data, wi = weekInfo(h.due);
  const slides = [{ type: 'title', text: `${h.nick}${josa(h.nick, '를', '를')} 기다린 날들`, sub: '엄마 아빠, 그리고 가족이 함께 모은 이야기' }];
  MEM.slides = slides.concat([{ type: 'empty', text: '추억을 불러오는 중…', sub: '' }]);
  const photos = [], letters = [];
  if (sb && myUid) {
    const f = { data: [] }, [a, l, wsh] = await Promise.all([
      sb.from('bv_album').select('path,caption,week,month,slot_week,created_at').eq('house_id', h.id).order('created_at', { ascending: false }).limit(150),
      sb.from('bv_letters').select('name,body,week,mom_only').eq('house_id', h.id).eq('mom_only', false).order('created_at').limit(12),
      sb.from('bv_wishes').select('name,body,week').eq('house_id', h.id).eq('hidden', false).order('created_at').limit(12)
    ]);
    (wsh.data || []).forEach(r => letters.push({ ...r, wish: true }));
    const seen = new Set();
    if (a.data) a.data.reverse();
    for (const r of [...(f.data || []), ...(a.data || [])]) { if (seen.has(r.path)) continue; seen.add(r.path); photos.push(r); }
    (l.data || []).forEach(r => { if (!/^\[선물 추천\]/.test(r.body)) letters.push(r); });
  }
  if (MEM.rec !== rec) return;
  const imgs = await Promise.all(photos.map(async r => { const u = await signedUrl(r.path); return u ? { r, img: await loadImg(u) } : null; }));
  if (MEM.rec !== rec) return;
  const ph = imgs.filter(x => x && x.img).map((x, i) => ({ type: 'photo', img: x.img, caption: x.r.caption || '', week: x.r.slot_week || x.r.week, month: x.r.month, tilt: (i % 3) - 1, dir: i % 2 ? 1 : -1 }));
  const lt = letters.map(r => ({ type: r.wish ? 'wish' : 'letter', text: clean(r.body).slice(0, 90), from: clean(r.name), week: r.week }));
  if (sb && myUid && h.born_on) { try { const { data: fs } = await sb.from('bv_firsts').select('kind,day,note,name').eq('house_id', h.id).order('day'); (fs || []).forEach(r => { const f = FIRSTS.find(x => x[0] === r.kind); if (f) lt.push({ type: 'first', e: f[2], n: f[1], day: r.day, text: clean(r.note || ''), from: clean(r.name) }); }); } catch { } }
  // 사진 2장마다 편지 하나씩 섞기
  let li = 0; ph.forEach((s, i) => { slides.push(s); if (i % 2 === 1 && li < lt.length) slides.push(lt[li++]); });
  while (li < lt.length && li < 4) slides.push(lt[li++]);
  if (!ph.length) slides.push({ type: 'empty', text: '아직 사진이 없어요', sub: '앨범에 초음파 사진이나 만삭 사진을 올리면 여기에 흘러나와요' });
  { const bi = bornInfo(h); slides.push(bi ? { type: 'end', sub: `${h.nick}야, 만나서 반가워`, text: `D+${bi.days}`, foot: '태어나 줘서 고마워' } : { type: 'end', sub: `${h.nick}야, 우리 곧 만나`, text: wi.left > 0 ? `D-${wi.left}` : wi.left === 0 ? 'D-day' : '보고 싶어', foot: '사랑해' }); }
  MEM.slides = slides;
}
// 오르골 자장가 (직접 지은 멜로디, 3/4박자)
const LULLABY = {
  chords: [[48, 52, 55], [43, 47, 50], [45, 48, 52], [40, 43, 47], [41, 45, 48], [48, 52, 55], [41, 45, 48], [43, 47, 50], [48, 52, 55], [43, 47, 50], [45, 48, 52], [40, 43, 47], [41, 45, 48], [43, 47, 50], [48, 52, 55], [48, 52, 55]],
  melody: [[[76, 2], [79, 1]], [[74, 2], [71, 1]], [[72, 1], [76, 1], [81, 1]], [[79, 3]], [[81, 2], [77, 1]], [[76, 2], [72, 1]], [[74, 1], [76, 1], [77, 1]], [[74, 3]],
    [[76, 2], [79, 1]], [[74, 2], [79, 1]], [[81, 1], [79, 1], [76, 1]], [[79, 2], [71, 1]], [[81, 1], [84, 1], [81, 1]], [[79, 1], [77, 1], [74, 1]], [[76, 3]], [[72, 3]]]
};
const music = { ctx: null, on: false, timer: 0, next: 0, bar: 0, out: null, mode: 'song' };
// 음악 두 곡 (Gemini로 만든 곡) — 사이트 배경음악은 첫 터치 때부터 (브라우저 자동재생 규칙), 극장 음악은 추억 극장을 열 때만
const SONGS = { bgm: { src: 'audio/song1.mp3', title: '엄마 아빠 곧 만나요' }, theater: { src: 'audio/theater1.mp3', title: '곧 만나요 우리' } };
const bgm = { want: true };
try { bgm.want = localStorage.getItem('bv_bgm') !== 'off'; } catch {}
let audioCtx = null;
function makeTrack(src) {
  const t = { el: null, gain: null, level: 0, fade: 0, on: false };
  t.load = () => {
    if (!t.el) {
      const a = new Audio(); a.preload = 'none'; a.loop = true; a.src = src; t.el = a;
      // 아이폰은 audio.volume을 무시해서, 가능하면 WebAudio 볼륨으로 조절해요
      try { const C = window.AudioContext || window.webkitAudioContext; audioCtx = audioCtx || new C(); t.gain = audioCtx.createGain(); t.gain.gain.value = 0; audioCtx.createMediaElementSource(a).connect(t.gain); t.gain.connect(audioCtx.destination); } catch { t.gain = null; a.volume = 0; }
    }
    if (audioCtx && audioCtx.state !== 'running') audioCtx.resume().catch(() => {});
    return t.el;
  };
  t.set = v => { t.level = v; if (t.gain) t.gain.gain.value = v; else t.el.volume = v; };
  t.fadeTo = (to, sec, done) => {
    if (!t.el) return; clearInterval(t.fade); const from = t.level, t0 = performance.now();
    t.fade = setInterval(() => { const k = Math.min(1, (performance.now() - t0) / (sec * 1000)); t.set(from + (to - from) * k); if (k >= 1) { clearInterval(t.fade); done && done(); } }, 40);
  };
  t.play = (vol, fromStart) => {
    const a = t.load(); if (fromStart) a.currentTime = 0;
    if (t.on && !a.paused) { t.fadeTo(vol, 1); return; }
    t.on = true; a.play().then(() => t.fadeTo(vol, 1.5)).catch(() => { t.on = false; });
  };
  t.pause = (sec = .6) => { if (!t.el || !t.on) return; t.on = false; t.fadeTo(0, sec, () => { if (!t.on) t.el.pause(); }); };
  return t;
}
const bgmT = makeTrack(SONGS.bgm.src), thT = makeTrack(SONGS.theater.src);
function hz(m) { return 440 * Math.pow(2, (m - 69) / 12); }
function boxNote(ctx, out, m, t, len, vol) {
  [[1, 'sine', 1], [2, 'sine', .25], [3.01, 'triangle', .08]].forEach(([mul, type, v]) => {
    const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = hz(m) * mul;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol * v, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + Math.max(.6, len * 1.6));
    o.connect(g); g.connect(out); o.start(t); o.stop(t + len * 1.6 + .1);
  });
}
function padChord(ctx, out, notes, t, len) { notes.forEach(m => { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = 'sine'; o.frequency.value = hz(m); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.035, t + .8); g.gain.linearRampToValueAtTime(0, t + len); o.connect(g); g.connect(out); o.start(t); o.stop(t + len + .05); }); }
function theaterOpen() { return !$('memView').hidden; }
function bgmPlay() { if (bgm.want && !bgm.hush && !document.hidden && !theaterOpen()) bgmT.play(.4); }
function bgmPause(sec) { bgmT.pause(sec); }
function soundLabel() { const b = $('bSound'); b.setAttribute('aria-pressed', String(bgm.want)); b.setAttribute('aria-label', bgm.want ? '배경음악 끄기' : '배경음악 켜기'); }
$('bSound').onclick = e => { e.stopPropagation(); bgm.want = !bgm.want; try { localStorage.setItem('bv_bgm', bgm.want ? 'on' : 'off'); } catch {} soundLabel(); if (bgm.want) bgmPlay(); else bgmPause(); };
soundLabel();
['pointerdown', 'keydown', 'touchend'].forEach(ev => addEventListener(ev, () => { if (bgm.want && !bgmT.on && !theaterOpen()) bgmPlay(); }, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { bgmPause(.2); if (music.mode === 'song' && music.on) thT.pause(.2); }
  else if (!theaterOpen()) bgmPlay(); else if (music.on && music.mode === 'song') thT.play(.9);
});
function musicLabel() {
  $('memMusic').textContent = music.on ? '음악 끄기' : '음악 켜기';
  $('memTrack').textContent = music.mode === 'song' ? '♪ ' + SONGS.theater.title : '♪ 오르골 자장가';
}
function musicStart(fromStart) {
  if (music.on) return;
  if (music.mode === 'song') {
    music.on = true; thT.play(.9, fromStart); musicLabel(); return;
  }
  try {
    if (!music.ctx) {
      music.ctx = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = music.ctx, master = ctx.createGain(); master.gain.value = .55;
      const rev = ctx.createConvolver(), len = ctx.sampleRate * 2.6, buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      rev.buffer = buf; const wet = ctx.createGain(); wet.gain.value = .35; const dry = ctx.createGain(); dry.gain.value = .8;
      master.connect(dry); master.connect(rev); rev.connect(wet); dry.connect(ctx.destination); wet.connect(ctx.destination); music.out = master;
    }
    music.ctx.resume(); music.on = true; music.bar = 0; music.next = music.ctx.currentTime + .1;
    const beat = 60 / 66;
    music.timer = setInterval(() => {
      const ctx = music.ctx; while (music.next < ctx.currentTime + .5) {
        const b = music.bar % 16, t0 = music.next, ch = LULLABY.chords[b];
        padChord(ctx, music.out, ch.map(n => n + 12), t0, beat * 3);
        [ch[0], ch[1] + 12, ch[2] + 12, ch[1] + 12, ch[2] + 12, ch[1] + 12].forEach((m, k) => boxNote(ctx, music.out, m + 12, t0 + k * beat / 2, beat / 2, k ? .05 : .08));
        let off = 0; LULLABY.melody[b].forEach(([m, d]) => { boxNote(ctx, music.out, m, t0 + off * beat, d * beat, .16); off += d; });
        music.next += beat * 3; music.bar++;
      }
    }, 100);
  } catch { music.on = false; }
  musicLabel();
}
function musicStop() {
  if (!music.on) return;
  if (music.mode === 'song') { music.on = false; thT.pause(); musicLabel(); return; }
  clearInterval(music.timer); music.on = false; if (music.out) { const g = music.out.gain, t = music.ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + .6); setTimeout(() => { if (!music.on) g.value = .55; }, 900); } musicLabel(); }
function openMemory() { ping('theater');
  if (!inRoom) return;
  $('memBox').prepend(MEM.v); MEM.t = 0; MEM.playing = true; $('memPlay').textContent = '일시정지';
  $('memView').hidden = false; bgmPause(.8); musicStart(true);
  $('memTitle').textContent = `${inRoom.data.nick}${josa(inRoom.data.nick, '를', '를')} 기다린 날들`;
}
/* ---------- 추억 극장 → 영상 파일로 저장 (화면 + 노래를 그대로 녹화) ---------- */
let memRec = null;
async function recordMemory(vert) { ping('video');
  const S2 = MEM.slides, nick = inRoom ? inRoom.data.nick : '우리 아기';
  if (!S2.length) { toast('아직 영상에 담을 이야기가 없어요'); return; }
  if (memRec) return;
  const cv = document.createElement('canvas'); cv.width = vert ? 720 : 1280; cv.height = vert ? 1280 : 720; const LW = vert ? 720 : 960, LH = vert ? 1280 : 540;
  if (!window.MediaRecorder || !cv.captureStream) { toast('이 브라우저는 영상 저장을 지원하지 않아요. 크롬이나 최신 사파리에서 해 주세요', 3600); return; }
  const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(t => { try { return MediaRecorder.isTypeSupported(t); } catch { return false; } }) || '';
  const ext = mime.includes('mp4') ? 'mp4' : 'webm';
  // 극장 재생은 잠시 멈추고, 녹화용으로 노래를 처음부터 틀어요
  musicStop(); MEM.playing = false; $('memPlay').textContent = '다시 재생';
  const a = new Audio(); a.src = SONGS.theater.src; a.loop = true; a.preload = 'auto';
  let dest = null;
  try { const C = window.AudioContext || window.webkitAudioContext; audioCtx = audioCtx || new C(); await audioCtx.resume().catch(() => {}); const src = audioCtx.createMediaElementSource(a); dest = audioCtx.createMediaStreamDestination(); src.connect(dest); src.connect(audioCtx.destination); } catch { dest = null; }
  await new Promise(ok => { if (a.readyState >= 1) ok(); a.onloadedmetadata = ok; a.onerror = ok; setTimeout(ok, 6000); a.load(); });
  const dur = isFinite(a.duration) && a.duration > 0 ? a.duration : S2.length * 3.5, slideLen = Math.min(4.5, Math.max(2.5, dur / S2.length)), total = S2.length * slideLen + 2.5;
  const stream = cv.captureStream(30); if (dest) dest.stream.getAudioTracks().forEach(t => stream.addTrack(t));
  let rec; try { rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 5e6 } : undefined); } catch (e) { toast('영상 저장을 시작하지 못했어요'); return; }
  const chunks = []; rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const ov = document.createElement('div'); ov.id = 'recOv'; ov.innerHTML = '<div class="rb"><b>🎬 추억 영상 만드는 중</b><p id="recT">준비 중…</p><div class="fbar"><i id="recBar"></i></div><p class="tip">노래와 함께 처음부터 끝까지 녹화해요. 화면을 켜 둔 채로 기다려 주세요.</p><button type="button" id="recX">그만두기</button></div>'; document.body.appendChild(ov);
  const g = cv.getContext('2d'); let cancelled = false, t0 = 0;
  const fmt = x => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
  const draw = t => {
    const k = cv.width / LW; g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = '#1e1a28'; g.fillRect(0, 0, LW, LH);
    const body = S2.length * slideLen;
    if (t < body) { const i = Math.floor(t / slideLen), p = (t % slideLen) / slideLen; drawSlide(g, S2[i], p, 1, LW, LH, !!vert); const rem = slideLen - (t % slideLen); if (rem < FADE && i + 1 < S2.length) drawSlide(g, S2[i + 1], 0, 1 - rem / FADE, LW, LH, !!vert); }
    const end = t - body; if (end > -FADE) { g.globalAlpha = Math.min(1, (end + FADE) / FADE); g.fillStyle = '#1e1a28'; g.fillRect(0, 0, LW, LH); g.fillStyle = '#ffe9a8'; g.textAlign = 'center'; const msg = `${nick}${josa(nick, '야', '아')}, 곧 만나요 💛`; fitFont(g, msg, 44, '"Jua", sans-serif', LW * .9); g.fillText(msg, LW / 2, LH * .46); g.fillStyle = '#c9c0d8'; g.font = '24px "Gowun Dodum", sans-serif'; g.fillText('콩알집 · 추억 극장', LW / 2, LH * .46 + 60); g.globalAlpha = 1; }
    const tt = t; g.fillStyle = '#fff3c8'; MEM.sparks.forEach(sp => { const y = (sp.y - tt * sp.s * .03) % 1, yy = (y < 0 ? y + 1 : y) * LH; g.globalAlpha = .25 + .35 * Math.abs(Math.sin(tt * 2 + sp.ph)); g.beginPath(); g.arc(sp.x * LW, yy, sp.r, 0, 7); g.fill(); }); g.globalAlpha = 1;
  };
  draw(0);
  const finish = () => new Promise(ok => { rec.onstop = ok; try { rec.stop(); } catch { ok(); } });
  memRec = { stop: async () => { cancelled = true; } };
  ov.querySelector('#recX').onclick = () => { cancelled = true; };
  try { await a.play(); } catch {}
  rec.start(1000); t0 = performance.now();
  await new Promise(done => { const iv = setInterval(() => { const tt = Math.min(total, (performance.now() - t0) / 1000); draw(tt); const el = document.getElementById('recT'), bar = document.getElementById('recBar'); if (el) el.textContent = `${fmt(tt)} / ${fmt(total)}`; if (bar) bar.style.width = (tt / total * 100) + '%'; if (cancelled || tt >= total) { clearInterval(iv); done(); } }, 33); });
  await finish(); a.pause(); stream.getTracks().forEach(t => t.stop()); memRec = null;
  if (cancelled) { ov.remove(); toast('영상 만들기를 그만뒀어요'); return; }
  const blob = new Blob(chunks, { type: (mime || 'video/webm').split(';')[0] }), name = `${nick}_추억영상_${new Date().toISOString().slice(0, 10)}.${ext}`, url = URL.createObjectURL(blob);
  const file = (() => { try { return new File([blob], name, { type: blob.type }); } catch { return null; } })(), canShare = file && navigator.canShare && navigator.canShare({ files: [file] });
  ov.querySelector('.rb').innerHTML = `<b>🎉 추억 영상이 완성됐어요</b><video controls playsinline src="${url}"></video><p class="tip">${(blob.size / 1048576).toFixed(1)}MB · ${ext.toUpperCase()} 파일이에요.${ext === 'webm' ? ' 아이폰 사진첩에는 바로 안 들어갈 수 있어요.' : ''}</p><div class="rrow"><a class="primary" download="${name}" href="${url}">💾 영상 파일 저장</a>${canShare ? '<button type="button" id="recShare">📤 공유 · 사진첩에 저장</button>' : ''}<button type="button" id="recClose">닫기</button></div>`;
  ov.querySelector('#recClose').onclick = () => { ov.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  const sh = ov.querySelector('#recShare'); if (sh) sh.onclick = () => navigator.share({ files: [file], title: `${nick} 추억 영상` }).catch(() => {});
}
function closeMemory() { if (MEM.weekMode) { MEM.weekMode = false; if (inRoom) memBuild(inRoom); } $('memView').hidden = true; musicStop(); music.on = false; bgmPlay(); }
$('memClose').onclick = closeMemory;
$('memSave').onclick = () => { const ov = popup('recPick', `<header><b>🎬 어떤 영상으로 만들까요?</b><button type="button" data-x>닫기</button></header><p class="sub">노래와 함께 처음부터 끝까지 녹화해요.</p><div class="floors" style="grid-template-columns:1fr 1fr"><button type="button" data-v="1">📱 세로 영상<br><small>인스타 릴스·스토리, 카톡</small></button><button type="button" data-v="0">🖥 가로 영상<br><small>TV·유튜브</small></button></div>`); ov.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { ov.remove(); recordMemory(b.dataset.v === '1'); }); };
$('memPlay').onclick = () => { MEM.playing = !MEM.playing; $('memPlay').textContent = MEM.playing ? '일시정지' : '다시 재생'; if (MEM.playing) musicStart(); else musicStop(); };
$('memMusic').onclick = () => { if (music.on) musicStop(); else musicStart(); };
$('memTrack').onclick = () => { const was = music.on; musicStop(); music.mode = music.mode === 'song' ? 'box' : 'song'; if (music.mode === 'box') SLIDE = 3.5; MEM.t = 0; if (was || MEM.playing) setTimeout(() => musicStart(true), 650); musicLabel(); };
$('memAlbum').onclick = () => { closeMemory(); openAlbum(); };
// 앨범
async function openAlbum() { ping('album');
  const rec = inRoom || mainRec(); if (!rec) return;
  const member = myHouses.has(rec.data.id) && !myHouses.get(rec.data.id).is_friend, mom = member && isParent(rec.data.id);
  $('albumTitle').textContent = `${rec.data.nick}네 앨범`; $('albumAdd').hidden = !member; $('albumCap').hidden = true; $('albumAdd').textContent = '📷 사진 올리기';
  const box = $('albumGrid'); box.innerHTML = '<p class="empty">사진을 불러오는 중…</p>'; openSheet('sheetAlbum');
  let off = 0; box.innerHTML = '';
  const page = async () => { const more = box.querySelector('.more'); if (more) more.remove();
  const { data } = await sb.from('bv_album').select('id,path,caption,week,owner').eq('house_id', rec.data.id).order('created_at', { ascending: false }).range(off, off + 59);
  if (!off && (!data || !data.length)) { box.innerHTML = '<p class="empty">아직 사진이 없어요. 초음파 사진, 만삭 사진, 태교 여행 사진을 올려 보세요.</p>'; return; }
  off += (data || []).length;
  for (const r of data || []) {
    const d = document.createElement('figure'); d.className = 'ph';
    const img = document.createElement('img'); img.alt = r.caption || '앨범 사진'; img.loading = 'lazy'; signedUrl(r.path).then(u => { if (u) img.src = u; });
    const cap = document.createElement('figcaption'); cap.textContent = (r.week ? r.week + '주 · ' : '') + (r.caption || '');
    d.append(img, cap);
    if (r.owner === myUid || mom) { const x = document.createElement('button'); x.type = 'button'; x.textContent = '지우기'; x.onclick = async () => { if (x.dataset.sure !== '1') { x.dataset.sure = '1'; x.textContent = '정말요?'; return; } const { error } = await sb.from('bv_album').delete().eq('id', r.id); if (error) { toast('지우지 못했어요'); return; } sb.storage.from('bv-photos').remove([r.path]); d.remove(); if (inRoom) { memBuild(inRoom); loadPhotos(inRoom); } broadcast('photo', { h: rec.data.id }); }; d.appendChild(x); }
    box.appendChild(d);
  }
  if (data && data.length === 60) { const m = document.createElement('button'); m.type = 'button'; m.className = 'more'; m.textContent = '사진 더 보기'; m.style.gridColumn = '1/-1'; m.onclick = page; box.appendChild(m); } };
  await page();
}
/* ---------- 📷 사진 올리기: 올리는 곳은 하나, 보여주는 곳(액자·추억 극장·이번 주의 한 장)은 알아서 ---------- */
async function openUpload(opt = {}) {
  const rec = inRoom || mainRec(); if (!rec || !sb) return; const h = rec.data;
  if (!myHouses.has(h.id) || myHouses.get(h.id).is_friend) { toast('사진은 가족만 올릴 수 있어요. 친구는 구경하고 응원할 수 있어요 💗'); return; }
  if (AUTH.anon && await kakaoReady()) { openProtect('upload'); return; }
  const wNow = Math.min(40, weekInfo(h.due).w), wk = opt.week || (!h.born_on && wNow >= 4 ? wNow : 0);
  const ov = popup('upl', `<header><b>📷 사진 올리기</b><button type="button" data-x>닫기</button></header>
    <p class="sub">사진은 <b>앨범 한 곳</b>에 모여요. 방 액자, 추억 극장${h.born_on ? ', 월별 성장 사진' : ', 이번 주의 한 장'}이 알아서 보여줘요.</p>
    <button type="button" class="go2" id="uplPick" style="width:100%">🖼️ 사진 고르기 (여러 장 가능)</button>
    <div id="uplPrev" class="uprev"></div>
    <input id="uplCap" maxlength="40" class="cap" placeholder="사진 설명 (예: 첫 초음파, 태교 여행)" style="width:100%;margin-top:8px">
    ${wk ? `<label class="sub" style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="uplWeek"> 📖 <b>${wk}주의 한 장</b>으로도 남기기 <small>(첫 번째 사진)</small></label>` : ''}
    <div class="nb" style="margin-top:10px"><button type="button" class="primary" id="uplGo" style="width:100%" disabled>올리기</button></div>
    <input type="file" id="uplFile" accept="image/*" multiple hidden>`);
  const file = ov.querySelector('#uplFile'), go = ov.querySelector('#uplGo'), prev = ov.querySelector('#uplPrev'), wkc = ov.querySelector('#uplWeek'); let files = [];
  if (wkc) { if (opt.week) wkc.checked = true; else sb.from('bv_album').select('id').eq('house_id', h.id).eq('slot_week', wk).limit(1).then(({ data }) => { if (!data || !data.length) wkc.checked = true; }); }
  ov.querySelector('#uplPick').onclick = () => file.click();
  file.onchange = () => { files = [...(file.files || [])].slice(0, 20); prev.innerHTML = ''; files.forEach(f => { const im = document.createElement('img'); im.src = URL.createObjectURL(f); im.alt = ''; prev.appendChild(im); }); go.disabled = !files.length; go.textContent = files.length ? `${files.length}장 올리기` : '올리기'; };
  go.onclick = async () => {
    if (!files.length) return; go.disabled = true; const cap = clean(ov.querySelector('#uplCap').value.trim()).slice(0, 40), asWeek = wkc && wkc.checked ? wk : null; let ok = 0;
    for (const [i, f] of files.entries()) {
      go.textContent = `올리는 중… ${i + 1}/${files.length}`;
      try { const blob = await shrink(f); if (!blob) continue; const path = `${h.id}/album-${Date.now()}-${i}.jpg`;
        const upr = await sb.storage.from('bv-photos').upload(path, blob, { contentType: 'image/jpeg' }); if (upr.error) throw upr.error;
        const row = { house_id: h.id, path, caption: cap || (i === 0 && asWeek ? `${asWeek}주의 한 장` : '') }; if (i === 0 && asWeek) row.slot_week = asWeek;
        const { error } = await sb.from('bv_album').insert(row); if (error) { await sb.storage.from('bv-photos').remove([path]); throw error; } ok++;
      } catch (err) { toast(errText(err, '사진을 올리지 못했어요')); }
    }
    ov.remove();
    if (ok) { toast(asWeek ? `📷 ${ok}장을 올렸어요. ${asWeek}주의 한 장에도 남겼어요` : `📷 ${ok}장을 앨범에 올렸어요. 액자와 추억 극장에 나와요`, 3000); hearts(me.g.position, 6); broadcast('photo', { h: h.id });
      if (inRoom) { memBuild(inRoom); loadPhotos(inRoom); try { refreshWeekBook(inRoom); } catch { } } if (!$('sheetAlbum').hidden) openAlbum(); if (opt.after) opt.after(); }
  };
}
$('albumAdd').onclick = () => openUpload();
$('bPhoto').onclick = () => { closeSheets(); openUpload(); };
$('albumFile').onchange = async e => {
  const files = [...(e.target.files || [])]; e.target.value = ''; if (!files.length) return;
  const rec = inRoom || mainRec(); if (!rec) return; const btn = $('albumAdd'); btn.disabled = true;
  let ok = 0;
  for (const [i, file] of files.entries()) {
    btn.textContent = `올리는 중… ${i + 1}/${files.length}`;
    try {
      const blob = await shrink(file); if (!blob) continue;
      const path = `${rec.data.id}/album-${Date.now()}-${i}.jpg`;
      const up = await sb.storage.from('bv-photos').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) throw up.error;
      const { error } = await sb.from('bv_album').insert({ house_id: rec.data.id, path, caption: clean($('albumCap').value.trim()).slice(0, 40) });
      if (error) { await sb.storage.from('bv-photos').remove([path]); throw error; } ok++;
    } catch (err) { toast(errText(err, '사진을 올리지 못했어요')); }
  }
  btn.disabled = false; btn.textContent = '사진 올리기'; $('albumCap').value = '';
  if (ok) { toast(`앨범에 사진 ${ok}장을 올렸어요. 추억 극장에 흘러나와요`); broadcast('photo', { h: rec.data.id }); openAlbum(); if (inRoom) { memBuild(inRoom); loadPhotos(inRoom); } }
};

/* ---------- 캐릭터: 머리 모양·색·옷·소품을 고를 수 있는 치비 ---------- */
const HAIRS = ['긴 머리', '단발', '포니테일', '짧은 머리', '올림머리', '곱슬'];
const HAIRC = ['#2b2230', '#5a3b2e', '#8a5a3c', '#cfc6d2', '#cfa760'];
const OUTFITS = [['#e8907c', '#f1e4d4'], ['#7cc2a8', '#4a5a7a'], ['#b3a0e0', '#6e6a8a'], ['#e8c25a', '#5a6a8a'], ['#86a0de', '#efe4d4'], ['#ec9fb6', '#6e6a8a']];
const ACCS = ['없음', '안경', '모자'];
const LEGACY = { peach: '0000', mint: '3110', lilac: '4320', butter: '3030', sky: '1140', rose: '2050' };
function parseLook(s) { s = LEGACY[s] || s || '3110'; const d = String(s).padEnd(4, '0').split('').map(Number); return { hair: (d[0] || 0) % 6, hc: (d[1] || 0) % 5, out: (d[2] || 0) % 6, acc: (d[3] || 0) % 3 }; }
const lookStr = l => `${l.hair}${l.hc}${l.out}${l.acc}`;
function buildBody(o, g) {
  const L = parseLook(o.look), [topC, botC] = OUTFITS[L.out], hairC = HAIRC[L.hc];
  const skin = TN('#f6d9c8'), tm = TN(topC), bm = TN(botC), hm = TN(hairC), dark = TN('#3a2f3a');
  const legParts = [], feet = [], sleeves = [];
  const legs = [-.11, .11].map(x => { const p = new THREE.Group(); p.position.set(x, .46, 0); legParts.push(mesh(new THREE.CylinderGeometry(.08, .075, .36, 10), bm, 0, -.18, 0, p)); const f = mesh(new THREE.SphereGeometry(.1, 10, 8), TN('#5a4a58'), 0, -.39, .04, p); f.scale.set(1, .6, 1.45); feet.push(f); g.add(p); return p; });
  const body = mesh(new THREE.CylinderGeometry(.19, .27, .52, 14), tm, 0, .72, 0, g);
  const waist = mesh(new THREE.CylinderGeometry(.275, .28, .1, 14), bm, 0, .5, 0, g);
  let belly = null; if (o.belly) { belly = mesh(new THREE.SphereGeometry(.2, 14, 10), tm, 0, .68, .13, g); belly.scale.set(1, 1, .9); }
  const collar = mesh(new THREE.TorusGeometry(.13, .035, 6, 16), TN('#f6efe4'), 0, .97, 0, g); collar.rotation.x = Math.PI / 2;
  const arms = [-1, 1].map(s => { const p = new THREE.Group(); p.position.set(.25 * s, .93, 0); sleeves.push(mesh(new THREE.CylinderGeometry(.065, .055, .38, 10), tm, 0, -.19, 0, p)); mesh(new THREE.SphereGeometry(.07, 10, 8), skin, 0, -.41, 0, p); p.rotation.z = .14 * s; g.add(p); return p; });
  const head = new THREE.Group(); head.position.y = 1.36; g.add(head);
  const hd = mesh(new THREE.SphereGeometry(.4, 20, 16), skin, 0, 0, 0, head); hd.scale.set(1, .95, .95);
  [-1, 1].forEach(s => mesh(new THREE.SphereGeometry(.075, 8, 6), skin, .39 * s, -.03, 0, head));
  // 얼굴
  [-1, 1].forEach(s => {
    const e = mesh(new THREE.SphereGeometry(.06, 10, 8), dark, .14 * s, -.02, .35, head); e.scale.set(.85, 1.15, .5);
    mesh(new THREE.SphereGeometry(.02, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), .14 * s + .02, .015, .385, head);
    const br = mesh(new THREE.BoxGeometry(.09, .018, .02), TN(hairC), .14 * s, .1, .36, head); br.rotation.z = -.15 * s;
    const c = mesh(new THREE.CircleGeometry(.055, 12), new THREE.MeshBasicMaterial({ color: '#f2a3a3', transparent: true, opacity: .55 }), .22 * s, -.11, .32, head); c.rotation.y = .55 * s;
  });
  const mouth = mesh(new THREE.TorusGeometry(.04, .012, 6, 10, Math.PI), TN('#b8584a'), 0, -.13, .37, head); mouth.rotation.z = Math.PI;
  // 머리카락
  const cap = mesh(new THREE.SphereGeometry(.43, 20, 14, 0, Math.PI * 2, 0, Math.PI * .56), hm, 0, .03, -.02, head); cap.rotation.x = -.42;
  [[-.2, .2, .29, .17], [0, .25, .32, .17], [.2, .2, .29, .17], [-.31, .05, .22, .13], [.31, .05, .22, .13]].forEach(([x, y, z, r]) => { const b = mesh(new THREE.SphereGeometry(r, 12, 8), hm, x, y, z, head); b.scale.set(1.1, .65, .55); });
  if (L.hair === 0) { const b = mesh(new THREE.CylinderGeometry(.41, .37, .78, 18, 1, true, Math.PI * .34, Math.PI * 1.32), hm, 0, -.27, -.04, head); b.material = hairSide(hairC); [-1, 1].forEach(s => { const lk = mesh(new THREE.SphereGeometry(.12, 10, 8), hm, .36 * s, -.42, -.12, head); lk.scale.set(.7, 1.4, .9); }); }
  if (L.hair === 1) { const b = mesh(new THREE.CylinderGeometry(.445, .45, .42, 20, 1, true, Math.PI * .3, Math.PI * 1.4), hm, 0, -.1, -.02, head); b.material = hairSide(hairC); }
  if (L.hair === 2) { mesh(new THREE.SphereGeometry(.09, 8, 6), TN(OUTFITS[L.out][0]), 0, .2, -.4, head); const t = mesh(new THREE.ConeGeometry(.13, .5, 10), hm, 0, -.08, -.48, head); t.rotation.x = Math.PI + .35; }
  if (L.hair === 3) { [[-.15, .38, -.05], [.12, .4, .02], [0, .42, -.15]].forEach(([x, y, z]) => { const s = mesh(new THREE.ConeGeometry(.08, .16, 6), hm, x, y, z, head); s.rotation.z = x * 1.5; }); }
  if (L.hair === 4) { mesh(new THREE.SphereGeometry(.17, 12, 10), hm, 0, .42, -.12, head); }
  if (L.hair === 5) { for (let i = 0; i < 11; i++) { const th = Math.PI * .38 + i / 10 * Math.PI * 1.24, y = -.05 + (i % 2) * .12; mesh(new THREE.SphereGeometry(.14, 8, 6), hm, Math.sin(th) * .4, y, Math.cos(th) * .4, head); } [[-.15, .36, .05], [.15, .36, .05], [0, .4, -.15]].forEach(([x, y, z]) => mesh(new THREE.SphereGeometry(.15, 8, 6), hm, x, y, z, head)); }
  if (L.acc === 1) { [-1, 1].forEach(s => mesh(new THREE.TorusGeometry(.075, .014, 6, 16), TN('#4a3f55'), .14 * s, -.02, .39, head)); mesh(new THREE.BoxGeometry(.08, .014, .014), TN('#4a3f55'), 0, -.01, .4, head); }
  const hasHat = applyFit(o, g, { body, belly, collar, waist, legs, legParts, feet, sleeves, head });
  if (hasHat === 'cover') head.children.forEach(m => { if (m.isMesh && m.material === hm && m !== cap && m.position.y > .12) m.visible = false; });   // 모자 밖으로 삐져나오는 앞머리·정수리 숨기기
  if (L.acc === 2 && !hasHat) { mesh(new THREE.CylinderGeometry(.52, .52, .04, 20), TN(topC), 0, .3, 0, head); mesh(new THREE.CylinderGeometry(.33, .38, .26, 20), TN(topC), 0, .44, 0, head); mesh(new THREE.CylinderGeometry(.385, .385, .06, 20), TN('#f6efe4'), 0, .34, 0, head); }
  return { legs, arms, head, body, hasHat };
}
/* ---------- 👗 콩알 옷가게: 상의 · 하의 · 신발 · 모자 (각 20종 넘게) ----------
   look 문자열 = 기존 4자리(머리·머리색·옷색·소품) + 옷 4자리(상의·하의·신발·모자, 36진수 0=기본) */
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
function parseFit(look) { const s = String(look || ''); const f = s.length >= 8 ? s.slice(4, 8) : '0000'; return { top: B36.indexOf(f[0]), bot: B36.indexOf(f[1]), shoe: B36.indexOf(f[2]), hat: B36.indexOf(f[3]) }; }
const fitStr = f => B36[f.top || 0] + B36[f.bot || 0] + B36[f.shoe || 0] + B36[f.hat || 0];
const lookBase = look => String(LEGACY[look] || look || '3110').slice(0, 4).padEnd(4, '0');
const withFit = (look, f) => { const s = fitStr(f); return lookBase(look) + (s === '0000' ? '' : s); };
const patCache = new Map();
function patTex(kind, a, b) {
  const k = kind + a + b; if (patCache.has(k)) return patCache.get(k);
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'); g.fillStyle = a; g.fillRect(0, 0, 128, 128); g.fillStyle = b; g.strokeStyle = b;
  if (kind === 'stripe') for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 14);
  if (kind === 'vstripe') for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 12, 128);
  if (kind === 'dot') for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.arc(16 + x * 32 + (y % 2) * 16, 16 + y * 32, 7, 0, 7); g.fill(); }
  if (kind === 'check') { g.globalAlpha = .5; for (let x = 0; x < 128; x += 32) g.fillRect(x, 0, 16, 128); for (let y = 0; y < 128; y += 32) g.fillRect(0, y, 128, 16); g.globalAlpha = 1; }
  if (kind === 'heart' || kind === 'star' || kind === 'flower') { g.font = '26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; const ch = kind === 'heart' ? '♥' : kind === 'star' ? '★' : '✿'; for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) g.fillText(ch, 22 + x * 42 + (y % 2) * 20, 22 + y * 42); }
  if (kind === 'knit') { g.lineWidth = 3; for (let x = 4; x < 128; x += 12) { g.beginPath(); for (let y = 0; y <= 128; y += 8) g.lineTo(x + (y / 8 % 2 ? 3 : -3), y); g.stroke(); } }
  if (kind === 'denim') { for (let i = 0; i < 900; i++) { g.globalAlpha = Math.random() * .25; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 1); } g.globalAlpha = 1; }
  if (kind === 'pleat') { g.globalAlpha = .35; for (let x = 0; x < 128; x += 16) g.fillRect(x, 0, 3, 128); g.globalAlpha = 1; }
  if (kind === 'argyle') { g.globalAlpha = .55; for (let x = 0; x < 128; x += 64) for (let y = 0; y < 128; y += 64) { g.beginPath(); g.moveTo(x + 32, y); g.lineTo(x + 64, y + 32); g.lineTo(x + 32, y + 64); g.lineTo(x, y + 32); g.fill(); } g.globalAlpha = 1; }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 1);
  const m = new THREE.MeshToonMaterial({ map: t, gradientMap: toonGrad }); patCache.set(k, m); return m;
}
const CM = (c, pat, c2) => pat ? patTex(pat, c, c2 || '#ffffff') : TN(c);
// 상의 (full: 원피스처럼 하의를 덮어요)
const TOPS = [null,
  { n: '하트 티셔츠', c: '#f7b6c8', pat: 'heart', c2: '#ffffff' }, { n: '줄무늬 티셔츠', c: '#ffffff', pat: 'stripe', c2: '#3a5a8a' }, { n: '노랑 맨투맨', c: '#f6d26b' },
  { n: '물방울 블라우스', c: '#fff6ee', pat: 'dot', c2: '#f39ab0', k: 'frill' }, { n: '민트 후드', c: '#9edbc8', k: 'hood' }, { n: '라벤더 후드', c: '#c9b4f0', k: 'hood' },
  { n: '꽈배기 니트', c: '#e8d2b0', pat: 'knit', c2: '#d4b88e', k: 'turtle' }, { n: '딸기 니트', c: '#f08aa0', pat: 'knit', c2: '#e06d86', k: 'turtle' }, { n: '하늘 가디건', c: '#a9cdf0', k: 'cardi' },
  { n: '분홍 가디건', c: '#f6c1cf', k: 'cardi' }, { n: '셔츠', c: '#ffffff', k: 'shirt' }, { n: '체크 셔츠', c: '#e86a5e', pat: 'check', c2: '#ffffff', k: 'shirt' },
  { n: '세일러 블라우스', c: '#ffffff', k: 'sailor' }, { n: '청자켓', c: '#6f93c6', pat: 'denim', c2: '#2f4a78', k: 'jacket' }, { n: '베이지 코트', c: '#d9bf98', k: 'coat' },
  { n: '빨강 더플코트', c: '#d9534f', k: 'coat' }, { n: '하늘 패딩', c: '#bcd9f5', k: 'puffer' }, { n: '노랑 우비', c: '#ffd43b', k: 'rain' },
  { n: '꽃무늬 원피스', c: '#fde2ea', pat: 'flower', c2: '#e8789a', k: 'dress', full: 1 }, { n: '민트 원피스', c: '#bfe8d8', k: 'dress', full: 1 }, { n: '별 원피스', c: '#2f3e6e', pat: 'star', c2: '#ffe08a', k: 'dress', full: 1 },
  { n: '임부복 원피스', c: '#f3d6e4', k: 'mama', full: 1 }, { n: '라벤더 임부복', c: '#d8ccf2', k: 'mama', full: 1 }, { n: '한복', c: '#fde3ec', k: 'hanbok', c2: '#7aa6e0', full: 1 },
  { n: '곰돌이 잠옷', c: '#b98a64', k: 'bear', full: 1 }, { n: '아르가일 조끼', c: '#ffffff', pat: 'argyle', c2: '#9ab8a0', k: 'shirt' }
];
const BOTS = [null,
  { n: '청바지', c: '#5c83bd', pat: 'denim', c2: '#2b4675' }, { n: '연청바지', c: '#a8c4e6', pat: 'denim', c2: '#6c8fbf' }, { n: '베이지 바지', c: '#d9c4a0' }, { n: '검정 바지', c: '#3a3540' },
  { n: '와이드 슬랙스', c: '#8e8a9a', k: 'wide' }, { n: '분홍 와이드', c: '#f3c1cf', k: 'wide' }, { n: '체크 바지', c: '#e8dcc8', pat: 'check', c2: '#8a6a50' }, { n: '조거 팬츠', c: '#9aa3b5', k: 'jog' },
  { n: '카고 바지', c: '#9a9a6a', k: 'cargo' }, { n: '반바지', c: '#7cc2a8', k: 'shorts' }, { n: '청반바지', c: '#7ea2d4', pat: 'denim', c2: '#46659a', k: 'shorts' },
  { n: '분홍 치마', c: '#f6b5c8', k: 'skirt' }, { n: '플리츠 치마', c: '#3e4a6e', pat: 'pleat', c2: '#ffffff', k: 'skirt' }, { n: '체크 치마', c: '#d6453a', pat: 'check', c2: '#2b2a3a', k: 'skirt' },
  { n: '데님 치마', c: '#6f93c6', pat: 'denim', c2: '#2f4a78', k: 'skirt' }, { n: '물방울 롱치마', c: '#fff0d6', pat: 'dot', c2: '#e8a05a', k: 'long' }, { n: '라벤더 롱치마', c: '#cdbdf0', k: 'long' },
  { n: '튀튀 치마', c: '#ffd0e0', k: 'tutu' }, { n: '멜빵 바지', c: '#6f93c6', pat: 'denim', c2: '#2f4a78', k: 'overall' }, { n: '노랑 멜빵', c: '#f6d26b', k: 'overall' },
  { n: '레깅스', c: '#2f2b36', k: 'slim' }
];
const SHOES = [null,
  { n: '흰 운동화', c: '#ffffff', k: 'sneak', c2: '#f08aa0' }, { n: '파랑 운동화', c: '#6f9fe8', k: 'sneak', c2: '#ffffff' }, { n: '검정 운동화', c: '#2f2b36', k: 'sneak', c2: '#ffffff' },
  { n: '하이탑', c: '#e8534a', k: 'high', c2: '#ffffff' }, { n: '노랑 장화', c: '#ffd43b', k: 'rain' }, { n: '분홍 장화', c: '#f6a6c0', k: 'rain' }, { n: '갈색 부츠', c: '#8a5a3c', k: 'boot' },
  { n: '털부츠', c: '#d9b48f', k: 'ugg', c2: '#fff6ea' }, { n: '빨강 메리제인', c: '#d9534f', k: 'mary' }, { n: '검정 메리제인', c: '#2f2b36', k: 'mary' }, { n: '리본 플랫', c: '#f6c1cf', k: 'flat', c2: '#e8789a' },
  { n: '로퍼', c: '#5a3a28', k: 'loafer' }, { n: '샌들', c: '#e8c88a', k: 'sandal' }, { n: '토끼 슬리퍼', c: '#ffd6e2', k: 'bunny' }, { n: '곰 슬리퍼', c: '#b98a64', k: 'bears' },
  { n: '형광 러닝화', c: '#b6ff5a', k: 'sneak', c2: '#ff4fa0' }, { n: '보라 하이탑', c: '#a98ae0', k: 'high', c2: '#fff27a' }, { n: '줄무늬 양말', c: '#ffffff', k: 'socks', c2: '#e8534a' },
  { n: '반짝이 구두', c: '#e8c35a', k: 'mary' }, { n: '민트 장화', c: '#8fd8c0', k: 'rain' }
];
const HATS = [null,
  { n: '방울 비니', c: '#e8789a', k: 'beanie', c2: '#ffffff' }, { n: '노랑 비니', c: '#f6d26b', k: 'beanie', c2: '#ffffff' }, { n: '버킷햇', c: '#e8dcc8', k: 'bucket' }, { n: '체크 버킷햇', c: '#ffffff', k: 'bucket', pat: 'check', c2: '#7cc2a8' },
  { n: '야구모자', c: '#3e5a9a', k: 'cap' }, { n: '분홍 모자', c: '#f6a6c0', k: 'cap' }, { n: '베레모', c: '#d9534f', k: 'beret' }, { n: '검정 베레모', c: '#2f2b36', k: 'beret' },
  { n: '밀짚모자', c: '#e8cf8a', k: 'straw', c2: '#e8789a' }, { n: '챙 넓은 모자', c: '#f3e4d0', k: 'floppy', c2: '#2f2b36' }, { n: '리본 머리띠', c: '#e8789a', k: 'band' }, { n: '토끼 귀', c: '#ffffff', k: 'bunny', c2: '#f7b6c8' },
  { n: '고양이 귀', c: '#3a3540', k: 'cat', c2: '#f7b6c8' }, { n: '곰 귀', c: '#b98a64', k: 'bearh', c2: '#e8c8a8' }, { n: '왕관', c: '#f2c14e', k: 'crown' }, { n: '꽃 화관', c: '#7cbf6a', k: 'flowers' },
  { n: '큰 리본', c: '#f08aa0', k: 'bow' }, { n: '귀마개 모자', c: '#8fa6dc', k: 'trapper', c2: '#ffffff' }, { n: '고깔모자', c: '#ffd43b', k: 'party', pat: 'stripe', c2: '#f08aa0' }, { n: '마녀 모자', c: '#6b4fa0', k: 'witch' },
  { n: '요리사 모자', c: '#ffffff', k: 'chef' }, { n: '헤어핀', c: '#ffd43b', k: 'pins' }
];
const CLOSET = { top: TOPS, bot: BOTS, shoe: SHOES, hat: HATS };
const SLOT_NAME = { top: '상의', bot: '하의', shoe: '신발', hat: '모자' };
function applyFit(o, g, P) {
  const F = parseFit(o.look), T = TOPS[F.top], Bt = BOTS[F.bot], Sh = SHOES[F.shoe], Ht = HATS[F.hat];
  const skin = TN('#f6d9c8'), add = (geo, m, x, y, z, par) => mesh(geo, m, x, y, z, par || g);
  const fz = y => { const r = .19 + (.27 - .19) * Math.min(1, Math.max(0, (.98 - y) / .52)); if (!o.belly || y < .5 || y > .86) return r; return Math.max(r, .13 + Math.sqrt(Math.max(0, .036 - (y - .68) * (y - .68))) * .95); };
  // 상의
  if (T) {
    const m = CM(T.c, T.pat, T.c2); P.body.material = m; P.sleeves.forEach(s => s.material = m); if (P.belly) P.belly.material = m;
    if (T.k === 'hood' || T.k === 'rain' || T.k === 'bear') { const hd = add(new THREE.SphereGeometry(.26, 12, 8, 0, Math.PI * 2, 0, Math.PI * .55), CM(T.c), 0, 1.02, -.2); hd.rotation.x = -1.1; if (T.k !== 'bear') [-1, 1].forEach(s => add(new THREE.CylinderGeometry(.012, .012, .2, 4), TN('#ffffff'), .06 * s, .86, fz(.86) + .01)); }
    if (T.k === 'hood' && !o.belly) add(new THREE.BoxGeometry(.24, .12, .02), CM(T.c, null), 0, .66, fz(.66) + .012).material = TN(shade(T.c, -.12));
    if (T.k === 'turtle') { const t = add(new THREE.TorusGeometry(.14, .06, 8, 16), m, 0, 1.0, 0); t.rotation.x = Math.PI / 2; P.collar.visible = false; }
    if (T.k === 'cardi') { add(new THREE.BoxGeometry(.11, .5, .02), TN('#ffffff'), 0, .73, fz(.73) + .006); for (let i = 0; i < 4; i++) add(new THREE.SphereGeometry(.018, 6, 4), TN('#f6dc9e'), 0, .92 - i * .12, fz(.92 - i * .12) + .02); }
    if (T.k === 'shirt') { [-1, 1].forEach(s => { const c = add(new THREE.BoxGeometry(.1, .06, .02), TN('#ffffff'), .06 * s, .97, .14); c.rotation.z = .5 * s; }); for (let i = 0; i < 4; i++) add(new THREE.SphereGeometry(.015, 6, 4), TN('#ffffff'), 0, .9 - i * .11, fz(.9 - i * .11) + .01); }
    if (T.k === 'frill') { for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; add(new THREE.SphereGeometry(.045, 6, 4), TN('#ffffff'), Math.sin(a) * .16, .96, Math.cos(a) * .16); } P.collar.visible = false; }
    if (T.k === 'sailor') { add(new THREE.BoxGeometry(.36, .22, .02), TN('#2f3e6e'), 0, .88, -.21).rotation.x = .2; [-1, 1].forEach(s => { const f = add(new THREE.BoxGeometry(.05, .2, .02), TN('#2f3e6e'), .07 * s, .88, .19); f.rotation.z = .45 * s; }); add(new THREE.SphereGeometry(.05, 8, 6), TN('#e8534a'), 0, .84, fz(.84) + .03).scale.set(1.6, .8, .6); }
    if (T.k === 'jacket') { [-1, 1].forEach(s => { add(new THREE.BoxGeometry(.09, .07, .02), TN(T.c2), .09 * s, .82, fz(.82) + .005); const l = add(new THREE.BoxGeometry(.07, .2, .02), TN(T.c2), .07 * s, .9, fz(.9) + .004); l.rotation.z = -.35 * s; }); }
    if (T.k === 'coat') { add(new THREE.CylinderGeometry(.285, .34, .42, 14), m, 0, .3, 0); for (let i = 0; i < 3; i++) [-1, 1].forEach(s => add(new THREE.SphereGeometry(.02, 6, 4), TN('#3a2f3a'), .06 * s, .88 - i * .14, fz(.88 - i * .14) + .01)); }
    if (T.k === 'puffer') for (let i = 0; i < 4; i++) { const y = .56 + i * .12, t = add(new THREE.TorusGeometry(fz(y) + .005, .045, 6, 18), m, 0, y, 0); t.rotation.x = Math.PI / 2; }
    if (T.k === 'rain') for (let i = 0; i < 3; i++) add(new THREE.SphereGeometry(.022, 6, 4), TN('#2f6ab0'), 0, .88 - i * .14, fz(.88 - i * .14) + .01);
    if (T.k === 'dress') { add(new THREE.CylinderGeometry(.27, .44, .36, 18), m, 0, .33, 0); P.waist.material = m; }
    if (T.k === 'mama') { const r = add(new THREE.TorusGeometry(fz(.86) + .01, .025, 6, 18), TN('#ffffff'), 0, .86, 0); r.rotation.x = Math.PI / 2; add(new THREE.SphereGeometry(.05, 8, 6), TN('#ffffff'), 0, .86, fz(.86) + .04).scale.set(1.6, .8, .6); add(new THREE.CylinderGeometry(.28, .46, .46, 18), m, 0, .27, 0); P.waist.material = m; }
    if (T.k === 'hanbok') { const ch = TN(T.c2); add(new THREE.CylinderGeometry(fz(.86) + .02, .5, .86, 20), ch, 0, .43, 0); P.waist.material = ch; if (P.belly) P.belly.material = ch; add(new THREE.BoxGeometry(.03, .22, .02), TN('#d9534f'), .05, .82, fz(.86) + .03).rotation.z = .2; add(new THREE.BoxGeometry(.03, .18, .02), TN('#d9534f'), .1, .83, fz(.86) + .03).rotation.z = -.15; }
    if (T.k === 'bear') { P.legParts.forEach(l => l.material = m); P.waist.material = m; add(new THREE.SphereGeometry(.13, 10, 8), TN('#ead2b4'), 0, .7, fz(.7) - .06).scale.set(1, 1.2, .5); [-1, 1].forEach(s => add(new THREE.SphereGeometry(.1, 10, 8), m, .27 * s, .38, -.05, P.head)); }
    if (T.full && T.k !== 'bear' && T.k !== 'hanbok') P.legParts.forEach(l => l.material = skin);
  }
  // 하의 (원피스면 건너뛰어요)
  if (Bt && !(T && T.full)) {
    const m = CM(Bt.c, Bt.pat, Bt.c2); P.legParts.forEach(l => l.material = m); P.waist.material = m;
    if (Bt.k === 'wide') P.legParts.forEach(l => l.scale.set(1.45, 1, 1.45));
    if (Bt.k === 'slim') P.legParts.forEach(l => l.scale.set(.88, 1, .88));
    if (Bt.k === 'jog') P.legs.forEach(l => { const t = add(new THREE.TorusGeometry(.075, .025, 6, 12), TN(shade(Bt.c, -.15)), 0, -.33, 0, l); t.rotation.x = Math.PI / 2; });
    if (Bt.k === 'cargo') P.legs.forEach((l, i) => add(new THREE.BoxGeometry(.03, .1, .09), TN(shade(Bt.c, -.12)), (i ? 1 : -1) * .08, -.16, 0, l));
    if (Bt.k === 'shorts') P.legs.forEach((l, i) => { P.legParts[i].material = skin; add(new THREE.CylinderGeometry(.1, .1, .15, 10), m, 0, -.06, 0, l); });
    if (['skirt', 'long', 'tutu'].includes(Bt.k)) { P.legParts.forEach(l => l.material = skin); }
    if (Bt.k === 'skirt') add(new THREE.CylinderGeometry(.28, .4, .24, 18), m, 0, .38, 0);
    if (Bt.k === 'long') add(new THREE.CylinderGeometry(.28, .44, .42, 18), m, 0, .29, 0);
    if (Bt.k === 'tutu') { add(new THREE.CylinderGeometry(.29, .46, .12, 18), m, 0, .44, 0); add(new THREE.CylinderGeometry(.3, .5, .1, 18), TN(shade(Bt.c, .08)), 0, .36, 0); }
    if (Bt.k === 'overall') { add(new THREE.BoxGeometry(.24, .2, .02), m, 0, .66, fz(.66) + .006); [-1, 1].forEach(s => add(new THREE.BoxGeometry(.035, .32, .02), m, .08 * s, .84, fz(.84) + .008)); [-1, 1].forEach(s => add(new THREE.SphereGeometry(.02, 6, 4), TN('#f2c14e'), .08 * s, .74, fz(.74) + .03)); }
  }
  // 신발
  if (Sh) {
    const m = TN(Sh.c); P.feet.forEach(f => f.material = m);
    P.legs.forEach((l, i) => {
      if (['sneak', 'high'].includes(Sh.k)) { add(new THREE.BoxGeometry(.17, .025, .27), TN('#ffffff'), 0, -.445, .04, l); add(new THREE.BoxGeometry(.012, .035, .13), TN(Sh.c2), (i ? 1 : -1) * .1, -.39, .03, l); }
      if (Sh.k === 'high') add(new THREE.CylinderGeometry(.09, .1, .12, 10), m, 0, -.31, 0, l);
      if (Sh.k === 'rain') add(new THREE.CylinderGeometry(.095, .1, .24, 10), TN(Sh.c), 0, -.25, 0, l);
      if (Sh.k === 'boot') add(new THREE.CylinderGeometry(.09, .1, .16, 10), m, 0, -.29, 0, l);
      if (Sh.k === 'ugg') { add(new THREE.CylinderGeometry(.095, .1, .16, 10), m, 0, -.29, 0, l); const t = add(new THREE.TorusGeometry(.095, .035, 6, 12), TN(Sh.c2), 0, -.2, 0, l); t.rotation.x = Math.PI / 2; }
      if (Sh.k === 'mary') { const s = add(new THREE.TorusGeometry(.07, .012, 4, 10, Math.PI), TN(shade(Sh.c, -.2)), 0, -.36, .05, l); s.rotation.y = Math.PI / 2; }
      if (Sh.k === 'flat') add(new THREE.SphereGeometry(.035, 6, 4), TN(Sh.c2), 0, -.37, .15, l).scale.set(1.6, .7, .6);
      if (Sh.k === 'loafer') add(new THREE.BoxGeometry(.13, .02, .03), TN('#d9b48f'), 0, -.36, .1, l);
      if (Sh.k === 'sandal') { P.feet[i].material = skin; for (let k = 0; k < 2; k++) add(new THREE.BoxGeometry(.17, .02, .03), m, 0, -.37, .0 + k * .09, l); add(new THREE.BoxGeometry(.19, .025, .3), m, 0, -.445, .04, l); }
      if (Sh.k === 'bunny') [-1, 1].forEach(s => add(new THREE.SphereGeometry(.035, 6, 4), m, .035 * s, -.31, .1, l).scale.set(.7, 1.8, .6));
      if (Sh.k === 'bears') [-1, 1].forEach(s => add(new THREE.SphereGeometry(.03, 6, 4), m, .05 * s, -.33, .06, l));
      if (Sh.k === 'socks') { P.feet[i].material = TN('#ffffff'); add(new THREE.CylinderGeometry(.085, .085, .18, 10), patTex('stripe', '#ffffff', Sh.c2), 0, -.27, 0, l); }
    });
  }
  // 모자
  if (Ht) {
    const H = P.head, m = CM(Ht.c, Ht.pat, Ht.c2), c2 = TN(Ht.c2 || '#ffffff');
    if (Ht.k === 'beanie' || Ht.k === 'trapper') { add(new THREE.SphereGeometry(.45, 16, 10, 0, Math.PI * 2, 0, Math.PI * .5), m, 0, .1, -.02, H); const t = add(new THREE.TorusGeometry(.44, .06, 6, 20), Ht.k === 'beanie' ? m : c2, 0, .12, -.02, H); t.rotation.x = Math.PI / 2; if (Ht.k === 'beanie') add(new THREE.SphereGeometry(.12, 10, 8), c2, 0, .58, -.02, H); else [-1, 1].forEach(s => add(new THREE.BoxGeometry(.06, .3, .2), c2, .43 * s, -.05, -.02, H)); }
    if (Ht.k === 'bucket') { add(new THREE.CylinderGeometry(.36, .43, .3, 16), m, 0, .36, -.02, H); add(new THREE.CylinderGeometry(.6, .6, .03, 20), m, 0, .22, -.02, H); }
    if (Ht.k === 'cap') { add(new THREE.SphereGeometry(.45, 16, 10, 0, Math.PI * 2, 0, Math.PI * .5), m, 0, .12, -.02, H); add(new THREE.BoxGeometry(.42, .03, .3), m, 0, .14, .44, H).rotation.x = -.15; add(new THREE.SphereGeometry(.04, 6, 4), m, 0, .57, -.02, H); }
    if (Ht.k === 'beret') { const b = add(new THREE.SphereGeometry(.42, 16, 8), m, .06, .34, -.04, H); b.scale.set(1.05, .38, 1.05); b.rotation.z = -.2; add(new THREE.CylinderGeometry(.02, .02, .08, 6), m, .02, .52, -.04, H); }
    if (Ht.k === 'straw' || Ht.k === 'floppy') { add(new THREE.CylinderGeometry(.34, .4, .3, 16), m, 0, .38, -.02, H); add(new THREE.CylinderGeometry(Ht.k === 'floppy' ? .78 : .66, Ht.k === 'floppy' ? .78 : .66, .03, 24), m, 0, .25, -.02, H).rotation.x = Ht.k === 'floppy' ? .12 : 0; add(new THREE.CylinderGeometry(.405, .405, .08, 16), c2, 0, .28, -.02, H); }
    if (Ht.k === 'band' || Ht.k === 'bunny' || Ht.k === 'cat' || Ht.k === 'bearh') { const b = add(new THREE.TorusGeometry(.42, .03, 6, 20, Math.PI), m, 0, .02, .05, H); b.rotation.y = Math.PI / 2; b.rotation.x = -.35; }
    if (Ht.k === 'band') { [-1, 1].forEach(s => add(new THREE.SphereGeometry(.08, 8, 6), m, .24 + .08 * s, .36, .12, H).scale.set(1.3, .8, .6)); add(new THREE.SphereGeometry(.04, 6, 4), m, .24, .36, .15, H); }
    if (Ht.k === 'bunny') [-1, 1].forEach(s => { const e = add(new THREE.SphereGeometry(.08, 10, 8), m, .16 * s, .64, .05, H); e.scale.set(.7, 2.6, .5); e.rotation.z = -.15 * s; add(new THREE.SphereGeometry(.05, 8, 6), c2, .16 * s, .64, .085, H).scale.set(.6, 2.4, .3); });
    if (Ht.k === 'cat') [-1, 1].forEach(s => { const e = add(new THREE.ConeGeometry(.12, .2, 4), m, .24 * s, .46, .04, H); e.rotation.z = -.35 * s; });
    if (Ht.k === 'bearh') [-1, 1].forEach(s => { add(new THREE.SphereGeometry(.11, 10, 8), m, .27 * s, .38, .02, H); add(new THREE.SphereGeometry(.06, 8, 6), c2, .27 * s, .38, .08, H); });
    if (Ht.k === 'crown') { add(new THREE.CylinderGeometry(.24, .24, .12, 12, 1, true), m, 0, .46, -.02, H); for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; add(new THREE.ConeGeometry(.05, .14, 4), m, Math.sin(a) * .24, .58, -.02 + Math.cos(a) * .24, H); } add(new THREE.SphereGeometry(.04, 6, 4), TN('#e8534a'), 0, .47, .22, H); }
    if (Ht.k === 'flowers') for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; add(new THREE.SphereGeometry(i % 2 ? .05 : .065, 6, 4), i % 2 ? m : TN(['#f7a1b8', '#ffd166', '#ffffff', '#c9b4f0'][i / 2 % 4 | 0]), Math.sin(a) * .4, .26, -.02 + Math.cos(a) * .4, H); }
    if (Ht.k === 'bow') { [-1, 1].forEach(s => add(new THREE.SphereGeometry(.12, 10, 8), m, .13 * s, .36, -.3, H).scale.set(1.3, .9, .5)); add(new THREE.SphereGeometry(.06, 8, 6), m, 0, .36, -.32, H); }
    if (Ht.k === 'party') { add(new THREE.ConeGeometry(.2, .5, 16), m, .05, .62, -.02, H).rotation.z = -.12; add(new THREE.SphereGeometry(.06, 8, 6), TN('#ffffff'), .08, .88, -.02, H); }
    if (Ht.k === 'witch') { add(new THREE.CylinderGeometry(.66, .66, .03, 24), m, 0, .27, -.02, H); const c = add(new THREE.ConeGeometry(.3, .7, 16), m, 0, .62, -.06, H); c.rotation.x = -.2; add(new THREE.CylinderGeometry(.31, .31, .07, 16), TN('#f2c14e'), 0, .32, -.02, H); }
    if (Ht.k === 'chef') { add(new THREE.CylinderGeometry(.34, .34, .22, 16), m, 0, .36, -.02, H); [[0, .62, 0, .28], [-.18, .56, 0, .2], [.18, .56, 0, .2], [0, .56, .15, .2], [0, .56, -.18, .2]].forEach(([x, y, z, r]) => add(new THREE.SphereGeometry(r, 10, 8), m, x, y, z - .02, H)); }
    if (Ht.k === 'pins') [[.22, .3, .25], [.3, .2, .2], [-.24, .3, .24]].forEach(([x, y, z], i) => add(new THREE.SphereGeometry(.05, 6, 4), TN(['#ffd43b', '#f08aa0', '#7cc2a8'][i]), x, y, z, H).scale.set(1.4, .6, .5));
  }
  return Ht ? (['beanie', 'trapper', 'bucket', 'cap', 'straw', 'floppy', 'witch', 'chef', 'beret'].includes(Ht.k) ? 'cover' : true) : false;
}
function shade(hex, amt) { const c = new THREE.Color(hex); const h = {}; c.getHSL(h); c.setHSL(h.h, h.s, Math.max(0, Math.min(1, h.l + amt))); return '#' + c.getHexString(); }

function makePerson(o) {
  const g = new THREE.Group(); const parts = buildBody(o, g);
  if (SEASON === 'xmas' && parts.head && !parts.hasHat) { const hat = new THREE.Group(); mesh(new THREE.ConeGeometry(.34, .6, 14), TN('#e2423a'), 0, .3, 0, hat); const br = mesh(new THREE.TorusGeometry(.33, .07, 8, 18), TN('#ffffff'), 0, 0, 0, hat); br.rotation.x = Math.PI / 2; mesh(new THREE.SphereGeometry(.09, 8, 6), TN('#ffffff'), .12, .58, 0, hat); hat.position.set(0, .3, -.04); hat.rotation.set(-.25, 0, -.18); parts.head.add(hat); }
  g.traverse(m => { if (m.isMesh) m.castShadow = true; });
  scene.add(g);
  const el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<u></u><i></i>';
  const tag = el.querySelector('i'); tag.textContent = clean(o.name); if (o.cls) tag.className = o.cls;
  $('labels').appendChild(el);
  const P0 = { g, ...parts, el, walk: 0, emote: null, emoteT: 0, bubbleT: 0, sitH: 0, riding: false, bike: null, bikeColor: OUTFITS[parseLook(o.look).out][0] }; PEOPLE.add(P0); return P0;
}
const PEOPLE = new Set();
/* ---------- 👑 운영자 캐릭터: 천사 날개 · 금빛 링 · 조금 더 크게 ---------- */
const ADMINS = new Set();
async function loadAdmins() { if (!sb) return; try { const { data } = await sb.rpc('bv_admin_uids'); ADMINS.clear(); (data || []).forEach(r => ADMINS.add(typeof r === 'string' ? r : r.bv_admin_uids || Object.values(r)[0])); } catch { } if (me && myUid && ADMINS.has(myUid)) adminLook(me, myName); for (const v of peers.values()) if (ADMINS.has(v.u)) adminLook(v.p, v.name); }
const RESERVED_NAME = /(운영|관리자|관리인|콩알집|콩알팀|admin|manager|staff|운영진|매니저)/i;
const reservedName = n => RESERVED_NAME.test(String(n || '').replace(/[\s·ㆍ_.\-!?~]/g, ''));
// 운영자 옷: 어두운 바탕에 네온사인 줄이 무지개색으로 천천히 바뀌며 빛나요
const NEON_T = { t: 0, done: false };
function neonTick() { const t = performance.now() / 1000; if (Math.abs(t - NEON_T.t) < .03) return; NEON_T.t = t; NEON_T.done = true; NEON_SUIT.emissive.setHSL((t * .08) % 1, 1, .45); NEON_TUBES.forEach((m, i) => m.color.setHSL((t * .12 + i / 3) % 1, 1, .6)); }
const NEON_SUIT = new THREE.MeshStandardMaterial({ color: '#191329', emissive: '#7a2cff', emissiveIntensity: .35, roughness: .35, metalness: .3 });
const NEON_TUBES = ['#ff3fb4', '#2ff3ff', '#fff04a'].map(c => new THREE.MeshBasicMaterial({ color: c, toneMapped: false }));
function adminLook(p, name) {
  if (!p || p.admin) return; p.admin = true; p.g.scale.setScalar(1.25);
  const isHead = m => { let q = m; while (q && q !== p.g) { if (q === p.head) return true; q = q.parent; } return false; };
  const tm = p.body && p.body.material, bm = p.legs && p.legs[0] && p.legs[0].children[0] && p.legs[0].children[0].material;
  p.g.traverse(m => { if (m.isMesh && !isHead(m) && (m.material === tm || m.material === bm)) m.material = NEON_SUIT; });
  const tube = (r, y, mat, parent, tr = .028) => { const t = new THREE.Mesh(new THREE.TorusGeometry(r, tr, 6, 28), mat); t.rotation.x = Math.PI / 2; t.position.y = y; (parent || p.g).add(t); return t; };
  tube(.2, .95, NEON_TUBES[0]); tube(.245, .8, NEON_TUBES[1]); tube(.262, .64, NEON_TUBES[2]); tube(.285, .5, NEON_TUBES[0], null, .028);
  [-1, 1].forEach(sd => { const v = new THREE.Mesh(new THREE.BoxGeometry(.03, .5, .03), NEON_TUBES[1]); v.position.set(sd * .14, .72, .2); v.rotation.x = -.12; p.g.add(v); });
  (p.arms || []).forEach((a, k) => { tube(.07, -.08, NEON_TUBES[k ? 2 : 0], a, .018); tube(.064, -.3, NEON_TUBES[1], a, .018); });
  (p.legs || []).forEach((l, k) => { tube(.085, -.08, NEON_TUBES[k ? 0 : 2], l, .018); tube(.08, -.3, NEON_TUBES[1], l, .018); });
  p.neon = true;
  const tag = p.el && p.el.querySelector('i'); if (tag) { tag.textContent = '👑 ' + clean(name || '운영자'); tag.classList.add('admin'); }
}
function dropPerson(p) { PEOPLE.delete(p); if (p.g.parent) p.g.parent.remove(p.g); p.el.remove(); }
// 멀리 있는 사람은 그리지 않아요 (이름표도 원래 멀면 숨어요)
function personLOD() { const c = camera.position; for (const p of PEOPLE) { if (me && p.g === me.g) continue; if (!p.g.parent) { if (!p.el.isConnected) { PEOPLE.delete(p); continue; } if (p.lodOff) { p.lodOff = false; p.g.traverse(o => o.layers.enable(0)); } continue; } const e = p.g.matrixWorld.elements, d = Math.hypot(e[12] - c.x, e[13] - c.y, e[14] - c.z); if (!p.lodOff && d > 58) { p.lodOff = true; p.g.traverse(o => o.layers.disable(0)); } else if (p.lodOff && d < 52) { p.lodOff = false; p.g.traverse(o => o.layers.enable(0)); } } }
function say(p, text, ms = 4500) { const u = p.el.querySelector('u'); u.textContent = clean(text); clearTimeout(p.bubbleT); p.bubbleT = setTimeout(() => { u.textContent = ''; }, ms); }
function makeBike(col) {
  const b = new THREE.Group(), fm = TN(col), dk = TN('#3a3440'), wheels = [];
  [-.6, .6].forEach(z => { const w = new THREE.Group(); w.position.set(0, .33, z); const t = mesh(new THREE.TorusGeometry(.3, .045, 8, 20), dk, 0, 0, 0, w); t.rotation.y = Math.PI / 2; for (let k = 0; k < 3; k++) { const sp = mesh(new THREE.BoxGeometry(.02, .56, .02), TN('#cfc8d4'), 0, 0, 0, w); sp.rotation.x = k * Math.PI / 3; } b.add(w); wheels.push(w); });
  const bar = (a, c, r = .035) => { const v = new THREE.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]), m = mesh(new THREE.CylinderGeometry(r, r, v.length(), 6), fm, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2, b); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); };
  bar([0, .33, -.6], [0, .82, -.08]); bar([0, .82, -.08], [0, .98, .42]); bar([0, .82, -.08], [0, .36, .05]); bar([0, .36, .05], [0, .33, -.6]); bar([0, .36, .05], [0, .9, .42]); bar([0, .98, .42], [0, .33, .6]); bar([-.28, 1.12, .44], [.28, 1.12, .44], .03); bar([0, .98, .42], [0, 1.12, .44]);
  const seat = mesh(new THREE.BoxGeometry(.16, .06, .3), dk, 0, .86, -.1, b);
  mesh(new THREE.BoxGeometry(.34, .2, .26), TN('#e8c26e'), 0, .95, .62, b);
  b.userData.wheels = wheels; b.traverse(m => { if (m.isMesh) m.castShadow = true; }); return b;
}
function setRiding(p, on) { if (on && !p.bike) { p.bike = makeBike(p.bikeColor); p.g.add(p.bike); } if (p.bike) p.bike.visible = on; p.riding = on; }
function animPerson(p, dt, moving) {
  if (p.neon) neonTick();
  if (p.riding) {
    p.walk += dt * (moving ? 13 : 0); const s2 = Math.sin(p.walk) * .55;
    p.legs[0].rotation.x = -1.15 + s2; p.legs[1].rotation.x = -1.15 - s2;
    if (!p.emote) p.arms.forEach((a, i) => { a.rotation.x = -1.2; a.rotation.z = i ? -.2 : .2; });
    p.head.rotation.z = 0; p.g.position.y = .43;
    if (p.bike) { p.bike.position.y = -.43; if (moving) p.bike.userData.wheels.forEach(w => w.rotation.x += dt * 16); }
    if (p.emote) { p.emoteT += dt; if (p.emote === 'wave') { p.arms[1].rotation.z = -2.5 + Math.sin(p.emoteT * 14) * .4; p.arms[1].rotation.x = 0; } if (p.emoteT > 1.6) { p.emote = null; p.emoteT = 0; } }
    return;
  }
  if (p.sitH) {
    p.legs[0].rotation.x = p.legs[1].rotation.x = -1.5;
    if (!p.emote) { p.arms[0].rotation.x = p.arms[1].rotation.x = -.35; p.arms[0].rotation.z = .14; p.arms[1].rotation.z = -.14; }
    p.head.rotation.z = Math.sin(performance.now() / 1100) * .04;
    if (p.emote) { p.emoteT += dt; if (p.emote === 'wave') { p.arms[1].rotation.z = -2.5 + Math.sin(p.emoteT * 14) * .4; p.arms[1].rotation.x = 0; } if (p.emote === 'heart') { p.arms[0].rotation.z = 2.6; p.arms[1].rotation.z = -2.6; } if (p.emoteT > 1.6) { p.emote = null; p.emoteT = 0; } }
    p.g.position.y = p.sitH - .46; return;
  }
  p.walk += dt * (moving ? 10 : 0); const sw = moving ? Math.sin(p.walk) * .75 : 0;
  p.legs[0].rotation.x = sw; p.legs[1].rotation.x = -sw;
  if (!p.emote) { p.arms[0].rotation.x = -sw * .8; p.arms[1].rotation.x = sw * .8; p.arms[0].rotation.z = .14; p.arms[1].rotation.z = -.14; }
  p.head.rotation.z = moving ? Math.sin(p.walk * .5) * .05 : Math.sin(performance.now() / 900) * .03;
  let y = moving ? Math.abs(Math.sin(p.walk)) * .07 : 0;
  if (p.emote) {
    p.emoteT += dt; const t = p.emoteT;
    if (p.emote === 'wave') { p.arms[1].rotation.z = -2.5 + Math.sin(t * 14) * .4; p.arms[1].rotation.x = 0; }
    if (p.emote === 'jump') y += Math.max(0, Math.sin(t * Math.PI / .55)) * 1.1;
    if (p.emote === 'dance') { p.g.rotation.y += dt * 6; p.arms[0].rotation.z = 2.4 + Math.sin(t * 10) * .5; p.arms[1].rotation.z = -2.4 - Math.sin(t * 10) * .5; y += Math.abs(Math.sin(t * 8)) * .25; }
    if (p.emote === 'heart') { p.arms[0].rotation.z = 2.6; p.arms[1].rotation.z = -2.6; }
    if (t > (p.emote === 'dance' ? 2.4 : p.emote === 'jump' ? 1.1 : 1.6)) { p.emote = null; p.emoteT = 0; }
  }
  p.g.position.y = y;
}
function doEmote(p, e) { p.emote = e; p.emoteT = 0; if (e === 'heart') hearts(p.g.position, 8); }
const heartTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#ef7f9a'; g.font = '56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥', 32, 36); return new THREE.CanvasTexture(c); })();
const floaters = [];
function hearts(pos, n) { for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false, toneMapped: false })); s.scale.set(.5, .5, 1); s.position.set(pos.x + (Math.random() - .5), 1.8, pos.z + (Math.random() - .5)); s.userData = { t: -i * .08, vx: (Math.random() - .5) * .6 }; scene.add(s); floaters.push(s); } }

/* ---------- 선물·꾸미기 물건 ---------- */
const ITEMS = {
  brand: { n: '브랜드 옷', cat: 'brand', c: '#e8a7b6' },
  shoe: { n: '아기 신발', cat: 'gift', c: '#e8907c' }, bear: { n: '곰인형', cat: 'gift', c: '#cf9a70' }, rattle: { n: '딸랑이', cat: 'gift', c: '#8cc4af' },
  balloon: { n: '풍선', cat: 'gift', c: '#ec9fb6' }, flower: { n: '꽃다발', cat: 'gift', c: '#e8c26e' }, star: { n: '별 쿠션', cat: 'gift', c: '#f0c75a' },
  tulip: { n: '튤립 화단', cat: 'garden', c: '#e88aa0' }, sunflower: { n: '해바라기', cat: 'garden', c: '#e8c25a' }, sapling: { n: '작은 나무', cat: 'garden', c: '#6aa866' },
  bench: { n: '벤치', cat: 'garden', c: '#b07e57' }, lamp: { n: '정원등', cat: 'garden', c: '#f0d58a' }, stones: { n: '징검돌', cat: 'garden', c: '#b3ada2' },
  bunny: { n: '토끼 조각', cat: 'garden', c: '#efe8de' }, parasol: { n: '파라솔', cat: 'garden', c: '#86a0de' },
  plant: { n: '화분', cat: 'home', c: '#6aa866' }, shelf: { n: '책장', cat: 'home', c: '#a77b5a' }, toybox: { n: '장난감 상자', cat: 'home', c: '#e8907c' },
  rug: { n: '동그란 러그', cat: 'home', c: '#b3a0e0' }, lampf: { n: '스탠드', cat: 'home', c: '#f0d58a' }, rocking: { n: '흔들의자', cat: 'home', c: '#c79a6e' },
  babychair: { n: '아기 의자', cat: 'home', c: '#8cc4af' }, drawer: { n: '서랍장', cat: 'home', c: '#e3d4c0' },
  armchair: { n: '안락의자', cat: 'home', c: '#e8c88a' }, couch2: { n: '2인 소파', cat: 'home', c: '#8fa6dc' }, tablelow: { n: '낮은 테이블', cat: 'home', c: '#c9946c' }, lamptable: { n: '탁상 스탠드', cat: 'home', c: '#f0d58a' }, books: { n: '책 더미', cat: 'home', c: '#86a0de' }, framest: { n: '세워 두는 액자', cat: 'home', c: '#d8b25a' }, striperug: { n: '줄무늬 러그', cat: 'home', c: '#e8907c' }, pillow: { n: '쿠션', cat: 'home', c: '#f3c7cf' },
  starlamp: { n: '별빛 무드등', cat: 'starhome', c: '#f0c75a', cost: 3 }, starbear: { n: '별 곰인형', cat: 'starhome', c: '#c9b8f2', cost: 4 }, moonmobile: { n: '달 모빌', cat: 'starhome', c: '#fff3c8', cost: 5 },
  b_lantern: { n: '발리 등불', cat: 'beach', c: '#ffb347', cost: 2, d: '라탄으로 엮은 따뜻한 등' }, b_dream: { n: '드림캐처', cat: 'beach', c: '#c9b8f2', cost: 2, d: '좋은 꿈만 걸러 줘요' },
  b_surf: { n: '서핑보드', cat: 'beach', c: '#7fe8ff', cost: 3, d: '벽에 세워 두는 무지개 보드' }, b_palm: { n: '미니 야자수', cat: 'beach', c: '#4f9a5a', cost: 3, d: '화분에 심은 작은 야자수' },
  b_turtle: { n: '거북이 인형', cat: 'beach', c: '#8aa86a', cost: 3, d: '별빛 해변 거북이를 닮았어요' }, b_beanbag: { n: '해변 빈백', cat: 'beach', c: '#ff8fc8', cost: 3, d: '푹 꺼지는 폭신 의자' },
  b_shelllamp: { n: '조개 무드등', cat: 'beach', c: '#ffd2dc', cost: 4, d: '은은하게 빛나는 소라 등' }, b_hammock: { n: '해먹', cat: 'beach', c: '#ff8a5a', cost: 6, d: '흔들흔들 낮잠 자리' }
};
const isGift = k => ITEMS[k] && ITEMS[k].cat === 'gift';
function itemMesh(key, row) { const g = itemMesh0(key, row); if (KK_ITEMS[key]) kkSwap(g, KK_ITEMS[key]); return g; }
function itemMesh0(key, row) {
  if (key === 'brand') { const pi = row && productIndex[row.name]; const g0 = onesieMesh(pi ? pi.p : { color: '#f6efe4', pat: 'dot' }); g0.userData.brand = pi; return g0; }
  const g = new THREE.Group();
  const star = (r1, r2, d) => { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? r2 : r1, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: true, bevelSize: .05, bevelThickness: .05 }); };
  switch (key) {
    case 'shoe': [-.16, .16].forEach(x => { const s = mesh(new THREE.SphereGeometry(.16, 10, 8), S('#e8907c'), x, .1, 0, g); s.scale.set(.8, .6, 1.4); mesh(new THREE.CylinderGeometry(.1, .11, .12, 10), S('#f1e9de'), x, .2, -.08, g); }); break;
    case 'bear': [[0, .3, 0, .26], [0, .7, 0, .2], [-.14, .86, 0, .08], [.14, .86, 0, .08], [-.2, .3, .12, .09], [.2, .3, .12, .09]].forEach(([x, y, z, r]) => mesh(new THREE.SphereGeometry(r, 10, 8), S('#cf9a70'), x, y, z, g)); mesh(new THREE.SphereGeometry(.07, 8, 6), S('#ecd0b4'), 0, .66, .18, g); break;
    case 'rattle': mesh(new THREE.SphereGeometry(.2, 12, 10), S('#8cc4af'), 0, .55, 0, g); mesh(new THREE.CylinderGeometry(.05, .05, .4, 8), S('#e8907c'), 0, .25, 0, g); break;
    case 'balloon': [['#ec9fb6', -.25], ['#86a0de', .05], ['#e8c26e', .3]].forEach(([c, x], i) => { const b = mesh(new THREE.SphereGeometry(.26, 12, 10), S(c), x, 1.6 + i * .2, 0, g); b.scale.set(1, 1.2, 1); const st = mesh(new THREE.CylinderGeometry(.008, .008, 1.5 + i * .2, 3), S('#f1e9de'), x / 2, .75 + i * .1, 0, g); st.rotation.z = -x * .3; }); mesh(new THREE.BoxGeometry(.18, .12, .18), S('#b08a6c'), 0, .06, 0, g); break;
    case 'flower': [['#ec9fb6', -.1, 0], ['#e8c26e', .1, 0], ['#b3a0e0', 0, -.05]].forEach(([c, x, z], i) => mesh(new THREE.SphereGeometry(.13, 8, 6), S(c), x, .55 + (i === 2 ? .1 : 0), z, g)); { const w = mesh(new THREE.ConeGeometry(.2, .5, 8, 1, true), S('#f4ebdc', { side: THREE.DoubleSide }), 0, .3, 0, g); w.rotation.x = Math.PI; } break;
    case 'star': { const s = mesh(star(.38, .18, .18), S('#f0c75a'), 0, .42, 0, g); s.rotation.z = Math.PI; } break;
    case 'tulip': mesh(new THREE.BoxGeometry(1.4, .22, .7), M('#8a6044'), 0, .11, 0, g); mesh(new THREE.BoxGeometry(1.3, .05, .6), M('#5a4232'), 0, .23, 0, g);
      for (let i = 0; i < 8; i++) { const x = -.55 + (i % 4) * .37, z = i < 4 ? -.15 : .15; mesh(new THREE.CylinderGeometry(.015, .015, .35, 4), M('#5a8f4a'), x, .4, z, g); const b = mesh(new THREE.SphereGeometry(.09, 8, 6), S(['#e88aa0', '#e8c25a', '#f1e9de', '#b3a0e0'][i % 4]), x, .62, z, g); b.scale.set(1, 1.3, 1); } break;
    case 'sunflower': for (let i = 0; i < 3; i++) { const x = (i - 1) * .35; mesh(new THREE.CylinderGeometry(.03, .03, 1.4 + i * .1, 5), M('#5a8f4a'), x, .7, 0, g); const f = mesh(new THREE.CylinderGeometry(.28, .28, .05, 12), S('#e8c25a'), x, 1.45 + i * .05, .05, g); f.rotation.x = Math.PI / 2 - .3; const c = mesh(new THREE.CylinderGeometry(.13, .13, .07, 10), S('#6a4a2e'), x, 1.45 + i * .05, .08, g); c.rotation.x = Math.PI / 2 - .3; } break;
    case 'sapling': { const t = tree(0, 0, .55, '#6aa866', g, false); t.position.set(0, 0, 0); } break;
    case 'bench': mesh(new THREE.BoxGeometry(1.6, .1, .5), M('#b07e57'), 0, .45, 0, g); mesh(new THREE.BoxGeometry(1.6, .4, .08), M('#b07e57'), 0, .72, -.22, g); [-.65, .65].forEach(x => mesh(new THREE.BoxGeometry(.08, .45, .45), M('#6a4e3e'), x, .22, 0, g)); break;
    case 'lamp': mesh(new THREE.CylinderGeometry(.05, .07, 1.3, 8), M('#4a4450'), 0, .65, 0, g); mesh(new THREE.SphereGeometry(.18, 12, 10), S('#f6e2a6', { emissive: '#f0c060', emissiveIntensity: .9 }), 0, 1.4, 0, g); mesh(new THREE.ConeGeometry(.22, .14, 10), M('#4a4450'), 0, 1.6, 0, g); break;
    case 'stones': for (let i = 0; i < 4; i++) { const s = mesh(new THREE.CylinderGeometry(.25, .28, .06, 9), M('#b3ada2'), (i % 2 ? .15 : -.15), .03, -.9 + i * .6, g); s.rotation.y = i; } break;
    case 'bunny': mesh(new THREE.SphereGeometry(.26, 12, 10), S('#efe8de'), 0, .26, 0, g); mesh(new THREE.SphereGeometry(.18, 12, 10), S('#efe8de'), 0, .58, .1, g); [-1, 1].forEach(s => { const e = mesh(new THREE.SphereGeometry(.06, 8, 6), S('#efe8de'), .08 * s, .82, .06, g); e.scale.set(1, 3, 1); mesh(new THREE.SphereGeometry(.02, 6, 4), S('#3a2f3a'), .07 * s, .62, .26, g); }); mesh(new THREE.CylinderGeometry(.3, .34, .08, 12), M('#b3ada2'), 0, .02, 0, g); break;
    case 'parasol': mesh(new THREE.CylinderGeometry(.03, .03, 2, 6), M('#e7d9c2'), 0, 1, 0, g); mesh(new THREE.ConeGeometry(1.2, .5, 12), S('#86a0de'), 0, 2.1, 0, g); mesh(new THREE.CylinderGeometry(.45, .45, .05, 14), M('#f1e9de'), 0, .7, 0, g); mesh(new THREE.CylinderGeometry(.04, .04, .7, 6), M('#e7d9c2'), 0, .35, 0, g); break;
    case 'plant': mesh(new THREE.CylinderGeometry(.22, .17, .4, 10), M('#c98a6a'), 0, .2, 0, g); [[0, .65, 0, .3], [.15, .85, .05, .22], [-.15, .8, -.05, .2]].forEach(([x, y, z, r]) => mesh(new THREE.IcosahedronGeometry(r, 0), M('#5f9a5a'), x, y, z, g)); break;
    case 'shelf': mesh(new THREE.BoxGeometry(1.2, 1.6, .4), M('#a77b5a'), 0, .8, 0, g); for (let r = 0; r < 3; r++) for (let b = 0; b < 5; b++) mesh(new THREE.BoxGeometry(.14, .34, .28), M(['#e8907c', '#86a0de', '#e8c26e', '#8cc4af', '#b3a0e0'][(b + r) % 5]), -.4 + b * .2, .32 + r * .5, .05, g); break;
    case 'toybox': mesh(new THREE.BoxGeometry(.9, .55, .6), M('#e8907c'), 0, .28, 0, g); mesh(new THREE.BoxGeometry(.95, .08, .65), M('#f0c75a'), 0, .6, 0, g); [['#86a0de', -.3], ['#8cc4af', .05], ['#b3a0e0', .3]].forEach(([c, x], i) => mesh(new THREE.BoxGeometry(.2, .2, .2), M(c), x, .74 + (i % 2) * .05, .1, g)); break;
    case 'rug': mesh(new THREE.CylinderGeometry(1.1, 1.1, .03, 32), M('#b3a0e0'), 0, .015, 0, g); mesh(new THREE.CylinderGeometry(.7, .7, .035, 32), M('#d9cff0'), 0, .02, 0, g); break;
    case 'lampf': mesh(new THREE.CylinderGeometry(.18, .2, .05, 12), M('#4a4450'), 0, .03, 0, g); mesh(new THREE.CylinderGeometry(.025, .025, 1.5, 6), M('#4a4450'), 0, .78, 0, g); mesh(new THREE.CylinderGeometry(.18, .3, .32, 14, 1, true), S('#f6e2a6', { emissive: '#f0c060', emissiveIntensity: .6, side: THREE.DoubleSide }), 0, 1.55, 0, g); break;
    case 'rocking': { const sc = M('#c79a6e'); mesh(new THREE.BoxGeometry(.6, .07, .6), sc, 0, .45, 0, g); mesh(new THREE.BoxGeometry(.6, .7, .07), sc, 0, .82, -.27, g); [-.27, .27].forEach(x => { const r = mesh(new THREE.TorusGeometry(.5, .03, 6, 16, Math.PI * .5), sc, x, .5, 0, g); r.rotation.set(0, Math.PI / 2, Math.PI * .75); mesh(new THREE.BoxGeometry(.05, .4, .05), sc, x, .25, .2, g); mesh(new THREE.BoxGeometry(.05, .4, .05), sc, x, .25, -.2, g); }); } break;
    case 'babychair': mesh(new THREE.BoxGeometry(.5, .06, .5), M('#8cc4af'), 0, .9, 0, g); mesh(new THREE.BoxGeometry(.5, .5, .06), M('#8cc4af'), 0, 1.15, -.22, g); mesh(new THREE.BoxGeometry(.6, .05, .3), M('#f1e9de'), 0, 1.15, .3, g); [[-.25, -.25], [.25, -.25], [-.25, .25], [.25, .25]].forEach(([x, z]) => { const l = mesh(new THREE.CylinderGeometry(.03, .03, .95, 6), M('#e7d9c2'), x * 1.2, .45, z * 1.2, g); l.rotation.set(z * .3, 0, -x * .3); }); break;
    case 'drawer': mesh(new THREE.BoxGeometry(1, .9, .5), M('#e3d4c0'), 0, .45, 0, g); for (let r = 0; r < 3; r++) { mesh(new THREE.BoxGeometry(.9, .24, .02), M('#efe4d4'), 0, .16 + r * .28, .26, g); mesh(new THREE.SphereGeometry(.03, 6, 4), M('#b08a6c'), 0, .16 + r * .28, .28, g); } break;
    case 'starlamp': { mesh(new THREE.CylinderGeometry(.22, .28, .16, 16), M('#efe4d4'), 0, .08, 0, g); const st = mesh(star(.36, .16, .16), S('#ffe48a', { emissive: '#f0c040', emissiveIntensity: 1 }), 0, .55, -.08, g); st.rotation.z = Math.PI; const l = new THREE.PointLight('#ffe2a0', .5, 4, 2); l.position.y = .6; g.add(l); break; }
    case 'starbear': { [[0, .3, 0, .26], [0, .7, 0, .2], [-.14, .86, 0, .08], [.14, .86, 0, .08]].forEach(([x, y, z, r]) => mesh(new THREE.SphereGeometry(r, 10, 8), S('#c9b8f2'), x, y, z, g)); const st = mesh(star(.12, .05, .05), S('#ffe48a', { emissive: '#f0c040', emissiveIntensity: .8 }), 0, .32, .24, g); st.rotation.z = Math.PI; break; }
    case 'b_lantern': { mesh(new THREE.CylinderGeometry(.03, .05, 1.6, 6), M('#6a4a2a'), 0, .8, 0, g); mesh(new THREE.BoxGeometry(.5, .04, .04), M('#6a4a2a'), .22, 1.6, 0, g); const l = mesh(new THREE.SphereGeometry(.22, 10, 8), S('#ffcf7a', { emissive: '#ff9a3a', emissiveIntensity: .9 }), .42, 1.3, 0, g); l.scale.y = 1.3; const pl = new THREE.PointLight('#ffb060', .5, 4, 2); pl.position.set(.42, 1.3, 0); g.add(pl); break; }
    case 'b_dream': { mesh(new THREE.CylinderGeometry(.03, .05, 1.5, 6), M('#c99a7a'), 0, .75, 0, g); mesh(new THREE.TorusGeometry(.28, .025, 6, 20), M('#e8d2a8'), 0, 1.25, .04, g); for (let i = 0; i < 3; i++) { const f = mesh(new THREE.BoxGeometry(.06, .3, .01), M(['#c9b8f2', '#ff8fc8', '#7fe8ff'][i]), -.15 + i * .15, .82, .04, g); f.rotation.z = (i - 1) * .2; } break; }
    case 'b_surf': { const b = mesh(new THREE.BoxGeometry(.55, 2.2, .07), M('#7fe8ff'), 0, 1.08, 0, g); b.rotation.x = -.15; ['#ff8fc8', '#ffe14d', '#ff8a5a'].forEach((c, i) => { const s = mesh(new THREE.BoxGeometry(.56, .12, .075), M(c), 0, .7 + i * .2, -.02 + i * .03, g); s.rotation.x = -.15; }); break; }
    case 'b_palm': { mesh(new THREE.CylinderGeometry(.28, .22, .4, 10), M('#c98a5a'), 0, .2, 0, g); mesh(new THREE.CylinderGeometry(.05, .07, 1, 6), M('#a07850'), 0, .9, 0, g); for (let i = 0; i < 6; i++) { const lf = mesh(new THREE.BoxGeometry(.18, .02, .8), M(i % 2 ? '#3f8a4e' : '#5fa86a'), 0, 0, .35); const a = new THREE.Group(); a.add(lf); a.position.y = 1.4; a.rotation.set(.5, i / 6 * 6.28, 0); g.add(a); } break; }
    case 'b_turtle': { const s = mesh(new THREE.SphereGeometry(.32, 12, 8), S('#8aa86a'), 0, .2, 0, g); s.scale.set(1, .55, 1.15); mesh(new THREE.SphereGeometry(.13, 10, 8), S('#b8d08a'), 0, .22, .4, g); [[-.28, .2], [.28, .2], [-.22, -.24], [.22, -.24]].forEach(([x, z]) => mesh(new THREE.SphereGeometry(.09, 8, 6), S('#b8d08a'), x, .1, z, g)); [-.05, .05].forEach(x => mesh(new THREE.SphereGeometry(.02, 6, 4), M('#2b2a33'), x, .27, .51, g)); break; }
    case 'b_beanbag': { const b = mesh(new THREE.SphereGeometry(.55, 14, 10), S('#ff8fc8'), 0, .3, 0, g); b.scale.set(1, .55, 1.1); const bk = mesh(new THREE.SphereGeometry(.4, 12, 8), S('#ff8fc8'), 0, .55, -.3, g); bk.scale.set(1.1, .9, .6); break; }
    case 'b_shelllamp': { mesh(new THREE.CylinderGeometry(.18, .22, .1, 14), M('#e8d2a8'), 0, .05, 0, g); const sh = mesh(new THREE.ConeGeometry(.28, .6, 12, 1, true), S('#ffd2dc', { emissive: '#ff9ab8', emissiveIntensity: .7, side: THREE.DoubleSide }), 0, .4, 0, g); sh.rotation.z = .3; const pl = new THREE.PointLight('#ffc0d0', .45, 3.5, 2); pl.position.y = .45; g.add(pl); break; }
    case 'b_hammock': { [-1.1, 1.1].forEach(x => mesh(new THREE.CylinderGeometry(.05, .06, 1.4, 6), M('#6a4a2a'), x, .7, 0, g)); const n = mesh(new THREE.CylinderGeometry(.42, .42, 2.1, 12, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: '#ff8a5a', side: THREE.DoubleSide }), 0, .95, 0, g); n.rotation.set(Math.PI, 0, Math.PI / 2); break; }
    case 'moonmobile': { mesh(new THREE.CylinderGeometry(.04, .06, 1.8, 8), M('#c99a7a'), 0, .9, 0, g); mesh(new THREE.BoxGeometry(.9, .05, .05), M('#c99a7a'), .4, 1.8, 0, g); mesh(new THREE.TorusGeometry(.2, .07, 8, 20, Math.PI * 1.3), S('#fff3c8', { emissive: '#f6d890', emissiveIntensity: .5 }), .75, 1.45, 0, g); [[.55, 1.55], [.95, 1.6]].forEach(([x, y]) => { const st = mesh(star(.08, .035, .03), S('#ffe48a', { emissive: '#f0c040', emissiveIntensity: .8 }), x, y, 0, g); st.rotation.z = Math.PI; }); break; }
  }
  g.traverse(m => { if (m.isMesh) m.castShadow = true; }); return g;
}
const itemObjs = [];
function addItemObj(row, base) {
  const g = itemMesh(row.kind, row); const x = base.x + row.x, z = base.z + row.z;
  g.position.set(x, 0, z); g.rotation.y = row.rot || 0; scene.add(g);
  let el = null;
  if (isGift(row.kind) || row.kind === 'brand') { const pi = row.kind === 'brand' && productIndex[row.name]; el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<i class="gift"></i>'; el.querySelector('i').textContent = row.kind === 'brand' ? (pi ? pi.shop.brand : '브랜드') : clean(row.name); $('labels').appendChild(el); }
  const o = { row, g, el, x, z }; itemObjs.push(o); return o;
}
function dropItemObj(o) { scene.remove(o.g); if (o.el) o.el.remove(); const i = itemObjs.indexOf(o); if (i >= 0) itemObjs.splice(i, 1); }
const ITEM_COLS = 'id,house_id,kind,x,z,name,in_room,rot,owner,stored';
async function loadYardItems(ids) {
  if (!sb || !ids.length) return;
  const { data } = await sb.from('bv_gifts').select(ITEM_COLS).in('house_id', ids).eq('in_room', false).eq('stored', false).order('id').limit(3000);
  (data || []).forEach(r => { const rec = houses.get(r.house_id); if (!rec || rec.items.some(o => o.row.id === r.id)) return; rec.items.push(addItemObj(r, rec.pos)); });
  ids.filter(id => myHouses.has(id)).forEach(id => houseFlowers(houses.get(id)).catch(() => { }));
}
// 🌸 오늘의 콩알을 이어서 기록한 날만큼 집 앞 꽃밭에 꽃이 피어요 (최대 14송이)
async function houseFlowers(rec) {
  if (!rec || !sb || !myUid) return; const id = rec.data.id, now = Date.now() + 9 * 3600000, from = new Date(now - 15 * 86400000).toISOString().slice(0, 10);
  const { data } = await sb.from('bv_daily').select('day').eq('house_id', id).gte('day', from); const days = new Set((data || []).map(r => r.day));
  let streak = 0; for (let k = 0; k < 15; k++) { const d = new Date(now - k * 86400000).toISOString().slice(0, 10); if (days.has(d)) streak++; else if (k > 0) break; }
  const n = Math.min(14, streak); if (rec.flowerN === n) return; rec.flowerN = n;
  if (rec.flowerG) { rec.g.remove(rec.flowerG); rec.flowerG = null; } if (!n) return;
  const g = new THREE.Group(); rec.g.add(g); rec.flowerG = g;
  const cols = ['#ff8fa8', '#f9d36b', '#c7a4f0', '#ffffff', '#ff9f6b', '#9fd2ff', '#f6a8bd'], stem = M('#5e9c5a'), leaf = M('#7fb77a');
  mesh(new THREE.BoxGeometry(2.7, .16, .55), M('#8a6248'), -2.25, .08, D / 2 + .45, g); mesh(new THREE.BoxGeometry(2.7, .16, .55), M('#8a6248'), 2.25, .08, D / 2 + .45, g);
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, k = Math.floor(i / 2), x = side * (1.15 + k * .34), z = D / 2 + .38 + (k % 2) * .16, h = .62 + ((i * 37) % 10) / 30, c = cols[i % cols.length];
    mesh(new THREE.CylinderGeometry(.035, .04, h, 5), stem, x, h / 2 + .1, z, g);
    const lf = mesh(new THREE.SphereGeometry(.13, 6, 4), leaf, x + .1, .32, z, g); lf.scale.set(1, .4, .6);
    for (let p = 0; p < 5; p++) { const a = p / 5 * Math.PI * 2; mesh(new THREE.SphereGeometry(.1, 6, 4), S(c, { emissive: c, emissiveIntensity: .18 }), x + Math.cos(a) * .12, h + .14, z + Math.sin(a) * .12, g); }
    mesh(new THREE.SphereGeometry(.075, 6, 4), S('#f6c94a', { emissive: '#f6c94a', emissiveIntensity: .3 }), x, h + .17, z, g);
  }
  if (n >= 7) { const sg = signMesh([`🌸 ${streak}일째 기록 중`], 1.9, .42, '#fff8ec', '#c9614a'); sg.position.set(0, 2.55, D / 2 + .12); g.add(sg); }
}
async function reloadHouseItems(id) {
  const rec = houses.get(id); if (!rec) return;
  rec.items.forEach(dropItemObj); rec.items = [];
  await loadYardItems([id]);
  if (inRoom === rec) await loadRoomItems(rec);
}
let roomItems = [];
async function loadRoomItems(rec) {
  roomItems.forEach(dropItemObj); roomItems = [];
  if (!sb) return;
  const { data } = await sb.from('bv_gifts').select(ITEM_COLS).eq('house_id', rec.data.id).eq('in_room', true).eq('stored', false).order('id').limit(500);
  if (inRoom !== rec) return;
  (data || []).forEach(r => { r.x = Math.max(-RW + .6, Math.min(RW - .6, r.x)); r.z = Math.max(-RD + .6, Math.min(RD - .6, r.z)); roomItems.push(addItemObj(r, ROOM)); });
}

/* ---------- 나 ---------- */
const myHouses = new Map();
let village = 2027, me = null, myName = '방문자', myLook = '3110', mainHouse = null;
let zone = 'village';   // village | room | plaza

/* ---------- 조작: 조이스틱·방향키는 화면 기준, 화면을 끌면 돌아가요, 바닥을 톡 누르면 걸어가요 ---------- */
const keys = {};
addEventListener('keydown', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; keys[e.key.toLowerCase()] = true; });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
document.addEventListener('visibilitychange', () => { for (const k in keys) keys[k] = false; walkTo = null; });
const joy = $('joy'), knob = $('knob'); let jx = 0, jz = 0, jid = null;
joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); moveJoy(e); e.preventDefault(); });
joy.addEventListener('pointermove', e => { if (e.pointerId === jid) moveJoy(e); });
const endJoy = e => { if (e.pointerId !== jid) return; jid = null; jx = jz = 0; knob.style.transform = ''; };
joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy); joy.addEventListener('lostpointercapture', endJoy);
function moveJoy(e) { const r = joy.getBoundingClientRect(); let dx = e.clientX - r.left - r.width / 2, dz = e.clientY - r.top - r.height / 2; const d = Math.hypot(dx, dz), m = r.width / 2 - 14; if (d > m) { dx *= m / d; dz *= m / d; } knob.style.transform = `translate(${dx}px,${dz}px)`; jx = Math.abs(dx / m) < .15 ? 0 : dx / m; jz = Math.abs(dz / m) < .15 ? 0 : dz / m; walkTo = null; }
let camYaw = 0, camTilt = 1, zoom = 1;
let walkTo = null, walkBest = Infinity, walkT = 0;
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
const marker = mesh(new THREE.RingGeometry(.28, .4, 24), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8, toneMapped: false, depthWrite: false })); marker.rotation.x = -Math.PI / 2; marker.visible = false; scene.add(marker);
const tps = new Map(); let pd0 = 0, z0 = 1, drag = null;
canvas.addEventListener('pointerdown', e => {
  tps.set(e.pointerId, [e.clientX, e.clientY]);
  if (tps.size === 1) drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now(), moved: false, id: e.pointerId };
  else { drag = null; const [a, b] = [...tps.values()]; pd0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = zoom; }
});
canvas.addEventListener('pointermove', e => {
  if (!tps.has(e.pointerId)) return; tps.set(e.pointerId, [e.clientX, e.clientY]);
  if (tps.size === 2 && pd0) { const [a, b] = [...tps.values()]; zoom = Math.max(.6, Math.min(2.2, z0 * pd0 / Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])))); return; }
  if (drag && drag.id === e.pointerId && placing) {   // 놓기 중에는 한 손가락으로 끌면 물건이 따라와요 (화면은 안 돌아가요)
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) drag.moved = true;
    if (drag.moved) { ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(groundPlane, hit)) { if (!drag.off) drag.off = { x: placing.ghost.position.x - hit.x, z: placing.ghost.position.z - hit.z }; moveGhost(hit.x + drag.off.x, hit.z + drag.off.z); } }
    drag.lx = e.clientX; drag.ly = e.clientY; return;
  }
  if (drag && drag.id === e.pointerId) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
    if (drag.moved) { camYaw -= (e.clientX - drag.lx) * .0075; camTilt = Math.max(zone === 'room' || zone === 'shop' || zone === 'cafe' || ((zone === 'hotel' || zone === 'hroom') && !HR.look) ? .55 : -.9, Math.min(me && me.ride ? 2.6 : HR.look && zone === 'hroom' ? 2.3 : 1.6, camTilt + (e.clientY - drag.ly) * .0045)); }
    drag.lx = e.clientX; drag.ly = e.clientY;
  }
});
['pointerup', 'pointercancel'].forEach(t => canvas.addEventListener(t, e => {
  tps.delete(e.pointerId); if (tps.size < 2) pd0 = 0;
  const d = drag; if (!d || d.id !== e.pointerId) return; drag = null;
  if (t !== 'pointerup' || d.moved || performance.now() - d.t > 450 || !me) return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  if (editing && !placing) { pickItem(); return; }
  if (zone === 'shop') { const bh = ray.intersectObjects(SU.boards.map(b => b.pic)); if (bh.length && bh[0].object.userData.prod) { openProduct(curShop, bh[0].object.userData.prod); return; } }
  if ((zone === 'room' || zone === 'village') && !placing) { const pool = (zone === 'room' ? roomItems : itemObjs).filter(o => o.row.kind === 'brand' && o.g.userData.brand); const bh2 = ray.intersectObjects(pool.map(o => o.g), true); if (bh2.length) { let n = bh2[0].object; while (n && !n.userData.brand) n = n.parent; if (n) { openProduct(n.userData.brand.shop, n.userData.brand.p); return; } } }
  if (!placing && !editing) { const pv = peerAt(e.clientX, e.clientY); if (pv) { openWhisper(pv.u, pv.name || '이웃'); return; } }
  if (zone === 'room' && !placing && ray.intersectObject(MEM.screen).length) { openMemory(); return; }
  if (zone === 'room' && !placing) { const fh = ray.intersectObjects(RU.frames.map(f => f.pic)); if (fh.length) { openPhoto(fh[0].object.userData.slot); return; } }
  if (!ray.ray.intersectPlane(groundPlane, hit)) return;
  if (placing) { moveGhost(hit.x, hit.z); return; }
  standUp();
  const dx = hit.x - me.g.position.x, dz = hit.z - me.g.position.z, dist = Math.hypot(dx, dz);
  if (dist < .4) return;
  const k = dist > 16 ? 16 / dist : 1;
  walkTo = new THREE.Vector3(me.g.position.x + dx * k, 0, me.g.position.z + dz * k); walkBest = Infinity; walkT = 0;
  marker.position.set(walkTo.x, .05, walkTo.z); marker.visible = true; stopSwing();
}));
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(.6, Math.min(2.2, zoom * Math.exp(e.deltaY * .001))); }, { passive: false });
const stopWalk = () => { walkTo = null; marker.visible = false; };

/* ---------- 충돌 ---------- */
function blocked(x, z) {
  if (zone === 'plaza' && ROOF.on) return !roofWalkable(x, z);
  if (zone === 'shop') { const lx = x - SHOP.x, lz = z - SHOP.z; if (Math.abs(lx) > SHOP.w - .35 || Math.abs(lz) > SHOP.d - .35) return true; for (const b of SU.boxes) if (Math.abs(lx - b.x) < b.hx + .2 && Math.abs(lz - b.z) < b.hz + .2) return true; return false; }
  if (zone === 'air') return !airWalkable(x - AIR.x, z - AIR.z);
  if (zone === 'fly') return true;
  if (zone === 'hotel') return !hotelWalkable(x, z);
  if (zone === 'hroom') return !hroomWalkable(x, z);
  if (zone === 'aqua') return !aqWalkable(x, z);
  if (zone === 'beach') return BEACH.under ? !reefWalkable(x - BEACH.x, z - BEACH.z) : !beachWalkable(x - BEACH.x, z - BEACH.z);
  if (zone === 'zoo') { if (!zooWalkable(x - ZOO.x, z - ZOO.z)) return true; for (const q of zooSolids) if (Math.abs(x - q.x) < q.r + 1 && Math.abs(z - q.z) < q.r + 1 && Math.hypot(x - q.x, z - q.z) < q.r) return true; return false; }
  if (zone === 'cafe') { const lx = x - CAFE.x, lz = z - CAFE.z; if (Math.abs(lx) > CAFE.w - .35 || Math.abs(lz) > CAFE.d - .35) return true; for (const b of CU.boxes) if (Math.abs(lx - b.x) < b.hx + .2 && Math.abs(lz - b.z) < b.hz + .2) return true; if (CU.npc && Math.hypot(x - CU.npc.g.position.x, z - CU.npc.g.position.z) < .5) return true; return false; }
  if (zone === 'room') {
    const lx = x - ROOM.x, lz = z - ROOM.z;
    if (Math.abs(lx) > RW - .3 || Math.abs(lz) > RD - .3) return true;
    for (const b of RU.boxes) { if (b.crib && !RU.crib.visible) continue; if (Math.abs(lx - b.x) < b.hx + .2 && Math.abs(lz - b.z) < b.hz + .2) return true; }
    return false;
  }
  if (zone === 'plaza') {
    if (!streetWalkable(x - PLAZA.x, z - PLAZA.z)) return true;
    for (const s2 of plazaSolids) if (Math.abs(x - s2.x) < s2.r + 1 && Math.abs(z - s2.z) < s2.r + 1 && Math.hypot(x - s2.x, z - s2.z) < s2.r) return true;
    return false;
  }
  if (Math.abs(x) > WX - 1 || z < WZ0 + 1 || z > WZ1 - 1) return true;
  if (Math.hypot(x - POND.x, z - POND.z) < POND.r + .3) return true;
  for (const s of solids) if (Math.abs(x - s.x) < s.r + 1 && Math.abs(z - s.z) < s.r + 1 && Math.hypot(x - s.x, z - s.z) < s.r) return true;
  const rec = houseAt({ x, z }, .5);
  if (rec) {
    const l = local(rec, { x, z });
    if (Math.abs(l.x) < 3.3 && Math.abs(l.z) < D / 2 + .3) return true;
    if (Math.abs(l.z - (D / 2 + 7)) < .25 && Math.abs(l.x) < 5.75 && Math.abs(l.x) > 1.1) return true;
    if (Math.abs(Math.abs(l.x) - 5.7) < .25 && l.z > D / 2 && l.z < D / 2 + 7.1) return true;
    if (Math.hypot(l.x - 4.3, l.z - (D / 2 + 3.6)) < .45) return true;
  }
  return false;
}
function stepMove(p, dx, dz, sp, dt) {
  const len = Math.hypot(dx, dz); if (len < .01) return false;
  dx /= len; dz /= len; const nx = p.g.position.x + dx * sp * dt, nz = p.g.position.z + dz * sp * dt;
  if (!blocked(nx, nz) || blocked(p.g.position.x, p.g.position.z)) { p.g.position.x = nx; p.g.position.z = nz; } else if (!blocked(nx, p.g.position.z)) p.g.position.x = nx; else if (!blocked(p.g.position.x, nz)) p.g.position.z = nz; else return false;
  const ry = Math.atan2(dx, dz); let d = ry - p.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); p.g.rotation.y += d * Math.min(1, dt * 12);
  return true;
}

/* ---------- 근처에서 할 수 있는 것 ---------- */
let target = null, swinging = null, swingT = 0;
function stopSwing() { if (swinging) { swinging.swing.rotation.x = 0; swinging = null; me.sitH = 0; } }
// 앉을 수 있는 곳: 벤치, 소파, 식탁 의자, 흔들의자, 정원 벤치
/* ---------- 우리 집 강아지: 방 안을 돌아다니고, 다가가면 쓰다듬을 수 있어요 ---------- */
const RDOG = { g: null, x: 2, z: 0, tx: 2, tz: 0, wait: 2, walk: 0, jump: 0, sit: 0, follow: 0 };
function buildRoomDog() {
  const g = new THREE.Group(), W = '#fbf6ee', E = '#e9c9a8', K = '#2b2a33';
  const ball = (r, c, x, y, z, sx = 1, sy = 1, sz = 1) => { const m = mesh(new THREE.SphereGeometry(r, 16, 12), M(c), x, y, z, g); m.scale.set(sx, sy, sz); return m; };
  ball(.26, W, 0, .34, 0, 1, .9, 1.35);                       // 몸
  const head = new THREE.Group(); head.position.set(0, .62, .3); g.add(head);
  const hb = mesh(new THREE.SphereGeometry(.22, 18, 14), M(W), 0, 0, 0, head);
  mesh(new THREE.SphereGeometry(.1, 12, 10), M(W), 0, -.06, .17, head).scale.set(1.1, .8, .9);   // 주둥이
  mesh(new THREE.SphereGeometry(.035, 8, 6), M(K), 0, -.03, .26, head);                           // 코
  [-1, 1].forEach(sd => { mesh(new THREE.SphereGeometry(.035, 8, 6), M(K), sd * .085, .04, .18, head); mesh(new THREE.SphereGeometry(.012, 6, 4), M('#ffffff'), sd * .085 + .01, .055, .21, head);
    const ear = mesh(new THREE.SphereGeometry(.1, 12, 10), M(E), sd * .19, .02, -.02, head); ear.scale.set(.55, 1.15, .8); ear.rotation.z = sd * .35;
    mesh(new THREE.SphereGeometry(.035, 8, 6), M('#f6b8c0'), sd * .13, -.06, .15, head).scale.set(1, .6, .5); });                                   // 볼터치
  const tongue = mesh(new THREE.SphereGeometry(.035, 8, 6), M('#f08a96'), 0, -.12, .2, head); tongue.scale.set(1, .5, 1.3);
  const bow = mesh(new THREE.TorusGeometry(.13, .025, 6, 16), M('#e8907c'), 0, -.16, -.02, head); bow.rotation.x = Math.PI / 2 - .3;
  const legs = [[-.12, .17], [.12, .17], [-.12, -.2], [.12, -.2]].map(([x, z]) => { const l = mesh(new THREE.CylinderGeometry(.055, .06, .2, 8), M(W), x, .1, z, g); return l; });
  const tail = new THREE.Group(); tail.position.set(0, .45, -.32); g.add(tail); mesh(new THREE.SphereGeometry(.07, 10, 8), M(W), 0, .06, -.04, tail).scale.set(1, 1.6, 1);
  g.traverse(m => { if (m.isMesh) m.castShadow = true; });
  g.scale.setScalar(1.25); room.add(g); RDOG.g = g; RDOG.head = head; RDOG.tail = tail; RDOG.legs = legs; RDOG.tongue = tongue; g.position.set(RDOG.x, 0, RDOG.z);
  const el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<u></u><i class="fam">멍멍이</i>'; $('labels').appendChild(el); el.style.display = 'none'; RDOG.el = el;
}
function dogBark() { const ac = getAC(); if (!ac) return; const t = ac.currentTime + .02; [0, .22].forEach(d => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(620, t + d); o.frequency.exponentialRampToValueAtTime(260, t + d + .12); g.gain.setValueAtTime(0, t + d); g.gain.linearRampToValueAtTime(.16, t + d + .01); g.gain.exponentialRampToValueAtTime(.001, t + d + .15); o.connect(g); g.connect(ac.destination); o.start(t + d); o.stop(t + d + .17); }); }
function petDog() { ping('dog'); RDOG.jump = 1; RDOG.sit = 0; RDOG.wait = 2.5; dogBark(); hearts({ x: ROOM.x + RDOG.x, z: ROOM.z + RDOG.z }, 6); const u = RDOG.el.querySelector('u'); u.textContent = ['멍멍! 🐾', '꼬리 살랑살랑 💛', '헥헥 좋아요!', '아기 언제 와요? 🍼'][Math.floor(Math.random() * 4)]; clearTimeout(RDOG.bt); RDOG.bt = setTimeout(() => { u.textContent = ''; }, 2500); doEmote(me, 'heart'); }
function dogNear(p) { if (!RDOG.g) return null; const d = Math.hypot(p.x - (ROOM.x + RDOG.x), p.z - (ROOM.z + RDOG.z)); return d < 1.4 ? { k: 'bAct', label: '🐶 강아지 쓰다듬기', fn: petDog } : null; }
function roomDogFrame(dt) {
  const D0 = RDOG; if (!D0.g) return; const g = D0.g;
  const free = (x, z) => Math.abs(x) < RW - .9 && Math.abs(z) < RD - .9 && !blocked(ROOM.x + x, ROOM.z + z);
  const mp = me.g.position, mx = mp.x - ROOM.x, mz = mp.z - ROOM.z, dm = Math.hypot(mx - D0.x, mz - D0.z);
  D0.follow -= dt; if (D0.follow <= 0 && dm > 3.5 && Math.random() < dt * .08) { D0.tx = mx + (Math.random() - .5); D0.tz = mz + 1; D0.follow = 8; D0.wait = 0; }
  let moving = false;
  if (D0.wait > 0) D0.wait -= dt;
  else { const dx = D0.tx - D0.x, dz = D0.tz - D0.z, d = Math.hypot(dx, dz);
    if (d < .25 || (D0.follow > 0 && dm < 1.2)) { D0.wait = 2 + Math.random() * 4; D0.sit = Math.random() < .5 ? 1 : 0; for (let k = 0; k < 20; k++) { const x = (Math.random() * 2 - 1) * (RW - 1.5), z = (Math.random() * 2 - 1) * (RD - 1.5); if (free(x, z)) { D0.tx = x; D0.tz = z; break; } } }
    else { const sp = 1.4 * dt, nx = D0.x + dx / d * sp, nz = D0.z + dz / d * sp; if (free(nx, nz)) { D0.x = nx; D0.z = nz; moving = true; D0.sit = 0; } else { D0.wait = .5; D0.tx = D0.x + (Math.random() - .5) * 3; D0.tz = D0.z + (Math.random() - .5) * 3; } g.rotation.y = Math.atan2(dx, dz); } }
  if (!moving && D0.wait > 0 && dm < 2.2) g.rotation.y += (Math.atan2(mx - D0.x, mz - D0.z) - g.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI > 0 ? dt * 2 : -dt * 2;
  D0.walk += dt * (moving ? 12 : 0); const t = performance.now() / 1000;
  D0.legs.forEach((l, i) => { l.rotation.x = moving ? Math.sin(D0.walk + (i % 2 ? Math.PI : 0) + (i > 1 ? Math.PI : 0)) * .6 : 0; });
  D0.tail.rotation.z = Math.sin(t * (dm < 2.5 ? 16 : 6)) * .6; D0.tongue.visible = dm < 3 || moving;
  if (D0.jump > 0) D0.jump = Math.max(0, D0.jump - dt * 1.6);
  const hop = D0.jump > 0 ? Math.abs(Math.sin(D0.jump * Math.PI * 3)) * .35 : 0;
  g.position.set(D0.x, hop + (moving ? Math.abs(Math.sin(D0.walk)) * .03 : 0), D0.z);
  g.rotation.x = D0.sit && !moving ? -.25 : 0; D0.head.rotation.z = Math.sin(t * 1.3) * .12;
  RDOG.el.style.display = ''; placeLabel(RDOG.el, ROOM.x + D0.x, 1.05, ROOM.z + D0.z, 26);
}
/* ---------- 태어난 뒤: 집 안에서 같이 자라는 우리 아기 · 처음 기록 ---------- */
const RBABY = { g: null, x: 0, z: -.6, tx: 0, tz: -.6, wait: 2, walk: 0, stage: '', hug: 0 };
function babyStage(h) { const bi = h && h.born_on ? bornInfo(h) : null; if (!bi) return ''; return bi.days < 120 ? 'lie' : bi.days < 240 ? 'sit' : bi.days < 365 ? 'crawl' : 'walk'; }
function buildRoomBaby() {
  const g = new THREE.Group(), SK = '#f6d7c3', ON = '#a9c9e8';
  const ball = (r, c, x, y, z, p = g) => mesh(new THREE.SphereGeometry(r, 16, 12), M(c), x, y, z, p);
  const body = new THREE.Group(); g.add(body); RBABY.body = body;
  const tor = ball(.17, ON, 0, .2, 0, body); tor.scale.set(1, 1.15, .9);
  const head = new THREE.Group(); head.position.set(0, .46, 0); body.add(head); RBABY.head = head;
  ball(.17, SK, 0, 0, 0, head); ball(.07, '#5a3e2e', 0, .15, -.02, head).scale.set(1, .5, 1);
  [-1, 1].forEach(sd => { ball(.022, '#2b2a33', sd * .06, .01, .15, head); ball(.03, '#f3b0b0', sd * .1, -.04, .12, head).scale.set(1, .6, .5); ball(.035, SK, sd * .165, 0, 0, head); });
  ball(.02, '#e08a8a', 0, -.06, .155, head).scale.set(1.4, .6, .6);
  RBABY.arms = [-1, 1].map(sd => { const a = new THREE.Group(); a.position.set(sd * .17, .3, 0); body.add(a); ball(.055, ON, 0, -.07, 0, a).scale.set(1, 1.5, 1); ball(.045, SK, 0, -.16, 0, a); return a; });
  RBABY.legs = [-1, 1].map(sd => { const l = new THREE.Group(); l.position.set(sd * .08, .08, 0); body.add(l); ball(.06, ON, 0, -.04, 0, l).scale.set(1, 1.3, 1); ball(.05, '#ffffff', 0, -.1, .02, l); return l; });
  g.traverse(m => { if (m.isMesh) m.castShadow = true; }); room.add(g); RBABY.g = g;
  const el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<u></u><i class="fam"></i>'; $('labels').appendChild(el); el.style.display = 'none'; RBABY.el = el;
}
function babyGiggle() { const ac = getAC(); if (!ac) return; const t = ac.currentTime + .02; for (let k = 0; k < 4; k++) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(900 + Math.random() * 200, t + k * .11); o.frequency.exponentialRampToValueAtTime(700, t + k * .11 + .09); g.gain.setValueAtTime(0, t + k * .11); g.gain.linearRampToValueAtTime(.07, t + k * .11 + .01); g.gain.exponentialRampToValueAtTime(.001, t + k * .11 + .1); o.connect(g); g.connect(ac.destination); o.start(t + k * .11); o.stop(t + k * .11 + .11); } }
function hugBaby() { ping('baby'); RBABY.hug = 1.2; babyGiggle(); hearts({ x: ROOM.x + RBABY.wx, z: ROOM.z + RBABY.wz }, 8); doEmote(me, 'heart'); const st = RBABY.stage, u = RBABY.el.querySelector('u'); u.textContent = st === 'walk' ? ['엄마!', '아빠!', '까르르 🤭', '안아 줘!'][Math.floor(Math.random() * 4)] : st === 'lie' ? ['쌔근쌔근 😴', '옹알옹알', '방긋 ☺'][Math.floor(Math.random() * 3)] : ['까르르 🤭', '옹알옹알', '빠빠빠!'][Math.floor(Math.random() * 3)]; clearTimeout(RBABY.bt); RBABY.bt = setTimeout(() => { u.textContent = ''; }, 2600); }
function babyNear(p) { if (!RBABY.g || !RBABY.g.visible) return null; const d = Math.hypot(p.x - (ROOM.x + RBABY.wx), p.z - (ROOM.z + RBABY.wz)); return d < 1.6 ? { k: 'bAct', label: `👶 ${clean(inRoom.data.nick)} 안아 주기`, fn: hugBaby } : null; }
function roomBabyFrame(dt) {
  const h = inRoom && inRoom.data, st = babyStage(h);
  if (!st) { if (RBABY.g) { RBABY.g.visible = false; RBABY.el.style.display = 'none'; } if (RU.crib) RU.crib.visible = true; return; }
  if (!RBABY.g) buildRoomBaby(); const B = RBABY, g = B.g, t = performance.now() / 1000; g.visible = true;
  if (B.stage !== st) { B.stage = st; B.x = 0; B.z = -.6; B.tx = 0; B.tz = -.6; B.wait = 1; B.el.querySelector('i').textContent = h.nick; }
  let moving = false; g.rotation.set(0, 0, 0); B.body.rotation.set(0, 0, 0); B.body.position.set(0, 0, 0);
  B.arms.forEach(a => a.rotation.set(0, 0, 0)); B.legs.forEach(l => l.rotation.set(0, 0, 0));
  if (st === 'lie') {   // 아기 침대에 누워 버둥버둥
    B.x = -7.2; B.z = -5.8; g.position.set(B.x, 1.02, B.z); B.body.rotation.x = -Math.PI / 2; B.body.position.z = -.2;
    B.arms.forEach((a, i) => a.rotation.z = (i ? -1 : 1) * (.6 + Math.sin(t * 3 + i) * .4)); B.legs.forEach((l, i) => l.rotation.x = Math.sin(t * 4 + i * 2) * .5);
    g.rotation.y = Math.PI / 2;
  } else if (st === 'sit') {   // 러그 위에 앉아 까딱까딱
    B.x = 0; B.z = -.6; g.position.set(B.x, 0, B.z); B.legs.forEach(l => l.rotation.x = -Math.PI / 2); B.body.position.y = -.02; B.body.rotation.z = Math.sin(t * 1.6) * .08;
    B.arms.forEach((a, i) => a.rotation.x = -.6 + Math.sin(t * 5 + i * 3) * .5); g.rotation.y = Math.atan2(me.g.position.x - ROOM.x - B.x, me.g.position.z - ROOM.z - B.z);
  } else {   // 기어 다니거나 아장아장 걸어요 (러그 근처)
    const free = (x, z) => Math.abs(x) < 4 && z > -4 && z < 1.4 && !blocked(ROOM.x + x, ROOM.z + z);
    if (B.wait > 0) B.wait -= dt; else { const dx = B.tx - B.x, dz = B.tz - B.z, d = Math.hypot(dx, dz);
      if (d < .2) { B.wait = 1.5 + Math.random() * 3; for (let k = 0; k < 15; k++) { const x = (Math.random() * 2 - 1) * 3, z = -3.5 + Math.random() * 4.5; if (free(x, z)) { B.tx = x; B.tz = z; break; } } }
      else { const sp = (st === 'crawl' ? .35 : .5) * dt, nx = B.x + dx / d * sp, nz = B.z + dz / d * sp; if (free(nx, nz)) { B.x = nx; B.z = nz; moving = true; } else B.wait = .4, B.tx = B.x, B.tz = B.z; g.userData.ry = Math.atan2(dx, dz); } }
    B.walk += dt * (moving ? 7 : 0); g.rotation.y = g.userData.ry || 0;
    if (st === 'crawl') { B.body.rotation.x = Math.PI / 2 * .85; B.body.position.set(0, .14, -.18); B.arms.forEach((a, i) => a.rotation.x = -1.2 + Math.sin(B.walk + i * Math.PI) * .5); B.legs.forEach((l, i) => l.rotation.x = 1.3 + Math.sin(B.walk + i * Math.PI + 1) * .4); B.head.rotation.x = -1.1; }
    else { B.body.rotation.z = Math.sin(B.walk) * .12; B.legs.forEach((l, i) => l.rotation.x = Math.sin(B.walk + i * Math.PI) * .5); B.arms.forEach((a, i) => { a.rotation.z = (i ? -1 : 1) * .9; a.rotation.x = Math.sin(B.walk + i) * .3; }); }
    g.position.set(B.x, moving ? Math.abs(Math.sin(B.walk)) * .02 : 0, B.z);
  }
  if (st !== 'crawl') B.head.rotation.x = Math.sin(t * .9) * .08;
  if (B.hug > 0) { B.hug -= dt; g.position.y += Math.abs(Math.sin(B.hug * 8)) * .15; }
  g.scale.setScalar(st === 'walk' ? 2 : st === 'crawl' ? 1.8 : st === 'sit' ? 1.8 : 1.6);
  B.wx = st === 'lie' ? -7.2 : B.x; B.wz = st === 'lie' ? -4.6 : B.z;
  B.el.style.display = ''; placeLabel(B.el, ROOM.x + (st === 'lie' ? -7.2 : B.x), st === 'lie' ? 1.8 : 1.05, ROOM.z + (st === 'lie' ? -5.8 : B.z), 26);
}
// 처음 기록
const FIRSTS = [['smile', '첫 웃음', '😊'], ['roll', '첫 뒤집기', '🔄'], ['tooth', '첫 이', '🦷'], ['sit', '혼자 앉기', '🧸'], ['crawl', '첫 기어가기', '🐛'], ['food', '첫 이유식', '🥣'], ['stand', '잡고 서기', '🧍'], ['walk', '첫 걸음', '👣'], ['mama', '첫 "엄마"', '💬'], ['papa', '첫 "아빠"', '💬']];
async function openFirsts() { ping('firsts');
  const rec = inRoom; if (!rec || !sb) return; const h = rec.data, id = h.id, mm = myHouses.get(id), can = mm && !mm.is_friend;
  if (!h.born_on) { toast(`${h.nick}${josa(h.nick, '이가', '가')} 태어나면 첫 웃음, 첫 걸음 같은 "처음"을 기록할 수 있어요 ⭐`, 3600); return; }
  const ov = popup('firsts', `<header><b>⭐ ${clean(h.nick)}의 처음 기록</b><button type="button" data-x>닫기</button></header><p class="sub">처음 해낸 날을 남겨요. 기록하면 가족 대화방에 소식이 가고, 추억 극장에도 나와요.</p><div id="fsList" style="display:grid;gap:8px"><p class="sub">불러오는 중…</p></div>`);
  const { data, error } = await sb.from('bv_firsts').select('id,kind,day,note,name').eq('house_id', id); if (error) { ov.querySelector('#fsList').innerHTML = '<p class="sub">불러오지 못했어요</p>'; return; }
  const got = new Map((data || []).map(r => [r.kind, r])), L = ov.querySelector('#fsList'); L.innerHTML = '';
  FIRSTS.forEach(([k, n, e]) => {
    const r = got.get(k), d = document.createElement('div'); d.className = 'wi' + (r ? '' : ' hid');
    const top = document.createElement('small'); top.textContent = r ? `${e} ${n} · ${r.day.replace(/-/g, '.')} · ${r.name}` : `${e} ${n} · 아직이에요`; d.appendChild(top);
    if (r && r.note) { const p = document.createElement('div'); p.textContent = r.note; p.style.font = '15px "Gowun Dodum",sans-serif'; d.appendChild(p); }
    if (can) { const row = document.createElement('div'); row.className = 'row'; const di = document.createElement('input'); di.type = 'date'; di.value = r ? r.day : kstDay(); di.max = kstDay(); di.style.cssText = 'border:1px solid #e6dccb;border-radius:10px;padding:5px 8px;font:14px sans-serif';
      const ni = document.createElement('input'); ni.maxLength = 100; ni.placeholder = '한 줄 메모 (선택)'; ni.value = r ? r.note : ''; ni.style.cssText = 'flex:1;min-width:120px;border:1px solid #e6dccb;border-radius:10px;padding:6px 8px;font:14px "Gowun Dodum",sans-serif';
      const b = document.createElement('button'); b.type = 'button'; b.textContent = r ? '고치기' : '⭐ 기록하기';
      b.onclick = async () => { const note = clean(ni.value.trim()).slice(0, 100), day = di.value; if (!day) { toast('날짜를 골라 주세요'); return; }
        const q = r ? sb.from('bv_firsts').update({ day, note }).eq('id', r.id) : sb.from('bv_firsts').insert({ house_id: id, kind: k, day, note }); const { error } = await q; if (error) { toast(errText(error, '기록하지 못했어요')); return; }
        if (!r) { hearts(me.g.position, 10); doEmote(me, 'jump'); try { await sb.from('bv_famchat').insert({ house_id: id, body: `🎉 ${h.nick} ${n}! (${day.replace(/-/g, '.')})${note ? ' ' + note : ''}`.slice(0, 300) }); } catch { } toast(`⭐ ${n} 기록했어요! 가족에게 알렸어요`, 3000); }
        else toast('고쳤어요'); ov.remove(); openFirsts(); memBuild(rec); };
      row.append(di, ni, b); d.appendChild(row); }
    L.appendChild(d);
  });
}
/* ---------- 이번 주의 한 장: 방 안 책 한 권 (빈칸이 있어도 괜찮아요) ---------- */
const WBOOK = { g: null, cv: null, tex: null, rec: null };
function buildWeekBook() {
  const g = new THREE.Group(); TB(g, 0, .45, 0, .7, .9, .5, '#c9946c'); TB(g, 0, .92, -.05, .76, .06, .56, '#a77b5a');
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 320; const tex = new THREE.CanvasTexture(cv);
  const book = mesh(new THREE.BoxGeometry(.56, .7, .06), [M('#e8a7b6'), M('#e8a7b6'), M('#f6efe4'), M('#f6efe4'), new THREE.MeshStandardMaterial({ map: tex }), M('#e8a7b6')], 0, 1.3, 0, g); book.rotation.x = -.35;
  g.scale.setScalar(1.8); g.position.set(3.4, 0, -3.4); room.add(g); RU.boxes.push({ x: 3.4, z: -3.4, hx: .7, hz: .55 });
  // 잘 보이게: 바닥 빛 동그라미 · 둥실 간판 · 반짝이
  const glow = new THREE.Mesh(new THREE.CircleGeometry(1.15, 32), new THREE.MeshBasicMaterial({ color: '#ffd6e2', transparent: true, opacity: .55, depthWrite: false, toneMapped: false }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(3.4, .03, -3.4); room.add(glow);
  const sign = signMesh(['📖 이번 주의 한 장'], 2.3, .55, '#e2826b', '#fff8ec'); sign.position.set(3.4, 2.75, -3.4); room.add(sign);
  const sp = new THREE.Group(); sp.position.set(3.4, 0, -3.4); room.add(sp);
  for (let k = 0; k < 7; k++) mesh(new THREE.OctahedronGeometry(.07 + (k % 2) * .03), new THREE.MeshBasicMaterial({ color: ['#fff3b0', '#ffd0dc', '#ffffff'][k % 3], toneMapped: false }), Math.cos(k * .9) * .75, 1.6 + (k % 3) * .35, Math.sin(k * .9) * .75, sp);
  WBOOK.g = g; WBOOK.cv = cv; WBOOK.tex = tex; WBOOK.sign = sign; WBOOK.sp = sp; WBOOK.glow = glow; drawWeekCover(null, 0, 0);
}
function drawWeekCover(img, n, wk) {
  const x = WBOOK.cv.getContext('2d'); x.fillStyle = '#f6e1e6'; x.fillRect(0, 0, 256, 320); x.fillStyle = '#5a3e4e'; x.textAlign = 'center'; x.font = '28px "Jua", sans-serif'; x.fillText('이번 주의 한 장', 128, 40);
  x.fillStyle = '#fffaf2'; x.fillRect(38, 58, 180, 180);
  if (img) { const s = Math.max(172 / img.width, 172 / img.height), w = img.width * s, h = img.height * s; x.save(); x.beginPath(); x.rect(42, 62, 172, 172); x.clip(); x.drawImage(img, 128 - w / 2, 148 - h / 2, w, h); x.restore(); }
  else { x.fillStyle = '#e8c9cf'; x.font = '64px sans-serif'; x.fillText('📷', 128, 170); }
  x.fillStyle = '#5a3e4e'; x.font = '22px "Jua", sans-serif'; x.fillText(n ? `벌써 ${n}번 기록했어요` : '첫 한 장을 남겨 봐요', 128, 274); if (wk) { x.font = '18px "Jua", sans-serif'; x.fillStyle = '#9a6e7e'; x.fillText(`지금 ${wk}주`, 128, 302); }
  WBOOK.tex.needsUpdate = true;
}
function weekBookFrame(dt) {
  if (!WBOOK.g) return; const t = performance.now() / 1000;
  WBOOK.sign.position.y = 2.75 + Math.sin(t * 2) * .08; WBOOK.sign.rotation.y = Math.sin(t * .7) * .15;
  WBOOK.sp.rotation.y += dt * .8; WBOOK.sp.children.forEach((m, k) => { m.rotation.y += dt * 3; m.scale.setScalar(.7 + Math.abs(Math.sin(t * 2.4 + k)) * .6); });
  WBOOK.glow.material.opacity = .38 + Math.sin(t * 2.2) * .17;
}
async function weekBookRows(id) { const { data } = await sb.from('bv_album').select('id,path,slot_week,created_at').eq('house_id', id).not('slot_week', 'is', null).order('slot_week'); return data || []; }
async function refreshWeekBook(rec) {
  if (!WBOOK.g) buildWeekBook(); WBOOK.rec = rec; if (!sb || !myUid) return; const wk = weekInfo(rec.data.due).w;
  const rows = await weekBookRows(rec.data.id); if (WBOOK.rec !== rec) return; const last = rows[rows.length - 1];
  if (!last) { drawWeekCover(null, 0, rec.data.born_on ? 0 : wk); if (myHouses.has(rec.data.id)) setTimeout(() => { if (zone === 'room' && WBOOK.rec === rec) toastOnce('wbook', '📖 오른쪽 안쪽에 반짝이는 \'이번 주의 한 장\' 책이 있어요. 한 주에 사진 한 장이면 돼요!', 4500); }, 4800); return; }
  const url = await signedUrl(last.path); const img = url ? await loadImg(url) : null; if (WBOOK.rec === rec) drawWeekCover(img, new Set(rows.map(r => r.slot_week)).size, rec.data.born_on ? 0 : wk);
}
// 주차를 누르면: 그 주에 올린 사진 전부 · 대표 사진 고르기 · 잘못 올린 사진 지우기
async function openWeekDetail(rec, w) {
  const h = rec.data, id = h.id, can = myHouses.has(id), par = isParent(id), nowW = Math.min(40, weekInfo(h.due).w), last = h.born_on ? 40 : Math.max(4, nowW);
  const ov = popup('wbook', `<header><button type="button" class="ghost" id="wdBack" style="min-height:36px;padding:0 12px">← 주수</button><b style="flex:1;text-align:center">📖 ${w}주의 사진</b><button type="button" data-x>닫기</button></header><p class="sub">⭐ 표시가 <b>${w}주의 한 장</b>이에요. 다른 사진을 대표로 고르거나, 잘못 올린 사진은 지울 수 있어요.</p><div class="wdgrid" id="wdGrid"><p class="sub">불러오는 중…</p></div>${can && w <= last ? '<div class="nb" style="margin-top:10px"><button type="button" class="primary" id="wdUp" style="width:100%">📷 이 주에 사진 올리기</button></div>' : ''}`);
  ov.querySelector('#wdBack').onclick = () => { ov.remove(); openWeekBook(); };
  const up = ov.querySelector('#wdUp'); if (up) up.onclick = () => { ov.remove(); openUpload({ week: w, after: () => openWeekDetail(rec, w) }); };
  const { data, error } = await sb.from('bv_album').select('id,path,caption,week,slot_week,owner,created_at').eq('house_id', id).or(`slot_week.eq.${w},week.eq.${w}`).order('created_at', { ascending: false }).limit(100);
  const G = ov.querySelector('#wdGrid'); if (error) { G.innerHTML = '<p class="sub">불러오지 못했어요</p>'; return; }
  const rows = data || []; G.innerHTML = rows.length ? '' : `<p class="sub" style="grid-column:1/-1">${w}주에 올린 사진이 아직 없어요.${can && w <= last ? ' 아래 버튼으로 한 장 남겨 보세요.' : ''}</p>`;
  const repId = (rows.find(r => r.slot_week === w) || {}).id;
  const refresh = () => { memBuild(rec); loadPhotos(rec); try { refreshWeekBook(rec); } catch { } broadcast('photo', { h: id }); };
  rows.forEach(r => {
    const f = document.createElement('figure'); f.className = 'wdph' + (r.id === repId ? ' rep' : '');
    const img = document.createElement('img'); img.alt = r.caption || `${w}주 사진`; img.loading = 'lazy'; signedUrl(r.path).then(u => { if (u) img.src = u; });
    img.onclick = () => { if (!img.src) return; $('pvImg').src = img.src; $('pvImg').hidden = false; $('pvEmpty').hidden = true; $('pvCap').textContent = r.caption || `${w}주 사진`; $('pvPick').hidden = true; $('pvRemove').hidden = true; $('pvCapIn').hidden = true; $('photoView').hidden = false; };
    const cap = document.createElement('figcaption'); cap.textContent = (r.id === repId ? '⭐ 이번 주의 한 장' : '') + (r.caption && r.caption !== `${w}주의 한 장` ? (r.id === repId ? ' · ' : '') + r.caption : ''); f.append(img, cap);
    const act = document.createElement('div'); act.className = 'wdact';
    if (can && r.id !== repId) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '⭐ 대표로'; b.onclick = async () => { const { error: e2 } = await sb.rpc('bv_set_week_photo', { p_id: r.id, p_week: w }); if (e2) { toast(errText(e2, '고르지 못했어요')); return; } toast(`⭐ ${w}주의 한 장을 바꿨어요`); refresh(); openWeekDetail(rec, w); }; act.appendChild(b); }
    if (can && r.id === repId) { const b = document.createElement('button'); b.type = 'button'; b.textContent = '대표에서 빼기'; b.onclick = async () => { const { error: e2 } = await sb.rpc('bv_set_week_photo', { p_id: r.id, p_week: null }); if (e2) { toast(errText(e2, '빼지 못했어요')); return; } toast('대표에서 뺐어요. 사진은 앨범에 그대로 있어요'); refresh(); openWeekDetail(rec, w); }; act.appendChild(b); }
    if (r.owner === myUid || par) { const x = document.createElement('button'); x.type = 'button'; x.className = 'del'; x.textContent = '🗑 지우기'; x.onclick = async () => { if (x.dataset.sure !== '1') { x.dataset.sure = '1'; x.textContent = '정말 지울까요?'; setTimeout(() => { if (x.isConnected) { x.dataset.sure = ''; x.textContent = '🗑 지우기'; } }, 3500); return; }
        const { error: e2 } = await sb.from('bv_album').delete().eq('id', r.id); if (e2) { toast('지우지 못했어요'); return; } sb.storage.from('bv-photos').remove([r.path]); toast('사진을 지웠어요'); refresh(); openWeekDetail(rec, w); }; act.appendChild(x); }
    if (act.children.length) f.appendChild(act); G.appendChild(f);
  });
}
async function openWeekBook() { ping('weekbook');
  const rec = inRoom; if (!rec || !sb) return; const h = rec.data, id = h.id, mm = myHouses.get(id), can = !!mm, nowW = Math.min(40, weekInfo(h.due).w), last = h.born_on ? 40 : Math.max(4, nowW);
  const ov = popup('wbook', `<header><b>📖 ${clean(h.nick)} · 이번 주의 한 장</b><button type="button" data-x>닫기</button></header><p class="sub">그 주를 대표하는 사진 한 장이면 돼요. 배 사진, 초음파, 그날의 일상 무엇이든 좋아요. 빈칸이 있어도 괜찮아요.</p><div class="wkgrid" id="wkGrid"></div><div class="nb" style="display:flex;gap:8px"><button type="button" class="go2" id="wkPlay" style="flex:1">▶ 모아 보기</button></div><input type="file" id="wkFile" accept="image/*" hidden>`);
  const G = ov.querySelector('#wkGrid'), rows = await weekBookRows(id), by = new Map(); rows.forEach(r => { if (!by.has(r.slot_week)) by.set(r.slot_week, r); });
  let pick = 0; const file = ov.querySelector('#wkFile');
  const cnt = new Map(); { const { data: al } = await sb.from('bv_album').select('week,slot_week').eq('house_id', id).limit(2000); (al || []).forEach(a => { const ks = new Set([a.week, a.slot_week].filter(Boolean)); ks.forEach(k => cnt.set(k, (cnt.get(k) || 0) + 1)); }); }
  for (let w = 4; w <= 40; w++) {
    const r = by.get(w), n = cnt.get(w) || 0, b = document.createElement('button'); b.type = 'button'; b.className = 'wk' + (w === nowW && !h.born_on ? ' now' : '') + (w > last ? ' later' : ''); b.innerHTML = `<span>${w}주</span>${n ? `<em class="wkn">📷${n}</em>` : ''}`;
    if (r) signedUrl(r.path).then(u => { if (u) { b.style.backgroundImage = `url("${u}")`; b.classList.add('has'); } });
    b.onclick = () => { if (w > last && !n) { toast('아직 오지 않은 주예요'); return; } ov.remove(); openWeekDetail(rec, w); };
    G.appendChild(b);
  }
  file.onchange = async () => { const f = file.files[0]; file.value = ''; if (!f || !pick) return; const w = pick; toast(`${w}주 사진을 올리는 중…`);
    try { const blob = await shrink(f); const path = `${id}/week-${w}-${Date.now()}.jpg`; const up = await sb.storage.from('bv-photos').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) throw up.error;
      const { error } = await sb.from('bv_album').insert({ house_id: id, path, caption: `${w}주의 한 장`, slot_week: w }); if (error) { await sb.storage.from('bv-photos').remove([path]); throw error; }
      toast(`📖 ${w}주의 한 장을 남겼어요!`, 2600); hearts(me.g.position, 6); ov.remove(); openWeekBook(); refreshWeekBook(rec); memBuild(rec); loadPhotos(rec); }
    catch (er) { toast(errText(er, '올리지 못했어요')); } };
  ov.querySelector('#wkPlay').onclick = async () => {
    const list = [...by.values()].sort((a, b) => a.slot_week - b.slot_week); if (!list.length) { toast('아직 모은 사진이 없어요'); return; }
    ov.remove(); toast('사진을 불러오는 중…', 1500); const imgs = await Promise.all(list.map(async r => { const u = await signedUrl(r.path); return u ? { r, img: await loadImg(u) } : null; }));
    const slides = [{ type: 'title', text: `${h.nick}의 열 달`, sub: '이번 주의 한 장 모음' }].concat(imgs.filter(x => x && x.img).map((x, i) => ({ type: 'photo', img: x.img, caption: '', week: x.r.slot_week, tilt: 0, dir: i % 2 ? 1 : -1 })));
    slides.push({ type: 'end', sub: `${h.nick}야, 이렇게 자랐어`, text: `${list.length}장`, foot: '사랑해' }); openMemory(); MEM.slides = slides; MEM.t = 0; MEM.weekMode = true;
  };
}
const ROOM_SEATS = [[-.7, 2.35, Math.PI, .6], [.7, 2.35, Math.PI, .6], [4.6, 2.2, Math.PI * .88, .64], [-3.2, 2.6, Math.PI, .36]];
function itemSeats(o) {
  const r = o.row.rot || 0, out = [];
  const add = (lx, lz, h) => out.push({ x: o.x + Math.cos(r) * lx + Math.sin(r) * lz, z: o.z - Math.sin(r) * lx + Math.cos(r) * lz, ry: r, h });
  if (o.row.kind === 'bench') { add(-.4, .05, .47); add(.4, .05, .47); }
  if (o.row.kind === 'rocking') add(0, .05, .5);
  if (o.row.kind === 'b_beanbag') add(0, .05, .42);
  if (o.row.kind === 'b_hammock') add(0, 0, .65);
  return out;
}
function seatsHere() {
  if (zone === 'room') return ROOM_SEATS.map(([x, z, ry, h]) => ({ x: ROOM.x + x, z: ROOM.z + z, ry, h })).concat(...roomItems.map(itemSeats));
  if (zone === 'plaza') return ROOF.on ? roofSeatsWorld() : plazaSeats;
  if (zone === 'shop') return SU.seats;
  if (zone === 'cafe') return CU.seats;
  if (zone === 'zoo') return zooSeats;
  if (zone === 'air') return airSeats;
  if (zone === 'hotel') return HT.mode === 'lobby' ? HT.seats.map(([, x, z, ry, h]) => ({ x: HI.x + x, z: HI.z + z, ry, h })) : [];
  if (zone === 'hroom') return HR.seats.map(([x, z, ry, h]) => ({ x: HR.cx + x, z: HR.cz + z, ry, h }));
  if (zone === 'beach') return beachSeats;
  const out = []; BENCHES.forEach(([x, z]) => [-.45, .45].forEach(o => out.push({ x: x + o, z: z + .05, ry: 0, h: .55 })));
  const p = me.g.position; itemObjs.forEach(o => { if (Math.abs(o.x - p.x) < 4 && Math.abs(o.z - p.z) < 4) out.push(...itemSeats(o)); });
  return out;
}
function sitOn(seat) { stopWalk(); stopSwing(); if (me.riding) toggleBike(false); me.seat = seat; me.sitH = seat.h; me.g.position.set(seat.x, 0, seat.z); me.g.rotation.y = seat.ry; pushMe(true); }
function standUp() {
  if (!me || !me.seat) return; const s = me.seat; me.seat = null; me.sitH = 0;
  const f = { x: Math.sin(s.ry), z: Math.cos(s.ry) }, tries = [[f.x, f.z], [-f.x, -f.z], [f.z, -f.x], [-f.z, f.x]];
  let spot = null;
  for (const d of [.9, 1.3, 1.8]) { for (const [dx, dz] of tries) { const x = s.x + dx * d, z = s.z + dz * d; if (!blocked(x, z)) { spot = [x, z]; break; } } if (spot) break; }
  if (!spot) for (let r = .6; r < 4 && !spot; r += .4) for (let a = 0; a < 6.28; a += .4) { const x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; if (!blocked(x, z)) { spot = [x, z]; break; } }
  if (spot) me.g.position.set(spot[0], 0, spot[1]);
  pushMe(true);
}
const actBtn = $('act');
function nearTarget() {
  if (zone === 'fly') return null;
  const p = me.g.position;
  if (me.ride && me.ride.type === 'cart') return { k: 'bAct', label: '🐴 마차에서 내리기', fn: () => { const p0 = BEACH.cartStop; me.ride = null; me.sitH = 0; me.g.position.y = 0; me.g.visible = true; const f = freeNear(me.g.position.x, me.g.position.z) || [BEACH.x + p0.x, BEACH.z + p0.z]; me.g.position.set(f[0], 0, f[1]); camSnap = true; pushMe(true); } };
  if (me.ride) return { k: 'unride', label: me.ride.type === 'wheel' ? '관람차에서 내리기' : me.ride.type === 'train' ? '🚂 기차에서 내리기' : '회전목마에서 내리기' };
  if (zone === 'plaza' || zone === 'zoo') { const tn = trainNear(p); if (tn) return { k: 'train', tr: tn, label: `🚂 꼬마기차 타기 · ${tn.name}` }; if (SEASON === 'xmas' && zone === 'plaza' && SANTA.p && Math.hypot(p.x - SANTA.p.g.position.x, p.z - SANTA.p.g.position.z) < 2.6) return { k: 'santa', label: '🎅 산타 할아버지께 인사하기' }; }
  if (me.seat) return zone === 'cafe' ? { k: 'momchat', label: '이야기 나누기' } : { k: 'stand', label: '일어나기' };
  if (zone === 'air') return airNear(p);
  if (zone === 'hotel' || zone === 'hroom') return hotelNear(p);
  if (zone === 'aqua') return aquaNear(p);
  if (zone === 'beach') return beachNear(p);
  if (zone === 'zoo') {
    if (Math.hypot(p.x - ZOO.x, p.z - (ZOO.z + ZOO.gateZ - 1.5)) < 3) return { k: 'leaveZoo', label: '콩알 거리로 돌아가기' };
    const pen = zooPens.find(q => Math.hypot(p.x - q.feed.x, p.z - q.feed.z) < 3.2); if (pen) return { k: 'feed', pen, label: `🥕 ${pen.n}에게 ${pen.food} 주기` };
    return null;
  }
  if (zone === 'cafe') {
    if (Math.hypot(p.x - CAFE_DOOR.x, p.z - CAFE_DOOR.z) < 1.5) return { k: 'leaveCafe', label: '사랑방에서 나가기' };
    if (Math.abs(p.x - (CAFE.x + CAFE_COUNTER.x)) < 3.2 && p.z - (CAFE.z + CAFE_COUNTER.z) < 1.9) return { k: 'order', label: '차 주문하기' };
    const seat = seatsHere().map(s => ({ s, d: Math.hypot(p.x - s.x, p.z - s.z) })).filter(c => c.d < 1.3).sort((a, b) => a.d - b.d)[0]; if (seat) return { k: 'sit', s: seat.s, label: '앉기' };
    return { k: 'momchat', label: Math.hypot(p.x - CU.board.x, p.z - CU.board.z) < 2.5 ? '이야기판 보기' : '이야기 나누기' };
  }
  if (zone === 'shop' && SU.climb) return null;
  if (zone === 'shop' && SU.elev) { const f0 = SU.elev.front; if (Math.hypot(p.x - SHOP.x - f0.x, p.z - SHOP.z - f0.z) < 1.9) return { k: 'bAct', label: `🛗 엘리베이터 타기 · 지금 ${SU.floor}층`, fn: () => openElevPicker(false) }; }
  if (zone === 'plaza' && ROOF.on) return roofNear(p);
  if (zone === 'shop' && (SU.floor || 1) === 1 && Math.hypot(p.x - SHOP_DOOR.x, p.z - SHOP_DOOR.z) < 1.5) return { k: 'leaveShop', label: '거리로 나가기' };
  if (!me.riding) { const seat = seatsHere().map(s => ({ s, d: Math.hypot(p.x - s.x, p.z - s.z) })).filter(c => c.d < 1.3).sort((a, b) => a.d - b.d)[0]; if (seat) return { k: 'sit', s: seat.s, label: '앉기' }; }
  if (zone === 'shop') {
    if ((SU.floor || 1) === 1 && Math.hypot(p.x - SHOP_DOOR.x, p.z - SHOP_DOOR.z) < 1.5) return { k: 'leaveShop', label: '거리로 나가기' };
    if (SU.photo && Math.hypot(p.x - SU.photo.x, p.z - SU.photo.z) < 1.8) return { k: 'photo', label: '포토존에서 찰칵' };
    if (curShop && (curShop.tier === 'vacant' || curShop.theme === 'vacant') && (SU.floor || 1) === 1) return { k: 'bAct', label: '🏪 이 자리 입점 문의하기', fn: () => openInquiry(curShop.brand || '빈 가게') };
    { const TH = curShop && THEMES[curShop.theme]; const ta = TH && TH.near && (SU.floor || 1) === 1 ? TH.near(p) : null; if (ta) return { k: 'themeAct', label: ta.label, fn: ta.fn }; }
    const b = SU.boards.map(b => ({ b, d: Math.hypot(p.x - b.x, p.z - b.z) })).filter(c => c.d < 1.5).sort((a, c) => a.d - c.d)[0];
    return b ? { k: 'prod', b: b.b, label: `${b.b.p.name} 보기` } : null;
  }
  if (zone === 'room') {
    if (Math.hypot(p.x - ROOM_DOOR.x, p.z - ROOM_DOOR.z) < 1.4) return { k: 'out', label: '마당으로 나가기' };
    { const bn = !me.seat && babyNear(p); if (bn) return bn; }
    { const dn = !me.seat && dogNear(p); if (dn) return dn; }
    if (Math.hypot(p.x - (ROOM.x - RW + 1), p.z - (ROOM.z + 2.6)) < 1.5) return { k: 'bAct', label: '⭐ 처음 기록 보기', fn: openFirsts };
    if (Math.hypot(p.x - (ROOM.x + 3.4), p.z - (ROOM.z - 2.4)) < 1.7) return { k: 'bAct', label: '📖 이번 주의 한 장 열기', fn: openWeekBook };
    if (RU.crib.visible && Math.hypot(p.x - (ROOM.x - 7.2), p.z - (ROOM.z - 4.6)) < 1.4) return { k: 'crib', label: '아기 침대 들여다보기' };
    if (Math.hypot(p.x - MEM.spot.x, p.z - MEM.spot.z) < 3.2) return { k: 'mem', label: '추억 극장 크게 보기' };
    return null;
  }
  if (zone === 'plaza') {
    if (Math.hypot(p.x - PLAZA_GATE.x, p.z - PLAZA_GATE.z) < 2) return { k: 'toVillage', label: '마을로 돌아가기' };
    const lp = { x: p.x - PLAZA.x, z: p.z - PLAZA.z };
    if (lp.x > PLAZA.r - 7 && Math.abs(lp.z) < 4.5) return { k: 'zoo', label: '🦒 콩알 동물원 가기' };
    if (Math.abs(lp.x - PLAZA.r + 10) < 4 && lp.z > -14.6 && lp.z < -9.5) return { k: 'bAct', label: '🐋 콩알 아쿠아리움 들어가기', fn: goAqua };
    if (Math.abs(lp.x) < 4 && lp.z < -137) return { k: 'bAct', label: '🏨 콩알 그랜드 호텔 들어가기', fn: goHotel };
    if (lp.x < -PLAZA.r + 9 && Math.abs(lp.z) < 6) return { k: 'air', label: '🚌 공항 리무진 타기 · 콩알 국제공항' };
    if (Math.hypot(lp.x, lp.z) < 6.8) return { k: 'wish', label: '✨ 소원 빌기' };
    if (Math.hypot(lp.x - (FW.x - 5.5), lp.z - FW.z) < 3) return { k: 'wheel', label: '🎡 관람차 타기' };
    if (Math.hypot(lp.x - CARO.x, lp.z - CARO.z) < CARO.r + 3.2) return { k: 'caro', label: '🎠 회전목마 타기' };
    if (Math.hypot(lp.x - BOOTH.x, lp.z - BOOTH.z) < 2.6) return { k: 'booth', label: '📸 사진 찍기' };
    if (Math.hypot(lp.x - VOTE.x, lp.z - (VOTE.z + 1.5)) < 2.8) return { k: 'names', label: '👶 이름 투표하기' };
    if (Math.abs(lp.x - BOARD.x) < 5 && Math.abs(lp.z - BOARD.z) < 7) return { k: 'cheer', label: '💗 축하 하트 보내기' };
    if (Math.hypot(lp.x - STAGE.x, lp.z - (STAGE.z + 8)) < 7) { const st = showState(); return { k: 'stageinfo', label: st.on ? '🎆 공연 보는 중' : `🎶 다음 공연 ${st.next}` }; }
    if (Math.hypot(p.x - GREEN.x, p.z - GREEN.z) < 2.4) return { k: 'bAct', label: '🌸 엄마들 사랑방 · 꽃 온실 카페 들어가기', fn: enterGreenCafe };
    const s = shopDoors.find(d => Math.hypot(p.x - d.x, p.z - d.z) < 1.8); if (s) return { k: 'shop', s, label: s.shop.tier === 'vacant' ? '빈 가게 들어가 보기' : SHOP_DATA[s.shop.n] && SHOP_DATA[s.shop.n].sample ? `${s.shop.n} 들어가기 · 입점 예시` : `${s.shop.n} 들어가기` };
    return null;
  }
  if (Math.hypot(p.x - GATE.x, p.z - (GATE.z - 1)) < 2.2) return { k: 'toPlaza', label: '콩알 거리로 가기' };
  if (Math.hypot(p.x - (MOM.x + 4.4), p.z - MOM.z) < 2) return { k: 'mom', label: '엄마들 사랑방 들어가기' };
  const rec = houseAt(p, 1.5); if (!rec) return null;
  const l = local(rec, p), fam = myHouses.has(rec.data.id), nick = rec.data.nick;
  if (Math.hypot(l.x, l.z - (D / 2 + 1.2)) < 1.7) return fam || rec.data.is_demo ? { k: 'in', rec, label: `${nick}네 집 들어가기` } : { k: 'knock', rec, label: '똑똑 두드리기' };
  if (Math.hypot(l.x + 1.6, l.z - (D / 2 + 8.1)) < 1.5) return fam ? { k: 'mail', rec, label: '우편함 열기' } : null;
  if (Math.hypot(l.x - 3.1, l.z - (D / 2 + 3.6)) < 1.6) return { k: 'swing', rec, label: swinging ? '그네에서 내리기' : '그네 타기' };
  return null;
}
actBtn.onclick = () => {
  const t = target; if (!t) return;
  if (t.k === 'in') goRoom(t.rec); else if (t.k === 'out') goRoom(null);
  else if (t.k === 'mail') openMail(t.rec);
  else if (t.k === 'knock') { say(me, '똑똑!', 1800); toast(`${t.rec.data.nick}네 집 안은 가족만 들어갈 수 있어요`); }
  else if (t.k === 'swing') { if (swinging) stopSwing(); else { if (me.riding) toggleBike(false); swinging = t.rec; me.sitH = .95; swingT = 0; say(me, '야호~', 2000); } }
  else if (t.k === 'sit') { sitOn(t.s); }
  else if (t.k === 'stand') { standUp(); }
  else if (t.k === 'mem') openMemory();
  else if (t.k === 'crib') { const wi = weekInfo(inRoom.data.due); toast(wi.left >= 0 && wi.w >= 7 ? `이번 주 ${inRoom.data.nick}${josa(inRoom.data.nick, '는', '는')} ${sizeOf(wi.w)}만큼 컸어요` : `${inRoom.data.nick}${josa(inRoom.data.nick, '를', '를')} 곧 만나요`, 3200); doEmote(me, 'heart'); }
  else if (t.k === 'toPlaza') goPlaza();
  else if (t.k === 'toVillage') leavePlaza();
  else if (t.k === 'leaveShop') leaveShop();
  else if (t.k === 'photo') { me.g.rotation.y = -Math.PI / 2; doEmote(me, 'heart'); emoteSeq++; myEmote = 'heart'; pushMe(true); const f = $('fade'); f.style.background = '#fff'; f.classList.add('on'); setTimeout(() => { f.classList.remove('on'); setTimeout(() => f.style.background = '', 400); }, 120); toast(`찰칵! ${curShop.brand} 포토존에서 사진을 찍었어요`); track('photo', ''); }
  else if (t.k === 'prod') openProduct(curShop, t.b.p);
  else if (t.k === 'shop' && enterShop(t.s)) {}
  else if (t.k === 'mom') enterCafe();
  else if (t.k === 'unride') endRide();
  else if (t.k === 'themeAct') t.fn();
  else if (t.k === 'train') boardTrain(t.tr);
  else if (t.k === 'santa') santaHello();
  else if (t.k === 'zoo') goZoo();
  else if (t.k === 'air') goAir();
  else if (t.k === 'leaveAir') leaveAir();
  else if (t.k === 'airAct' || t.k === 'bAct') t.fn();
  else if (t.k === 'leaveZoo') leaveZoo();
  else if (t.k === 'feed') feedPen(t.pen);
  else if (t.k === 'wheel') startRide('wheel');
  else if (t.k === 'caro') startRide('caro');
  else if (t.k === 'wish') openWish();
  else if (t.k === 'booth') openSheet('sheetBooth');
  else if (t.k === 'names') openNames();
  else if (t.k === 'cheer') sendCheer();
  else if (t.k === 'stageinfo') toast(showState().on ? '지금 자장가 공연과 불꽃놀이가 한창이에요. 하늘을 올려다보세요!' : '공연은 15분마다(정각·15분·30분·45분) 3분 동안 열려요');
  else if (t.k === 'momchat') openMom();
  else if (t.k === 'leaveCafe') leaveCafe();
  else if (t.k === 'order') orderDrink();
  else if (t.k === 'shop') { $('shopTitle').textContent = t.s.shop.n; $('shopText').textContent = ((t.s.shop.t ? t.s.shop.t + ' ' : '') + (TIER_TEXT[t.s.shop.tier] || '')).trim(); $('shopNote').hidden = t.s.shop.tier === 'place' && t.s.shop.n !== '거리 안내소'; openSheet('sheetShop'); }
};
function fadeTo(fn) { const f = $('fade'); f.classList.add('on'); setTimeout(async () => { await fn(); camSnap = true; f.classList.remove('on'); pushMe(true); }, 300); }
function resetMove() { if (ROOF.on) roofOff(); stopSwing(); me.seat = null; if (me.ride) me.g.visible = true; me.ride = null; me.sitH = 0; me.g.position.y = 0; stopWalk(); cancelPlace(); endEdit(); }
function goRoom(rec) {
  fadeTo(async () => {
    const from = inRoom; inRoom = rec; resetMove();
    if (rec) { if (me.riding) toggleBike(false); zone = 'room'; dressRoom(rec); me.g.position.set(ROOM_DOOR.x, 0, ROOM_DOOR.z - .8); me.g.rotation.y = Math.PI; camYaw = 0; loadRoomItems(rec); }
    else { closeMemory(); zone = 'village'; roomItems.forEach(dropItemObj); roomItems = []; restoreWalls(); const r = from || mainRec(); if (r) { me.g.position.set(r.pos.x, 0, r.pos.z + D / 2 + 1.6); me.g.rotation.y = 0; } }
    refreshCard();
  });
}
function leaveRoomNow() { if (zone === 'hotel' || zone === 'hroom') { hotelCleanup(); zone = 'plaza'; } if (zone === 'aqua') { aquaCleanup(); zone = 'plaza'; } if (!$('memView').hidden) closeMemory(); if (zone === 'cafe') { cafeOut(); zone = 'village'; momLeave(true); } if (zone === 'shop') { shopExitHooks(); restoreShopWalls(); if (SU.npc) { dropPerson(SU.npc); SU.npc = null; } curShop = null; zone = 'plaza'; } if (zone === 'room') { inRoom = null; roomItems.forEach(dropItemObj); roomItems = []; restoreWalls(); zone = 'village'; } }
function mainRec() { return mainHouse ? houses.get(mainHouse) : null; }
function goHouse(rec, msg) {
  if (zone === 'hotel' || zone === 'hroom') { hotelCleanup(); zone = 'plaza'; } if (zone === 'aqua') { aquaCleanup(); zone = 'plaza'; } if (zone === 'fly') { flyCleanup(); zone = 'air'; } if (zone === 'beach') { beachCleanup(); zone = 'air'; } const wasPlaza = ['plaza', 'shop', 'zoo', 'air'].includes(zone); if (zone === 'air') { airNPC.forEach(o => dropPerson(o.p)); airNPC = []; if (AIR.g) AIR.g.visible = false; } leaveRoomNow(); zone = 'village'; resetMove();
  me.g.position.set(rec.pos.x + .8, 0, rec.pos.z + D / 2 + 8.6); me.g.rotation.y = Math.PI; camYaw = 0; camSnap = true; refreshCard();
  if (wasPlaza) joinChannel('bv-' + village); else pushMe(true);
  if (msg) toast(msg);
}
function goPlaza() { ping('plaza');
  fadeTo(async () => { leaveRoomNow(); zone = 'plaza'; resetMove(); me.g.position.set(PLAZA.x, 0, PLAZA.z + PLAZA.r - 14); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard(); joinChannel('bv-plaza'); enterPlazaFun(); toastOnce('plaza', '콩알 거리예요. 분수에 소원을 빌고, 공원의 관람차와 회전목마도 타 보세요!', 4200); });
}
function leavePlaza() {
  fadeTo(async () => { zone = 'village'; resetMove(); me.g.position.set(GATE.x, 0, GATE.z - 3); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard(); joinChannel('bv-' + village); });
}
// 인형집: 카메라 쪽 벽은 낮게
function restoreWalls() { RU.walls.forEach(w => w.scale.y = 1); }
function cutWalls() {
  const cx = camera.position.x - ROOM.x, cz = camera.position.z - ROOM.z, px = me.g.position.x - ROOM.x;
  RU.walls.forEach(w => { const u = w.userData, facing = u.nx * (cx - u.x) + u.nz * (cz - u.z) > 0; const t = facing ? (u.door ? .05 : .12) : 1; w.scale.y += (t - w.scale.y) * .25; });
}

/* ---------- 시트 ---------- */
function openSheet(id) { closeSheets(); $(id).hidden = false; $('emo').hidden = true; stopWalk(); }
function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.hidden = true); momLeave(); wOpen = null; }
const sheetsClosed = () => [...document.querySelectorAll('.sheet')].every(s => s.hidden);
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheets);
const itemButtons = cat => Object.entries(ITEMS).filter(([, v]) => v.cat === cat).map(([k, v]) => `<button type="button" data-g="${k}"><i class="th" data-th="${k}" style="background-color:${v.c}"></i>${v.n}</button>`).join('');
/* ---------- 물건 미리보기 그림: 실제 3D 모양을 작은 사진으로 찍어서 버튼에 보여줘요 ---------- */
const THUMB = { cache: new Map(), q: [], busy: false, r: null, sc: null, cam: null, idle: 0 };
function fillThumbs(root) {
  (root || document).querySelectorAll('i.th[data-th]').forEach(el => { const k = el.dataset.th; let u = THUMB.cache.get(k); if (!u) { try { u = localStorage.getItem('bv_th2_' + k); if (u) THUMB.cache.set(k, u); } catch { } } if (u) { el.style.backgroundImage = `url(${u})`; el.classList.add('ok'); } else if (!THUMB.q.includes(k)) THUMB.q.push(k); });
  if (!THUMB.busy && THUMB.q.length) thumbNext();
}
async function thumbNext() {
  const k = THUMB.q.shift(); if (!k) { THUMB.busy = false; clearTimeout(THUMB.idle); THUMB.idle = setTimeout(() => { if (!THUMB.busy && THUMB.r) { THUMB.r.dispose(); THUMB.r.forceContextLoss(); THUMB.r = null; } }, 20000); return; }
  THUMB.busy = true;
  try {
    if (!THUMB.r) { THUMB.r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); THUMB.r.setPixelRatio(1); THUMB.r.setSize(128, 128); THUMB.r.outputEncoding = renderer.outputEncoding; THUMB.r.toneMapping = renderer.toneMapping;
      THUMB.sc = new THREE.Scene(); THUMB.sc.add(new THREE.HemisphereLight('#ffffff', '#c9b8a8', .95)); const dl = new THREE.DirectionalLight('#fff4e6', .8); dl.position.set(3, 5, 4); THUMB.sc.add(dl); THUMB.cam = new THREE.PerspectiveCamera(30, 1, .05, 100); }
    const g = k.startsWith('house:') ? makeHouseMesh({ style: k.slice(6) }).g : itemMesh(k); if (KK_ITEMS[k]) await kkLoad(KK_ITEMS[k][0]).catch(() => { }); await new Promise(r => setTimeout(r, 0));
    g.rotation.y = k.startsWith('house:') ? .45 : .6; THUMB.sc.add(g); g.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(g), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3()), R = Math.max(sz.x, sz.y, sz.z) * (k.startsWith('house:') ? .36 : .62) || 1; if (k.startsWith('house:')) c.set(0, 2.6, 0);
    const d = R / Math.sin(THREE.MathUtils.degToRad(15)); THUMB.cam.position.set(c.x, c.y + d * .38, c.z + d * .92); THUMB.cam.lookAt(c); THUMB.cam.near = d / 20; THUMB.cam.far = d * 4; THUMB.cam.updateProjectionMatrix();
    THUMB.r.render(THUMB.sc, THUMB.cam); const url = THUMB.r.domElement.toDataURL('image/webp', .85); THUMB.sc.remove(g); try { localStorage.setItem('bv_th2_' + k, url); } catch { }
    THUMB.cache.set(k, url); document.querySelectorAll(`i.th[data-th="${k}"]`).forEach(el => { el.style.backgroundImage = `url(${url})`; el.classList.add('ok'); });
  } catch (e) { }
  setTimeout(thumbNext, 16);
}
$('giftList').innerHTML = itemButtons('gift');

// 놓을 수 있는 곳: 가족인 집의 마당이나 집 안
function placeSpot() {
  if (zone === 'room') return inRoom && myHouses.has(inRoom.data.id) ? { rec: inRoom, room: true } : null;
  if (zone !== 'village') return null;
  const rec = houseAt(me.g.position); return rec && myHouses.has(rec.data.id) && inYard(rec, me.g.position) ? { rec, room: false } : null;
}
function needSpot() {
  if (!myHouses.size) { toast('가족으로 초대받거나 집을 지으면 놓을 수 있어요'); return null; }
  const spot = placeSpot();
  if (!spot) { const r = mainRec(); toast(r ? `${r.data.nick}네 마당이나 집 안에서 할 수 있어요` : '가족 집 마당에서 할 수 있어요'); if (r && zone !== 'room') goHouse(r); return null; }
  return spot;
}
$('bGift').onclick = () => {
  const spot = needSpot(); if (!spot) return;
  $('giftTitle').textContent = `${spot.rec.data.nick}에게 선물 놓기`;
  $('giftSub').textContent = spot.room ? '집 안 선물은 가족만 볼 수 있어요. 이름표가 붙어요.' : '마당 선물은 지나가는 이웃도 볼 수 있어요. 이름표가 붙어요.';
  openSheet('sheetGift'); fillThumbs($('giftList'));
};
$('bDecor').onclick = () => {
  const spot = needSpot(); if (!spot) return;
  $('decorTitle').textContent = spot.room ? `${spot.rec.data.nick}네 집 안 꾸미기` : `${spot.rec.data.nick}네 정원 꾸미기`;
  $('decorList').innerHTML = itemButtons(spot.room ? 'home' : 'garden') + '';
  $('decorList').insertAdjacentHTML('beforeend', `<p class="sub starnote" style="grid-column:1/-1;margin:6px 0 0">🌺 별빛 해변 소품 · 가방에 있는 것</p><div id="bagItems" style="display:contents"><p class="sub" style="grid-column:1/-1">가방을 여는 중…</p></div>`);
  if (sb && myUid) loadBag().then(bag => { const el = $('bagItems'); if (!el) return; const ks = BEACH_GOODS.filter(k => bag[k] > 0); el.innerHTML = ks.length ? ks.map(k => `<button type="button" data-g="${k}"><i class="th" data-th="${k}" style="background-color:${ITEMS[k].c}"></i>${ITEMS[k].n} ×${bag[k]}</button>`).join('') : '<p class="sub" style="grid-column:1/-1">가방이 비었어요. 비행기 타고 별빛 해변 가게에서 담아 오세요 ✈</p>'; fillThumbs(el); });
  $('decorList').insertAdjacentHTML('afterbegin', `<div style="grid-column:1/-1;display:flex;gap:8px"><button type="button" class="ghost" id="tidyBtn" style="flex:1;min-height:44px;flex-direction:row">🧹 방 정리 · 모두 보관함으로</button></div><p class="sub starnote" style="grid-column:1/-1;margin:2px 0 0">📦 보관함</p><div id="storeItems" style="display:contents"><p class="sub" style="grid-column:1/-1">보관함을 여는 중…</p></div><p class="sub starnote" style="grid-column:1/-1;margin:6px 0 0">🛋️ 새로 놓기</p>`);
  loadStore(spot); $('tidyBtn').onclick = e => tidyRoom(spot, e.currentTarget);
  $('interiorBox').hidden = !spot.room;
  if (spot.room) {
    const h = spot.rec.data;
    $('wallList').innerHTML = Object.entries(WALLS).map(([k, c]) => `<button type="button" data-w="${k}" aria-label="벽지 ${k}" aria-pressed="${(h.wall || 'cream') === k}" style="background:${c}"></button>`).join('');
    $('floorList').innerHTML = Object.entries(FLOORS).map(([k, c]) => `<button type="button" data-f="${k}" aria-label="바닥 ${k}" aria-pressed="${(h.floor || 'oak') === k}" style="background:${c}"></button>`).join('');
  }
  { const info = myHouses.get(spot.rec.data.id), box = $('dadBox'); if (box) { box.hidden = !info || info.is_mom; if (info && !info.is_mom) { box.innerHTML = info.is_dad ? '<p class="sub">👨 아빠로 등록돼 있어요. 엄마처럼 모든 물건과 사진을 정리할 수 있어요.</p>' : '<button type="button" class="ghost" id="claimDad">👨 이 집 아빠예요 · 아빠로 등록하기</button><p class="sub">아빠로 등록하면 엄마처럼 모든 물건을 옮기고 사진도 정리할 수 있어요.</p>'; const b = $('claimDad'); if (b) b.onclick = async () => { const { error } = await sb.rpc('bv_claim_dad', { h: spot.rec.data.id }); if (error) { toast(errText(error, '등록하지 못했어요')); return; } info.is_dad = true; toast('👨 아빠로 등록했어요! 이제 엄마처럼 집을 꾸미고 사진을 정리할 수 있어요', 3600); box.innerHTML = '<p class="sub">👨 아빠로 등록돼 있어요. 엄마처럼 모든 물건과 사진을 정리할 수 있어요.</p>'; }; } } }
  { let fb = $('friendAlbumBox'); if (!fb) { fb = document.createElement('div'); fb.id = 'friendAlbumBox'; $('dadBox').after(fb); } const hid = spot.rec.data.id, par = isParent(hid); fb.hidden = !par;
    if (par) { const on = spot.rec.data.friends_album !== false; fb.innerHTML = `<label class="sub" style="display:flex;gap:8px;align-items:center;margin-top:6px"><input type="checkbox" id="faChk" ${on ? 'checked' : ''}> 👋 친구·지인에게도 앨범 사진 보여주기</label>`;
      $('faChk').onchange = async e => { const v = e.target.checked; const { error } = await sb.rpc('bv_set_friends_album', { p_house: hid, p_on: v }); if (error) { toast('바꾸지 못했어요'); e.target.checked = !v; return; } spot.rec.data.friends_album = v; toast(v ? '친구·지인도 앨범을 볼 수 있어요' : '이제 앨범은 가족만 봐요'); }; } }
  openSheet('sheetDecor'); fillThumbs($('decorList'));
};
// 📦 보관함: 치운 물건은 지우지 않고 여기 모여요. 누르면 다시 꺼내 놓아요
let STORE = [];
async function loadStore(spot) {
  const el = $('storeItems'); if (!el || !sb) return; const par = isParent(spot.rec.data.id);
  let q = sb.from('bv_gifts').select(ITEM_COLS).eq('house_id', spot.rec.data.id).eq('in_room', !!spot.room).eq('stored', true).order('id', { ascending: false }).limit(120); if (!par) q = q.eq('owner', myUid);
  const { data } = await q; STORE = data || [];
  el.innerHTML = STORE.length ? STORE.map(r => `<button type="button" data-st="${r.id}"><i class="th" data-th="${r.kind}" style="background-color:${(ITEMS[r.kind] || {}).c || '#ddd'}"></i>${(ITEMS[r.kind] || {}).n || r.kind}${isGift(r.kind) ? `<span class="tag">${clean(r.name || '')}의 선물</span>` : ''}</button>`).join('') : '<p class="sub" style="grid-column:1/-1">비어 있어요. 놓인 물건을 골라 "📦 보관함에"를 누르면 여기로 와요.</p>';
  fillThumbs(el);
  el.onclick = e => { const b = e.target.closest('button[data-st]'); if (!b) return; const row = STORE.find(r => String(r.id) === b.dataset.st); if (!row) return; closeSheets(); const o = addItemObj({ ...row }, spotBase(spot)); o.fromStore = true; startPlace(row.kind, spot, o); };
}
async function tidyRoom(spot, btn) {
  if (btn.dataset.sure !== '1') { btn.dataset.sure = '1'; btn.textContent = '정말 모두 넣을까요? 한 번 더 누르세요'; setTimeout(() => { if (btn.isConnected) { btn.dataset.sure = ''; btn.textContent = '🧹 방 정리 · 모두 보관함으로'; } }, 4000); return; }
  const arr = spot.room ? roomItems : spot.rec.items, par = isParent(spot.rec.data.id), mine = arr.filter(o => o.row.id > 0 && (par || o.row.owner === myUid)); if (!mine.length) { toast('정리할 물건이 없어요'); return; }
  btn.disabled = true; const { error } = await sb.from('bv_gifts').update({ stored: true }).in('id', mine.map(o => o.row.id)); btn.disabled = false;
  if (error) { toast(errText(error, '정리하지 못했어요')); return; }
  mine.forEach(o => { dropItemObj(o); const i = arr.indexOf(o); if (i >= 0) arr.splice(i, 1); }); toast(`🧹 ${mine.length}개를 보관함에 넣었어요. 필요한 것만 다시 꺼내 놓아요`, 3200); broadcast('gift', { h: spot.rec.data.id }); loadStore(spot); btn.dataset.sure = ''; btn.textContent = '🧹 방 정리 · 모두 보관함으로';
}
// 놓기 모드: 미리보기를 보면서 바닥을 눌러 위치를 고르고, 돌리고, 확정해요
let placing = null, editing = null;
const TAU = Math.PI * 2, normRot = r => ((r % TAU) + TAU) % TAU, rotSnap = r => normRot(Math.round(r / (Math.PI / 4)) * (Math.PI / 4));
function spotBase(spot) { return spot.room ? ROOM : spot.rec.pos; }
function clampLocal(spot, lx, lz) {
  if (spot.room) return [Math.max(-RW + .6, Math.min(RW - .6, lx)), Math.max(-RD + .6, Math.min(RD - .6, lz))];
  return [Math.max(-5.1, Math.min(5.1, lx)), Math.max(D / 2 + .7, Math.min(D / 2 + 6.5, lz))];
}
function bar(hint, buttons) {
  $('placeHint').textContent = hint; const box = $('placeBtns'); box.innerHTML = '';
  buttons.forEach(([label, fn, cls]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (cls) b.className = cls; b.onclick = fn; box.appendChild(b); });
  $('placeBar').hidden = false;
}
function hideBar() { $('placeBar').hidden = true; }
function startPlace(kind, spot, moving) {
  cancelPlace(); endEdit();
  const ghost = itemMesh(kind); ghost.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = .55; m.material.depthWrite = false; m.castShadow = false; } });
  const ring = mesh(new THREE.RingGeometry(.7, .85, 32), new THREE.MeshBasicMaterial({ color: '#f0c75a', transparent: true, opacity: .9, toneMapped: false, depthWrite: false, depthTest: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = .04; ring.renderOrder = 10; ghost.add(ring);
  // 가구 뒤에 가려도 어디 있는지 보이게: 둥실 화살표
  const arrow = mesh(new THREE.ConeGeometry(.24, .5, 14), new THREE.MeshBasicMaterial({ color: '#ff7f6a', toneMapped: false, depthTest: false, transparent: true })); arrow.rotation.x = Math.PI; arrow.position.y = 2; arrow.renderOrder = 11; ghost.add(arrow); ghost.userData.arrow = arrow; ghost.userData.ring = ring;
  scene.add(ghost);
  const base = spotBase(spot);
  let lx, lz, rot;
  if (moving) { moving.g.visible = false; if (moving.el) moving.el.style.visibility = 'hidden'; }
  if (moving && !moving.fromStore) { lx = moving.row.x; lz = moving.row.z; rot = moving.row.rot || 0; }
  else { const f = { x: Math.sin(me.g.rotation.y), z: Math.cos(me.g.rotation.y) }; lx = me.g.position.x + f.x * 1.5 - base.x; lz = me.g.position.z + f.z * 1.5 - base.z; rot = rotSnap(me.g.rotation.y + Math.PI); }
  [lx, lz] = clampLocal(spot, lx, lz);
  placing = { kind, spot, ghost, lx, lz, rot, moving, tilt0: camTilt };
  camTilt = Math.max(camTilt, 1.35);   // 위에서 내려다보면 놓을 자리가 잘 보여요
  ghost.position.set(base.x + lx, 0, base.z + lz); ghost.rotation.y = rot;
  toastOnce('placeHow', '물건을 손가락으로 끌거나, 조이스틱으로 조금씩 옮길 수 있어요', 3600);
  bar(`${ITEMS[kind].n}: 끌어서 옮기고 돌려 보세요`, [['↺', () => turnGhost(-1)], ['↻', () => turnGhost(1)], ['여기에 놓기', confirmPlace, 'go'], ['취소', cancelPlace]]); placeCheck();
}
function moveGhost(wx, wz) { if (!placing) return; const base = spotBase(placing.spot); [placing.lx, placing.lz] = clampLocal(placing.spot, wx - base.x, wz - base.z); placing.ghost.position.set(base.x + placing.lx, 0, base.z + placing.lz); placeCheck(); }
// 놓을 수 있는 자리면 초록, 다른 물건·가구와 겹치면 빨강
function placeOk(P) {
  const { spot, lx, lz, moving } = P, base = spotBase(spot), x = base.x + lx, z = base.z + lz, arr = spot.room ? roomItems : spot.rec.items;
  for (const o of arr) { if (o === moving || !o.g.visible) continue; if (Math.hypot(o.g.position.x - x, o.g.position.z - z) < .8) return false; }
  if (spot.room) { for (const b of RU.boxes) { if (b.crib && !RU.crib.visible) continue; if (Math.abs(lx - b.x) < b.hx + .3 && Math.abs(lz - b.z) < b.hz + .3) return false; } if (Math.abs(lx) < 1.1 && lz > RD - 1.4) return false; }
  else { for (const q of solids) if (Math.hypot(x - q.x, z - q.z) < q.r + .35) return false; if (Math.hypot(x - POND.x, z - POND.z) < POND.r + .5) return false; }
  return true;
}
function placeCheck() {
  if (!placing) return; const ok = placeOk(placing), c = ok ? '#4fcf7a' : '#ff5a5a'; placing.ok = ok;
  const u = placing.ghost.userData; if (u.ring) u.ring.material.color.set(c); if (u.arrow) u.arrow.material.color.set(c);
  const hb = $('placeHint'); if (hb && placing.kind) hb.textContent = ok ? `${ITEMS[placing.kind].n}: 초록색이면 놓을 수 있어요` : '🚫 빨간색은 다른 물건과 겹쳐요. 옆으로 옮겨 주세요';
}
function turnGhost(dir) { if (!placing) return; placing.rot = normRot(placing.rot + dir * Math.PI / 4); placing.ghost.rotation.y = placing.rot; placeCheck(); }
function cancelPlace() { if (!placing) return; camTilt = placing.tilt0 ?? camTilt; scene.remove(placing.ghost); if (placing.moving && placing.moving.fromStore) { dropItemObj(placing.moving); placing.moving = null; } if (placing.moving) { placing.moving.g.visible = true; if (placing.moving.el) placing.moving.el.style.visibility = ''; } placing = null; hideBar(); }
async function confirmPlace() {
  if (!placing) return; if (placing.ok === false) { toast('🚫 다른 물건과 겹치는 자리예요. 초록색이 되는 곳으로 옮겨 주세요'); return; } const P = placing; placing = null; camTilt = P.tilt0 ?? camTilt; scene.remove(P.ghost); hideBar();
  const { kind, spot, lx, lz, rot, moving } = P, base = spotBase(spot);
  if (moving) {
    const old = { ...moving.row };
    Object.assign(moving.row, { x: lx, z: lz, rot }); moving.x = base.x + lx; moving.z = base.z + lz; moving.g.position.set(moving.x, 0, moving.z); moving.g.rotation.y = rot; moving.g.visible = true; if (moving.el) moving.el.style.visibility = '';
    const fromStore = !!moving.fromStore, { error } = await sb.from('bv_gifts').update(fromStore ? { x: lx, z: lz, rot, stored: false } : { x: lx, z: lz, rot }).eq('id', moving.row.id);
    if (fromStore) { if (error) { dropItemObj(moving); toast('꺼내지 못했어요'); return; } moving.fromStore = false; moving.row.stored = false; (spot.room ? roomItems : spot.rec.items).push(moving); toast(`📦 ${ITEMS[kind].n}${josa(ITEMS[kind].n, '을', '를')} 보관함에서 꺼내 놓았어요`); broadcast('gift', { h: spot.rec.data.id }); return; }
    if (error) { Object.assign(moving.row, old); moving.x = base.x + old.x; moving.z = base.z + old.z; moving.g.position.set(moving.x, 0, moving.z); moving.g.rotation.y = old.rot || 0; toast('옮기지 못했어요'); return; }
    toast(`${ITEMS[kind].n}${josa(ITEMS[kind].n, '을', '를')} 옮겼어요`); broadcast('gift', { h: spot.rec.data.id }); return;
  }
  const name = (myHouses.get(spot.rec.data.id) || {}).name || myName;
  const row = { id: -Date.now(), kind, x: lx, z: lz, name, in_room: spot.room, rot, owner: myUid };
  const arr = spot.room ? roomItems : spot.rec.items, obj = addItemObj(row, base); arr.push(obj);
  if (isGift(kind)) doEmote(me, 'heart');
  try {
    if (ITEMS[kind].cat === 'beach') { const { data, error } = await sb.rpc('bv_beach_item', { p_house: spot.rec.data.id, p_kind: kind, p_x: lx, p_z: lz, p_rot: rot, p_in_room: spot.room, p_name: name }); if (error) throw error; row.id = data; beachBag[kind] = Math.max(0, (beachBag[kind] || 1) - 1); }
    else if (ITEMS[kind].cost) { const { data, error } = await sb.rpc('bv_star_item', { p_house: spot.rec.data.id, p_kind: kind, p_x: lx, p_z: lz, p_rot: rot, p_in_room: spot.room, p_name: name }); if (error) throw error; row.id = data; starBal = (starBal || 0) - ITEMS[kind].cost; }
    else { const { data, error } = await sb.from('bv_gifts').insert({ house_id: spot.rec.data.id, kind, x: lx, z: lz, name, in_room: spot.room, rot }).select('id').single(); if (error) throw error; row.id = data.id; }
    toast(`${ITEMS[kind].n}${josa(ITEMS[kind].n, '을', '를')} 놓았어요`); broadcast('gift', { h: spot.rec.data.id });
  } catch (err) { dropItemObj(obj); const i = arr.indexOf(obj); if (i >= 0) arr.splice(i, 1); toast(errText(err, '놓지 못했어요. 다시 해 주세요')); }
}
// 놓인 물건 고르기 → 옮기기 · 돌리기 · 치우기
function isParent(id) { const m = myHouses.get(id); return !!(m && (m.is_mom || m.is_dad)); }
function canEdit(spot, o) { const isMom = isParent(spot.rec.data.id); return o.row.id > 0 && (!isGift(o.row.kind) || o.row.owner === myUid || isMom); }
function startEdit(spot) { cancelPlace(); editing = { spot, sel: null }; bar('옮기거나 치울 물건을 눌러 주세요', [['다 했어요', endEdit]]); }
function endEdit() { if (!editing) return; if (editing.sel) editing.sel.g.scale.setScalar(1); editing = null; hideBar(); }
function pickItem() {
  const spot = editing.spot, arr = spot.room ? roomItems : spot.rec.items;
  const hits = ray.intersectObjects(arr.map(o => o.g), true);
  let obj = null; for (const h of hits) { obj = arr.find(o => { let n = h.object; while (n) { if (n === o.g) return true; n = n.parent; } return false; }); if (obj) break; }
  if (!obj && ray.ray.intersectPlane(groundPlane, hit)) { let bd = 1.1; arr.forEach(o => { const d = Math.hypot(o.g.position.x - hit.x, o.g.position.z - hit.z); if (d < bd) { bd = d; obj = o; } }); }   // 작은 물건은 근처만 눌러도 골라져요
  if (!obj) return;
  if (!canEdit(spot, obj)) { toast('이름표 붙은 선물은 놓은 사람과 엄마·아빠만 옮길 수 있어요'); return; }
  if (editing.sel) editing.sel.g.scale.setScalar(1);
  editing.sel = obj; obj.g.scale.setScalar(1.15);
  bar(`${ITEMS[obj.row.kind].n}${josa(ITEMS[obj.row.kind].n, '을', '를')} 골랐어요`, [
    ['옮기기', () => { const sp = editing.spot; editing.sel.g.scale.setScalar(1); editing = null; startPlace(obj.row.kind, sp, obj); }, 'go'],
    ['↻ 돌리기', async () => { const r0 = obj.row.rot || 0, r1 = normRot(r0 + Math.PI / 4); obj.row.rot = r1; obj.g.rotation.y = r1; const { error } = await sb.from('bv_gifts').update({ rot: r1 }).eq('id', obj.row.id); if (error) { obj.row.rot = r0; obj.g.rotation.y = r0; toast('돌리지 못했어요'); } else broadcast('gift', { h: spot.rec.data.id }); }],
    ['📦 보관함에', async () => { const { error } = await sb.from('bv_gifts').update({ stored: true }).eq('id', obj.row.id); if (error) { toast('넣지 못했어요'); return; } dropItemObj(obj); const i = arr.indexOf(obj); if (i >= 0) arr.splice(i, 1); editing.sel = null; toast(`📦 ${ITEMS[obj.row.kind].n}${josa(ITEMS[obj.row.kind].n, '을', '를')} 보관함에 넣었어요. 꾸미기에서 언제든 다시 꺼낼 수 있어요`, 3000); broadcast('gift', { h: spot.rec.data.id }); bar('옮기거나 치울 물건을 눌러 주세요', [['다 했어요', endEdit]]); }],
    ['다 했어요', endEdit]
  ]);
}
$('giftList').onclick = e => { const b = e.target.closest('button[data-g]'); if (!b) return; const spot = placeSpot(); closeSheets(); if (spot) startPlace(b.dataset.g, spot); };
$('decorList').onclick = e => { const b = e.target.closest('button[data-g]'); if (!b) return; const spot = placeSpot(); closeSheets(); if (spot) startPlace(b.dataset.g, spot); };
async function setInterior(patch) {
  const spot = placeSpot(); if (!spot || !spot.room) return;
  const h = spot.rec.data; const old = { wall: h.wall, floor: h.floor };
  Object.assign(h, patch); dressRoom(spot.rec);
  $('wallList').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.w === (h.wall || 'cream')));
  $('floorList').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x.dataset.f === (h.floor || 'oak')));
  const { error } = await sb.rpc('bv_set_interior', { h: h.id, p_wall: patch.wall || null, p_floor: patch.floor || null });
  if (error) { Object.assign(h, old); dressRoom(spot.rec); toast(errText(error, '바꾸지 못했어요')); } else broadcast('interior', { h: h.id, wall: h.wall, floor: h.floor });
}
$('wallList').onclick = e => { const b = e.target.closest('button[data-w]'); if (b) setInterior({ wall: b.dataset.w }); };
$('floorList').onclick = e => { const b = e.target.closest('button[data-f]'); if (b) setInterior({ floor: b.dataset.f }); };
$('editItems').onclick = () => { const spot = placeSpot(); closeSheets(); if (spot) startEdit(spot); };

// 편지
let mailRec = null;
$('bMail').onclick = () => {
  const here = zone === 'room' ? inRoom : (zone === 'village' ? houseAt(me.g.position) : null);
  const r = here && myHouses.has(here.data.id) ? here : mainRec();
  if (!r) { toast('가족으로 초대받으면 편지를 쓸 수 있어요'); return; } openMail(r);
};
async function openMail(rec) {
  mailRec = rec; $('mailTitle').textContent = `${rec.data.nick}네 우편함`;
  $('mailBody').placeholder = `${rec.data.nick}에게 하고 싶은 말`;
  const mom = myHouses.get(rec.data.id) && myHouses.get(rec.data.id).is_mom;
  $('mailPriv').parentElement.hidden = !!mom;
  $('letters').innerHTML = '<p class="empty">편지를 꺼내는 중…</p>'; openSheet('sheetMail');
  const { data, error } = await sb.from('bv_letters').select('id,name,body,mom_only,week,created_at,owner').eq('house_id', rec.data.id).order('created_at', { ascending: false }).limit(200);
  if (mailRec !== rec) return;
  const box = $('letters'); box.innerHTML = '';
  if (error) { box.innerHTML = '<p class="empty">편지를 불러오지 못했어요</p>'; return; }
  if (!data.length) { box.innerHTML = '<p class="empty">아직 편지가 없어요. 첫 편지를 남겨 주세요.</p>'; return; }
  data.forEach(l => {
    const d = document.createElement('div'); d.className = 'letter';
    const b = document.createElement('b'); b.textContent = 'To. ' + rec.data.nick; if (l.mom_only) { const k = document.createElement('span'); k.className = 'lock'; k.textContent = '엄마만 보기'; b.appendChild(k); }
    const p = document.createElement('div'); p.textContent = clean(l.body);
    const meta = document.createElement('div'); meta.className = 'meta';
    const s = document.createElement('span'); s.textContent = `From. ${clean(l.name)}` + (l.week ? ` · ${l.week}주` : ''); meta.appendChild(s);
    if (mom || l.owner === myUid) { const x = document.createElement('button'); x.type = 'button'; x.textContent = '지우기'; x.onclick = async () => { if (x.dataset.sure !== '1') { x.dataset.sure = '1'; x.textContent = '정말 지울까요?'; return; } const { error: e2 } = await sb.from('bv_letters').delete().eq('id', l.id); if (e2) toast('지우지 못했어요'); else d.remove(); }; meta.appendChild(x); }
    d.append(b, p, meta); box.appendChild(d);
  });
}
$('mailForm').onsubmit = async e => {
  e.preventDefault(); const body = $('mailBody').value.trim(); if (!body || !mailRec) return;
  const rec = mailRec, btn = e.target.querySelector('button'); btn.disabled = true;
  try {
    const { error } = await sb.from('bv_letters').insert({ house_id: rec.data.id, name: (myHouses.get(rec.data.id) || {}).name || myName, body, mom_only: $('mailPriv').checked && !$('mailPriv').parentElement.hidden });
    if (error) throw error;
    $('mailBody').value = ''; $('mailPriv').checked = false; toast('우편함에 편지를 넣었어요'); openMail(rec); doEmote(me, 'heart'); broadcast('mail', { h: rec.data.id });
  } catch (err) { toast(errText(err, '편지를 넣지 못했어요')); }
  finally { btn.disabled = false; }
};

// 표현·한마디
let emoteSeq = 0, myEmote = '', saySeq = 0, mySay = '';
$('bEmo').onclick = () => { $('emo').hidden = !$('emo').hidden; };
$('emo').onclick = e => { const b = e.target.closest('button[data-e]'); if (!b) return; $('emo').hidden = true; resetMove(); doEmote(me, b.dataset.e); emoteSeq++; myEmote = b.dataset.e; pushMe(true); };
/* 폰 키보드가 올라오면 한마디 입력줄을 키보드 바로 위로 */
if (window.visualViewport) { const kb = () => { const v = window.visualViewport; const h = Math.max(0, window.innerHeight - v.height - v.offsetTop); document.documentElement.style.setProperty('--kb', (h > 60 ? h : 0) + 'px'); }; visualViewport.addEventListener('resize', kb); visualViewport.addEventListener('scroll', kb); }
$('bSay').onclick = () => { $('say').classList.remove('mini'); $('sayIn').focus(); };   // 키보드가 바로 뜨도록 같은 터치 안에서 focus
$('sayOpen').onclick = () => { $('say').classList.remove('mini'); setTimeout(() => $('sayIn').focus(), 30); };
$('sayIn').addEventListener('blur', () => setTimeout(() => { if (!$('sayIn').value.trim() && document.activeElement !== $('sayIn')) $('say').classList.add('mini'); }, 250));
$('say').onsubmit = e => { e.preventDefault(); setTimeout(() => $('say').classList.add('mini'), 50); const t = $('sayIn').value.trim().slice(0, 40); if (!t) return; say(me, t); logSay('나', t, true, sayPlace()); mySay = t; saySeq++; pushMe(true); allSay(t); $('sayIn').value = ''; $('sayIn').blur(); };

// 캐릭터 고르기 (집 짓기·초대 입장·내 모습 바꾸기 공용)
const pickers = {};
function mountPicker(el, init) {
  const L = parseLook(init); const st = { ...L };
  const chips = (key, names) => `<div class="chips" data-k="${key}">${names.map((n, i) => `<button type="button" data-i="${i}" aria-pressed="${st[key] === i}">${n}</button>`).join('')}</div>`;
  const sw = (key, cols) => `<div class="swatches" data-k="${key}">${cols.map((c, i) => `<button type="button" data-i="${i}" aria-label="${key} ${i + 1}" aria-pressed="${st[key] === i}" style="background:${Array.isArray(c) ? c[0] : c}"></button>`).join('')}</div>`;
  el.innerHTML = `<canvas class="lookprev" width="240" height="280" aria-hidden="true"></canvas><div class="lbl">머리 모양</div>${chips('hair', HAIRS)}<div class="lbl">머리 색</div>${sw('hc', HAIRC)}<div class="lbl">옷 색</div>${sw('out', OUTFITS)}<div class="lbl">소품</div>${chips('acc', ACCS)}`;
  el.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; const k = b.parentElement.dataset.k; st[k] = +b.dataset.i; b.parentElement.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawPreview(el, st); };
  pickers[el.dataset.for] = st; drawPreview(el, st); return st;
}
// 작은 미리보기: 같은 3D 캐릭터를 따로 그려요
const prevR = (() => { try { const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setSize(240, 280, false); r.toneMapping = THREE.ACESFilmicToneMapping; return r; } catch { return null; } })();
const prevScene = new THREE.Scene(); prevScene.add(new THREE.HemisphereLight('#fff6e8', '#8a9a80', .9)); { const d = new THREE.DirectionalLight('#ffffff', .6); d.position.set(2, 3, 4); prevScene.add(d); }
const prevCam = new THREE.PerspectiveCamera(30, 240 / 280, .1, 20); prevCam.position.set(.9, 1.3, 4.2); prevCam.lookAt(0, .95, 0);
function drawPreview(el, st) {
  if (!prevR) return; const c = el.querySelector('canvas'); if (!c) return;
  while (prevScene.children.length > 2) prevScene.remove(prevScene.children[2]);
  const g = new THREE.Group(); buildBody({ look: lookStr(st), belly: el.dataset.for === 'make' }, g); g.rotation.y = -.25; prevScene.add(g);
  prevR.render(prevScene, prevCam); const x = c.getContext('2d'); x.clearRect(0, 0, 240, 280); x.drawImage(prevR.domElement, 0, 0);
}
document.querySelectorAll('.lookpick').forEach(el => mountPicker(el, el.dataset.for === 'make' ? '0000' : el.dataset.for === 'join' ? '4320' : myLook));
$('bLook').onclick = () => { $('emo').hidden = true; mountPicker(document.querySelector('.lookpick[data-for=edit]'), myLook); openSheet('sheetLook'); };
$('saveLook').onclick = async () => {
  const L = lookStr(pickers.edit) + (fitStr(parseFit(myLook)) === '0000' ? '' : fitStr(parseFit(myLook))); closeSheets(); if (L === myLook) return;
  myLook = L; for (const v of myHouses.values()) v.look = L;
  if (myUid && myHouses.size) await sb.from('bv_members').update({ look: L }).eq('uid', myUid);
  rebuildMe(); pushMe(true); toast('새 모습이 됐어요');
};
function rebuildMe() {
  const wasRiding = me && me.riding, pos = me ? me.g.position.clone() : null, ry = me ? me.g.rotation.y : Math.PI;
  if (me) dropPerson(me);
  const mom = [...myHouses.values()].some(v => v.is_mom);
  me = makePerson({ name: myName, look: myLook, belly: mom, cls: 'me' }); me.look = myLook; me.name = myName; if (myUid && ADMINS.has(myUid)) adminLook(me, myName);
  if (pos) me.g.position.copy(pos); me.g.rotation.y = ry;
  if (wasRiding) setRiding(me, true);
}

// 우리 집 / 광장 / 집 짓기
$('bHome').onclick = () => {
  closeSheets();
  if (!myHouses.size) { showScreen('make'); return; }
  const r = mainRec(); if (!r) { toast('집을 찾지 못했어요'); return; }
  if (zone === 'room') { goRoom(null); return; }
  goHouse(r, `${r.data.nick}네 마당이에요`);
};
$('bPlaza').onclick = () => { closeSheets(); if (zone === 'fly') { toast('비행 중이에요 ✈ 건너뛰기를 누르면 바로 도착해요', 2600); return; } if (zone === 'beach') { leaveBeach(); return; } if (zone === 'hotel' || zone === 'hroom') { leaveHotel(); return; } if (zone === 'aqua') { leaveAqua(); return; } if (zone === 'air') leaveAir(); else if (zone === 'zoo') leaveZoo(); else if (zone === 'cafe') leaveCafe(); else if (zone === 'shop') leaveShop(); else if (zone === 'plaza') leavePlaza(); else goPlaza(); };
$('goPlazaMap').onclick = () => { closeSheets(); if (zone === 'fly') return; if (zone === 'beach') { beachCleanup(); zone = 'air'; } if (zone === 'air') { airNPC.forEach(o => dropPerson(o.p)); airNPC = []; if (AIR.g) AIR.g.visible = false; } if (zone === 'zoo' || zone === 'air') { fadeTo(async () => { zone = 'village'; resetMove(); me.g.position.set(GATE.x, 0, GATE.z - 3); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard(); joinChannel('bv-' + village); }); } else if (zone !== 'plaza') goPlaza(); else leavePlaza(); };
$('houseCard').onclick = () => {
  const r = mainRec(); if (!r) { $('bLanes').onclick(); return; }
  const info = myHouses.get(r.data.id);
  if (info && info.is_mom) openShare(r); else goHouse(r);
};
// 한 번에 복사: 화면 안에서 바로 복사(예전 방식) → 안 되면 클립보드 API → 그래도 안 되면 글자 선택
function copyText(text, msg, el) {
  let ok = false;
  try { const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px'; document.body.appendChild(ta); ta.focus(); ta.select(); ta.setSelectionRange(0, text.length); ok = document.execCommand('copy'); ta.remove(); } catch {}
  if (ok) { toast(msg); return; }
  if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(() => toast(msg)).catch(() => selectFallback()); return; }
  selectFallback();
  function selectFallback() { if (!el) return; const r = document.createRange(); r.selectNodeContents(el); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); toast('링크를 길게 눌러 복사해 주세요'); }
}
async function openShare(rec) {
  $('shareLink').textContent = '링크를 만드는 중…'; openSheet('sheetShare'); $('copyLink').onclick = () => toast('링크를 만드는 중이에요. 잠깐만요');
  $('closeHouse').textContent = rec.data.closed ? '집 다시 열기' : '집 잠시 닫기'; $('closeHouse').dataset.sure = '';
  $('bornBtn').textContent = rec.data.born_on ? '출산 소식 내리기' : '🎉 아기가 태어났어요 알리기'; $('bornBtn').dataset.sure = '';
  $('bornBtn').onclick = async () => {
    const b = $('bornBtn'), on = !rec.data.born_on;
    if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = on ? `${rec.data.nick} 출산 소식을 모든 마을 전광판에 알릴까요? 한 번 더 누르면 알려요` : '전광판에서 내릴까요? 한 번 더 누르면 내려요'; return; }
    const day = kstDay(); const { error } = await sb.rpc('bv_born', { p_house: rec.data.id, p_on: on ? day : null });
    if (error) { toast(errText(error, '알리지 못했어요')); b.dataset.sure = ''; return; }
    rec.data.born_on = on ? day : null; closeSheets();
    if (on) { hearts(me.g.position, 16); doEmote(me, 'jump'); toast(`축하해요! ${rec.data.nick} 소식이 콩알 거리 전광판에 떠요 🎉 이제 집 안에 ${rec.data.nick}${josa(rec.data.nick, '이가', '가')} 생겼어요. 키재기 기린 앞에서 ⭐ 처음 기록도 남겨요`, 6000); refreshCard(); if (inRoom === rec) dressRoom(rec); } else toast('출산 소식을 내렸어요');
    if (FUN.board) loadBoard();
  };
  const { data, error } = await sb.rpc('bv_invite', { h: rec.data.id });
  if (error || !data) { $('shareLink').textContent = '링크를 불러오지 못했어요'; return; }
  const url = location.origin + location.pathname + '#i-' + data;
  $('shareLink').textContent = url;
  $('copyLink').onclick = () => copyText(url, '링크를 복사했어요. 가족 단톡방에 붙여 넣어 주세요', $('shareLink'));
  const ns = $('nativeShare'); ns.hidden = !navigator.share;
  ns.onclick = () => navigator.share({ title: `${rec.data.nick}네 콩알집에 놀러 오세요 🏡`, text: `설치 없이 링크만 누르면 돼요. 사진 한 장, 축하 한마디가 ${rec.data.nick}의 앨범이 돼요`, url }).catch(() => {});
  $('closeHouse').onclick = async () => {
    const b = $('closeHouse');
    if (!rec.data.closed && b.dataset.sure !== '1') { b.dataset.sure = '1'; b.textContent = '정말 닫을까요? 한 번 더 눌러 주세요'; return; }
    b.dataset.sure = '';
    const { error: e2 } = await sb.from('bv_houses').update({ closed: !rec.data.closed }).eq('id', rec.data.id);
    if (e2) { toast('바꾸지 못했어요'); return; }
    rec.data.closed = !rec.data.closed;
    toast(rec.data.closed ? '집을 잠시 닫았어요. 이웃에게 보이지 않아요' : '집을 다시 열었어요'); closeSheets(); refreshCard();
  };
}
function goPlace(l) {
  closeSheets(); if (zone === 'hotel' || zone === 'hroom') { hotelCleanup(); zone = 'plaza'; } if (zone === 'aqua') { aquaCleanup(); zone = 'plaza'; } if (zone === 'fly') { flyCleanup(); zone = 'air'; } if (zone === 'beach') { beachCleanup(); zone = 'air'; } const wasPlaza = ['plaza', 'shop', 'zoo', 'air'].includes(zone); if (zone === 'air') { airNPC.forEach(o => dropPerson(o.p)); airNPC = []; if (AIR.g) AIR.g.visible = false; } leaveRoomNow(); zone = 'village'; resetMove();
  me.g.position.set(0, 0, streetZ(l) + 5); me.g.rotation.y = Math.PI; camYaw = 0; camSnap = true; refreshCard();
  if (wasPlaza) joinChannel('bv-' + village); else pushMe(true); toast(`${PLACES[l - 1].n}이에요`.replace('이에요', josa(PLACES[l - 1].n, '이에요', '예요')));
}
$('bLanes').onclick = () => {
  if (zone === 'fly') { toast('비행 중에는 좌석 화면에서 비행 지도를 볼 수 있어요 ✈', 2600); return; }
  if (zone === 'aqua') { toast('아쿠아리움 안이에요. \'거리로\'를 눌러 나가요', 2600); return; }
  if (zone === 'hotel' || zone === 'hroom') { toast('호텔 안이에요. 엘리베이터로 층을 옮기거나 \'거리로\'를 눌러 나가요', 2800); return; }
  const counts = Array(7).fill(0); for (const r of houses.values()) counts[(r.data.lane - 1) % 6 + 1]++;
  const mine = new Set([...myHouses.keys()].map(id => houses.get(id)).filter(Boolean).map(r => (r.data.lane - 1) % 6 + 1));
  $('lanesTitle').textContent = zone === 'beach' ? '별빛 해변 안내' : zone === 'air' ? '콩알 국제공항 안내' : zone === 'zoo' ? '콩알 동물원 안내' : zone === 'plaza' ? '콩알 거리 안내' : `${village}년생 마을 안내`; $('goPlazaMap').textContent = zone === 'plaza' || zone === 'zoo' || zone === 'air' || zone === 'beach' ? '마을로 돌아가기' : '콩알 거리로 가기'; $('laneBox').hidden = zone === 'plaza' || zone === 'zoo' || zone === 'air' || zone === 'beach';
  const box = $('laneList'); box.innerHTML = '';
  mapPlace = 0;
  for (let l = 1; l <= 6; l++) {
    const P = PLACES[l - 1], b = document.createElement('button'); b.type = 'button'; if (mine.has(l)) b.className = 'mine';
    b.innerHTML = `${P.e} ${P.n}<span>${counts[l] ? '집 ' + counts[l] + '채' : '아직 조용해요'}</span>`;
    b.onclick = () => goPlace(l);
    box.appendChild(b);
  }
  // 장소별 집 목록: 이름을 누르면 그 집 마당 앞으로
  const hb = $('houseList'); hb.innerHTML = '';
  for (let l = 1; l <= 6; l++) {
    const list = [...houses.values()].filter(r => (r.data.lane - 1) % 6 + 1 === l).sort((a, b) => myHouses.has(b.data.id) - myHouses.has(a.data.id) || a.data.nick.localeCompare(b.data.nick));
    if (!list.length) continue;
    const sec = document.createElement('div'); sec.className = 'hsec'; const h3 = document.createElement('b'); h3.textContent = PLACES[l - 1].e + ' ' + PLACES[l - 1].n; sec.appendChild(h3);
    list.forEach(r => { const c = document.createElement('button'); c.type = 'button'; if (myHouses.has(r.data.id)) c.className = 'mine'; c.textContent = (myHouses.has(r.data.id) ? '★ ' : '') + r.data.nick + '네'; c.onclick = () => { closeSheets(); goHouse(r, `${r.data.nick}네 마당 앞이에요`); }; sec.appendChild(c); });
    hb.appendChild(sec);
  }
  { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = '☕ 엄마들 사랑방<span>엄마들끼리 수다</span>'; b.onclick = () => goMomRoom(); box.appendChild(b); }
  openSheet('sheetLanes'); requestAnimationFrame(drawMap);
};

/* ---------- 자전거 ---------- */
function toggleBike(on) {
  if (on === undefined) on = !me.riding;
  if (on && zone === 'room') { toast('집 안에서는 자전거를 탈 수 없어요'); return; }
  if (on) { standUp(); stopSwing(); }
  setRiding(me, on); $('bikeBtn').textContent = on ? '자전거 내리기' : '자전거 타기'; $('bikeBtn').setAttribute('aria-pressed', on); pushMe(true);
  if (on) toast('따릉! 두 배로 빨라졌어요', 1800);
}
$('bikeBtn').onclick = () => toggleBike();

/* ---------- 처음 온 사람 안내 (3단계) ---------- */
const TOUR = [
  ['🏡', '우리 집', '집에 들어가면 <b>추억 극장</b>이 있어요. 앨범에 사진을 올리면 벽의 <b>액자</b>와 극장이 저절로 채워져요. <b>가족 초대</b>로 아빠·할머니도 함께 꾸며요.'],
  ['🌟', '콩알 거리', '오른쪽 위 <b>마을 안내</b>를 누르면 거리, 카페, 동물원, 호텔, 아쿠아리움으로 바로 가요. 아래 <b>한마디</b>로 다른 엄마 아빠와 이야기해요.'],
  ['✈️', '태교 여행', '거리 서쪽 <b>공항 리무진</b>을 타고 공항에 가서 탑승권을 받으면, 비행기를 타고 <b>별빛 해변</b>으로 여행을 떠나요.']];
function showTour(force) { ping('tour');
  if (!force) { try { if (localStorage.getItem('bv_tour') === '1') return; } catch { } }
  let i = 0; const ov = popup('tour', '<div id="tourBody"></div>');
  const draw = () => { const [e, t, d] = TOUR[i]; ov.querySelector('#tourBody').innerHTML = `<div class="tour"><div class="te">${e}</div><small>${i + 1} / ${TOUR.length}</small><b>${t}</b><p>${d}</p><div class="tb"><button type="button" class="skip">건너뛰기</button><button type="button" class="go">${i < TOUR.length - 1 ? '다음' : '시작하기 ✨'}</button></div></div>`;
    ov.querySelector('.skip').onclick = done; ov.querySelector('.go').onclick = () => { if (i < TOUR.length - 1) { i++; draw(); } else done(); }; };
  const done = () => { ov.remove(); try { localStorage.setItem('bv_tour', '1'); if (!localStorage.getItem('bv_tour_day')) localStorage.setItem('bv_tour_day', kstDay()); } catch { } };
  draw();
}
$('tourAgain').onclick = () => { closeSheets(); showTour(true); };
$('newsAgain').onclick = () => { closeSheets(); if (!mainRec() || !myHouses.has(mainRec().data.id)) { toast('우리 아기 집이 있으면 소식을 받아요'); return; } dailyNews(true); };
$('installBtn').onclick = () => { closeSheets(); installApp(); };
$('inqBtn').onclick = () => { closeSheets(); openInquiry('마을 안내'); };
/* ---------- 📢 콩알 게시판: 공지 · 이런 거 만들어 주세요 · 오류 제보 ---------- */
const KBD = { tab: 'notice', admin: null };
const BD_TABS = { notice: '📢 공지', idea: '💡 제안하기', bug: '🐞 오류 제보' }, BD_ST = { new: '접수', doing: '만드는 중', done: '반영 완료', no: '보류' };
async function openBoard(tab) {
  if (!sb) return; ping('board'); if (tab) KBD.tab = tab;
  if (KBD.admin === null) { try { await ensureAuth(); const { data } = await sb.rpc('bv_is_admin'); KBD.admin = !!data; } catch { KBD.admin = false; } }
  const ov = popup('board', `<header><b>📢 콩알 게시판</b><button type="button" data-x>닫기</button></header><div class="bd-tabs">${Object.entries(BD_TABS).map(([k, v]) => `<button type="button" data-t="${k}" aria-pressed="${k === KBD.tab}">${v}</button>`).join('')}</div><div id="bdBody"></div>`);
  ov.querySelectorAll('.bd-tabs button').forEach(b => b.onclick = () => { KBD.tab = b.dataset.t; ov.querySelectorAll('.bd-tabs button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawBoard(ov); });
  drawBoard(ov);
}
async function drawBoard(ov) {
  const box = ov.querySelector('#bdBody'), t = KBD.tab, canWrite = t !== 'notice' || KBD.admin;
  const intro = t === 'idea' ? '갖고 싶은 장소, 놀이, 기능을 마음껏 적어 주세요. <b>하나하나 읽고 최대한 반영해서 만들어 드려요.</b> 다른 분 글에 👍를 누르면 먼저 만들어요.' : t === 'bug' ? '이상하게 움직이거나 안 되는 게 있으면 알려 주세요. 어디서(장소), 무엇을 했을 때인지 적어 주시면 빨리 고칠 수 있어요. <b>제보는 운영자만 볼 수 있어요.</b>' : '콩알집 새 소식과 바뀐 점을 알려 드려요.';
  box.innerHTML = `<p class="sub">${intro}</p>${canWrite ? `<div class="bd-form"><input id="bdTitle" maxlength="40" placeholder="${t === 'idea' ? '예: 놀이공원 만들어 주세요' : t === 'bug' ? '예: 해변에서 캐릭터가 멈춰요' : '공지 제목'}"><textarea id="bdText" maxlength="600" placeholder="${t === 'idea' ? '어떤 모습이면 좋을지 자유롭게 적어 주세요' : t === 'bug' ? '언제, 어디서, 무엇을 했을 때 그랬는지 적어 주세요 (폰 기종도 알려 주시면 좋아요)' : '공지 내용'}"></textarea><button type="button" class="primary" id="bdSend">${t === 'notice' ? '공지 올리기' : '남기기'}</button></div>` : ''}<div class="bd-list"><p class="sub">불러오는 중…</p></div>`;
  if (canWrite) box.querySelector('#bdSend').onclick = async e => {
    const title = box.querySelector('#bdTitle').value.trim(), body = box.querySelector('#bdText').value.trim(); if (!body && !title) { toast('내용을 적어 주세요'); return; }
    e.currentTarget.disabled = true;
    try { await ensureAuth(); const { error } = await sb.rpc('bv_board_post', { p_kind: t, p_title: title, p_body: body || title, p_name: myName || '' }); if (error) throw error;
      toast(t === 'bug' ? '🐞 제보 고마워요! 확인하고 고칠게요' : t === 'idea' ? '💡 고마워요! 꼼꼼히 읽고 반영해 볼게요' : '📢 공지를 올렸어요', 2800); drawBoard(ov); }
    catch (er) { toast(errText(er, '올리지 못했어요')); e.currentTarget.disabled = false; }
  };
  let q = sb.from('bv_board').select('id,kind,uid,name,title,body,reply,status,hidden,created_at').eq('kind', t).order('created_at', { ascending: false }).limit(60);
  const { data, error } = await q; const list = box.querySelector('.bd-list'); if (error) { list.innerHTML = '<p class="sub">불러오지 못했어요</p>'; return; }
  const rows = data || []; let likes = new Map(), mine = new Set();
  if (t === 'idea' && rows.length) { const { data: lk } = await sb.from('bv_board_likes').select('post_id,uid').in('post_id', rows.map(r => r.id)); (lk || []).forEach(l => { likes.set(l.post_id, (likes.get(l.post_id) || 0) + 1); if (l.uid === myUid) mine.add(l.post_id); }); rows.sort((a, b) => (likes.get(b.id) || 0) - (likes.get(a.id) || 0) || b.id - a.id); }
  list.innerHTML = rows.length ? '' : `<p class="sub">${t === 'bug' ? '내가 남긴 제보가 여기 보여요.' : t === 'idea' ? '첫 아이디어를 남겨 주세요!' : '아직 공지가 없어요.'}</p>`;
  rows.forEach(r => {
    const d = document.createElement('div'); d.className = 'bd-post'; const dt = new Date(r.created_at);
    d.innerHTML = `<b></b><small></small><p></p>${r.reply ? '<div class="rp"><b style="font-size:13px">💬 운영자 답변</b><p></p></div>' : ''}<div class="act"></div>`;
    d.querySelector('b').textContent = r.title || (r.body || '').slice(0, 24);
    if (t !== 'notice') { const st = document.createElement('span'); st.className = 'st ' + r.status; st.textContent = BD_ST[r.status] || ''; d.querySelector('b').appendChild(st); }
    d.querySelector('small').textContent = `${clean(r.name || '')} · ${dt.getMonth() + 1}월 ${dt.getDate()}일${r.hidden ? ' · 숨김' : ''}`;
    d.querySelector('p').textContent = r.title && r.body !== r.title ? r.body : (r.title ? '' : r.body); if (!d.querySelector('p').textContent) d.querySelector('p').remove();
    if (r.reply) d.querySelector('.rp p').textContent = r.reply;
    const act = d.querySelector('.act');
    if (t === 'idea') { const b = document.createElement('button'); b.type = 'button'; const n = likes.get(r.id) || 0; b.textContent = `👍 나도 원해요 ${n}`; if (mine.has(r.id)) b.className = 'on';
      b.onclick = async () => { try { await ensureAuth(); const on = mine.has(r.id); const { error } = on ? await sb.from('bv_board_likes').delete().eq('post_id', r.id).eq('uid', myUid) : await sb.from('bv_board_likes').insert({ post_id: r.id }); if (error) throw error; on ? mine.delete(r.id) : mine.add(r.id); const c = (likes.get(r.id) || 0) + (on ? -1 : 1); likes.set(r.id, c); b.textContent = `👍 나도 원해요 ${c}`; b.className = on ? '' : 'on'; } catch (er) { toast(errText(er, '누르지 못했어요')); } };
      act.appendChild(b); }
    if (r.uid === myUid || KBD.admin) { const x = document.createElement('button'); x.type = 'button'; x.textContent = '지우기'; x.onclick = async () => { if (x.dataset.sure !== '1') { x.dataset.sure = '1'; x.textContent = '정말 지울까요?'; return; } const { error } = await sb.from('bv_board').delete().eq('id', r.id); if (error) { toast('지우지 못했어요'); return; } d.remove(); }; act.appendChild(x); }
    if (KBD.admin && t !== 'notice') { const a = document.createElement('button'); a.type = 'button'; a.textContent = '✍️ 답변·상태'; a.onclick = () => {
        if (d.querySelector('.bd-form')) return; const f = document.createElement('div'); f.className = 'bd-form'; f.style.marginTop = '8px';
        f.innerHTML = `<textarea maxlength="600" placeholder="답변 (비우면 답변 없음)"></textarea><div style="display:flex;gap:6px;flex-wrap:wrap">${Object.entries(BD_ST).map(([k, v]) => `<button type="button" class="ghost" data-s="${k}" style="flex:1;min-width:70px${k === r.status ? ';background:#fff1c8' : ''}">${v}</button>`).join('')}</div><label class="sub" style="display:flex;gap:6px;align-items:center"><input type="checkbox"${r.hidden ? ' checked' : ''}> 다른 사람에게 숨기기</label><button type="button" class="primary">저장</button>`;
        f.querySelector('textarea').value = r.reply || ''; let stv = r.status; f.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { stv = b.dataset.s; f.querySelectorAll('[data-s]').forEach(y => y.style.background = y === b ? '#fff1c8' : ''); });
        f.querySelector('.primary').onclick = async () => { const { error } = await sb.rpc('bv_board_reply', { p_id: r.id, p_reply: f.querySelector('textarea').value, p_status: stv, p_hidden: f.querySelector('input').checked }); if (error) { toast(errText(error, '저장하지 못했어요')); return; } toast('저장했어요'); drawBoard(ov); };
        d.appendChild(f); }; act.appendChild(a); }
    if (!act.children.length) act.remove();
    list.appendChild(d);
  });
  if (t === 'notice' && rows[0]) try { localStorage.setItem('bv_notice_seen', String(rows[0].id)); } catch { }
}
async function noticeCheck() {
  if (!sb) return; const { data } = await sb.from('bv_board').select('id,title').eq('kind', 'notice').order('id', { ascending: false }).limit(1); const n = data && data[0]; if (!n) return;
  let seen = 0; try { seen = Number(localStorage.getItem('bv_notice_seen') || 0); } catch { } if (n.id <= seen) return;
  setTimeout(() => toast(`📢 새 공지: ${clean(n.title || '')} · 마을 안내 > 게시판에서 볼 수 있어요`, 4200), 6000);
}
$('boardBtn').onclick = () => { closeSheets(); openBoard(); };

$('myDataBtn').onclick = () => { closeSheets(); openMyData(); };
setInterval(() => { if (zone === 'village' && myHouses && myHouses.size && $('memView').hidden && !document.querySelector('.bpop') && !document.querySelector('.sheet:not([hidden])')) { try { if (localStorage.getItem('bv_tour') === '1') return; } catch { return; } showTour(); } }, 3000);
/* ---------- 다시 올 이유: 주수별 아기 소식 · 가족이 남긴 새 소식 · 태어난 뒤 이어지기 · 앱처럼 설치 ---------- */
// 주수별 이야기 (일반적인 정보예요. 아기마다 조금씩 달라요)
const FRUIT_E = { 블루베리: '🫐', 라즈베리: '🍇', 체리: '🍒', 딸기: '🍓', 무화과: '🟣', 라임: '🍈', 레몬: '🍋', 복숭아: '🍑', 사과: '🍎', 아보카도: '🥑', 배: '🍐', 파프리카: '🫑', 망고: '🥭', 바나나: '🍌', 당근: '🥕', 파파야: '🧡', 자몽: '🍊', 옥수수: '🌽', 콜리플라워: '🥦', 양상추: '🥬', 브로콜리: '🥦', 가지: '🍆', 단호박: '🎃', 양배추: '🥬', 코코넛: '🥥', 배추: '🥬', 파인애플: '🍍', 멜론: '🍈', '허니듀 멜론': '🍈', '로메인 상추': '🥬', 근대: '🥬', 호박: '🎃', 수박: '🍉' };
const WEEK_DEV = {
  4: '작은 씨앗처럼 자리를 잡았어요. 엄마 몸이 아기를 맞을 준비를 시작해요.', 5: '심장이 될 부분이 생기기 시작해요.', 6: '작은 심장이 콩닥콩닥 뛰기 시작해요.', 7: '팔과 다리가 될 작은 싹이 돋아나요.',
  8: '손가락과 발가락 모양이 조금씩 생겨요.', 9: '꼬리가 사라지고 점점 아기다운 모습이 돼요.', 10: '중요한 기관들이 거의 다 자리를 잡았어요.', 11: '손을 폈다 오므렸다 할 수 있어요.',
  12: '손톱이 자라기 시작하고 딸꾹질도 해요.', 13: '지문이 생기기 시작해요. 세상에 하나뿐인 손가락이에요.', 14: '표정을 짓는 근육이 움직이기 시작해요.', 15: '빛을 조금씩 느낄 수 있어요.',
  16: '머리를 가누고 몸을 쭉 펴는 연습을 해요.', 17: '몸에 지방이 조금씩 붙기 시작해요.', 18: '귀가 자리를 잡아 소리를 듣기 시작해요. 말을 걸어 주세요.', 19: '몸을 보호하는 하얀 막(태지)이 생겨요.',
  20: '임신 기간의 절반을 지났어요! 태동을 느끼는 엄마도 많아요.', 21: '양수를 꿀꺽꿀꺽 삼키며 맛을 느껴요.', 22: '눈썹과 머리카락이 자라요.', 23: '엄마 목소리와 심장 소리를 기억하기 시작해요.',
  24: '폐가 숨 쉴 준비를 시작해요.', 25: '손을 쥐고 펴며 놀아요. 잠자는 시간과 깨는 시간이 생겨요.', 26: '눈을 뜨기 시작해요.', 27: '자고 깨는 리듬이 조금 더 뚜렷해져요.',
  28: '꿈을 꾸는 것처럼 눈이 빠르게 움직이는 잠을 자요.', 29: '근육과 폐가 쑥쑥 자라요.', 30: '머리카락이 더 자라고 빛에 반응해요.', 31: '고개를 이쪽저쪽 돌릴 수 있어요.',
  32: '발톱까지 다 생겼어요. 연습하듯 숨쉬기 움직임을 해요.', 33: '뼈가 단단해지고 있어요. 머리뼈는 태어날 때를 위해 말랑해요.', 34: '면역력을 엄마에게서 조금씩 받아요.', 35: '자리가 좁아져서 큰 움직임보다 꼼지락거려요.',
  36: '세상에 나올 자세를 준비해요.', 37: '언제 만나도 이상하지 않은 만삭이 됐어요.', 38: '세상에 나올 준비를 마무리하고 있어요.', 39: '곧 만나요! 하루하루가 소중해요.', 40: '예정일이에요. 곧 품에 안을 수 있어요.'
};
const FAM_TIPS = ['아빠 목소리로 동화 한 편 읽어 주기', '엄마 어깨 5분 주물러 주기', '아기에게 오늘 있었던 일 이야기해 주기', '추억 극장에 이번 주 사진 한 장 올리기', '가족 대화방에 응원 한마디 남기기', '좋아하는 노래 같이 듣기', '소원 분수에 소원 하나 빌기', '아기 이름 후보에 하트 눌러 주기'];
const MONTH_DEV = ['', '엄마 아빠 얼굴을 가까이서 바라봐요. 많이 안아 주세요.', '눈을 맞추고 방긋 웃기 시작해요.', '고개를 조금씩 가누고 옹알이를 해요.', '손을 뻗어 물건을 잡으려 해요.', '뒤집기를 시도해요.', '이유식을 시작하는 아기가 많아요.',
  '혼자 앉으려고 해요.', '기어 다니며 세상을 탐험해요.', '잡고 일어서려 해요.', '"엄마", "아빠" 비슷한 소리를 내요.', '가구를 잡고 걸음을 옮겨요.', '첫 돌이에요! 한 걸음 한 걸음 세상으로 나아가요.'];
function bornInfo(h) { if (!h.born_on) return null; const b = new Date(h.born_on + 'T00:00:00'), days = Math.floor((today0() - b) / DAY) + 1; const months = Math.max(0, Math.floor((days - 1) / 30.4)); const next = [[100, '백일'], [200, '200일'], [365, '첫 돌']].find(([n]) => n >= days); return { days, months, next }; }
function weekLine(h) { const wi = weekInfo(h.due); if (wi.w < 4 || wi.left < -14) return null; const w = Math.min(40, wi.w), fr = w >= 7 ? sizeOf(w) : (w <= 5 ? '참깨' : '렌틸콩'); return { w, d: wi.d, fruit: fr, e: FRUIT_E[fr] || '🌱', dev: WEEK_DEV[w] || WEEK_DEV[Math.max(4, Math.min(40, w))], tip: FAM_TIPS[w % FAM_TIPS.length] }; }
async function familyNews(id, since) {
  if (!sb || !myUid || !since) return null;
  const q = (t, extra) => { let x = sb.from(t).select('id', { count: 'exact', head: true }).eq('house_id', id).gt('created_at', since); return extra ? extra(x) : x; };
  const [a, l, w, c] = await Promise.all([q('bv_album', x => x.neq('owner', myUid)), q('bv_letters'), q('bv_wishes', x => x.neq('owner', myUid)), q('bv_famchat', x => x.neq('uid', myUid))].map(p => p.then(r => r.count || 0).catch(() => 0)));
  return { a, l, w, c, n: a + l + w + c };
}
/* ---------- 🫘 오늘의 콩알: 아기의 한마디 · 엄마의 하루 기록 · 가족 응원 ---------- */
const BABY_SAYS = {
  4: ['엄마, 나 여기 왔어! 아직 아주 작은 씨앗이지만 열심히 자리 잡는 중이야 🌱', '엄마 몸속이 포근해. 천천히, 같이 준비하자!'],
  5: ['엄마, 내 심장이 될 곳이 생기고 있대. 두근두근 준비 중!', '아직 콩알보다 작지만 매일매일 자라고 있어.'],
  6: ['엄마! 내 심장이 콩닥콩닥 뛰기 시작했어 💓', '오늘도 콩닥콩닥. 엄마 심장 소리랑 박자 맞춰 볼게.'],
  7: ['팔이랑 다리가 될 싹이 쏙 나왔어! 나중에 엄마 꼭 안아 줄 거야.', '엄마, 입덧 힘들지? 내가 열심히 자라는 중이라 그래. 고마워.'],
  8: ['손가락, 발가락 모양이 생기고 있어. 꼼지락꼼지락 연습 중!', '엄마, 오늘은 맛있는 거 조금이라도 먹자. 나도 같이 냠냠.'],
  9: ['이제 꼬리가 없어지고 점점 아기 모습이 돼 가! 신기하지?', '엄마 목소리가 좋아. 아직 잘은 안 들리지만 느껴져.'],
  10: ['중요한 몸속 기관들이 거의 다 자리를 잡았어. 이제 쑥쑥 클 일만 남았어!', '엄마, 나 이제 금귤만 해졌대 🍊'],
  11: ['손을 폈다 오므렸다 할 수 있어. 엄마 손 잡을 연습!', '오늘 딸꾹질을 했는지도 몰라. 엄마는 아직 못 느끼겠지만 히힛.'],
  12: ['손톱이 자라기 시작했어. 딸꾹질도 할 줄 알아!', '엄마, 이번 주는 조금 덜 힘들었으면 좋겠다. 내가 응원할게!'],
  13: ['세상에 하나뿐인 내 지문이 생기고 있어 🖐️', '엄마, 이제 레몬만큼 컸어 🍋 새콤달콤!'],
  14: ['얼굴 근육이 움직여. 찡그렸다 웃었다 표정 연습 중!', '엄마가 웃으면 나도 따라 웃고 있을지도 몰라 😊'],
  15: ['빛을 조금씩 느낄 수 있어. 엄마 배에 손전등 비추면 꼼지락할지도!', '엄마, 나 요즘 꽤 바빠. 쑥쑥 크느라고!'],
  16: ['엄마, 나 이제 아보카도만 해 🥑 이리저리 굴러다니는 중!', '귀가 자라고 있어. 조금 있으면 엄마 목소리 잘 들을 수 있어.'],
  17: ['조금씩 살이 붙고 있어. 포동포동해질 준비!', '엄마, 오늘 노래 한 곡 불러 줄래? 나 듣고 있을게 🎵'],
  18: ['엄마, 나 하품 연습했어 🥱 이제 엄마 목소리도 조금씩 들려!', '쿵쿵, 엄마 심장 소리가 제일 좋은 자장가야.'],
  19: ['오늘 엄마 배를 톡 찼는데 느꼈어? 아직 살짝일 수도 있어!', '엄마, 나 이제 망고만 해 🥭'],
  20: ['벌써 절반이야! 엄마 정말 수고 많았어 🎉', '오늘은 아빠 목소리도 들려줘. 누군지 궁금해!'],
  21: ['손가락 빨기 연습 중이야. 쪽쪽 👶', '엄마가 먹는 음식 맛을 조금씩 느낄 수 있대. 오늘 뭐 먹었어?'],
  22: ['눈썹이랑 속눈썹이 생겼어. 나 누구 닮았을까?', '엄마, 바나나만큼 컸어 🍌 발차기도 세졌지?'],
  23: ['소리에 깜짝깜짝 놀라기도 해. 큰 소리는 살살 부탁해!', '엄마 배를 쓰다듬으면 나도 기분이 좋아져.'],
  24: ['얼굴이 거의 다 완성됐어. 아주 귀엽대 (내 생각엔) 😚', '엄마, 오늘은 발 올리고 푹 쉬자.'],
  25: ['잠잘 때랑 깨어 있을 때가 생겼어. 지금은 깨어 있어!', '엄마, 내 딸꾹질 느껴져? 톡톡톡 리듬!'],
  26: ['눈을 살짝 뜨기 시작했어 👀 아직은 깜깜하지만!', '엄마 목소리가 이제 확실히 들려. 많이 얘기해 줘.'],
  27: ['꿈을 꿀지도 모른대. 무슨 꿈 꿀까? 엄마 꿈!', '엄마, 이제 양배추만 해 🥬 이번 주 진짜 고생했어.'],
  28: ['엄마, 빛이 오면 눈을 깜빡여. 세상 구경 연습 중!', '임신 후기 시작! 엄마, 무리하지 말고 천천히 가자.'],
  29: ['머리가 쑥쑥 자라고 있어. 똑똑해지는 중 🧠', '엄마 배가 좁아지기 시작했어. 꼼지락할 때 이해해 줘!'],
  30: ['엄마, 30주야! 이제 숨쉬기 연습도 열심히 해.', '엄마가 웃을 때 배가 흔들리는 거 재밌어 😄'],
  31: ['살이 포동포동 붙고 있어. 볼살 준비 완료!', '엄마, 허리 아프지? 오늘은 따뜻한 데서 쉬자.'],
  32: ['손톱이 손끝까지 자랐어. 태어나면 손톱 깎아 줘야 해!', '엄마, 나 이제 거의 다 컸어. 조금만 더!'],
  33: ['뼈가 단단해지고 있어. 머리만 말랑말랑!', '엄마, 내 이름 부르는 연습 해 줄래?'],
  34: ['엄마 배 속이 꽉 찼어. 그래도 여기가 제일 좋아.', '바깥 소리가 점점 궁금해져. 나 곧 만나러 갈게!'],
  35: ['엄마, 이제 멜론만 해 🍈 무거워서 미안해!', '오늘도 숨쉬기 연습, 빨기 연습, 다 했어!'],
  36: ['곧 나갈 자세를 잡는 중이야. 머리를 아래로 쏙!', '엄마, 출산 가방 챙겼어? 나 만날 준비 같이 하자 🎒'],
  37: ['이제 언제 만나도 괜찮을 만큼 자랐대! 두근두근.', '엄마, 무서워하지 마. 나도 열심히 할게.'],
  38: ['엄마 얼굴이 너무 궁금해. 곧 보자!', '오늘도 엄마 배 속에서 꼬물꼬물. 조금만 기다려 줘.'],
  39: ['엄마, 나 다 준비됐어! 이제 엄마 품이 기다려져.', '아빠한테도 전해 줘. 곧 만나자고 💛'],
  40: ['엄마, 드디어 만날 날이야! 그동안 품어 줘서 고마워 💛', '조금 늦어도 괜찮아. 나 천천히, 건강하게 갈게.'],
};
const BORN_SAYS = ['엄마, 오늘도 안아 줘서 고마워. 엄마 냄새가 제일 좋아 💛', '오늘 나 조금 더 컸어. 엄마는 알아챘어?', '엄마 목소리 들으면 마음이 편해져. 많이 불러 줘.', '아빠 품도 좋아! 오늘은 아빠랑도 놀자.', '엄마, 나 때문에 많이 피곤하지? 고마워. 사랑해.', '세상엔 신기한 게 너무 많아. 오늘은 뭐 보여 줄 거야?', '오늘 웃은 거 봤어? 엄마 보고 웃은 거야 😊'];
const MOODS_P = [['good', '😊', '좋아요'], ['sick', '🤢', '입덧'], ['tired', '😴', '피곤해요'], ['kick', '💓', '태동'], ['hard', '🥲', '힘들어요']];
const MOODS_B = [['good', '😊', '잘 놀았어요'], ['sleep', '😴', '잘 잤어요'], ['eat', '🍼', '잘 먹었어요'], ['cry', '😭', '많이 울었어요'], ['first', '🌟', '처음 한 일']];
function moodOf(k, born) { return (born ? MOODS_B : MOODS_P).find(m => m[0] === k) || ['', '🫘', k]; }
function babySays(h) { const dn = Math.floor((Date.now() + 9 * 3600000) / 86400000); if (h.born_on) return BORN_SAYS[dn % BORN_SAYS.length]; const w = Math.max(4, Math.min(40, weekInfo(h.due).w)), L = BABY_SAYS[w] || [WEEK_DEV[w] || '엄마, 오늘도 쑥쑥 크는 중이야!']; return L[dn % L.length]; }
async function dailySection(h) {
  const id = h.id, born = !!h.born_on, mm = myHouses.get(id) || {}, logger = born ? isParent(id) : !!mm.is_mom, today = kstDay();
  const from = new Date(Date.now() + 9 * 3600000 - 13 * 86400000).toISOString().slice(0, 10);
  let rows = [], hts = [];
  try { const { data } = await sb.from('bv_daily').select('id,uid,mood,note,day').eq('house_id', id).gte('day', from).order('day'); rows = data || [];
    if (rows.length) { const { data: hs } = await sb.from('bv_daily_hearts').select('daily_id,uid,name').in('daily_id', rows.map(r => r.id)); hts = hs || []; } } catch { }
  const mine = rows.filter(r => r.uid === myUid), todayMine = mine.find(r => r.day === today);
  const parentToday = rows.filter(r => r.day === today && r.uid !== myUid).pop();
  let streak = 0; { const days = new Set(mine.map(r => r.day)); for (let k = 0; k < 14; k++) { const d = new Date(Date.now() + 9 * 3600000 - k * 86400000).toISOString().slice(0, 10); if (days.has(d)) streak++; else if (k > 0) break; } }
  const strip = logger ? `<div class="dstrip">${Array.from({ length: 7 }, (_, i) => { const d = new Date(Date.now() + 9 * 3600000 - (6 - i) * 86400000).toISOString().slice(0, 10), r = mine.find(x => x.day === d); return `<span title="${d}">${r ? moodOf(r.mood, born)[1] : '·'}<i>${Number(d.slice(8))}</i></span>`; }).join('')}</div>` : '';
  const heartLine = r => { const hs = hts.filter(x => x.daily_id === r.id && x.uid !== myUid); return hs.length ? `<p class="dheart">💗 ${hs.map(x => clean(x.name || '가족')).slice(0, 4).join(', ')}${hs.length > 4 ? ` 외 ${hs.length - 4}명` : ''}이 응원했어요</p>` : ''; };
  let body = '';
  if (logger) {
    const opts = (born ? MOODS_B : MOODS_P).map(([k, e, t]) => `<button type="button" data-mood="${k}"${todayMine && todayMine.mood === k ? ' class="on"' : ''}>${e}<span>${t}</span></button>`).join('');
    body = `<p class="dq">${born ? `오늘 ${clean(h.nick)}${josa(h.nick, '는', '는')} 어땠어요?` : '오늘 엄마는 어때요?'}</p><div class="dmood">${opts}</div><input class="dnote" id="dNote" maxlength="80" placeholder="한 줄 메모 (선택) · 예: 오늘 처음 발차기!" value="${todayMine ? clean(todayMine.note || '') : ''}">${todayMine ? `<p class="dsaved">✓ 오늘 기록했어요${streak > 1 ? ` · 🌸 ${streak}일째 이어서 기록 중` : ''}</p>${heartLine(todayMine)}` : `<p class="dsaved" id="dHint">누르면 가족 대화방에도 소식이 가요</p>`}${!todayMine && mine.length ? (() => { const y = mine[mine.length - 1]; return heartLine(y); })() : ''}${strip}`;
  } else if (parentToday) {
    const m = moodOf(parentToday.mood, born), given = hts.some(x => x.daily_id === parentToday.id && x.uid === myUid);
    body = `<p class="dq">${born ? `오늘 ${clean(h.nick)}${josa(h.nick, '는', '는')}` : '오늘 엄마는'} <b>${m[1]} ${m[2]}</b>${born ? '' : '래요'}</p>${parentToday.note ? `<p class="dmemo">“${clean(parentToday.note)}”</p>` : ''}<button type="button" class="go2 dcheer" id="dCheer"${given ? ' disabled' : ''}>${given ? '💗 응원했어요' : '💗 응원 보내기'}</button>${heartLine(parentToday)}`;
  } else body = `<p class="dq" style="opacity:.75">${born ? '오늘 기록을 기다리고 있어요' : '엄마의 오늘 기록을 기다리고 있어요'}</p>`;
  const html = `<div class="dly"><div class="dsay"><span class="dbean">🫘</span><b>${clean(babySays(h))}</b></div>${body}</div>`;
  const bind = ov => {
    ov.querySelectorAll('[data-mood]').forEach(b => b.onclick = async () => {
      const k = b.dataset.mood, note = clean((ov.querySelector('#dNote') || {}).value || '').trim().slice(0, 80), m = moodOf(k, born); ov.querySelectorAll('[data-mood]').forEach(x => x.classList.toggle('on', x === b));
      try { await ensureAuth(); let error;
        if (todayMine) ({ error } = await sb.from('bv_daily').update({ mood: k, note }).eq('id', todayMine.id));
        else ({ error } = await sb.from('bv_daily').insert({ house_id: id, mood: k, note, week: born ? null : weekInfo(h.due).w }));
        if (error) throw error;
        if (!todayMine) { try { await sb.from('bv_famchat').insert({ house_id: id, body: `🫘 오늘의 콩알 · ${born ? `${h.nick}${josa(h.nick, '는', '는')} 오늘 ` : '엄마는 오늘 '}${m[1]} ${m[2]}${note ? ` · “${note}”` : ''}`.slice(0, 300) }); } catch { } }
        hearts(me.g.position, 5); toast(todayMine ? '오늘 기록을 바꿨어요' : `${m[1]} 기록했어요! 가족에게도 알렸어요 · 집 앞에 꽃이 하나 피었어요 🌸`, 2600); ping('daily'); const hr = houses.get(id); if (hr) { hr.flowerN = -1; houseFlowers(hr).catch(() => { }); }
        const hint = ov.querySelector('#dHint'); if (hint) hint.textContent = '✓ 오늘 기록했어요'; const last = ov.querySelector('.dstrip span:last-child'); if (last && last.firstChild) last.firstChild.textContent = m[1];
      } catch (er) { toast(errText(er, '기록하지 못했어요')); }
    });
    const ch = ov.querySelector('#dCheer'); if (ch) ch.onclick = async () => { ch.disabled = true; try { await ensureAuth(); const { error } = await sb.from('bv_daily_hearts').insert({ daily_id: parentToday.id, name: (myName || '가족').slice(0, 16) }); if (error) throw error; ch.textContent = '💗 응원했어요'; hearts(me.g.position, 8); toast('💗 응원을 보냈어요'); ping('cheer'); } catch (er) { ch.disabled = false; toast(errText(er, '보내지 못했어요')); } };
  };
  return { html, bind };
}
let newsShown = '';
async function dailyNews(force) {
  if (!force) { let tourOk = true; try { tourOk = localStorage.getItem('bv_tour') === '1'; } catch { } if (!tourOk || document.querySelector('.bpop') || !$('memView').hidden || zone === 'fly') { setTimeout(dailyNews, 5000); return; } }
  const r = mainRec(); if (!r || !myHouses.has(r.data.id) || !sb || !myUid) return; const h = r.data, id = h.id;
  const today = kstDay(); if (!force && newsShown === id + today) return;
  if (!force) { let td = '', nd = ''; try { td = localStorage.getItem('bv_tour_day') || ''; nd = localStorage.getItem('bv_news_day_' + id) || ''; } catch { } if (td === today || nd === today) { newsShown = id + today; return; } }
  let st = {}; try { st = JSON.parse(localStorage.getItem('bv_news_' + id) || '{}') || {}; } catch { }
  const bi = bornInfo(h), wl = bi ? null : weekLine(h);
  const weekNew = wl && st.w !== wl.w, monthNew = bi && st.m !== bi.months, mile = bi && [100, 200, 365].includes(bi.days) && st.mile !== bi.days;
  const fam = await familyNews(id, st.last);
  const dly = await dailySection(h);   // 오늘의 콩알은 매일 한 번 보여줘요
  newsShown = id + today; try { localStorage.setItem('bv_news_day_' + id, today); } catch { }
  let top = '';
  if (bi) { top = mile ? `<div class="nw big">🎉</div><b class="nt">오늘은 ${clean(h.nick)}의 ${bi.days === 100 ? '백일' : bi.days === 365 ? '첫 돌' : '200일'}이에요!</b><p>태어나 줘서 고마워. 가족 모두 축하해 주세요.</p>`
      : `<div class="nw big">👶</div><b class="nt">${clean(h.nick)} 태어난 지 ${bi.days}일째</b><p>${MONTH_DEV[Math.min(12, Math.max(1, bi.months + 1))]}</p>${bi.next ? `<small>${bi.next[1]}까지 ${bi.next[0] - bi.days}일 남았어요</small>` : ''}`; }
  else if (wl) top = weekNew || force ? `<div class="nw big">${wl.e}</div><b class="nt">${wl.w}주 ${clean(h.nick)}${josa(h.nick, '는', '는')} ${wl.fruit}만 해요</b><p>${wl.dev}</p><small>💡 이번 주 가족 할 일 · ${wl.tip}</small>` : `<p class="nwk">${wl.e} ${wl.w}주 · ${clean(h.nick)}${josa(h.nick, '는', '는')} ${wl.fruit}만 해요</p>`;
  top = dly.html + top;
  const famHtml = fam && fam.n ? `<div class="nf"><b>지난번 이후 가족이 남긴 것</b><div class="nfr">${fam.a ? `<button type="button" data-n="album">📷 사진 ${fam.a}</button>` : ''}${fam.l ? `<button type="button" data-n="mail">💌 편지 ${fam.l}</button>` : ''}${fam.w ? `<button type="button" data-n="wish">✨ 소원 ${fam.w}</button>` : ''}${fam.c ? `<button type="button" data-n="chat">💬 대화 ${fam.c}</button>` : ''}</div></div>` : '';
  const ov = popup('news', `<header><b>🫘 오늘의 콩알 · ${clean(h.nick)}</b><button type="button" data-x>닫기</button></header><div class="news">${top}${famHtml}<p class="fine">${bi ? '' : '주수별 이야기는 일반적인 정보예요. 아기마다 조금씩 달라요.'}</p><div class="nb">${bi ? '<button type="button" class="ghost2" id="newsPhoto">📸 이번 달 성장 사진</button>' : ''}${wl && weekNew ? '<button type="button" class="ghost2" id="newsWeek">📖 이번 주 한 장</button>' : ''}${(wl || bi) ? '<button type="button" class="ghost2" id="newsShare">📢 가족 대화방에 알리기</button>' : ''}<button type="button" class="go2" id="newsOk">좋아요</button></div></div>`);
  const done = () => { st.last = new Date().toISOString(); if (wl) st.w = wl.w; if (bi) { st.m = bi.months; if (mile) st.mile = bi.days; } try { localStorage.setItem('bv_news_' + id, JSON.stringify(st)); } catch { } ov.remove(); };
  ov.querySelector('#newsOk').onclick = done; ov.querySelector('[data-x]').onclick = done; dly.bind(ov);
  ov.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { done(); const k = b.dataset.n; if (k === 'chat') openFam(id); else if (k === 'album') { goRoomAnd(id, () => openAlbum()); } else if (k === 'mail') { goRoomAnd(id, () => $('bMail') && $('bMail').click()); } else if (k === 'wish') toast('광장 가운데 별 분수에서 가족의 소원을 볼 수 있어요', 3200); });
  { const nw = ov.querySelector('#newsWeek'); if (nw) nw.onclick = () => { done(); goRoomAnd(id, () => openWeekBook()); }; }
  { const np = ov.querySelector('#newsPhoto'); if (np) np.onclick = () => { done(); goRoomAnd(id, () => { openUpload(); toast(`${bi.months}개월 ${h.nick} 사진을 올려 주세요. 매달 같은 자리에서 찍으면 크는 게 한눈에 보여요 📸`, 4200); }); }; }
  const sh = ov.querySelector('#newsShare'); if (sh) sh.onclick = async () => {
    const body = bi ? `📢 ${h.nick} 태어난 지 ${bi.days}일째예요! ${MONTH_DEV[Math.min(12, Math.max(1, bi.months + 1))]}` : `📢 ${wl.w}주 소식: ${h.nick}${josa(h.nick, '는', '는')} 이제 ${wl.fruit}만 해요 ${wl.e} ${wl.dev}`;
    try { const { error } = await sb.from('bv_famchat').insert({ house_id: id, body: body.slice(0, 300) }); if (error) throw error; toast('가족 대화방에 알렸어요 💬'); sh.disabled = true; sh.textContent = '알렸어요 ✓'; } catch (er) { toast(errText(er, '알리지 못했어요')); }
  };
}
function goRoomAnd(id, fn) { const r = houses.get(id); if (!r) return; if (inRoom === r) { fn(); return; } goRoom(r); setTimeout(fn, 1400); }
// 홈 화면에 추가 (앱처럼)
let installEvt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (/[?&]install=1/.test(location.search)) { const b = $('installNow'); if (b) b.hidden = false; setTimeout(() => { if (!installEvt) return; const ov = popup('inst2', `<header><b>📲 홈 화면에 콩알집 추가</b><button type="button" data-x>닫기</button></header><p class="sub">버튼 한 번이면 홈 화면에 콩알집 아이콘이 생겨요.</p><button type="button" class="go2" id="inst2Go">추가하기</button>`); ov.querySelector('#inst2Go').onclick = () => { ov.remove(); if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; }); } }; }, 2500); } });
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
function installApp() {
  if (window.matchMedia && matchMedia('(display-mode: standalone)').matches) { toast('이미 앱으로 쓰고 있어요 😊'); return; }
  if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; }); return; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent), kakao = /KAKAOTALK/i.test(navigator.userAgent);
  if (kakao && !ios) { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.origin + '/?install=1'); return; }
  popup('install', `<header><b>📲 홈 화면에 콩알집 추가하기</b><button type="button" data-x>닫기</button></header><div class="news"><p>홈 화면 아이콘을 눌러 바로 들어올 수 있어요.</p>${kakao ? '<p><b>카톡 안에서 열었다면</b> 오른쪽 아래 <b>⋯ → 다른 브라우저로 열기</b>(사파리)를 먼저 눌러 주세요.</p>' : ''}${ios ? '<p><b>아이폰 사파리</b>: 아래쪽 <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b></p>' : '<p><b>안드로이드 크롬·삼성 인터넷</b>: 오른쪽 위 <b>⋮</b> 또는 아래 <b>≡</b> → <b>홈 화면에 추가</b> (또는 <b>앱 설치</b>)</p>'}</div>`);
}

/* ---------- 내 정보 관리: 집 지우기 · 나가기 · 내 기록 모두 지우기 ---------- */
async function wipeStorageFolder(houseId) {
  const B = sb.storage.from('bv-photos'); for (let k = 0; k < 20; k++) { const { data } = await B.list(houseId, { limit: 100 }); if (!data || !data.length) break; const paths = data.filter(f => f.name).map(f => `${houseId}/${f.name}`); if (!paths.length) break; const { error } = await B.remove(paths); if (error) break; }
}
async function deleteHouseFully(id) { await wipeStorageFolder(id); const { error } = await sb.rpc('bv_delete_house', { p_house: id }); if (error) throw error; }
function openMyData() { ping('mydata');
  if (!sb || !myUid) { toast('잠시 후 다시 눌러 주세요'); return; }
  const rows = [...myHouses.entries()].map(([id, m]) => { const r = houses.get(id), nick = r ? r.data.nick : '우리 아기'; return m.is_mom ? `<button type="button" data-del="${id}" data-nick="${clean(nick)}">🗑 ${clean(nick)}네 집과 모든 기록 지우기</button>` : `<button type="button" data-leave="${id}">🚪 ${clean(nick)}네 집에서 나가기</button>`; }).join('');
  const acct = AUTH.kakao ? `<p class="sub" style="background:#fff8d6;border-radius:12px;padding:8px 10px">💬 카카오 연결됨${AUTH.name ? ` · ${clean(AUTH.name)}` : ''} · 폰을 바꿔도 카카오로 로그인하면 그대로예요</p>` : `<button type="button" class="kakao" id="mdKakao" style="margin-bottom:8px">💬 카카오로 연결해서 앨범 지키기</button>`;
  const ov = popup('mydata', `<header><b>⚙️ 내 정보 관리</b><button type="button" data-x>닫기</button></header>${acct}<p class="sub">지운 기록은 되돌릴 수 없어요. 소중한 사진은 먼저 휴대폰에 저장해 두세요.</p><div class="menu">${rows || '<p class="sub">아직 들어간 집이 없어요.</p>'}<button type="button" id="delMe">🧹 내 기록 모두 지우고 그만 쓰기</button></div><p class="sub" style="font-size:12px">개인정보 관련 문의: designlabs@kakao.com · <a href="legal/privacy.html" target="_blank" rel="noopener">개인정보처리방침</a></p>`);
  { const kb = ov.querySelector('#mdKakao'); if (kb) kakaoReady().then(ok => { if (!ok) kb.remove(); else kb.onclick = () => kakaoConnect('hi'); }); }
  const sure = (b, text) => { if (b.dataset.sure) return true; b.dataset.sure = '1'; b.dataset.orig = b.textContent; b.textContent = text; b.style.borderColor = '#e2423a'; b.style.color = '#c0303a'; return false; };
  ov.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => {
    if (!sure(b, `정말 지울까요? 사진·편지·대화가 모두 사라지고 되돌릴 수 없어요. 한 번 더 누르면 지워요`)) return;
    b.disabled = true; b.textContent = '지우는 중…'; try { await deleteHouseFully(b.dataset.del); toast(`${b.dataset.nick}네 집을 지웠어요`, 3000); setTimeout(() => location.replace(location.pathname), 1200); } catch (er) { b.disabled = false; b.textContent = b.dataset.orig; b.dataset.sure = ''; toast(errText(er, '지우지 못했어요')); } });
  ov.querySelectorAll('[data-leave]').forEach(b => b.onclick = async () => {
    if (!sure(b, '정말 나갈까요? 한 번 더 누르면 나가요')) return;
    const { error } = await sb.rpc('bv_leave_house', { p_house: b.dataset.leave }); if (error) { toast(errText(error, '나가지 못했어요')); return; } toast('집에서 나왔어요'); setTimeout(() => location.replace(location.pathname), 1000); });
  ov.querySelector('#delMe').onclick = async e => {
    const b = e.target; if (!sure(b, '정말 모두 지울까요? 내가 만든 집, 올린 사진, 쓴 글, 대화가 모두 사라져요. 한 번 더 누르면 지워요')) return;
    b.disabled = true; b.textContent = '지우는 중…';
    try {
      for (const [id, m] of myHouses) if (m.is_mom) await deleteHouseFully(id);
      const B = sb.storage.from('bv-photos');
      for (const t of ['bv_album', 'bv_photos']) { const { data } = await sb.from(t).select('path').eq('owner', myUid).limit(1000); const ps = (data || []).map(r => r.path).filter(Boolean); for (let i = 0; i < ps.length; i += 100) await B.remove(ps.slice(i, i + 100)); }
      const { error } = await sb.rpc('bv_delete_me'); if (error) throw error;
      try { await sb.auth.signOut(); } catch { } try { Object.keys(localStorage).filter(k => /^(bv|sb-)/i.test(k)).forEach(k => localStorage.removeItem(k)); } catch { }
      b.textContent = '모두 지웠어요. 그동안 고마웠어요 💛'; setTimeout(() => location.replace(location.pathname), 1800);
    } catch (er) { b.disabled = false; b.textContent = b.dataset.orig; b.dataset.sure = ''; toast(errText(er, '지우지 못했어요. designlabs@kakao.com 으로 알려 주세요'), 4000); }
  };
}
/* ---------- 마을 안내 지도: 눌러서 바로 이동 ---------- */
let mapTf = null, mapPlace = 0;
function drawMap() {
  const c = $('mapC'), g = c.getContext('2d'), W = c.width, H = c.height; g.clearRect(0, 0, W, H);
  const font = (px, w = 400) => `${w} ${px}px "Jua", "Gowun Dodum", sans-serif`;
  if (zone === 'zoo') {
    const k = Math.min(W, H) / 150; mapTf = { zoo: true, k, cx: W / 2, cy: H / 2 - 30 }; const P = (x, z) => [W / 2 + x * k, mapTf.cy + z * k];
    g.fillStyle = '#86b96c'; g.fillRect(0, 0, W, H); g.strokeStyle = '#dccdb3'; g.lineWidth = 8.5 * k; { const [x, y] = P(0, 0); g.beginPath(); g.arc(x, y, 30.2 * k, 0, 7); g.stroke(); g.fillStyle = '#dccdb3'; g.beginPath(); g.arc(x, y, 12 * k, 0, 7); g.fill(); }
    { const [x, y] = P(-3.6, 30); g.fillRect(x, y, 7.2 * k, 36 * k); }
    g.textAlign = 'center';
    zooPens.forEach(q => { const [x, y] = P(q.cx - ZOO.x, q.cz - ZOO.z); g.fillStyle = q.water ? '#9fd0e8' : '#d8c08a'; g.beginPath(); g.arc(x, y, q.r * k, 0, 7); g.fill(); g.fillStyle = '#2b2a3a'; g.font = font(22, 700); g.fillText(q.n, x, y + 8); });
    { const [x, y] = P(0, ZOO.gateZ); g.fillStyle = '#c9614a'; g.font = font(20, 700); g.fillText('거리로 가는 문', x, y - 8); }
  } else if (zone === 'beach') {
    const k = Math.min(W, H) / 300; mapTf = { beach: true, k, cx: W / 2, cy: H / 2 }; const P = (x, z) => [W / 2 + x * k, H / 2 + z * k];
    g.fillStyle = '#2f7fae'; g.fillRect(0, 0, W, H); const poly = (off, c) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i <= 96; i++) { const a = i / 96 * 6.283, r = beachR(a) + off, [x, y] = P(Math.cos(a) * r, Math.sin(a) * r); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.fill(); }; poly(14, '#6fdcd2'); poly(0, '#f6e7c4'); poly(-20, '#8fbf6a');
    g.strokeStyle = '#e9d7ae'; g.lineWidth = 4.4 * k; g.beginPath(); for (let i = 0; i <= 96; i++) { const a = i / 96 * 6.283, r = beachR(a) - 26, [x, y] = P(Math.cos(a) * r, Math.sin(a) * r); i ? g.lineTo(x, y) : g.moveTo(x, y); } g.stroke(); { const [x0, y0] = P(-90, -4); g.fillStyle = '#e9d7ae'; g.fillRect(x0, y0, 160 * k, 8 * k); }
    { const [x0, y0] = P(BEACH_PIER.x0, BEACH_PIER.z - BEACH_PIER.w); g.fillStyle = '#a07850'; g.fillRect(x0, y0, (BEACH_PIER.x1 - BEACH_PIER.x0) * k, BEACH_PIER.w * 2 * k); }
    BEACH_SHOPS.forEach(sh => { const [x, y] = P(sh.x - 4, sh.z - 3); g.fillStyle = sh.c; g.fillRect(x, y, 8 * k, 6 * k); });
    g.textAlign = 'center'; const lab = (t, x, z, c = '#2b2a3a', px = 18) => { const [a, b] = P(x, z); g.fillStyle = c; g.font = font(px, 700); g.fillText(t, a, b); };
    lab('✈ 공항', 100, -8, '#2f4a8a'); lab('🐴 마차', 84, 22, '#8a5e40', 16); lab('🌺 대문', 58, -10, '#a8553a', 15); lab('가게 거리', -5, 26, '#7a3048', 15); lab('🍹 선셋 바', -80, -26, '#c9614a', 16); lab('🌊 그네', -116, 20, '#ffffff', 15); lab('🏮 풍등', -168, 44, '#ffe9a8', 15); lab('🛕 사원', 5, -72, '#5a5a5a', 15); { const a = 1.55, r = beachR(a) + 2; lab('🤿 스노클링', Math.cos(a) * r, Math.sin(a) * r - 6, '#ffffff', 17); } lab('🏖 선베드', 25, 108, '#2f7fae', 15); lab('🌅 노을', -150, -60, '#ffd27a', 20);
  } else if (zone === 'air') {
    const k = Math.min(W / 172, H / 140); mapTf = { air: true, k, cx: W / 2, cy: H / 2 + 4 * k }; const P = (x, z) => [W / 2 + x * k, mapTf.cy + z * k], R = (x0, x1, z0, z1, c) => { const [a, b] = P(x0, z0); g.fillStyle = c; g.fillRect(a, b, (x1 - x0) * k, (z1 - z0) * k); };
    g.fillStyle = '#8fbf7a'; g.fillRect(0, 0, W, H); R(-86, 86, 53, 69, '#55575f'); R(-86, 86, 46, 53, '#d8d2c8'); R(-78, 78, -64, 44, '#e9e6e1'); R(-78, 78, -6, -4.6, '#9aa3b5'); R(-4.5, 4.5, -6, -4.6, '#ffe14d');
    g.textAlign = 'center'; AIR_ISL.forEach(I => { R(I.x - 2.2, I.x + 2.2, 6.6, 29.4, '#2f4a8a'); const [x, y] = P(I.x, 18); g.fillStyle = '#ffe14d'; g.font = font(20, 700); g.fillText(I.l, x, y + 7); });
    AIR_SHOPS.forEach(sh => R(sh.x - 7, sh.x + 7, -34.6, -27.5, sh.c));
    const lab = (t, x, z, c = '#2b2a3a', px = 20) => { const [a, b] = P(x, z); g.fillStyle = c; g.font = font(px, 700); g.fillText(t, a, b); }; AIR_GATES.forEach(G => { R(G.x - 1.7, G.x + 1.7, -58.6, -57.4, G === AIR_MY_GATE ? '#ff8fc8' : '#2f4a8a'); const [x, y] = P(G.x, -60); g.fillStyle = G === AIR_MY_GATE ? '#c94a6a' : '#2b2a3a'; g.font = font(G === AIR_MY_GATE ? 20 : 16, 700); g.fillText(G === AIR_MY_GATE ? `✈${G.n}` : String(G.n), x, y - 4); }); lab('별빛 해변행 14번 게이트', 10, -66, '#c94a6a', 16);
    R(-5, 5, 19, 25, '#a8342e'); R(-10.5, 10.5, -17, -15, '#9aa3b5');
    
    lab('체크인 카운터', -49.5, 4, '#2f4a8a'); lab('체크인 카운터', 49.5, 4, '#2f4a8a'); lab('2번 출국장', 0, -8, '#c9614a'); lab('보안검색 · 출국심사', 0, -19, '#5a6a8a', 16); lab('면세 구역', 0, -24, '#7a3048'); lab('면세점', -44, -36, '#7a3048', 14); lab('면세점', 44, -36, '#7a3048', 14); lab('전통 공연', 0, 28, '#a8342e', 16); lab('🚌 리무진 (거리로)', 4, 51, '#c9614a'); lab('안내', 12, 40, '#2f4a8a', 16); lab('카페', -12, 40, '#8a5e40', 16);
  } else if (zone === 'plaza') {
    const Lm = PLAZA.r + 2, k = Math.min(W, H) / (Lm * 2); mapTf = { plaza: true, k, cx: W / 2, cy: H / 2 };
    const P = (x, z) => [W / 2 + x * k, H / 2 + z * k];
    g.fillStyle = '#cbbfae'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#86b96c'; { const [x, y] = P(SW, -Lm); g.fillRect(x, y, (Lm - SW) * k, (Lm - SW) * k); }
    g.fillStyle = '#e2d6c2'; { const [x, y] = P(-SW, -PLAZA.r); g.fillRect(x, y, SW * 2 * k, PLAZA.r * 2 * k); const [x2, y2] = P(-PLAZA.r, -SW); g.fillRect(x2, y2, PLAZA.r * 2 * k, SW * 2 * k); const [cx2, cy2] = P(0, 0); g.beginPath(); g.arc(cx2, cy2, SQ * k, 0, 7); g.fill(); }
    g.fillStyle = '#b5875f'; { const [x, y] = P(TERRACE.x0, TERRACE.z0); g.fillRect(x, y, (TERRACE.x1 - TERRACE.x0) * k, (TERRACE.z1 - TERRACE.z0) * k); }
    g.fillStyle = '#7fb3d0'; { const [x, y] = P(0, 0); g.beginPath(); g.arc(x, y, 4 * k, 0, 7); g.fill(); const [px, py] = P(52, -52); g.beginPath(); g.arc(px, py, 6 * k, 0, 7); g.fill(); }
    g.textAlign = 'center';
    plazaMarks.forEach(m => {
      const [x, y] = P(m.x, m.z);
      if (m.tier) { g.fillStyle = m.tier === 'premium' ? '#3a3f52' : m.tier === 'vacant' ? '#d9cfc0' : m.col; g.fillRect(x - m.w * k / 2, y - m.d * k / 2, m.w * k, m.d * k); if (m.tier !== 'vacant' && m.n) { g.fillStyle = m.tier === 'premium' ? '#fff' : '#2b2a3a'; g.font = font(m.tier === 'place' ? 17 : 16, m.tier === 'place' ? 700 : 400); const words = m.n.split(' '); words.forEach((w2, wi) => g.fillText(w2, x, y + 6 + (wi - (words.length - 1) / 2) * 18)); } }
      else { g.fillStyle = '#2b2a3a'; g.font = font(22, 700); g.fillText(m.n, x, y + (m.kind === 'fountain' ? -34 : 8)); }
    });
    const [gx, gy] = P(0, PLAZA.r - 2); g.fillStyle = '#c9614a'; g.font = font(20, 700); g.fillText('마을로 가는 문', gx, gy - 6);
    { const [bx, by] = P(-PLAZA.r + 8, 0); g.fillStyle = '#2f4a8a'; g.beginPath(); g.arc(bx, by, 14, 0, 7); g.fill(); g.font = font(18, 700); g.fillText('🚌', bx, by + 6); g.fillStyle = '#2f4a8a'; g.textAlign = 'left'; g.font = font(19, 700); g.fillText('공항 리무진', bx + 18, by + 7); g.textAlign = 'center'; }
  } else {
    const zp = mapPlace;   // 0 = 마을 전체, 1~6 = 그 장소만 크게
    const inPlace = r => (r.data.lane - 1) % 6 + 1 === zp;
    let maxSlot = 2; for (const r of houses.values()) if (!zp || inPlace(r)) maxSlot = Math.max(maxSlot, r.data.slot);
    const xr = zp ? LOT0 + (maxSlot + 1) * LOT + 4 : 60, z0 = zp ? rowZ(zp) - 9 : rowZ(6) - 16, z1 = zp ? rowZ(zp) + 17 : WZ1, k = zp ? Math.min(W / (xr * 2), H / (z1 - z0)) : H / (z1 - z0);
    mapTf = { plaza: false, k, ox: W / 2, oz: z0, top: (H - (z1 - z0) * k) / 2, place: zp };
    const P = (x, z) => [W / 2 + x * k, mapTf.top + (z - z0) * k];
    g.fillStyle = '#86b471'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#d8c6a4'; for (let l = 1; l <= 6; l++) { const [, y] = P(0, streetZ(l)); g.fillRect(0, y - 2.2 * k, W, 4.4 * k); }
    { const [x, y] = P(-3, z0); g.fillRect(x, y, 6 * k, H); }
    if (!zp) {
      // 장소마다 넓은 색 띠: 누르면 그 장소가 크게 보여요
      for (let l = 1; l <= 6; l++) {
        const [, y0] = P(0, rowZ(l) - 15), [, y1] = P(0, streetZ(l) + 3), Pl = PLACES[l - 1], cnt = [...houses.values()].filter(r => (r.data.lane - 1) % 6 + 1 === l).length;
        g.globalAlpha = .55; g.fillStyle = Pl.sign; g.fillRect(6, y0 + 3, W - 12, y1 - y0 - 6); g.globalAlpha = 1;
        g.strokeStyle = 'rgba(43,42,58,.25)'; g.lineWidth = 2; g.strokeRect(6, y0 + 3, W - 12, y1 - y0 - 6);
        g.textAlign = 'left'; g.fillStyle = '#2b2a3a'; g.font = font(30, 700); g.fillText(Pl.e + ' ' + Pl.n, 22, (y0 + y1) / 2 - 2);
        g.font = font(20); g.fillStyle = '#5a4e5a'; g.fillText(cnt ? `집 ${cnt}채 ›` : '조용해요 ›', 24, (y0 + y1) / 2 + 26);
      }
      g.fillStyle = '#d8c6a4'; { const [x] = P(-3, 0); g.fillRect(x, 0, 6 * k, H); }
      { const [x, y] = P(POND.x, POND.z); g.fillStyle = '#7fb3d0'; g.beginPath(); g.arc(x, y, Math.max(10, POND.r * k), 0, 7); g.fill(); }
      g.textAlign = 'center';
      { const [x, y] = P(MOM.x, MOM.z); g.fillStyle = '#c9946c'; g.beginPath(); g.arc(x, y, 12, 0, 7); g.fill(); g.fillStyle = '#2b2a3a'; g.font = font(20, 700); g.fillText('☕ 엄마들 사랑방', x, y - 18); }
      { const [x, y] = P(GATE.x, GATE.z - 1); g.fillStyle = '#e2826b'; g.beginPath(); g.arc(x, y, 10, 0, 7); g.fill(); g.fillStyle = '#2b2a3a'; g.font = font(20, 700); g.fillText('콩알 거리 가는 길', x + 90, y + 6); }
    } else {
      g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,.92)'; g.fillRect(8, 8, 172, 40); g.fillStyle = '#2b2a3a'; g.font = font(22, 700); g.fillText('‹ 마을 전체 지도', 18, 36);
      g.textAlign = 'center'; const [, sy] = P(0, streetZ(zp)); const t = PLACES[zp - 1].e + ' ' + PLACES[zp - 1].n; g.font = font(28, 700); const tw = g.measureText(t).width + 26; g.fillStyle = PLACES[zp - 1].sign; g.fillRect(W / 2 - tw / 2, sy - 20, tw, 40); g.fillStyle = '#2b2a3a'; g.fillText(t, W / 2, sy + 9);
    }
    // 집: 전체 지도에서는 우리 가족 집만 이름을 쓰고, 나머지는 작은 집 모양만. 장소를 누르면 모두 이름이 보여요
    const shown = [...houses.values()].filter(r => !zp || inPlace(r)), mineFirst = shown.sort((a, b) => myHouses.has(a.data.id) - myHouses.has(b.data.id));
    for (const r of mineFirst) {
      const [x, y] = P(r.pos.x, r.pos.z), mine = myHouses.has(r.data.id), w = zp ? Math.max(30, 6 * k) : mine ? 16 : 9, h = zp ? Math.max(24, 5 * k) : mine ? 16 : 9;
      g.fillStyle = mine ? '#f0c75a' : (STYLES[r.data.style] || STYLES.mushroom).roof; if (zp) g.fillRect(x - w / 2, y - h / 2, w, h); else { g.beginPath(); g.arc(x, y, w / 2, 0, 7); g.fill(); }
      if (mine) { g.strokeStyle = '#2b2a3a'; g.lineWidth = 3; if (zp) g.strokeRect(x - w / 2, y - h / 2, w, h); else { g.beginPath(); g.arc(x, y, w / 2, 0, 7); g.stroke(); } }
      if (zp || mine) { const t = (mine ? '★ ' : '') + r.data.nick + '네', up = zp && r.data.slot % 2 === 1, ly = up ? y - h / 2 - 32 : y + h / 2 + 4; g.font = font(zp ? 21 : 22, mine ? 700 : 400); const tw = g.measureText(t).width + 12; g.fillStyle = mine ? 'rgba(255,243,200,.95)' : 'rgba(255,255,255,.88)'; g.fillRect(x - tw / 2, ly, tw, 28); g.fillStyle = '#2b2a3a'; g.fillText(t, x, ly + 22); }
    }
  }
  // 나
  const p = me.g.position; let mx, my;
  if (mapTf.zoo) { mx = W / 2 + (p.x - ZOO.x) * mapTf.k; my = mapTf.cy + (p.z - ZOO.z) * mapTf.k; }
  else if (mapTf.air) { mx = W / 2 + (p.x - AIR.x) * mapTf.k; my = mapTf.cy + (p.z - AIR.z) * mapTf.k; }
  else if (mapTf.beach) { mx = W / 2 + (p.x - BEACH.x) * mapTf.k; my = mapTf.cy + (p.z - BEACH.z) * mapTf.k; }
  else if (mapTf.plaza) { mx = W / 2 + (p.x - PLAZA.x) * mapTf.k; my = H / 2 + (p.z - PLAZA.z) * mapTf.k; }
  else { const q = zone === 'room' && inRoom ? inRoom.pos : zone === 'cafe' ? { x: MOM.x, z: MOM.z } : p; mx = W / 2 + q.x * mapTf.k; my = mapTf.top + (q.z - mapTf.oz) * mapTf.k; }
  g.fillStyle = '#c9614a'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.beginPath(); g.arc(mx, my, 14, 0, 7); g.fill(); g.stroke();
  g.font = font(24, 700); g.fillStyle = '#c9614a'; g.fillText('나', mx, my - 22);
}
function freeNear(x, z) { if (!blocked(x, z)) return [x, z]; for (let r = .8; r < 12; r += .8) for (let a = 0; a < 6.28; a += .5) { const nx = x + Math.cos(a) * r, nz = z + Math.sin(a) * r; if (!blocked(nx, nz)) return [nx, nz]; } return null; }
$('mapC').addEventListener('click', e => {
  if (!mapTf) return; const c = $('mapC'), rc = c.getBoundingClientRect(), cx = (e.clientX - rc.left) * c.width / rc.width, cy = (e.clientY - rc.top) * c.height / rc.height;
  if (mapTf.beach) { const x = BEACH.x + (cx - mapTf.cx) / mapTf.k, z = BEACH.z + (cy - mapTf.cy) / mapTf.k, f = freeNear(x, z); if (!f) return; resetMove(); me.g.position.set(f[0], 0, f[1]); camSnap = true; closeSheets(); pushMe(true); return; }
  if (mapTf.air) { const x = AIR.x + (cx - mapTf.cx) / mapTf.k, z = AIR.z + (cy - mapTf.cy) / mapTf.k, f = freeNear(x, z); if (!f) return; resetMove(); me.g.position.set(f[0], 0, f[1]); camSnap = true; closeSheets(); pushMe(true); return; }
  if (mapTf.zoo) { const x = ZOO.x + (cx - mapTf.cx) / mapTf.k, z = ZOO.z + (cy - mapTf.cy) / mapTf.k, f = freeNear(x, z); if (!f) return; resetMove(); me.g.position.set(f[0], 0, f[1]); camSnap = true; closeSheets(); pushMe(true); return; }
  if (mapTf.plaza) {
    const x = PLAZA.x + (cx - mapTf.cx) / mapTf.k, z = PLAZA.z + (cy - mapTf.cy) / mapTf.k, f = freeNear(x, z); if (!f) return;
    resetMove(); me.g.position.set(f[0], 0, f[1]); camSnap = true; closeSheets(); pushMe(true); return;
  }
  if (mapTf.place && cx < 190 && cy < 56) { mapPlace = 0; drawMap(); return; }
  const x = (cx - c.width / 2) / mapTf.k, z = mapTf.oz + (cy - mapTf.top) / mapTf.k;
  if (!mapTf.place) { for (let l = 1; l <= 6; l++) if (z > rowZ(l) - 15 && z < streetZ(l) + 3) { mapPlace = l; drawMap(); return; } }
  const near = [...houses.values()].map(r => ({ r, d: Math.hypot(r.pos.x - x, r.pos.z + 3 - z) })).sort((a, b) => a.d - b.d)[0];
  closeSheets();
  if (near && near.d < 8) { goHouse(near.r, `${near.r.data.nick}네 마당 앞이에요`); return; }
  leaveRoomNow(); zone = 'village'; resetMove(); const f = freeNear(x, z); if (!f) return;
  me.g.position.set(f[0], 0, f[1]); camSnap = true; refreshCard(); pushMe(true);
});

/* ---------- 위 카드 ---------- */
function refreshCard() {
  { const homeZ = zone === 'village' || zone === 'room'; $('bGift').hidden = !homeZ; $('bDecor').hidden = !homeZ; $('bMail').hidden = true; $('bPhoto').hidden = !(zone === 'room' && inRoom && myHouses.has(inRoom.data.id) && !myHouses.get(inRoom.data.id).is_friend); }
  $('bikeBtn').hidden = zone === 'room' || zone === 'shop' || zone === 'cafe';
  if (zone === 'aqua') { $('bPlazaT').textContent = '거리로'; $('cardTitle').textContent = '콩알 아쿠아리움 🐋'; const sh = aquaShow(); $('cardLine').textContent = sh.on ? '🦭 지금 물개 공연 중이에요!' : `메인 수조 · 해저 터널 · 해파리관 · 펭귄 · 물개 공연 ${sh.next}분 뒤`; $('cardSize').hidden = true; resize(); return; }
  if (zone === 'hotel' || zone === 'hroom') { $('bPlazaT').textContent = '거리로'; $('cardTitle').textContent = '콩알 그랜드 호텔 🏨'; $('cardLine').textContent = zone === 'hroom' ? (HR.lounge ? '40층 스카이 라운지' : `${HR.f}층 · ${HR.no}`) : HT.mode === 'hall' ? `${HT.floor}층 객실 복도` : '1층 로비 · 엘리베이터로 올라가요'; $('cardSize').hidden = true; resize(); return; }
  if (zone === 'beach') { $('bPlazaT').textContent = '공항으로'; $('cardTitle').textContent = '별빛 해변 🌺'; $('cardLine').textContent = '노을 지는 섬 · 마차 · 바다 그네 · 풍등'; $('cardSize').hidden = true; resize(); return; }
  if (zone === 'fly') { $('bPlazaT').textContent = '비행 중'; $('cardTitle').textContent = '콩알항공 KB 0412'; $('cardLine').textContent = '별빛 해변으로 날아가는 중 ✈'; $('cardSize').hidden = true; resize(); return; }
  if (zone === 'air') { $('bPlazaT').textContent = '거리로'; $('cardTitle').textContent = '콩알 국제공항'; $('cardLine').textContent = AIRP.pass ? `탑승권 있음 · ${AIR_MY_GATE.n}번 게이트 별빛 해변행` : '체크인하고 해외여행 떠나요 ✈'; $('cardSize').hidden = true; resize(); return; }
  if (zone === 'zoo') { $('bPlazaT').textContent = '거리로'; $('cardTitle').textContent = '콩알 동물원'; $('cardLine').textContent = '동물 친구들에게 먹이를 줘요'; $('cardSize').hidden = true; resize(); return; }
  if (zone === 'cafe') { $('bPlazaT').textContent = CAFE_FROM === 'plaza' ? '콩알 거리' : '우리 마을'; $('cardTitle').textContent = '엄마들 사랑방'; $('cardLine').textContent = `${village}년생 엄마들 · 수다 한 잔`; $('cardSize').hidden = true; resize(); return; }
  if (zone === 'shop' && curShop) { $('bPlazaT').textContent = '거리로'; $('cardTitle').textContent = curShop.brand; $('cardLine').textContent = (curShop.label || (SHOP_TIERS[curShop.tier] || SHOP_TIERS.standard).label) + (curShop.sample ? ' · 입점 예시' : ''); $('cardSize').hidden = true; resize(); return; }
  $('bPlazaT').textContent = zone === 'plaza' ? '우리 마을' : '거리 가기';
  const r = mainRec();
  $('bHomeT').textContent = !myHouses.size ? '집 짓기' : zone === 'room' ? '마당으로' : '우리 집';
  if (zone === 'plaza') { $('cardTitle').textContent = '콩알 거리'; $('cardLine').textContent = '모든 마을 사람이 모이는 곳'; $('cardSize').hidden = true; resize(); return; }
  if (!r) { $('cardTitle').textContent = `${village}년생 마을`; $('cardLine').textContent = `집 ${houses.size}채`; $('cardSize').hidden = true; resize(); return; }
  const h = r.data, wi = weekInfo(h.due), info = myHouses.get(h.id);
  $('cardTitle').textContent = zone === 'room' && inRoom ? `${inRoom.data.nick} 방` : `${h.nick}네`;
  $('cardLine').innerHTML = '';
  const bi = bornInfo(h);
  if (bi) { $('cardLine').append(`태어난 지 `); const b0 = document.createElement('b'); b0.textContent = `${bi.days}일`; $('cardLine').append(b0); if (bi.next) $('cardLine').append(` · ${bi.next[1]}까지 ${bi.next[0] - bi.days}일`); }
  else { $('cardLine').append(wi.left >= 0 ? `${wi.w}주 ${wi.d}일 · ` : '');
  const b = document.createElement('b'); b.textContent = wi.left >= 0 ? ddayText(h.due) : '곧 만나요'; $('cardLine').append(b); }
  if (info && info.is_mom) $('cardLine').append(h.closed ? ' · 닫힌 집' : ' · 초대 ›');
  const sz = !bi && wi.left >= 0 && wi.w >= 7 ? sizeOf(wi.w) : null;
  $('cardSize').hidden = true; if (sz) $('cardSize').textContent = `이번 주 ${h.nick}${josa(h.nick, '는', '는')} ${sz}만큼 컸어요`;
  resize();
}

/* ---------- 실시간: 같은 곳(마을 또는 광장)에 지금 있는 사람들 ---------- */
let ch = null, chReady = false, lastPush = 0, lastSent = '', chName = '';
const peers = new Map();
const myKey = Math.random().toString(36).slice(2, 10);
function myState() {
  const p = me.g.position;
  return { n: myName.slice(0, 12), k: myLook, b: [...myHouses.values()].some(v => v.is_mom) ? 1 : 0, h: mainHouse || '', x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: +me.g.rotation.y.toFixed(2), rm: curRm(), e: myEmote, es: emoteSeq, s: mySay, ss: saySeq, sw: swinging ? swinging.data.id : '', st: me.sitH || 0, bk: me.riding ? 1 : 0, u: myUid || '' };
}
function curRm() { return zone === 'room' && inRoom ? inRoom.data.id : zone === 'shop' && curShop ? 'shop:' + curShop.id : zone === 'cafe' ? 'cafe:' + village : ROOF.on && ROOF.door ? 'roof:' + ROOF.door.shop.n : zone === 'hotel' ? 'hotel:' + (HT.mode === 'hall' ? HT.floor : 'lobby') : zone === 'hroom' ? 'hotel:' + HR.no : zone === 'aqua' ? 'aqua' : ''; }
/* 실시간 보내기
   - presence(누가 어디에 있는지): 이름·옷·장소가 바뀔 때만, 최소 4초 간격 + 1분마다.
     presence를 몇 초에 여러 번 보내면 서버가 연결을 끊어서 캐릭터가 깜빡였어요.
   - broadcast: 걷기 위치(0.25초), 인사·말풍선, 살아 있다는 신호(10초) */
let lastMeta = '', lastTrack = -1e9, lastMv = '', lastMvT = 0, lastAct = '', lastHb = 0, trackTimer = 0;
function slowMeta() { const st = myState(); const { x, z, r, e, es, s, ss, ...meta } = st; return { st, meta }; }
function doTrack() {
  clearTimeout(trackTimer); trackTimer = 0; if (!ch || !chReady || !me) return;
  const { st, meta } = slowMeta(); lastMeta = JSON.stringify(meta); lastTrack = performance.now();
  meta.ts = Math.floor(Date.now() / 10000) * 10; ch.track({ ...meta, x: st.x, z: st.z, r: st.r }).catch(() => {});
}
function pushMe(force) {
  if (!ch || !chReady || !me) return;
  const now = performance.now(); const { st, meta } = slowMeta();
  const ms = JSON.stringify(meta);
  if (ms !== lastMeta || now - lastTrack > 60000) {
    const wait = 4000 - (now - lastTrack);
    if (wait <= 0) doTrack(); else if (!trackTimer) trackTimer = setTimeout(doTrack, wait);
  }
  const act = st.es + '|' + st.ss;
  if (act !== lastAct) { const first = !lastAct; lastAct = act; if (!first) broadcast('act', { k: myKey, e: st.e, es: st.es, s: st.s, ss: st.ss }); }
  const mv = st.x + ',' + st.z + ',' + st.r;
  if (mv !== lastMv && now - lastMvT >= 250) { lastMv = mv; lastMvT = now; lastHb = now; broadcast('mv', { k: myKey, x: st.x, z: st.z, r: st.r }); return; }
  if (now - lastHb > 10000) { lastHb = now; broadcast('mv', { k: myKey, x: st.x, z: st.z, r: st.r }); }   // 살아 있다는 신호
}
function broadcast(event, payload) { if (ch && chReady) ch.send({ type: 'broadcast', event, payload }).catch(() => {}); }
function joinChannel(name) {
  if (!sb) return; if (!name) name = 'bv-' + village;
  if (ch) { sb.removeChannel(ch); ch = null; }
  peers.forEach(v => dropPerson(v.p)); peers.clear(); chReady = false; chName = name;
  const c = sb.channel(name, { config: { presence: { key: myKey }, broadcast: { self: false } } }); ch = c;
  c.on('presence', { event: 'sync' }, () => {
    if (ch !== c) return;
    const ps = c.presenceState(), seen = new Set();
    for (const [k, arr] of Object.entries(ps)) {
      if (k === myKey || !arr || !arr.length) continue; const s = arr[arr.length - 1]; if (typeof s.x !== 'number') continue;
      if (s.u && myUid && s.u === myUid) continue;   // 같은 계정으로 다른 기기에서 들어온 나는 안 그려요
      if (s.u && Object.entries(ps).some(([k2, a2]) => k2 !== k && k2 !== myKey && a2 && a2.length && a2[a2.length - 1].u === s.u && (a2[a2.length - 1].ts || 0) > (s.ts || 0))) continue;   // 같은 사람이 여러 번 잡히면 가장 최근 것만
      seen.add(k); let v = peers.get(k); const moved = v && v.mvT && performance.now() - v.mvT < 1500;
      const fam = s.h && myHouses.has(s.h);
      if (!v || v.k !== s.k || v.name !== s.n) { if (v) dropPerson(v.p); const p = makePerson({ name: String(s.n || '이웃').slice(0, 12), look: s.k, belly: !!s.b, cls: fam ? 'fam' : '' }); p.g.position.set(s.x, 0, s.z); v = { p, k: s.k, name: s.n, es: s.es, ss: s.ss }; peers.set(k, v); }
      v.u = typeof s.u === 'string' ? s.u : ''; v.ts = s.ts || 0; v.seen = Date.now(); if (v.u && ADMINS.has(v.u) && !v.p.admin) adminLook(v.p, v.name); if (!moved) { v.tx = s.x; v.tz = s.z; v.tr = s.r; } v.rm = s.rm || ''; v.sw = s.sw || ''; v.p.sitH = typeof s.st === 'number' ? Math.min(40, Math.max(0, s.st)) : 0; if (!!s.bk !== v.p.riding) setRiding(v.p, !!s.bk);
      if (s.es !== v.es) { v.es = s.es; if (['wave', 'jump', 'heart', 'dance'].includes(s.e)) doEmote(v.p, s.e); }
      if (s.ss !== v.ss) { v.ss = s.ss; if (typeof s.s === 'string' && s.s && !BLOCK.has(v.u)) { say(v.p, s.s.slice(0, 40)); } }
    }
    for (const [k, v] of peers) if (!seen.has(k)) { dropPerson(v.p); peers.delete(k); }
  });
  c.on('broadcast', { event: 'act' }, ({ payload: q }) => { const v = q && peers.get(q.k); if (!v) return; v.seen = Date.now();
    if (q.es !== v.es) { v.es = q.es; if (['wave', 'jump', 'heart', 'dance'].includes(q.e)) doEmote(v.p, q.e); }
    if (q.ss !== v.ss) { v.ss = q.ss; if (typeof q.s === 'string' && q.s && !BLOCK.has(v.u)) { say(v.p, q.s.slice(0, 40)); } } });
  c.on('broadcast', { event: 'mv' }, ({ payload: q }) => { const v = q && peers.get(q.k); if (!v || typeof q.x !== 'number') return; v.tx = q.x; v.tz = q.z; v.tr = q.r; v.mvT = performance.now(); v.seen = Date.now(); });
  c.on('broadcast', { event: 'gift' }, ({ payload }) => { if (payload && houses.has(payload.h)) reloadHouseItems(payload.h); });
  c.on('broadcast', { event: 'interior' }, ({ payload }) => { if (!payload) return; const r = houses.get(payload.h); if (!r) return; r.data.wall = String(payload.wall || 'cream'); r.data.floor = String(payload.floor || 'oak'); if (inRoom === r) dressRoom(r); });
  c.on('broadcast', { event: 'photo' }, ({ payload }) => { if (payload && inRoom && inRoom.data.id === payload.h) dressRoom(inRoom); });
  c.on('broadcast', { event: 'mail' }, ({ payload }) => { if (payload && myHouses.has(payload.h)) { const r = houses.get(payload.h); if (r) toast(`${r.data.nick}네 우편함에 새 편지가 왔어요`); } });
  c.on('broadcast', { event: 'house' }, () => loadVillage());
  c.subscribe((s, err) => { window.__bvch = { name, s, err: err ? String(err.message || err) : '' }; if (ch !== c) return;
    if (s === 'SUBSCRIBED') { chReady = true; lastMeta = ''; lastTrack = -1e9; doTrack(); }
    else if (s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') { chReady = false; clearTimeout(chRetry); chRetry = setTimeout(() => { if (ch === c && chName === name) joinChannel(name); }, 4000); }   // 끊기면 다시 붙어요
  });
}
let chRetry = 0;
setInterval(() => { if (ch && chReady && me) pushMe(false); const now = Date.now(); for (const [k, v] of peers) if (v.seen && now - v.seen > 150000) { dropPerson(v.p); peers.delete(k); } }, 10000);   // 내 시계 기준으로 2분 반 넘게 소식 없으면 유령
// 화면을 다시 켰을 때 연결이 끊겨 있으면 다시 붙어요
document.addEventListener('visibilitychange', () => { if (!document.hidden && chName && (!ch || !chReady)) joinChannel(chName); });

/* ---------- 귓속말: 캐릭터를 누르면 두 사람만 보는 대화 ---------- */
let wOpen = null, wSub = null;
const hhmm = t => { const d = new Date(t); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };
function peerAt(cx, cy) {
  let best = null, bd = 46;
  for (const v of peers.values()) {
    if (!v.p.g.visible) continue; v3.set(v.p.g.position.x, v.p.g.position.y + 1.05, v.p.g.position.z).project(camera); if (v3.z > 1) continue;
    const d = Math.hypot((v3.x * .5 + .5) * innerWidth - cx, (-v3.y * .5 + .5) * innerHeight - cy); if (d < bd) { bd = d; best = v; }
  }
  return best;
}
function chatRow(box, who, body, mine, t, onDel) {
  const m = document.createElement('div'); m.className = 'm' + (mine ? ' me' : '');
  const b = document.createElement('b'); b.textContent = (mine ? '나' : who) + ' · ' + hhmm(t); m.appendChild(b);
  m.appendChild(document.createTextNode(clean(body)));
  if (onDel) { const x = document.createElement('button'); x.type = 'button'; x.textContent = '지우기'; x.onclick = onDel; b.appendChild(x); }
  const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60; box.querySelector('.empty')?.remove(); box.appendChild(m); if (stick) box.scrollTop = box.scrollHeight; return m;
}
async function openWhisper(uid, name) { ping('whisper');
  if (!uid) { toast('이 이웃은 아직 귓속말을 받을 수 없어요'); return; }
  if (uid === myUid) return;
  if (BLOCK.has(uid)) { toast('차단한 사람이에요. 💬 대화 → 차단에서 풀 수 있어요'); return; }
  openSheet('sheetWhisper'); wOpen = { uid, name }; $('wTitle').textContent = `${name}에게 귓속말`; rememberName(uid, name); markSeen('w:' + uid);
  const box = $('wList'); box.innerHTML = '<p class="empty">불러오는 중…</p>';
  try {
    await ensureAuth(); subWhispers();
    const hid = await sb.from('bv_whisper_hide').select('at').eq('other', uid).maybeSingle(); const since = hid.data ? hid.data.at : '1970-01-01';
    const { data, error } = await sb.from('bv_whispers').select('from_uid,to_uid,from_name,body,created_at').or(`and(from_uid.eq.${myUid},to_uid.eq.${uid}),and(from_uid.eq.${uid},to_uid.eq.${myUid})`).gt('created_at', since).order('created_at', { ascending: false }).limit(40);
    if (error) throw error; if (!wOpen || wOpen.uid !== uid) return;
    box.innerHTML = data.length ? '' : '<p class="empty">살짝 말을 걸어 보세요</p>';
    data.reverse().forEach(r => chatRow(box, r.from_name || name, r.body, r.from_uid === myUid, r.created_at));
    box.scrollTop = box.scrollHeight;
  } catch { box.innerHTML = '<p class="empty">지금은 불러오지 못했어요</p>'; }
  setTimeout(() => $('wIn').focus(), 50);
}
$('wForm').onsubmit = async e => {
  e.preventDefault(); const body = clean($('wIn').value.trim()).slice(0, 120); if (!body || !wOpen) return;
  const to = wOpen; $('wIn').value = '';
  try {
    await ensureAuth();
    const { error } = await sb.from('bv_whispers').insert({ to_uid: to.uid, from_name: myName.slice(0, 12), body });
    if (error) throw error;
    if (wOpen === to) chatRow($('wList'), '', body, true, Date.now()); { let c = WCONV.get(to.uid); if (!c) { c = { uid: to.uid, name: to.name }; WCONV.set(to.uid, c); } c.last = nowIso(); c.body = body; }
  } catch (er) { $('wIn').value = body; toast(errText(er, '보내지 못했어요. 잠시 후 다시 해주세요')); }
};
function subWhispers() {
  if (wSub || !sb || !myUid) return;
  wSub = sb.channel('bv-w-' + myUid).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bv_whispers', filter: 'to_uid=eq.' + myUid }, ({ new: r }) => {
    if (!r || r.to_uid !== myUid || BLOCK.has(r.from_uid)) return;
    rememberName(r.from_uid, r.from_name); { let c = WCONV.get(r.from_uid); if (!c) { c = { uid: r.from_uid }; WCONV.set(r.from_uid, c); } c.name = r.from_name || c.name || '이웃'; c.last = r.created_at; c.body = r.body; }
    if (wOpen && wOpen.uid === r.from_uid && !$('sheetWhisper').hidden) { chatRow($('wList'), r.from_name || wOpen.name, r.body, false, r.created_at); markSeen('w:' + r.from_uid); return; }
    bump('w:' + r.from_uid);
    const pop = $('wPop'); pop.innerHTML = ''; pop.append(`🤫 ${clean(r.from_name || '이웃')}: ${clean(r.body).slice(0, 60)}`); const sm = document.createElement('small'); sm.textContent = '눌러서 답장하기'; pop.appendChild(sm);
    pop.hidden = false; pop.onclick = () => { pop.hidden = true; openWhisper(r.from_uid, r.from_name || '이웃'); };
    clearTimeout(pop.t); pop.t = setTimeout(() => { pop.hidden = true; }, 9000);
  }).subscribe();
}

/* ---------- 엄마들 사랑방: 마을마다 하나, 그 마을 엄마들만 쓰고 읽어요. 대화는 저장돼요 ---------- */
let momSub = null;
function villageMom() { for (const [id, m] of myHouses) { const r = houses.get(id); if (m.is_mom && r && r.data.village === village && !r.data.is_demo) return true; } return false; }
function goMomRoom() {
  closeSheets(); if (zone === 'hotel' || zone === 'hroom') { hotelCleanup(); zone = 'plaza'; } if (zone === 'aqua') { aquaCleanup(); zone = 'plaza'; } if (zone === 'fly') { flyCleanup(); zone = 'air'; } if (zone === 'beach') { beachCleanup(); zone = 'air'; } const wasPlaza = ['plaza', 'shop', 'zoo', 'air'].includes(zone); if (zone === 'air') { airNPC.forEach(o => dropPerson(o.p)); airNPC = []; if (AIR.g) AIR.g.visible = false; } leaveRoomNow(); zone = 'village'; resetMove();
  me.g.position.set(MOM.x + 5, 0, MOM.z); me.g.rotation.y = -Math.PI / 2; camYaw = Math.PI / 2; camSnap = true; refreshCard();
  if (wasPlaza) joinChannel('bv-' + village); else pushMe(true);
  setTimeout(enterCafe, 350);
}
async function openMom() { ping('momchat');
  openSheet('sheetMom'); $('momTitle').textContent = `엄마들 사랑방 · ${village}년생`;
  const box = $('momList'), ok = villageMom(); $('momForm').hidden = !ok;
  if (!ok) { $('momSub').textContent = `${village}년생 마을에 집을 지은 엄마만 들어와 이야기할 수 있어요. 엄마들끼리 편하게 이야기하는 곳이라 가족은 볼 수 없어요.`; box.innerHTML = '<p class="empty">☕ 엄마들만의 공간이에요</p>'; return; }
  $('momSub').textContent = '같은 해에 아기를 기다리는 엄마들끼리 이야기 나누는 곳이에요. 대화는 저장돼요. 이름을 누르면 귓속말·차단·신고를 할 수 있어요.'; markSeen('mom:' + village);
  box.innerHTML = '<p class="empty">불러오는 중…</p>';
  try {
    const { data, error } = await sb.from('bv_chat').select('id,uid,name,body,created_at').eq('village', village).order('created_at', { ascending: false }).limit(80);
    if (error) throw error; if ($('sheetMom').hidden) return;
    box.innerHTML = data.length ? '' : '<p class="empty">첫 인사를 남겨 보세요</p>';
    data.reverse().forEach(momRow); box.scrollTop = box.scrollHeight;
    momListen();
  } catch { box.innerHTML = '<p class="empty">지금은 불러오지 못했어요</p>'; }
}
function momRow(r) {
  if (BLOCK.has(r.uid)) return; const mine = r.uid === myUid; let el = null;
  el = chatRow($('momList'), r.name || '엄마', r.body, mine, r.created_at, mine && r.id ? async () => { const { error } = await sb.from('bv_chat').delete().eq('id', r.id); if (!error) el.remove(); else toast('지우지 못했어요'); } : null);
  if (!mine) { const b = el.querySelector('b'); b.style.cursor = 'pointer'; b.onclick = () => userMenu(r.uid, r.name || '엄마', '엄마들 사랑방', r.body); }
}
function momListen() {
  if (momSub && momSub.v === village) return; momLeave(true); if (!sb || !villageMom()) return;
  const v = village;
  momSub = sb.channel('bv-chat-' + v).on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bv_chat', filter: 'village=eq.' + v }, ({ new: r }) => {
    if (!r || r.uid === myUid) return;
    if (!$('sheetMom').hidden) momRow(r);
    if (zone === 'cafe') { const pv = [...peers.values()].find(x => x.u === r.uid && x.p.g.visible); if (pv) say(pv.p, r.body.slice(0, 40), 6000); else if ($('sheetMom').hidden) toast(`${r.name}: ${clean(r.body).slice(0, 30)}`); }
  }).subscribe(); momSub.v = v;
}
function momLeave(force) { if (!force && zone === 'cafe') return; if (momSub) { sb.removeChannel(momSub); momSub = null; } }
$('momForm').onsubmit = async e => {
  e.preventDefault(); const body = clean($('momIn').value.trim()).slice(0, 200); if (!body) return; $('momIn').value = '';
  try {
    const { data, error } = await sb.from('bv_chat').insert({ village, body }).select('id,uid,name,body,created_at').single();
    if (error) throw error; momRow(data); if (zone === 'cafe') { say(me, body.slice(0, 40), 6000); }
  } catch (er) { $('momIn').value = body; toast(errText(er, '보내지 못했어요. 잠시 후 다시 해주세요')); }
};

/* ---------- 💬 대화 모음: 가족 대화방 · 사랑방 · 귓속말 + 안 읽은 표시 · 차단 · 신고 · 한마디 기록 ---------- */
const SEEN = (() => { try { return JSON.parse(localStorage.getItem('bv_seen') || '{}') || {}; } catch { return {}; } })();
const UNREAD = new Map(), WCONV = new Map(), BLOCK = new Set();
const BLOCKN = (() => { try { return JSON.parse(localStorage.getItem('bv_blockn') || '{}') || {}; } catch { return {}; } })();
let famOpen = null, talkSub = null;
const nowIso = () => new Date().toISOString();
function seenSave() { try { localStorage.setItem('bv_seen', JSON.stringify(SEEN)); } catch { } }
function markSeen(k) { SEEN[k] = nowIso(); seenSave(); UNREAD.set(k, 0); talkBadge(); }
function talkBadge() { let n = 0; UNREAD.forEach(v => n += v); ['talkBadge', 'talkBadgeD'].forEach(id => { const b = $(id); if (!b) return; b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n); }); if (!$('sheetTalk').hidden) drawTalk(); }
function bump(k) { UNREAD.set(k, (UNREAD.get(k) || 0) + 1); talkBadge(); }
function notifyPop(text, onTap) { const pop = $('wPop'); pop.innerHTML = ''; pop.append(text); const sm = document.createElement('small'); sm.textContent = '눌러서 보기'; pop.appendChild(sm); pop.hidden = false; pop.onclick = () => { pop.hidden = true; onTap(); }; clearTimeout(pop.t); pop.t = setTimeout(() => { pop.hidden = true; }, 8000); }
async function talkInit() {
  if (!sb || !myUid) return;
  try { const { data } = await sb.from('bv_blocks').select('blocked'); BLOCK.clear(); (data || []).forEach(r => BLOCK.add(r.blocked)); } catch { }
  if (!SEEN.base) { SEEN.base = nowIso(); seenSave(); }
  const since = k => SEEN[k] || SEEN.base;
  const jobs = [...myHouses.keys()].filter(id => !(myHouses.get(id) || {}).is_friend).map(async id => { const { count } = await sb.from('bv_famchat').select('id', { count: 'exact', head: true }).eq('house_id', id).neq('uid', myUid).gt('created_at', since('fam:' + id)); UNREAD.set('fam:' + id, count || 0); });
  if (villageMom()) jobs.push((async () => { const k = 'mom:' + village, { data } = await sb.from('bv_chat').select('uid').eq('village', village).neq('uid', myUid).gt('created_at', since(k)).limit(200); UNREAD.set(k, (data || []).filter(r => !BLOCK.has(r.uid)).length); })());
  jobs.push((async () => { const hs = await sb.from('bv_whisper_hide').select('other,at'); const HID = new Map((hs.data || []).map(r => [r.other, r.at])); const { data } = await sb.from('bv_whispers').select('from_uid,to_uid,from_name,body,created_at').or(`from_uid.eq.${myUid},to_uid.eq.${myUid}`).order('created_at', { ascending: false }).limit(300);
    WCONV.clear(); (data || []).forEach(r => { const other = r.from_uid === myUid ? r.to_uid : r.from_uid; if (BLOCK.has(other) || (HID.get(other) && r.created_at <= HID.get(other))) return; let c = WCONV.get(other); if (!c) { c = { uid: other, name: '', last: r.created_at, body: r.body }; WCONV.set(other, c); } if (r.from_uid !== myUid && !c.name) c.name = r.from_name; if (r.from_uid !== myUid && r.created_at > since('w:' + other)) UNREAD.set('w:' + other, (UNREAD.get('w:' + other) || 0) + 1); });
    WCONV.forEach(c => { if (!c.name) c.name = BLOCKN[c.uid] || (WNAME[c.uid] || '이웃'); }); })());
  await Promise.allSettled(jobs); talkBadge(); talkListen();
}
let WNAME = (() => { try { return JSON.parse(localStorage.getItem('bv_wname') || '{}') || {}; } catch { return {}; } })();
function rememberName(uid, name) { if (!uid || !name) return; WNAME[uid] = name; try { localStorage.setItem('bv_wname', JSON.stringify(WNAME)); } catch { } }
function talkListen() {
  if (talkSub) { sb.removeChannel(talkSub); talkSub = null; } if (!sb || !myUid) return;
  let ch = sb.channel('bv-talk-' + myUid + '-' + Date.now());
  for (const id of [...myHouses.keys()].filter(id => !(myHouses.get(id) || {}).is_friend)) ch = ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bv_famchat', filter: 'house_id=eq.' + id }, ({ new: r }) => {
    if (!r || r.uid === myUid) return; const k = 'fam:' + r.house_id;
    if (famOpen === r.house_id && !$('sheetFam').hidden) { famRow(r); markSeen(k); return; }
    bump(k); const h = houses.get(r.house_id); if (!famMuted(r.house_id)) notifyPop(`🏡 ${clean(r.name || '가족')}: ${clean(r.body).slice(0, 60)}`, () => openFam(r.house_id)); if (h && inRoom === h) { const pv = [...peers.values()].find(x => x.u === r.uid && x.p.g.visible); if (pv) say(pv.p, r.body.slice(0, 40), 6000); }
  });
  if (villageMom()) { const v = village; ch = ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'bv_chat', filter: 'village=eq.' + v }, ({ new: r }) => { if (!r || r.uid === myUid || BLOCK.has(r.uid) || momLeft()) return; const k = 'mom:' + v; if (!$('sheetMom').hidden) { markSeen(k); return; } bump(k); }); }
  talkSub = ch.subscribe();
}
function drawTalk() {
  const box = $('talkBox'); box.innerHTML = '';
  const sec = (title) => { const d = document.createElement('div'); const h = document.createElement('h3'); h.textContent = title; d.appendChild(h); box.appendChild(d); return d; };
  const row = (parent, icon, title, sub, n, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'tl'; const s1 = document.createElement('span'); s1.textContent = `${icon} ${title}`; if (sub) { const sm = document.createElement('small'); sm.textContent = sub; s1.appendChild(sm); } b.appendChild(s1); if (n) { const i = document.createElement('i'); i.textContent = n > 99 ? '99+' : n; b.appendChild(i); } b.onclick = fn; parent.appendChild(b); };
  const f = sec('🏡 우리 가족 대화');
  if (!myHouses.size) { const p = document.createElement('p'); p.className = 'none'; p.textContent = '우리 아기 집이 생기거나 가족으로 초대받으면 가족끼리 대화할 수 있어요'; f.appendChild(p); }
  for (const [id, mm] of myHouses) { const r = houses.get(id); if (!r || mm.is_friend) continue; row(f, '🏡', `${r.data.nick}네 가족 대화`, '우리 가족만 봐요', UNREAD.get('fam:' + id) || 0, () => openFam(id)); }
  const m = sec('☕ 엄마들 사랑방');
  if (villageMom() && momLeft()) row(m, '☕', `엄마들 사랑방 · ${village}년생`, '나간 방이에요 · 눌러서 다시 들어가기', 0, () => { try { localStorage.removeItem('bv_momleave_' + village); } catch { } openMom(); });
  else if (villageMom()) row(m, '☕', `엄마들 사랑방 · ${village}년생`, '같은 해 아기를 기다리는 엄마들', UNREAD.get('mom:' + village) || 0, () => openMom());
  else { const p = document.createElement('p'); p.className = 'none'; p.textContent = '이 마을에 집을 지은 엄마만 들어갈 수 있어요'; m.appendChild(p); }
  const w = sec('🤫 귓속말 (1:1)');
  const list = [...WCONV.values()].filter(c => !BLOCK.has(c.uid)).sort((a, b) => b.last < a.last ? -1 : 1);
  if (!list.length) { const p = document.createElement('p'); p.className = 'none'; p.textContent = '광장이나 카페에서 다른 사람 캐릭터를 누르면 귓속말을 보낼 수 있어요'; w.appendChild(p); }
  list.slice(0, 30).forEach(c => row(w, '🤫', c.name || '이웃', clean(c.body || '').slice(0, 40), UNREAD.get('w:' + c.uid) || 0, () => openWhisper(c.uid, c.name || '이웃')));
  if (BLOCK.size) { const b = sec('🚫 차단'); row(b, '🚫', `차단한 사람 ${BLOCK.size}명`, '눌러서 차단 풀기', 0, openBlocks); }
}
function momLeft() { try { return localStorage.getItem('bv_momleave_' + village) === '1'; } catch { return false; } }
function famMuted(id) { try { return localStorage.getItem('bv_fammute_' + id) === '1'; } catch { return false; } }
function openTalk() { if (!myUid) { toast('잠시 후 다시 눌러 주세요'); return; } openSheet('sheetTalk'); drawTalk(); }
/* 가족 대화방 */
function famRow(r) { const mine = r.uid === myUid; const canDel = r.id && (mine || isParent(r.house_id)); let el = null; el = chatRow($('famList'), r.name || '가족', r.body, mine, r.created_at, canDel ? async () => { const { error } = await sb.from('bv_famchat').delete().eq('id', r.id); if (!error) el.remove(); else toast('지우지 못했어요'); } : null); }
async function openFam(id) { ping('famchat');
  const r = houses.get(id); if (!r || !myHouses.has(id)) return; if (myHouses.get(id).is_friend) { toast('가족 대화방은 가족만 볼 수 있어요'); return; } famOpen = id; openSheet('sheetFam'); $('famTitle').textContent = `🏡 ${r.data.nick}네 가족`; markSeen('fam:' + id);
  const box = $('famList'); box.innerHTML = '<p class="empty">불러오는 중…</p>';
  try { const { data, error } = await sb.from('bv_famchat').select('id,house_id,uid,name,body,created_at').eq('house_id', id).order('created_at', { ascending: false }).limit(80); if (error) throw error; if (famOpen !== id) return;
    box.innerHTML = data.length ? '' : `<p class="empty">${clean(r.data.nick)}를 기다리는 가족끼리 첫 인사를 남겨 보세요</p>`; data.reverse().forEach(famRow); box.scrollTop = box.scrollHeight; }
  catch { box.innerHTML = '<p class="empty">지금은 불러오지 못했어요</p>'; }
  setTimeout(() => $('famIn').focus(), 50);
}
$('famForm').onsubmit = async e => {
  e.preventDefault(); const id = famOpen, body = clean($('famIn').value.trim()).slice(0, 300); if (!body || !id) return; $('famIn').value = '';
  try { const { data, error } = await sb.from('bv_famchat').insert({ house_id: id, body }).select('id,house_id,uid,name,body,created_at').single(); if (error) throw error; famRow(data); if (inRoom && inRoom.data.id === id) { say(me, body.slice(0, 40), 6000); logSay('나', body, true); } markSeen('fam:' + id); }
  catch (er) { $('famIn').value = body; toast(errText(er, '보내지 못했어요. 잠시 후 다시 해주세요')); }
};
$('famBack').onclick = () => { famOpen = null; openTalk(); };
$('famMore').onclick = () => {
  const id = famOpen; if (!id) return; const muted = famMuted(id), par = isParent(id);
  const ov = popup('fmenu', `<header><b>가족 대화방 설정</b><button type="button" data-x>닫기</button></header><div class="menu"><button type="button" data-a="m">${muted ? '🔔 새 메시지 알림 켜기' : '🔕 새 메시지 알림 끄기'}</button>${par ? '<button type="button" data-a="d">🗑 대화 모두 지우기 (가족 모두에게서)</button>' : ''}</div><p class="sub" style="font-size:12px">내가 쓴 말은 말풍선의 "지우기"로 하나씩 지울 수 있어요.</p>`);
  ov.querySelector('[data-a="m"]').onclick = () => { try { muted ? localStorage.removeItem('bv_fammute_' + id) : localStorage.setItem('bv_fammute_' + id, '1'); } catch { } ov.remove(); toast(muted ? '알림을 켰어요' : '알림을 껐어요. 숫자 배지는 계속 보여요'); };
  const d = ov.querySelector('[data-a="d"]'); if (d) d.onclick = async () => { if (!d.dataset.sure) { d.dataset.sure = '1'; d.textContent = '정말 지울까요? 가족 모두의 대화가 사라져요. 한 번 더 누르면 지워요'; return; } const { error } = await sb.from('bv_famchat').delete().eq('house_id', id); if (error) { toast('지우지 못했어요'); return; } ov.remove(); $('famList').innerHTML = '<p class="empty">대화를 모두 지웠어요</p>'; toast('대화를 모두 지웠어요'); };
};
$('momLeave').onclick = () => { try { localStorage.setItem('bv_momleave_' + village, '1'); } catch { } UNREAD.set('mom:' + village, 0); talkBadge(); closeSheets(); toast('사랑방에서 나왔어요. 💬 대화에서 언제든 다시 들어갈 수 있어요', 3200); };
$('famMail').onclick = () => { const r = famOpen && houses.get(famOpen); if (!r) return; closeSheets(); openMail(r); };
$('bTalk').onclick = openTalk; $('bCloset').onclick = () => openCloset(zone === 'shop' && curShop && curShop.theme === 'closet' ? 'shop' : 'closet'); $('closetGo').onclick = () => { if (curShop && curShop.theme === 'studio') openStudio(); else openCloset('shop'); };
setInterval(() => { const th = zone === 'shop' && curShop ? curShop.theme : '', on = th === 'closet' || th === 'studio'; if ($('closetGo').hidden === on) $('closetGo').hidden = !on; const lb = th === 'studio' ? '📸 사진 찍기' : '👗 옷 고르기'; if (on && $('closetGo').textContent !== lb) $('closetGo').textContent = lb; }, 500); $('bTalkD').onclick = openTalk;
/* 차단 · 신고 */
async function blockUser(uid, name) {
  if (!uid || uid === myUid) return;
  try { const { error } = await sb.from('bv_blocks').insert({ blocked: uid }); if (error && !/duplicate/i.test(error.message || '')) throw error; } catch (er) { toast(errText(er, '차단하지 못했어요')); return; }
  BLOCK.add(uid); BLOCKN[uid] = name || '이웃'; try { localStorage.setItem('bv_blockn', JSON.stringify(BLOCKN)); } catch { }
  ['w:' + uid].forEach(k => UNREAD.set(k, 0)); WCONV.delete(uid); talkBadge();
  if (wOpen && wOpen.uid === uid) closeSheets(); if (!$('sheetMom').hidden) openMom();
  toast(`${name || '이웃'}님을 차단했어요. 이제 서로의 말과 캐릭터가 보이지 않아요`, 3600);
}
async function openBlocks() {
  const ov = popup('blocks', `<header><b>🚫 차단한 사람</b><button type="button" data-x>닫기</button></header><p class="sub">차단을 풀면 다시 말과 캐릭터가 보여요.</p><div class="menu" id="blkList"></div>`);
  const L = ov.querySelector('#blkList'); [...BLOCK].forEach(uid => { const b = document.createElement('button'); b.type = 'button'; b.textContent = `${BLOCKN[uid] || '이웃'} · 차단 풀기`; b.onclick = async () => { const { error } = await sb.from('bv_blocks').delete().eq('blocked', uid); if (error) { toast('풀지 못했어요'); return; } BLOCK.delete(uid); b.remove(); talkBadge(); toast('차단을 풀었어요'); }; L.appendChild(b); });
}
function reportUser(uid, name, place, quote) {
  const reasons = ['욕설·비방', '광고·스팸', '불쾌한 내용', '개인정보 요구', '기타'];
  const ov = popup('report', `<header><b>🚨 ${clean(name || '이웃')}님 신고</b><button type="button" data-x>닫기</button></header><p class="sub">어떤 문제인지 골라 주세요. 운영자가 확인해요.</p><div class="rp">${reasons.map(r => `<button type="button" data-r="${r}">${r}</button>`).join('')}</div><textarea id="rpNote" maxlength="300" rows="3" placeholder="더 알려 줄 내용 (선택)"></textarea><label style="font:15px 'Gowun Dodum',sans-serif"><input type="checkbox" id="rpBlock" checked> 이 사람 차단하기</label><button type="button" class="go2" id="rpGo">신고 보내기</button>`);
  let kind = ''; ov.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { kind = b.dataset.r; ov.querySelectorAll('[data-r]').forEach(x => x.classList.toggle('on', x === b)); });
  ov.querySelector('#rpGo').onclick = async () => {
    if (!kind) { toast('신고 이유를 골라 주세요'); return; }
    try { const { error } = await sb.from('bv_reports').insert({ target: uid || null, kind, place: String(place || '').slice(0, 30), quote: clean(quote || '').slice(0, 300), note: clean(ov.querySelector('#rpNote').value || '').slice(0, 300) }); if (error) throw error; }
    catch (er) { toast(errText(er, '신고를 보내지 못했어요')); return; }
    const blk = ov.querySelector('#rpBlock').checked; ov.remove(); toast('신고가 접수됐어요. 알려 줘서 고마워요', 3000); if (blk) blockUser(uid, name);
  };
}
function userMenu(uid, name, place, quote) {
  if (!uid || uid === myUid) return;
  const ov = popup('umenu', `<header><b>${clean(name || '이웃')}</b><button type="button" data-x>닫기</button></header><div class="menu"><button type="button" data-a="w">🤫 귓속말 보내기</button><button type="button" data-a="b">🚫 차단하기</button><button type="button" data-a="r">🚨 신고하기</button></div>`);
  ov.querySelector('[data-a="w"]').onclick = () => { ov.remove(); openWhisper(uid, name); };
  ov.querySelector('[data-a="b"]').onclick = () => { ov.remove(); blockUser(uid, name); };
  ov.querySelector('[data-a="r"]').onclick = () => { ov.remove(); reportUser(uid, name, place, quote); };
}
$('wMore').onclick = () => { if (!wOpen) return; const w = wOpen, last = [...$('wList').querySelectorAll('.m:not(.me)')].pop(); const ov = popup('umenu', `<header><b>${clean(w.name || '이웃')}</b><button type="button" data-x>닫기</button></header><div class="menu"><button type="button" data-a="l">🚪 대화 나가기 (내 화면에서 지우기)</button><button type="button" data-a="b">🚫 차단하기</button><button type="button" data-a="r">🚨 신고하기</button></div>`); ov.querySelector('[data-a="l"]').onclick = async () => { ov.remove(); const { error } = await sb.from('bv_whisper_hide').upsert({ other: w.uid, at: new Date().toISOString() }); if (error) { toast('나가지 못했어요'); return; } WCONV.delete(w.uid); UNREAD.set('w:' + w.uid, 0); talkBadge(); closeSheets(); toast('대화방에서 나왔어요. 상대가 다시 말을 걸면 새로 시작돼요', 3200); }; ov.querySelector('[data-a="b"]').onclick = () => { ov.remove(); blockUser(w.uid, w.name); }; ov.querySelector('[data-a="r"]').onclick = () => { ov.remove(); reportUser(w.uid, w.name, '귓속말', last ? last.textContent : ''); }; };
/* 한마디 기록 */
const SAYLOG = []; let sayLogT = 0;
function logSay(name, text, mine, place, uid, quiet) {
  if (!text) return; SAYLOG.push({ name: clean(name || '이웃').slice(0, 12), text: clean(text).slice(0, 60), mine, place: place ? clean(place).slice(0, 20) : '', uid: uid || '' }); if (SAYLOG.length > 40) SAYLOG.shift();
  if (quiet) return;
  const box = $('sayLog'); if (!box) return; drawSayLog(); box.hidden = $('say').hidden; box.classList.remove('dim'); clearTimeout(sayLogT); sayLogT = setTimeout(() => box.classList.add('dim'), 20000);
}
function drawSayLog() { const box = $('sayLog'), open = box.classList.contains('open'); box.innerHTML = ''; SAYLOG.slice(open ? -40 : -3).forEach(m => { const p = document.createElement('p'); if (m.mine) p.className = 'me'; if (m.place) { const i = document.createElement('i'); i.textContent = m.place; p.appendChild(i); } const b = document.createElement('b'); b.textContent = m.name; if (m.uid && !m.mine && open) { b.className = 'who'; b.onclick = ev => { ev.stopPropagation(); userMenu(m.uid, m.name, '전체 채팅', m.text); }; } p.appendChild(b); p.append(m.text); box.appendChild(p); }); box.scrollTop = box.scrollHeight; }
$('sayLog').onclick = () => { const box = $('sayLog'); box.classList.toggle('open'); box.classList.remove('dim'); drawSayLog(); clearTimeout(sayLogT); sayLogT = setTimeout(() => { box.classList.remove('open'); box.classList.add('dim'); drawSayLog(); }, 20000); };
/* ---------- 📸 사진관: 배경 · 포즈 · 가족 골라서 만삭·가족 사진 찍기 ---------- */
const STUDIO_BG = [
  { k: 'cream', n: '스튜디오' }, { k: 'flower', n: '꽃밭' }, { k: 'sky', n: '구름 하늘' }, { k: 'night', n: '별밤' }, { k: 'sunset', n: '노을 바다' },
  { k: 'cherry', n: '벚꽃' }, { k: 'xmas', n: '크리스마스' }, { k: 'party', n: '생일 파티' }, { k: 'baby', n: 'BABY 풍선' }
];
const STUDIO_POSE = [{ k: 'stand', n: '바르게' }, { k: 'heart', n: '꽃받침' }, { k: 'wave', n: '손 흔들기' }, { k: 'belly', n: '배 감싸기' }, { k: 'cheer', n: '만세' }];
const STU = { bg: 'cream', pose: 'heart', fam: false, cap: '', members: null };
function studioBgTex(k) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024; const g = c.getContext('2d');
  const grad = (stops) => { const gr = g.createLinearGradient(0, 0, 0, 1024); stops.forEach(([o, col]) => gr.addColorStop(o, col)); g.fillStyle = gr; g.fillRect(0, 0, 1024, 1024); };
  const dots = (n, cols, rmin, rmax, y0 = 0, y1 = 1024) => { for (let i = 0; i < n; i++) { g.fillStyle = cols[i % cols.length]; g.beginPath(); g.arc(Math.random() * 1024, y0 + Math.random() * (y1 - y0), rmin + Math.random() * (rmax - rmin), 0, 7); g.fill(); } };
  const cloud = (x, y, s, col = '#ffffff') => { g.fillStyle = col; [[0, 0, 1], [-.9, .25, .7], [.9, .25, .75], [-.4, -.35, .7], [.45, -.3, .65]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(x + dx * s, y + dy * s, r * s, 0, 7); g.fill(); }); };
  if (k === 'cream') { grad([[0, '#fdf3ea'], [1, '#f3dccb']]); const r = g.createRadialGradient(512, 420, 80, 512, 420, 700); r.addColorStop(0, 'rgba(255,255,255,.7)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 1024, 1024); }
  if (k === 'flower') { grad([[0, '#bfe4fb'], [.55, '#e9f6ff'], [.56, '#a8d98f'], [1, '#7cc06a']]); for (let i = 0; i < 260; i++) { const y = 580 + Math.random() * 440, s = 6 + (y - 560) / 30; g.fillStyle = ['#ff8fab', '#ffd166', '#ffffff', '#c9a7f0', '#ff6b6b'][i % 5]; for (let p = 0; p < 5; p++) { g.beginPath(); g.arc(Math.random() * 1024 + Math.cos(p * 1.26) * s, y + Math.sin(p * 1.26) * s, s * .7, 0, 7); g.fill(); } } cloud(200, 200, 60); cloud(780, 150, 50); }
  if (k === 'sky') { grad([[0, '#9fd3ff'], [1, '#fde7f3']]); cloud(220, 260, 90); cloud(760, 220, 80); cloud(520, 520, 110); cloud(140, 760, 70); cloud(880, 720, 90); }
  if (k === 'night') { grad([[0, '#1d2350'], [1, '#4a3a7a']]); dots(220, ['#ffffff', '#fff3b0', '#cfe0ff'], 1, 3.5); g.fillStyle = '#fff3c4'; g.beginPath(); g.arc(780, 220, 90, 0, 7); g.fill(); g.fillStyle = '#25295a'; g.beginPath(); g.arc(820, 190, 85, 0, 7); g.fill(); g.font = '60px sans-serif'; g.fillStyle = '#ffe08a'; ['★', '★', '★'].forEach((s, i) => g.fillText(s, 150 + i * 300, 200 + (i % 2) * 120)); }
  if (k === 'sunset') { grad([[0, '#ff9a8b'], [.45, '#ffd3a5'], [.6, '#ffb07c'], [.61, '#5ba4c9'], [1, '#2f6f9a']]); g.fillStyle = '#fff1c1'; g.beginPath(); g.arc(512, 620, 120, Math.PI, 0); g.fill(); g.globalAlpha = .5; for (let i = 0; i < 12; i++) g.fillRect(380 + Math.random() * 40, 640 + i * 18, 240 - i * 14, 5); g.globalAlpha = 1; }
  if (k === 'cherry') { grad([[0, '#ffe6ef'], [1, '#fff8fb']]); g.strokeStyle = '#7a5a4a'; g.lineWidth = 22; g.beginPath(); g.moveTo(0, 120); g.quadraticCurveTo(300, 200, 520, 90); g.stroke(); g.lineWidth = 14; g.beginPath(); g.moveTo(1024, 260); g.quadraticCurveTo(800, 280, 640, 180); g.stroke(); dots(240, ['#ffc4d8', '#ffadc8', '#ffffff'], 8, 22, 0, 380); dots(80, ['#ffc4d8', '#ffadc8'], 5, 9, 380, 1024); }
  if (k === 'xmas') { grad([[0, '#2f6b4f'], [1, '#1f4a38']]); dots(120, ['#ffffff'], 2, 6); g.fillStyle = '#3f8a5a'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(860, 220 + i * 120); g.lineTo(700 - i * 30, 420 + i * 120); g.lineTo(1020 + i * 30, 420 + i * 120); g.fill(); } g.fillStyle = '#ffd166'; g.font = '90px sans-serif'; g.fillText('★', 815, 240); dots(30, ['#ff6b6b', '#ffd166', '#6bc5ff'], 8, 12, 300, 760); for (let x = 0; x < 1024; x += 64) { g.fillStyle = ['#ff6b6b', '#ffd166', '#6bc5ff', '#b6ff8a'][x / 64 % 4]; g.beginPath(); g.arc(x + 32, 70 + Math.sin(x / 90) * 20, 12, 0, 7); g.fill(); } }
  if (k === 'party') { grad([[0, '#fff4d6'], [1, '#ffe0ec']]); for (let r = 0; r < 2; r++) for (let i = 0; i < 12; i++) { g.fillStyle = ['#ff8fab', '#ffd166', '#7cc2a8', '#a98ae0'][i % 4]; const x = i * 90 + r * 45, y = 60 + r * 90 + Math.sin(i / 11 * Math.PI) * 50; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 80, y); g.lineTo(x + 40, y + 80); g.fill(); } dots(90, ['#ff8fab', '#ffd166', '#7cc2a8', '#a98ae0'], 4, 9, 300, 1024); }
  if (k === 'baby') { grad([[0, '#eaf4ff'], [1, '#fdf0f6']]); g.font = 'bold 190px "Jua", sans-serif'; g.textAlign = 'center'; [...'BABY'].forEach((ch, i) => { const x = 230 + i * 190, y = 300 + (i % 2) * 40; g.fillStyle = ['#ffb3c8', '#a9d1ff', '#ffe08a', '#b8e6c8'][i]; g.fillText(ch, x, y); g.strokeStyle = '#ffffff'; g.lineWidth = 6; g.strokeText(ch, x, y); g.strokeStyle = '#c9c0c8'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y + 20); g.quadraticCurveTo(x + 20, y + 200, 512, 900); g.stroke(); }); }
  return new THREE.CanvasTexture(c);
}
function posePerson(P, pose, belly) {
  const [aL, aR] = P.arms;
  // 머리가 크고 긴 머리가 어깨를 덮어서, 팔을 앞쪽으로 들어야 보여요
  if (pose === 'heart') { aL.rotation.set(-1.75, 0, 1.0); aR.rotation.set(-1.75, 0, -1.0); }
  if (pose === 'wave') { aR.rotation.set(-2.3, 0, .8); aL.rotation.z = .14; }
  if (pose === 'cheer') { aL.rotation.set(-2.3, 0, -.75); aR.rotation.set(-2.3, 0, .75); }
  if (pose === 'belly') { aL.rotation.set(-.9, 0, .6); aR.rotation.set(-.9, 0, -.6); if (!belly) { aL.rotation.x = aR.rotation.x = -.7; } }
}
async function studioMembers() {
  if (STU.members) return STU.members; const r = myMemberRec(); if (!r || !sb) return (STU.members = []);
  try { const { data } = await sb.from('bv_members').select('uid,name,look,is_mom,is_dad,is_friend').eq('house_id', r.data.id).eq('is_friend', false).order('created_at').limit(8); STU.members = (data || []); } catch { STU.members = []; }
  return STU.members;
}
let stuR = null;
function studioRender(W = 1080, H = 1350) {
  if (!stuR) { try { stuR = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); stuR.toneMapping = THREE.NoToneMapping; stuR.shadowMap.enabled = true; } catch { return null; } }
  const PW = W, PH = Math.round(H * .8); stuR.setSize(PW, PH, false);
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight('#fff8ee', '#b8a8b0', .42));
  const key = new THREE.DirectionalLight('#ffffff', .5); key.position.set(2.5, 4, 5); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -2 }); sc.add(key);
  const fill = new THREE.DirectionalLight('#ffe4f0', .18); fill.position.set(-3, 2, 3); sc.add(fill);

  const floorC = { cream: '#efe0d2', flower: '#8ccf78', sky: '#f4ecf6', night: '#3a3368', sunset: '#f3d9b4', cherry: '#fbe3ea', xmas: '#f4f1ea', party: '#fbeede', baby: '#f2f6fb' }[STU.bg] || '#efe0d2';
  const fl = new THREE.Mesh(new THREE.CircleGeometry(2.6, 40), new THREE.MeshToonMaterial({ color: floorC, gradientMap: toonGrad })); fl.rotation.x = -Math.PI / 2; fl.receiveShadow = true; sc.add(fl);
  // 소품
  const P = (geo, col, x, y, z) => { const m = new THREE.Mesh(geo, TN(col)); m.position.set(x, y, z); m.castShadow = true; sc.add(m); return m; };
  if (STU.bg === 'party' || STU.bg === 'baby') [[-1.9, '#ff8fab'], [-2.3, '#ffd166'], [2.0, '#a9d1ff'], [2.4, '#b8e6c8']].forEach(([x, c], i) => { P(new THREE.SphereGeometry(.32, 14, 10), c, x, 2.4 + (i % 2) * .5, -.6).scale.set(1, 1.15, 1); P(new THREE.CylinderGeometry(.006, .006, 2.2, 4), '#bbbbbb', x, 1.2 + (i % 2) * .25, -.6); });
  if (STU.bg === 'flower' || STU.bg === 'cherry' || STU.bg === 'cream') [-1, 1].forEach(s => { P(new THREE.CylinderGeometry(.3, .24, .5, 12), '#ffffff', s * 2.1, .25, -.3); for (let i = 0; i < 7; i++) P(new THREE.SphereGeometry(.14, 8, 6), ['#ff8fab', '#ffd166', '#ffffff', '#c9a7f0'][i % 4], s * 2.1 + Math.cos(i) * .22, .6 + (i % 3) * .1, -.3 + Math.sin(i) * .22); });
  if (STU.bg === 'xmas') { [-1.9, 2.1].forEach((x, i) => { P(new THREE.BoxGeometry(.5, .45, .5), i ? '#ff6b6b' : '#6bc5ff', x, .23, -.2); P(new THREE.BoxGeometry(.52, .08, .52), '#ffd166', x, .3, -.2); }); }
  if (STU.bg === 'night') { const moon = P(new THREE.SphereGeometry(.4, 16, 12), '#fff3c4', 2.1, .4, -.4); moon.scale.set(1, 1, .6); }
  if (STU.bg === 'sunset') { P(new THREE.SphereGeometry(.18, 8, 6), '#ffc9a0', -2, .1, -.2).scale.set(1.4, .6, 1); P(new THREE.SphereGeometry(.14, 8, 6), '#ffe6c8', 2.1, .08, -.1).scale.set(1.3, .6, 1); }
  // 사람들
  const mom = [...myHouses.values()].some(v => v.is_mom);
  let people = [{ look: myLook, belly: mom, me: true }];
  if (STU.fam && STU.members) STU.members.filter(m => m.uid !== myUid).slice(0, 5).forEach(m => people.push({ look: m.look, belly: m.is_mom }));
  const n = people.length, gap = n > 3 ? .72 : .85;
  people.forEach((p, i) => { const g = new THREE.Group(); const parts = buildBody({ look: p.look, belly: p.belly }, g); posePerson(parts, STU.pose, p.belly); g.traverse(m => { if (m.isMesh) m.castShadow = true; }); g.position.set((i - (n - 1) / 2) * gap, 0, (i % 2) * .15); g.rotation.y = -((i - (n - 1) / 2) * gap) * .15; sc.add(g); });
  const cam = new THREE.PerspectiveCamera(26, PW / PH, .1, 50); const span = Math.max(1, n * gap * .55);
  cam.position.set(0, 1.15 + (n - 1) * .1, 4.3 + (n - 1) * 1.65); cam.lookAt(0, .9, 0);
  { const D = 14, hh = 2 * D * Math.tan(THREE.MathUtils.degToRad(13)) * 1.04, bg = new THREE.Mesh(new THREE.PlaneGeometry(hh * PW / PH, hh), new THREE.MeshBasicMaterial({ map: studioBgTex(STU.bg), toneMapped: false, depthWrite: false })); bg.position.set(0, 0, -D); bg.renderOrder = -1; cam.add(bg); sc.add(cam); }   // 배경은 카메라에 붙여서 화면을 꽉 채워요
  stuR.render(sc, cam);
  // 액자 (폴라로이드) + 문구
  const out = document.createElement('canvas'); out.width = W; out.height = H; const g = out.getContext('2d');
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H); const pad = Math.round(44 * W / 1080); g.drawImage(stuR.domElement, pad, pad, W - pad * 2, PH - pad * 2 * (PH / W));
  const ph = PH - pad * 2 * (PH / W);
  const r = mainRec(), wi = r ? weekInfo(r.data.due) : null, d = new Date();
  const cap = STU.cap.trim() || (r ? (r.data.born_on ? `${r.data.nick}네 가족` : `${r.data.nick} ${wi.w}주 ${wi.d}일 · D-${Math.max(0, wi.left)}`) : '콩알집 사진관');
  const fs = W / 1080; g.fillStyle = '#3a2c3f'; g.textAlign = 'center'; g.font = `${Math.round(60 * fs)}px "Jua", "Gowun Dodum", sans-serif`; g.fillText(clean(cap).slice(0, 22), W / 2, pad + ph + (H - pad - ph) * .48);
  g.fillStyle = '#a8949c'; g.font = `${Math.round(30 * fs)}px "Jua", sans-serif`; g.fillText(`${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()} · 콩알집 사진관`, W / 2, pad + ph + (H - pad - ph) * .78);
  return { canvas: out, cap: clean(cap).slice(0, 22) };
}
async function openStudio() {
  ping('studio'); STU.members = null;
  const fam = myMemberRec() ? await studioMembers() : [];
  const ov = popup('studioPop', `<header><b>📸 콩알집 사진관</b><button type="button" data-x>닫기</button></header>
    <p class="sub">배경과 포즈를 고르고 찰칵! 옷은 <b>옷가게</b>·<b>옷장</b>에서 갈아입고 오면 그대로 찍혀요.</p>
    <div class="stuprev"><canvas width="324" height="405"></canvas></div>
    <b class="stul">배경</b><div class="stuchips" data-k="bg">${STUDIO_BG.map(b => `<button type="button" data-v="${b.k}">${b.n}</button>`).join('')}</div>
    <b class="stul">포즈</b><div class="stuchips" data-k="pose">${STUDIO_POSE.map(b => `<button type="button" data-v="${b.k}">${b.n}</button>`).join('')}</div>
    <b class="stul">누구랑</b>${fam.length > 1 ? `<div class="stuchips" data-k="fam"><button type="button" data-v="0">나만</button><button type="button" data-v="1">우리 가족 다 같이 (${Math.min(6, fam.length)}명)</button></div>` : `<p class="sub">${myMemberRec() ? '아직 우리 집에 가족이 나 혼자예요. 위쪽 집 이름 옆 <b>초대</b>로 가족을 부르면 <b>우리 가족 다 같이</b> 찍을 수 있어요. 같이 접속 안 해도 돼요!' : '우리 집이 있으면 가족을 초대해서 <b>우리 가족 다 같이</b> 찍을 수 있어요.'}</p>`}
    <input type="text" class="stucap" maxlength="22" placeholder="사진 아래 문구 (비우면 주수가 들어가요)">
    <button type="button" class="stushoot">📸 찰칵, 찍기</button>`);
  ov.classList.add('closet');
  const prev = () => { const res = studioRender(540, 675); if (!res) return; const c = ov.querySelector('.stuprev canvas'); c.getContext('2d').drawImage(res.canvas, 0, 0, 324, 405); ov.querySelectorAll('.stuchips').forEach(box => box.querySelectorAll('button').forEach(b => b.classList.toggle('on', String(box.dataset.k === 'fam' ? +STU.fam : STU[box.dataset.k]) === b.dataset.v))); };
  ov.querySelectorAll('.stuchips button').forEach(b => b.onclick = () => { const k = b.parentElement.dataset.k; STU[k] = k === 'fam' ? b.dataset.v === '1' : b.dataset.v; prev(); });
  const ci = ov.querySelector('.stucap'); ci.value = STU.cap; let ct = 0; ci.oninput = () => { STU.cap = ci.value; clearTimeout(ct); ct = setTimeout(prev, 400); };
  ov.querySelector('.stushoot').onclick = async () => {
    $('fade').classList.add('on'); await sleep(120); const res = studioRender(1080, 1350); $('fade').classList.remove('on'); if (!res) { toast('사진을 찍지 못했어요'); return; }
    ov.remove(); const url = res.canvas.toDataURL('image/jpeg', .9); boothShot = { url, cap: res.cap, canvas: res.canvas };
    $('boothImg').src = url; $('boothSave').href = url; $('boothSave').download = '콩알집 사진관.jpg'; $('boothCap').textContent = res.cap; $('boothAlbum').hidden = !myMemberRec(); $('boothAlbum').disabled = false; $('boothAlbum').textContent = '아기방 앨범에 넣기'; $('boothView').hidden = false;
    if (me) doEmote(me, 'heart'); track('studio_shot', STU.bg);
  };
  prev();
}
/* 🌏 마을 전체 채팅: 어디서 말하든 모두의 대화 목록에 떠요 (말풍선은 같은 곳에 있는 사람만) */
let gch = null, gHist = false;
function sayPlace() {
  if (zone === 'room' && inRoom) return '🏠 ' + String(inRoom.data.nick || '').slice(0, 8) + '네 집';
  if (zone === 'shop' && curShop) return '🛍️ ' + String(curShop.name || '가게').slice(0, 10);
  if (ROOF.on) return '🌿 옥상';
  return ({ cafe: '☕ 카페', hotel: '🏨 호텔', hroom: '🏨 호텔', aqua: '🐠 아쿠아리움', zoo: '🦒 동물원', air: '✈️ 공항', fly: '✈️ 비행기', beach: '🏖️ 해변', plaza: '🌳 콩알 거리' })[zone] || '🏡 마을';
}
function allSay(t) {
  const pl = sayPlace();
  if (gch) gch.send({ type: 'broadcast', event: 'say', payload: { u: myUid || '', n: myName.slice(0, 12), pl, t } }).catch(() => {});
  (async () => { try { if (!myUid) await ensureAuth(); if (sb && myUid) await sb.from('bv_saylog').insert({ name: myName.slice(0, 12), place: pl, body: t }); } catch { } })();
}
async function subAll() {
  if (!sb || gch) return;
  if (!gHist) try {   // 들어오면 최근 대화 20개
    gHist = true;
    const { data } = await sb.from('bv_saylog').select('uid,name,place,body,created_at').order('created_at', { ascending: false }).limit(20);
    (data || []).reverse().forEach(m => { if (!BLOCK.has(m.uid)) logSay(m.uid === myUid ? '나' : m.name, m.body, m.uid === myUid, m.place, m.uid, true); });
    if (SAYLOG.length) { const box = $('sayLog'); drawSayLog(); box.hidden = $('say').hidden; box.classList.add('dim'); }
  } catch { }
  const c = sb.channel('bv-all', { config: { broadcast: { self: false } } }); gch = c;
  c.on('broadcast', { event: 'say' }, ({ payload: q }) => { if (!q || typeof q.t !== 'string' || BLOCK.has(q.u)) return; logSay(q.n || '이웃', q.t.slice(0, 40), false, q.pl, q.u); });
  c.subscribe(st => { if ((st === 'CHANNEL_ERROR' || st === 'TIMED_OUT') && gch === c) { setTimeout(() => { if (gch === c) { sb.removeChannel(c); gch = null; subAll(); } }, 5000); } });
}
/* ---------- 👗 옷가게 · 옷장 화면 ----------
   옷가게: 모든 옷을 입어 보고 무료로 담아요 · 옷장(어디서나): 담아 둔 옷만 갈아입어요 */
const CLS = { owned: new Set(), mode: 'shop', slot: 'top', try: null, rot: -.3 };
const CL_KEY = { top: 't', bot: 'b', shoe: 's', hat: 'h' };
function closetLoadLocal() { try { const j = JSON.parse(localStorage.getItem('bv_closet') || '{}'); (j.owned || []).forEach(k => CLS.owned.add(k)); return j.fit || ''; } catch { return ''; } }
function closetSaveLocal() { try { localStorage.setItem('bv_closet', JSON.stringify({ owned: [...CLS.owned], fit: fitStr(parseFit(myLook)) })); } catch { } }
async function closetSaveRemote() { if (!sb || !myUid) return; try { await sb.from('bv_closet').upsert({ uid: myUid, owned: [...CLS.owned].join(','), fit: fitStr(parseFit(myLook)) }); } catch { } }
async function closetInit() {
  const lf = closetLoadLocal();
  if (lf && lf !== '0000' && fitStr(parseFit(myLook)) === '0000') { myLook = lookBase(myLook) + lf; if (me) { rebuildMe(); pushMe(true); } }
  if (!sb || !myUid) return;
  try {
    const { data } = await sb.from('bv_closet').select('owned,fit').eq('uid', myUid).maybeSingle();
    if (data) { String(data.owned || '').split(',').filter(Boolean).forEach(k => CLS.owned.add(k)); if (data.fit && data.fit !== fitStr(parseFit(myLook))) { myLook = lookBase(myLook) + (data.fit === '0000' ? '' : data.fit); rebuildMe(); pushMe(true); } closetSaveLocal(); }
    else if (CLS.owned.size) closetSaveRemote();
  } catch { }
}
const clR = (() => { try { const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); return r; } catch { return null; } })();
const clScene = new THREE.Scene(); clScene.add(new THREE.HemisphereLight('#fff6e8', '#9a8a90', .45)); { const d = new THREE.DirectionalLight('#ffffff', .5); d.position.set(2, 3, 4); clScene.add(d); }
const clCam = new THREE.PerspectiveCamera(30, 1, .1, 20);
const CL_VIEW = { top: [.75, 1.15, 3.0, .8], bot: [.7, .8, 3.0, .45], shoe: [.5, .5, 2.0, .15], hat: [.5, 1.6, 2.4, 1.45], all: [.9, 1.3, 4.4, .92] };
const clThumbCache = new Map();
function clRender(look, view, w, h, rot) {
  if (!clR) return null; clR.setSize(w, h, false); clCam.aspect = w / h; const v = CL_VIEW[view]; clCam.position.set(v[0], v[1], v[2]); clCam.lookAt(0, v[3], 0); clCam.updateProjectionMatrix();
  const g = new THREE.Group(); buildBody({ look, belly: [...myHouses.values()].some(x => x.is_mom) }, g); g.rotation.y = rot == null ? -.3 : rot; clScene.add(g); clR.render(clScene, clCam); clScene.remove(g); return clR.domElement;
}
function clThumb(look, slot) { const k = look + slot; if (clThumbCache.has(k)) return clThumbCache.get(k); const c = clRender(look, slot, 132, 150); if (!c) return ''; const u = c.toDataURL('image/png'); clThumbCache.set(k, u); return u; }
function openCloset(mode) {
  CLS.mode = mode; CLS.try = parseFit(myLook); CLS.rot = -.3; ping(mode === 'shop' ? 'closet_shop' : 'closet');
  const ov = popup('closetPop', `<header><b>${mode === 'shop' ? '👗 콩알 옷가게' : '🧺 내 옷장'}</b><button type="button" data-x>닫기</button></header>
    <p class="sub">${mode === 'shop' ? '마음에 드는 옷을 눌러 입어 보세요. 모든 옷이 무료예요! 담은 옷은 어디서든 <b>옷장</b>에서 갈아입을 수 있어요.' : '옷가게에서 담아 온 옷이에요. 더 많은 옷은 콩알 거리 <b>콩알 옷가게</b>에 있어요.'}</p>
    <div class="clprev"><button type="button" class="clrot" data-r="-1" aria-label="왼쪽으로 돌리기">⟲</button><canvas width="240" height="300"></canvas><button type="button" class="clrot" data-r="1" aria-label="오른쪽으로 돌리기">⟳</button></div>
    <div class="cltabs">${Object.keys(SLOT_NAME).map(k => `<button type="button" data-slot="${k}">${SLOT_NAME[k]}</button>`).join('')}</div>
    <div class="clgrid"></div>
    <div class="clbtns"><button type="button" class="clreset">처음 옷으로</button><button type="button" class="clsave">${mode === 'shop' ? '담고 입기' : '이렇게 입기'}</button></div>`);
  ov.classList.add('closet');
  const draw = () => {
    const look = lookBase(myLook) + fitStr(CLS.try), c = ov.querySelector('.clprev canvas'), src = clRender(look, 'all', 240, 300, CLS.rot);
    if (src) { const x = c.getContext('2d'); x.clearRect(0, 0, 240, 300); x.drawImage(src, 0, 0); }
    ov.querySelectorAll('.cltabs button').forEach(b => b.classList.toggle('on', b.dataset.slot === CLS.slot));
    const list = CLOSET[CLS.slot], grid = ov.querySelector('.clgrid'); grid.innerHTML = '';
    list.forEach((it, i) => {
      const key = CL_KEY[CLS.slot] + i, own = !i || CLS.owned.has(key); if (mode !== 'shop' && !own) return;
      const f = { ...CLS.try }; f[CLS.slot] = i; const b = document.createElement('button'); b.type = 'button'; b.className = 'clit' + (CLS.try[CLS.slot] === i ? ' on' : '');
      const img = document.createElement('img'); img.alt = ''; img.src = clThumb(lookBase(myLook) + fitStr(f), CLS.slot); b.appendChild(img);
      const nm = document.createElement('span'); nm.textContent = i ? it.n : '기본'; b.appendChild(nm);
      if (mode === 'shop' && i) { const t = document.createElement('em'); t.textContent = own ? '담음' : '무료'; if (own) t.className = 'own'; b.appendChild(t); }
      b.onclick = () => { CLS.try[CLS.slot] = i; draw(); };
      grid.appendChild(b);
    });
    if (mode !== 'shop' && grid.children.length <= 1) { const p = document.createElement('p'); p.className = 'sub'; p.textContent = '아직 담은 옷이 없어요. 콩알 거리 콩알 옷가게에 가 보세요!'; grid.appendChild(p); }
  };
  ov.querySelectorAll('.cltabs button').forEach(b => b.onclick = () => { CLS.slot = b.dataset.slot; draw(); });
  ov.querySelectorAll('.clrot').forEach(b => b.onclick = () => { CLS.rot += +b.dataset.r * .8; draw(); });
  ov.querySelector('.clreset').onclick = () => { CLS.try = parseFit(myLook); draw(); };
  ov.querySelector('.clsave').onclick = () => {
    let added = 0; for (const k of Object.keys(CL_KEY)) { const i = CLS.try[k]; if (i) { const key = CL_KEY[k] + i; if (!CLS.owned.has(key)) { CLS.owned.add(key); added++; } } }
    const L = lookBase(myLook) + (fitStr(CLS.try) === '0000' ? '' : fitStr(CLS.try)); const changed = L !== myLook;
    myLook = L; for (const v of myHouses.values()) v.look = L;
    if (myUid && myHouses.size) sb.from('bv_members').update({ look: L }).eq('uid', myUid).then(() => { }, () => { });
    closetSaveLocal(); closetSaveRemote();
    if (changed) { rebuildMe(); pushMe(true); if (me) doEmote(me, 'jump'); }
    ov.remove(); toast(added ? `옷 ${added}벌을 옷장에 담고 갈아입었어요 👗` : changed ? '새 옷으로 갈아입었어요 ✨' : '옷장을 닫았어요');
  };
  draw();
}
/* 소원 편집 (추억 극장) */
async function openWishEdit() { ping('wish_edit');
  const rec = inRoom; if (!rec || !sb) return; const hid = rec.data.id, parent = isParent(hid);
  const ov = popup('wishEd', `<header><b>✨ 별 분수 소원 편집</b><button type="button" data-x>닫기</button></header><p class="sub">추억 극장에 나오는 소원이에요. 내가 쓴 소원은 고칠 수 있고, 엄마·아빠는 모든 소원을 고치거나 숨길 수 있어요.</p><div style="display:grid;gap:8px" id="weList"><p class="sub">불러오는 중…</p></div>`);
  const L = ov.querySelector('#weList');
  const { data, error } = await sb.from('bv_wishes').select('id,name,body,owner,hidden,week,created_at').eq('house_id', hid).order('created_at'); if (error) { L.innerHTML = '<p class="sub">불러오지 못했어요</p>'; return; }
  L.innerHTML = data.length ? '' : '<p class="sub">아직 소원이 없어요. 광장 가운데 별 분수에서 소원을 빌어 보세요.</p>';
  data.forEach(w => {
    const can = w.owner === myUid || parent, d = document.createElement('div'); d.className = 'wi' + (w.hidden ? ' hid' : '');
    const sm = document.createElement('small'); sm.textContent = `${w.name || '가족'}${w.week ? ` · ${w.week}주` : ''}${w.hidden ? ' · 극장에서 숨김' : ''}`; d.appendChild(sm);
    const inp = document.createElement('input'); inp.maxLength = 60; inp.value = w.body; inp.disabled = !can; d.appendChild(inp);
    if (can) { const row = document.createElement('div'); row.className = 'row';
      const mk = (t, fn) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = fn; row.appendChild(b); return b; };
      mk('💾 저장', async () => { const body = clean(inp.value.trim()).slice(0, 60); if (!body) { toast('소원을 적어 주세요'); return; } const { error } = await sb.from('bv_wishes').update({ body }).eq('id', w.id); if (error) { toast('저장하지 못했어요'); return; } w.body = body; toast('고쳤어요'); memBuild(rec); });
      mk(w.hidden ? '👁 다시 보이기' : '🙈 극장에서 숨기기', async e => { const { error } = await sb.from('bv_wishes').update({ hidden: !w.hidden }).eq('id', w.id); if (error) { toast('바꾸지 못했어요'); return; } w.hidden = !w.hidden; d.classList.toggle('hid', w.hidden); e.target.textContent = w.hidden ? '👁 다시 보이기' : '🙈 극장에서 숨기기'; sm.textContent = `${w.name || '가족'}${w.week ? ` · ${w.week}주` : ''}${w.hidden ? ' · 극장에서 숨김' : ''}`; memBuild(rec); });
      const del = mk('🗑 지우기', async () => { if (del.textContent !== '정말 지울까요?') { del.textContent = '정말 지울까요?'; return; } const { error } = await sb.from('bv_wishes').delete().eq('id', w.id); if (error) { toast('지우지 못했어요'); return; } d.remove(); memBuild(rec); });
      d.appendChild(row); }
    L.appendChild(d);
  });
}
$('memWish').onclick = openWishEdit;

/* ---------- 소원 분수 ---------- */
function myMemberRec() { const r = mainRec(); return r && myHouses.has(r.data.id) ? r : null; }
async function openWish() {
  openSheet('sheetWish'); const r = myMemberRec(), box = $('wishList'); $('wishForm').hidden = !r;
  if (!r) { box.innerHTML = '<p class="empty">우리 아기 집이 있거나 가족으로 초대받으면 소원을 빌 수 있어요</p>'; return; }
  $('wishSub').textContent = `${r.data.nick}에게 바라는 소원을 빌어요. 우리 가족만 보고, 아기방 추억 극장에도 흘러나와요.`;
  box.innerHTML = '<p class="empty">불러오는 중…</p>';
  const { data } = await sb.from('bv_wishes').select('name,body,created_at,owner').eq('house_id', r.data.id).order('created_at', { ascending: false }).limit(30);
  box.innerHTML = (data || []).length ? '' : '<p class="empty">첫 번째 소원을 빌어 보세요</p>';
  (data || []).reverse().forEach(w => chatRow(box, w.name, '✨ ' + w.body, w.owner === myUid, w.created_at)); box.scrollTop = box.scrollHeight;
}
$('wishForm').onsubmit = async e => {
  e.preventDefault(); const r = myMemberRec(); const body = clean($('wishIn').value.trim()).slice(0, 60); if (!body || !r) return; $('wishIn').value = '';
  const name = (myHouses.get(r.data.id) || {}).name || myName;
  try {
    const { error } = await sb.from('bv_wishes').insert({ house_id: r.data.id, name, body }); if (error) throw error;
    chatRow($('wishList'), name, '✨ ' + body, true, Date.now()); coinToss(); toast('별 동전이 퐁당! 소원이 아기방 추억 극장에도 담겼어요', 3200);
  } catch (er) { $('wishIn').value = body; toast(errText(er, '소원을 빌지 못했어요')); }
};
function coinToss() {
  const p = me.g.position, c = mesh(new THREE.CylinderGeometry(.18, .18, .05, 16), neonMat('#ffe14d')); scene.add(c);
  const t0 = performance.now(), from = { x: p.x, z: p.z }, to = { x: PLAZA.x, z: PLAZA.z };
  doEmote(me, 'jump');
  const step = () => { const k = Math.min(1, (performance.now() - t0) / 900); c.position.set(from.x + (to.x - from.x) * k, 1.6 + Math.sin(k * Math.PI) * 3, from.z + (to.z - from.z) * k); c.rotation.x += .4; if (k < 1) requestAnimationFrame(step); else { scene.remove(c); hearts({ x: PLAZA.x, z: PLAZA.z }, 12); } };
  step();
}

/* ---------- 아기 이름 투표소 ---------- */
async function openNames() {
  openSheet('sheetNames'); const r = myMemberRec(), box = $('nameList');
  const mom = r && isParent(r.data.id); $('nameForm').hidden = !mom;
  if (!r) { box.innerHTML = '<p class="empty">우리 아기 집이 있거나 가족으로 초대받으면 투표할 수 있어요</p>'; return; }
  $('namesSub').textContent = mom ? `${r.data.nick}의 이름 후보를 올리면 가족이 하트로 투표해요. 후보는 12개까지예요.` : `엄마가 올린 ${r.data.nick}의 이름 후보예요. 마음에 드는 이름에 하트를 눌러요.`;
  box.innerHTML = '<p class="empty">불러오는 중…</p>';
  const { data: names } = await sb.from('bv_names').select('id,name').eq('house_id', r.data.id).order('created_at');
  const ids = (names || []).map(n => n.id); let votes = [];
  if (ids.length) { const { data } = await sb.from('bv_name_votes').select('name_id,uid').in('name_id', ids); votes = data || []; }
  const total = Math.max(1, ...ids.map(id => votes.filter(v => v.name_id === id).length));
  box.innerHTML = ids.length ? '' : `<p class="empty">${mom ? '첫 이름 후보를 올려 보세요' : '아직 엄마가 올린 후보가 없어요'}</p>`;
  (names || []).forEach(n => {
    const cnt = votes.filter(v => v.name_id === n.id).length, mine = votes.some(v => v.name_id === n.id && v.uid === myUid);
    const row = document.createElement('div'); row.className = 'v';
    const nb = document.createElement('b'); nb.textContent = n.name; row.appendChild(nb);
    const bar = document.createElement('span'); bar.className = 'bar'; const fill = document.createElement('i'); fill.style.width = Math.round(cnt / total * 100) + '%'; bar.appendChild(fill); row.appendChild(bar);
    const hb = document.createElement('button'); hb.type = 'button'; hb.setAttribute('aria-pressed', mine); hb.textContent = `♥ ${cnt}`;
    hb.onclick = async () => { hb.disabled = true; const q = mine ? sb.from('bv_name_votes').delete().eq('name_id', n.id).eq('uid', myUid) : sb.from('bv_name_votes').insert({ name_id: n.id }); const { error } = await q; if (error) toast('투표하지 못했어요'); else if (!mine) hearts(me.g.position, 5); openNames(); };
    row.appendChild(hb);
    if (mom) { const x = document.createElement('button'); x.type = 'button'; x.className = 'x2'; x.textContent = '빼기'; x.onclick = async () => { await sb.from('bv_names').delete().eq('id', n.id); openNames(); }; row.appendChild(x); }
    box.appendChild(row);
  });
}
$('nameForm').onsubmit = async e => {
  e.preventDefault(); const r = myMemberRec(); const name = clean($('nameIn').value.trim()).slice(0, 10); if (!name || !r) return; $('nameIn').value = '';
  const { error } = await sb.from('bv_names').insert({ house_id: r.data.id, name }); if (error) { toast(errText(error, '후보를 올리지 못했어요 (12개까지예요)')); return; } openNames();
};

/* ---------- 포토 부스: 화면과 따로 찍어서 네컷으로 붙여요 ---------- */
let boothBusy = false, boothShot = null;
function boothCapture(w, h) {
  const fx = Math.sin(BOOTH.ry), fz = Math.cos(BOOTH.ry), ox = PLAZA.x + BOOTH.x, oz = PLAZA.z + BOOTH.z;
  const cam = new THREE.PerspectiveCamera(42, w / h, .1, 400); cam.position.set(ox + fx * 4.4, 1.7, oz + fz * 4.4); cam.lookAt(ox - fx * .3, 1.15, oz - fz * .3);
  const rt = new THREE.WebGLRenderTarget(w, h); renderer.setRenderTarget(rt); renderer.render(scene, cam); renderer.setRenderTarget(null);
  const px = new Uint8Array(w * h * 4); renderer.readRenderTargetPixels(rt, 0, 0, w, h, px); rt.dispose();
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), img = g.createImageData(w, h);
  for (let y = 0; y < h; y++) img.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
  g.putImageData(img, 0, 0); return c;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function boothShoot(mode) {
  if (boothBusy) return; boothBusy = true; closeSheets(); resetMove();
  const r = mainRec(), wk = r ? weekInfo(r.data.due).w : 0, fx = Math.sin(BOOTH.ry), fz = Math.cos(BOOTH.ry);
  me.g.position.set(PLAZA.x + BOOTH.x + fx * .2, 0, PLAZA.z + BOOTH.z + fz * .2); me.g.rotation.y = BOOTH.ry; pushMe(true);
  if (mode === 'week') boothBack(r ? `${wk}주 기념` : '콩알 거리');
  const shots = [], poses = mode === 'week' ? ['heart'] : ['wave', 'heart', 'jump', 'dance'];
  for (let i = 0; i < poses.length; i++) { toast(`${poses.length > 1 ? i + 1 + '/4 ' : ''}하나, 둘, 셋… 찰칵!`, 1200); await sleep(900); doEmote(me, poses[i]); await sleep(poses[i] === 'jump' ? 260 : 520); shots.push(boothCapture(mode === 'week' ? 800 : 600, mode === 'week' ? 600 : 800)); $('fade').classList.add('on'); await sleep(90); $('fade').classList.remove('on'); }
  boothBack('');
  const d = new Date(), date = `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`, out = document.createElement('canvas'), g = out.getContext('2d');
  let cap;
  if (mode === 'week') {
    out.width = 1000; out.height = 860; g.fillStyle = '#fbf6ee'; g.fillRect(0, 0, 1000, 860); g.drawImage(shots[0], 50, 50, 900, 675);
    g.fillStyle = '#5a3e4e'; g.textAlign = 'center'; g.font = '46px "Jua", sans-serif'; cap = r ? `${r.data.nick} ${wk}주 기념` : '콩알 거리 기념'; g.fillText(cap, 500, 790); g.font = '24px "Jua", sans-serif'; g.fillStyle = '#9a8a8a'; g.fillText(date + ' · 콩알 거리 사진관', 500, 830);
  } else {
    out.width = 1240; out.height = 1800; g.fillStyle = '#2b2350'; g.fillRect(0, 0, 1240, 1800);
    shots.forEach((c, i) => g.drawImage(c, 40 + (i % 2) * 600, 40 + Math.floor(i / 2) * 800, 560, 746));
    g.fillStyle = '#fff3c8'; g.textAlign = 'center'; g.font = '60px "Jua", sans-serif'; cap = r ? `${r.data.nick}네 가족 네컷` : '콩알 거리 네컷'; g.fillText('✨ ' + cap + ' ✨', 620, 1690); g.font = '30px "Jua", sans-serif'; g.fillStyle = '#ffc8e0'; g.fillText(date + ' · 콩알 거리 포토부스', 620, 1750);
  }
  const url = out.toDataURL('image/jpeg', .9); boothShot = { url, cap, canvas: out };
  $('boothImg').src = url; $('boothSave').href = url; $('boothCap').textContent = cap; $('boothAlbum').hidden = !myMemberRec(); $('boothAlbum').disabled = false; $('boothAlbum').textContent = '아기방 앨범에 넣기';
  $('boothView').hidden = false; boothBusy = false;
}
$('boothFour').onclick = () => boothShoot('four');
$('boothWeek').onclick = () => boothShoot('week');
$('boothClose').onclick = () => { $('boothView').hidden = true; };
$('boothAlbum').onclick = async () => {
  const r = myMemberRec(); if (!r || !boothShot) return; const b = $('boothAlbum'); b.disabled = true; b.textContent = '넣는 중…';
  try {
    const blob = await new Promise(ok => boothShot.canvas.toBlob(ok, 'image/jpeg', .88)), path = `${r.data.id}/album-${Date.now()}.jpg`;
    const up = await sb.storage.from('bv-photos').upload(path, blob, { contentType: 'image/jpeg' }); if (up.error) throw up.error;
    const { error } = await sb.from('bv_album').insert({ house_id: r.data.id, path, caption: boothShot.cap.slice(0, 40) }); if (error) { await sb.storage.from('bv-photos').remove([path]); throw error; }
    b.textContent = '앨범에 넣었어요 ✓'; toast('아기방 추억 극장에서도 볼 수 있어요');
  } catch (er) { b.disabled = false; b.textContent = '아기방 앨범에 넣기'; toast(errText(er, '넣지 못했어요')); }
};

/* ---------- 데이터 ---------- */
async function loadMine() {
  myHouses.clear(); mainHouse = null;
  if (!sb) return;
  const { data: s } = await sb.auth.getSession(); if (!s || !s.session) return;
  { const { data: u, error: ue } = await sb.auth.getUser();   // 서버에서 지워진 계정이면 새로 시작해요 (실시간 연결도 막혀요)
    if (!(u && u.user) && ue && (ue.status === 401 || ue.status === 403 || /not.*found|does not exist|invalid|missing/i.test(ue.message || ''))) { try { await sb.auth.signOut({ scope: 'local' }); } catch { } return; }
    if (u && u.user) authFrom(u.user); }
  myUid = s.session.user.id; if (!AUTH.kakao) authFrom(s.session.user);
  const { data } = await sb.from('bv_members').select('house_id,name,look,is_mom,is_dad,is_friend,created_at').eq('uid', myUid).order('created_at');
  (data || []).forEach(m => myHouses.set(m.house_id, { name: m.name, look: m.look, is_mom: m.is_mom, is_dad: !!m.is_dad, is_friend: !!m.is_friend }));
  const pref = store.get('bvMain');
  mainHouse = pref && myHouses.has(pref) ? pref : (data && data.length ? (data.find(m => m.is_mom) || data[0]).house_id : null);
  if (mainHouse) { const m = myHouses.get(mainHouse); myName = m.name || myName; myLook = LEGACY[m.look] || m.look || myLook; }
}
async function loadVillage() {
  if (!sb) return;
  const { data, error } = await sb.from('bv_houses').select('id,nick,due,village,lane,slot,style,is_demo,closed,wall,floor,born_on,friends_album').eq('village', village).order('lane').order('slot').limit(1000);
  if (error) { toast('마을을 불러오지 못했어요. 새로고침해 주세요'); return; }
  const ids = new Set(data.map(h => h.id));
  for (const id of [...houses.keys()]) if (!ids.has(id)) removeHouse(id);
  const added = [];
  data.forEach(h => { if (houses.has(h.id)) { houses.get(h.id).data = h; return; } addHouse(h); added.push(h.id); });
  await loadYardItems(added);
}

/* ---------- 화면 전환 ---------- */
const SCREENS = ['intro', 'make', 'join', 'loading'];
function showScreen(id) { SCREENS.forEach(s => $(s).hidden = s !== id); const inWorld = !id; ['hud', 'say', 'joy', 'dock'].forEach(s => $(s).hidden = !inWorld); try { $('sayLog').hidden = !inWorld || !SAYLOG.length; } catch { $('sayLog').hidden = true; } $('bikeBtn').hidden = !inWorld || zone === 'room'; if (!inWorld) { cancelPlace(); endEdit(); } if (!inWorld) { actBtn.hidden = true; closeSheets(); } if (id === 'make') prepMake(); }
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => showScreen(me ? null : 'intro'));
$('goMake').onclick = () => showScreen('make');
$('goLook').onclick = () => enterWorld(null);
$('installNow').onclick = () => { if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; $('installNow').hidden = true; }); } else installApp(); };
function prepMake() {
  const d = new Date(Date.now() + 150 * DAY), min = new Date(Date.now() - 14 * DAY), max = new Date(Math.max(Date.now() + 300 * DAY, new Date(new Date().getFullYear() + 2, 11, 31).getTime()));   // 내후년 말까지 고를 수 있어요
  const f = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (!$('mDue').value) $('mDue').value = f(d); $('mDue').min = f(min); $('mDue').max = f(max);
  laneHint(); fillThumbs($('mStyle')); makeChips();
}
let makePlace = 0;   // 0 = 알아서 (덜 붐비는 곳)
function laneHint() { const v = $('mDue').value; if (!v) { $('makeLane').textContent = ''; return; } const [y] = v.split('-').map(Number); $('makeLane').textContent = `${y}년생 마을${makePlace ? ' ' + PLACES[makePlace - 1].n : ''}에 집이 지어져요. 같은 해에 태어날 아기들이 이웃이에요.`; }
$('mPlace').innerHTML = '<button type="button" data-v="0" aria-pressed="true">✨ 알아서</button>' + PLACES.map((P, i) => `<button type="button" data-v="${i + 1}" aria-pressed="false">${P.e} ${P.n}</button>`).join('');
$('mPlace').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; makePlace = +b.dataset.v; $('mPlace').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); laneHint(); };
$('mDue').addEventListener('input', laneHint);
$('mNick').addEventListener('input', () => { $('mName').placeholder = ($('mNick').value.trim() || '콩이') + ' 엄마'; makeChips(); });
// 이름표 예시: 눌러서 바로 채워요
function nameChips(el, input, list) { el.innerHTML = ''; list.forEach(t => { const b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = () => { input.value = t; input.focus(); }; el.appendChild(b); }); }
function makeChips() { const n = clean($('mNick').value.trim()) || '콩이'; nameChips($('mNameChips'), $('mName'), [`${n} 엄마`, `${n} 아빠`]); }
function joinChips() { const n = invitePeek && invitePeek.nick ? clean(invitePeek.nick) : '콩이'; nameChips($('jNameChips'), $('jName'), joinDad ? [`${n} 아빠`] : joinFriend ? [`${n} 엄마 친구`, `${n} 아빠 친구`, `${n} 이웃`] : [`${n} 외할머니`, `${n} 외할아버지`, `${n} 친할머니`, `${n} 친할아버지`, `${n} 이모`, `${n} 삼촌`, `${n} 고모`]); }
$('mStyle').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; $('mStyle').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
$('makeForm').onsubmit = async e => {
  e.preventDefault(); if ((reservedName($('mName').value) || reservedName($('mNick').value)) && !ADMINS.has(myUid)) { toast('운영자로 오해할 수 있는 이름은 쓸 수 없어요. 다른 이름표를 골라 주세요', 3200); return; } const btn = $('makeBtn'); btn.disabled = true; btn.textContent = '집 짓는 중…';
  try {
    await ensureAuth();
    const nick = clean($('mNick').value.trim()).slice(0, 10), due = $('mDue').value, style = $('mStyle').querySelector('[aria-pressed=true]').dataset.v;
    const name = clean($('mName').value.trim() || nick + ' 엄마').slice(0, 12);
    const { data, error } = await sb.rpc('bv_create_house', { p_nick: nick, p_due: due, p_style: style, p_name: name, p_place: makePlace || null });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    const look = lookStr(pickers.make); await sb.from('bv_members').update({ look }).eq('house_id', row.id).eq('uid', myUid);
    store.set('bvMain', row.id);
    await loadMine(); village = Number(due.slice(0, 4));
    await enterWorld(row.id, true);
    broadcast('house', {});
    setTimeout(() => { const r = houses.get(row.id); if (r) openShare(r); }, 900);
  } catch (err) { toast(errText(err, '집을 짓지 못했어요. 잠시 후 다시 해 주세요')); }
  finally { btn.disabled = false; btn.textContent = '집 짓기'; }
};
let inviteCode = null, invitePeek = null, joinDad = false, joinFriend = false;
document.querySelectorAll('#joinRole button').forEach(b => b.onclick = () => { joinDad = b.dataset.r === 'dad'; joinFriend = b.dataset.r === 'friend'; document.querySelectorAll('#joinRole button').forEach(x => x.setAttribute('aria-pressed', x === b)); const nk = invitePeek && invitePeek.nick ? invitePeek.nick + ' ' : ''; $('jName').placeholder = joinDad ? `아빠 → ${nk}아빠로 보여요` : joinFriend ? `지은 → ${nk}친구 지은` : `외할머니 → ${nk}외할머니`; if (joinDad && !$('jName').value.trim()) $('jName').value = '아빠'; joinChips(); });
async function showInvite(code) {
  inviteCode = code;
  const { data } = await sb.rpc('bv_peek', { p_invite: code });
  const h = Array.isArray(data) ? data[0] : data;
  if (!h) { history.replaceState(null, '', location.pathname); toast('초대 링크가 맞지 않거나 집이 닫혀 있어요'); return false; }
  invitePeek = h;
  if (myHouses.has(h.id)) { village = h.village; mainHouse = h.id; store.set('bvMain', h.id); history.replaceState(null, '', location.pathname); await enterWorld(h.id); return true; }
  const wi = weekInfo(h.due);
  $('jLane').textContent = `${h.village}년생 마을 · ${placeOf(h.lane).n}`;
  $('jTitle').textContent = `${h.nick}네 집에 초대받았어요`;
  $('jLine').textContent = wi.left >= 0 ? `${h.nick}${josa(h.nick, '는', '는')} 지금 ${wi.w}주예요. 만나기까지 ${ddayText(h.due)}. 놀러 가서 선물도 놓고 집도 같이 꾸며 주세요.` : `${h.nick}${josa(h.nick, '를', '를')} 곧 만나요. 놀러 가서 선물 하나 놓아 주세요.`;
  joinChips(); showScreen('join'); setTimeout(() => drawPreview(document.querySelector('.lookpick[data-for=join]'), pickers.join), 50); return true;
}
$('joinForm').onsubmit = async e => {
  e.preventDefault(); if (reservedName($('jName').value) && !ADMINS.has(myUid)) { toast('운영자로 오해할 수 있는 이름은 쓸 수 없어요. 다른 이름표를 골라 주세요', 3200); return; } const btn = $('joinBtn'); btn.disabled = true; btn.textContent = '들어가는 중…';
  try {
    await ensureAuth();
    let name = clean($('jName').value.trim()); if (!name && joinDad) name = '아빠'; if (/^(아빠|엄마|할머니|할아버지|외할머니|외할아버지|친할머니|친할아버지|삼촌|외삼촌|이모|고모|이모부|고모부|큰아빠|작은아빠|큰엄마|작은엄마|언니|누나|오빠|형|동생|친구|가족)$/.test(name) && invitePeek && invitePeek.nick) name = `${invitePeek.nick} ${name}`; name = name.slice(0, 12); const look = lookStr(pickers.join);
    if (joinFriend && invitePeek && invitePeek.nick && !name.startsWith(invitePeek.nick)) name = `${invitePeek.nick} 친구 ${name}`.slice(0, 12);
    const { data, error } = await sb.rpc('bv_join', { p_invite: inviteCode, p_name: name, p_look: look, p_dad: joinDad, p_friend: joinFriend });
    if (error) throw error;
    store.set('bvMain', data); history.replaceState(null, '', location.pathname);
    await loadMine(); mainHouse = data; myName = name; myLook = look; village = invitePeek.village;
    await enterWorld(data, true);
    setTimeout(() => { toast('마당에 선물 하나 놓아 줄래요?', 3200); $('bGift').onclick(); }, 1300);
  } catch (err) { toast(errText(err, '들어가지 못했어요. 링크를 다시 확인해 주세요')); }
  finally { btn.disabled = false; btn.textContent = '놀러 가기'; }
};

/* ---------- 마을로 들어가기 ---------- */
async function enterWorld(houseId, first) {
  showScreen('loading'); noticeCheck().catch(() => { });
  await loadVillage();
  if (!me || me.look !== myLook || me.name !== myName) rebuildMe();
  leaveRoomNow(); zone = 'village';
  for (const id of myHouses.keys()) { const r = houses.get(id); if (r) { r.sign.material.map = signFor(r.data); r.sign.material.needsUpdate = true; } }
  const rec = houseId && houses.get(houseId);
  if (rec) { me.g.position.set(rec.pos.x + .8, 0, rec.pos.z + D / 2 + (first ? 5 : 8.6)); me.g.rotation.y = Math.PI; }
  else { me.g.position.set(0, 0, 33); me.g.rotation.y = Math.PI; }
  camYaw = 0; camSnap = true; showScreen(null); refreshCard();
  joinChannel('bv-' + village); subWhispers(); talkInit(); subAll(); closetInit(); setTimeout(dailyNews, 3000); ping('visit');
  if (!rec) { setTimeout(() => goPlaza(), 150); setTimeout(() => toast('바닥을 톡 누르면 걸어가요. 화면을 끌면 돌아가요', 3600), 1800); }
  else if (first) setTimeout(() => toast('화면을 손가락으로 끌면 돌려 볼 수 있어요', 3000), 4200);
}

/* ---------- 매 프레임 ---------- */
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), v3 = new THREE.Vector3(); let camSnap = true;
function placeLabel(el, x, y, z, maxD) {
  v3.set(x, y, z);
  const far = maxD && camera.position.distanceTo(v3) > maxD;
  v3.project(camera); const vis = !far && v3.z < 1 && Math.abs(v3.x) < 1.15 && Math.abs(v3.y) < 1.15;
  el.style.display = vis ? '' : 'none';
  if (vis) el.style.transform = `translate(${(v3.x * .5 + .5) * innerWidth}px,${(-v3.y * .5 + .5) * innerHeight}px) translate(-50%,-100%)`;
}
// 콩알 거리는 늘 밤: 하늘은 어둡고, 가게 네온과 창문 불빛으로 환해요
let nightOn = false;
function setNight(on) {
  nightOn = on; const sky = on ? '#151a3c' : SKY;
  scene.background.set(sky); scene.fog.color.set(on ? '#1c2148' : SKY);
  hemi.color.set(on ? '#aab0f0' : '#f3ead8'); hemi.groundColor.set(on ? '#4a3c60' : '#58744c'); hemi.intensity = on ? .7 : .62;
  sun.color.set(on ? '#c4ccff' : '#ffe7c4'); sun.intensity = on ? .42 : .78; renderer.toneMappingExposure = on ? .95 : .92;
}
let last = performance.now(), T = 0;
/* ---------- 동네 사람들 (마을 · 콩알 거리를 오가는 NPC) ---------- */
const AMB = { zone: null, list: [] };
const TAE = ['콩콩이', '딸기', '봄봄이', '튼튼이', '사랑이', '복덩이', '꿈틀이', '별이', '하늘이', '쑥쑥이', '방울이', '몽글이', '토리', '두부', '꼬물이', '해님이', '바다', '열매', '새싹이', '행복이', '축복이', '콩떡이', '망고', '젤리', '단비', '보리', '율무', '꿀벌이', '무지개', '구름이', '초롱이', '반짝이', '다온이', '라온이', '찰떡이', '우주', '소망이', '기쁨이', '아롱이', '뭉치', '호박이', '감자', '고구마', '체리', '복숭아', '도토리', '하트', '포도', '찹쌀이', '솜사탕'];
let taeI = Math.floor(Math.random() * 50);
const taeName = () => TAE[(taeI++) % TAE.length];
const AMB_LOOKS = ['2220', '1300', '0130', '3020', '1140', '2310', '3220', '0430', '3410', '2110', '1020', '0310'];
const AMB_HI = ['안녕하세요~', '오늘 날씨 좋네요', '산책 나왔어요 🌸', '몇 주세요? 저는 28주예요', '콩알 거리 가세요?', '우리 아기도 곧 만나요 💛', '저녁 뭐 드세요?', '좋은 하루 보내요!'];
function ambClear() { AMB.list.forEach(o => { dropPerson(o.p); if (o.partner) dropPerson(o.partner); }); AMB.list = []; AMB.zone = null; }
function pram(c) { const g = new THREE.Group(); TB(g, 0, .55, 0, .5, .35, .75, c); const hood = mesh(new THREE.SphereGeometry(.32, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M(c), 0, .72, -.2, g); hood.scale.set(.8, .8, 1); hood.rotation.x = -.5; TB(g, 0, .85, .55, .45, .04, .04, '#3a3440'); [-.22, .22].forEach(x => TB(g, x, .7, .45, .03, .35, .03, '#3a3440')); [[-.24, -.28], [.24, -.28], [-.24, .28], [.24, .28]].forEach(([x, z]) => { const w = mesh(new THREE.CylinderGeometry(.11, .11, .05, 10), M('#2b2a33'), x, .11, z, g); w.rotation.z = Math.PI / 2; }); return g; }
function dog(c) { const g = new THREE.Group(); TB(g, 0, .3, 0, .22, .2, .5, c); TB(g, 0, .42, .3, .18, .18, .2, c); TB(g, 0, .5, .42, .1, .06, .1, '#2b2a33'); [[-.07, .18], [.07, .18], [-.07, -.18], [.07, -.18]].forEach(([x, z]) => TB(g, x, .1, z, .05, .2, .05, c)); const tl = TB(g, 0, .42, -.28, .04, .04, .2, c); tl.rotation.x = .6; g.userData.tail = tl; return g; }
function ambBuild(z) {
  ambClear(); AMB.zone = z; const routes = [];
  if (z === 'village') {
    for (let l = 1; l <= 6; l++) { const sz = streetZ(l); for (let k = 0; k < 4; k++) { const zz = sz + (k - 1.5) * 1.1; routes.push({ pts: [[-WX + 25, zz], [WX - 25, zz]], start: Math.random() }); } }
    for (let k = 0; k < 4; k++) routes.push({ pts: [[k % 2 ? 1.6 : -1.6, streetZ(6)], [k % 2 ? 1.6 : -1.6, 36]], start: Math.random() });
    for (let k = 0; k < 3; k++) { const pts = []; for (let i = 0; i < 12; i++) { const a = i / 12 * 6.283; pts.push([POND.x + Math.cos(a) * (POND.r + 2.5), POND.z + Math.sin(a) * (POND.r + 2.5)]); } routes.push({ pts, loop: true, start: k / 3 }); }
  } else if (z === 'plaza') {
    const L = PLAZA.r - 12;
    [-7, 7].forEach((o, i) => { routes.push({ pts: [[-L, o], [-SQ - 4, o], [SQ + 4, o], [L, o]], start: Math.random() }); routes.push({ pts: [[o, -L], [o, -SQ - 4], [o, SQ + 4], [o, L]], start: Math.random() }); routes.push({ pts: [[-L, -o * .6], [L, -o * .6]], start: Math.random() }); routes.push({ pts: [[-o * .6, -L], [-o * .6, L]], start: Math.random() }); });
    for (let k = 0; k < 4; k++) { const pts = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; pts.push([Math.cos(a) * (SQ - 4), Math.sin(a) * (SQ - 4)]); } routes.push({ pts, loop: true, start: k / 4 }); }
    routes.forEach(r => r.pts = r.pts.map(([x, zz]) => [PLAZA.x + x, PLAZA.z + zz])); routes.push(...routes.map(r => ({ ...r, start: (r.start + .5) % 1 })));
  } else return;
  routes.forEach((r, i) => {
    const kind = i % 7, belly = kind === 0 || kind === 4, tae = taeName(), roles = ['엄마', '아빠', '할머니', '엄마', '엄마', i % 2 ? '아빠' : '엄마', i % 2 ? '엄마' : '아빠'];
    const p = makePerson({ name: `${tae} ${roles[kind]}`, look: AMB_LOOKS[i % AMB_LOOKS.length], belly, cls: 'fam' });
    const o = { p, r, seg: 0, f: 0, dir: Math.random() < .5 ? 1 : -1, speed: kind === 5 ? 3.2 : kind === 2 ? 1 : 1.4 + Math.random() * .5, hiT: 0, wait: 0 };
    if (kind === 1 || kind === 4) { const pr = pram(['#f3c7cf', '#c9e6d6', '#c9b8f2', '#f6dc9e'][i % 4]); pr.position.set(0, 0, .75); p.g.add(pr); const q = makePerson({ name: `${tae} ${kind === 1 ? '엄마' : '아빠'}`, look: AMB_LOOKS[(i + 5) % AMB_LOOKS.length], belly: kind === 1, cls: 'fam' }); o.partner = q; }
    if (kind === 6) { const d = dog(['#e8c26e', '#f6efe4', '#8a5e40'][i % 3]); d.position.set(.7, 0, .6); p.g.add(d); o.dog = d; }
    if (z === 'plaza' && kind === 3) { TB(p.g, .38, .55, .05, .28, .32, .14, ['#ff8fc8', '#7fe8ff', '#ffe14d'][i % 3]); }
    const n = r.pts.length - (r.loop ? 0 : 1), at = r.start * n; o.seg = Math.floor(at) % n; o.f = at - Math.floor(at); if (!r.loop && o.dir < 0) { o.seg = n - 1 - o.seg; }
    AMB.list.push(o);
  });
}
function ambFrame(dt) {
  const want = zone === 'village' ? 'village' : zone === 'plaza' || zone === 'hroom' ? 'plaza' : null;
  if (want !== AMB.zone) { if (want) ambBuild(want); else ambClear(); }
  if (!AMB.list.length) return; const mp = me && me.g.position;
  AMB.list.forEach(o => {
    const p = o.p, pts = o.r.pts, n = pts.length; let moving = false;
    if (o.wait > 0) o.wait -= dt;
    else {
      const i0 = o.seg, i1 = o.r.loop ? (o.seg + 1) % n : o.seg + 1, a = o.dir > 0 || o.r.loop ? pts[i0] : pts[i1], b = o.dir > 0 || o.r.loop ? pts[i1] : pts[i0];
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; o.f += o.speed * dt / L;
      if (o.f >= 1) { o.f = 0; if (o.r.loop) o.seg = (o.seg + 1) % n; else { o.seg += o.dir; if (o.seg < 0 || o.seg > n - 2) { o.dir *= -1; o.seg = Math.max(0, Math.min(n - 2, o.seg)); o.wait = 1 + Math.random() * 3; } } }
      else { p.g.position.set(a[0] + (b[0] - a[0]) * o.f, 0, a[1] + (b[1] - a[1]) * o.f); p.g.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); moving = true; }
    }
    animPerson(p, dt, moving);
    if (o.partner) { const q = o.partner, ry = p.g.rotation.y; q.g.position.set(p.g.position.x + Math.cos(ry) * 1.05, 0, p.g.position.z - Math.sin(ry) * 1.05); q.g.rotation.y = ry; animPerson(q, dt, moving); placeLabel(q.el, q.g.position.x, 2.05, q.g.position.z, 22); }
    if (o.dog && o.dog.userData.tail) o.dog.userData.tail.rotation.y = Math.sin(T * 12) * .6;
    // 가까이 가면 인사해요
    o.hiT -= dt; const d = mp ? Math.hypot(mp.x - p.g.position.x, mp.z - p.g.position.z) : 99;
    if (d < 3.2 && o.hiT <= 0) { o.hiT = 25 + Math.random() * 20; say(p, AMB_HI[Math.floor(Math.random() * AMB_HI.length)], 3200); if (Math.random() < .5) doEmote(p, 'wave'); o.show = 3.4; }
    placeLabel(p.el, p.g.position.x, 2.05, p.g.position.z, 22);
  });
}
// 그림자 지도를 텍셀 단위로만 옮겨요: 걸을 때 그림자 테두리가 지글거리지 않게
const SUN_DIR = new THREE.Vector3(-12, 22, 10).normalize(), SUN_X = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), SUN_DIR).normalize(), SUN_Y = new THREE.Vector3().crossVectors(SUN_DIR, SUN_X), _sv = new THREE.Vector3();
function sunFollow(x, z) {
  const sc = sun.shadow.camera, tx = (sc.right - sc.left) / sun.shadow.mapSize.x;
  _sv.set(x, 0, z); const u = Math.round(_sv.dot(SUN_X) / tx) * tx, v = Math.round(_sv.dot(SUN_Y) / tx) * tx, w = _sv.dot(SUN_DIR);
  _sv.copy(SUN_X).multiplyScalar(u).addScaledVector(SUN_Y, v).addScaledVector(SUN_DIR, w);
  sun.target.position.copy(_sv); sun.position.copy(_sv).addScaledVector(SUN_DIR, Math.hypot(12, 22, 10));
}
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  if (me) {
    // 입력은 화면 기준 → 카메라 방향으로 돌려서 월드 방향으로
    const ix = jx + ((keys.d || keys.arrowright) ? 1 : 0) - ((keys.a || keys.arrowleft) ? 1 : 0);
    const iz = jz + ((keys.s || keys.arrowdown) ? 1 : 0) - ((keys.w || keys.arrowup) ? 1 : 0);
    const cy = Math.cos(camYaw), sy = Math.sin(camYaw);
    let dx = ix * cy + iz * sy, dz = -ix * sy + iz * cy;
    let manual = Math.hypot(dx, dz) > .1;
    if (placing && manual) { const base = spotBase(placing.spot), k = Math.min(1, Math.hypot(dx, dz)) * 2.4 * dt / Math.hypot(dx, dz); moveGhost(base.x + placing.lx + dx * k, base.z + placing.lz + dz * k); dx = dz = 0; manual = false; }   // 놓기 중엔 조이스틱이 물건을 움직여요
    if (manual) { stopWalk(); stopSwing(); standUp(); if (me.ride) endRide(); }
    else if (walkTo) {
      dx = walkTo.x - me.g.position.x; dz = walkTo.z - me.g.position.z; const d = Math.hypot(dx, dz);
      if (d < .35) { stopWalk(); dx = dz = 0; }
      else { walkT += dt; if (d < walkBest - .25) { walkBest = d; walkT = 0; } if (walkT > .7) { stopWalk(); dx = dz = 0; } }
    }
    if (zone === 'plaza' || zone === 'hroom') plazaFunFrame(dt); else { if (CAST.on) showCast({ on: false }); if (SANTA.p) santaFrame(dt); }
    snowFrame(dt);
    const moving = !swinging && !me.seat && !me.ride && Math.hypot(dx, dz) > .1 && stepMove(me, dx, dz, me.riding ? 12 : 5.5, dt);
    if (walkTo && !moving) stopWalk();
    animPerson(me, dt, moving); if (ROOF.on) me.g.position.y += ROOF.y; else if (zone === 'hroom') me.g.position.y += HR.y;
    if (swinging) { swingT += dt; const a = Math.sin(swingT * 2.6) * .55; swinging.swing.rotation.x = a; me.g.position.x = swinging.pos.x + 3.1; me.g.position.z = swinging.pos.z + D / 2 + 3.6 + Math.sin(a) * 1.45; me.g.rotation.y = 0; }
    if (placing && placing.ghost.userData.arrow) placing.ghost.userData.arrow.position.y = 2 + Math.sin(T * 5) * .15;
    if (marker.visible) { marker.material.opacity = .5 + Math.sin(T * 6) * .3; marker.scale.setScalar(1 + Math.sin(T * 6) * .08); }
    pushMe(false);
    const myRm = curRm();
    for (const v of peers.values()) {
      const area = Math.abs(v.tx - PLAZA.x) < 140 ? 'plaza' : Math.abs(v.tx - ZOO.x) < 160 ? 'zoo' : Math.abs(v.tx - AIR.x) < 200 ? 'air' : Math.abs(v.tx - BEACH.x) < 400 ? 'beach' : v.tx > 5000 ? 'fly' : 'village', myArea = zone === 'plaza' || zone === 'zoo' || zone === 'air' || zone === 'fly' || zone === 'beach' ? zone : 'village';
      const vis = v.rm === myRm && (zone === 'shop' || zone === 'cafe' || zone === 'hotel' || zone === 'hroom' || zone === 'aqua' || area === myArea) && !BLOCK.has(v.u); v.p.g.visible = vis;
      const ddx = v.tx - v.p.g.position.x, ddz = v.tz - v.p.g.position.z, dist = Math.hypot(ddx, ddz);
      if (dist > 12) { v.p.g.position.x = v.tx; v.p.g.position.z = v.tz; }
      else if (dist > .05) { const k = Math.min(1, dt * 6); v.p.g.position.x += ddx * k; v.p.g.position.z += ddz * k; }
      let d = v.tr - v.p.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); if (v.p.emote !== 'dance') v.p.g.rotation.y += d * Math.min(1, dt * 8);
      animPerson(v.p, dt, dist > .15 && !v.sw && !v.p.sitH); if (ROOF.on && v.rm === myRm) v.p.g.position.y += ROOF.y;
      if (v.sw) { const r = houses.get(v.sw); if (r) r.swing.rotation.x = Math.sin(T * 2.6) * .55; }
    }
    if (zone === 'fly') flyFrame(dt);
    if (zone === 'hotel' || zone === 'hroom') hotelFrame(dt);
    if (zone === 'aqua') aquaFrame(dt);
    ambFrame(dt);
    if (zone === 'beach') { beachFrame(dt); if (BEACH.under) reefFrame(dt); }
    // 카메라: 내 뒤에서 따라오고, 끌면 돌아가요
    const p = me.g.position, far = (innerWidth < innerHeight ? 1.45 : 1) * zoom * (zone === 'room' ? .95 : 1);
    // 아래로 끌면(위를 올려다보기) 카메라가 땅 가까이 내려오고 하늘 쪽을 봐요
    const street = zone === 'plaza' || zone === 'air' || zone === 'beach', tilt = Math.max(.55, camTilt), up = Math.max(0, .55 - camTilt) / 1.45;
    const dist = (street ? 8.5 : 10) * far * (1 - up * .3);
    let hgt = street ? (3.4 * tilt) * far + 1.6 : (6 * tilt) * far + 1; hgt = hgt + (1.4 - hgt) * Math.min(1, up * 1.6);
    camPos.set(p.x + Math.sin(camYaw) * dist, hgt, p.z + Math.cos(camYaw) * dist);
    if (ROOF.on) camPos.y += ROOF.y;
    if (zone === 'hroom' || zone === 'hotel') { if (zone === 'hroom') camPos.y += HR.y; if (HT.mode === 'lobby' && zone === 'hotel') { } }
    let lookDir = null;
    if (zone === 'hroom' && HR.look) { if (Math.hypot(p.x - HR.look.x, p.z - HR.look.z) > .3) hroomLook(false); else { const pitch = Math.max(-1.45, Math.min(.9, (1 - camTilt) * 1.15)), dx0 = -Math.sin(camYaw) * Math.cos(pitch), dy0 = Math.sin(pitch), dz0 = -Math.cos(camYaw) * Math.cos(pitch); camPos.set(p.x, HR.y + 1.55, HR.cz + HR.Dd + .15); lookDir = [camPos.x + dx0 * 20, camPos.y + dy0 * 20, camPos.z + dz0 * 20]; } }
    if (zone === 'plaza' && !ROOF.on) { for (let t = 1; t > .25; t -= .04) { const cx = p.x + (camPos.x - p.x) * t, cz = p.z + (camPos.z - p.z) * t; if (streetWalkable(cx - PLAZA.x, cz - PLAZA.z) && (camPos.y > 5 || !plazaSolids.some(q => Math.abs(cx - q.x) < q.r + .5 && Math.abs(cz - q.z) < q.r + .5))) { camPos.x = cx; camPos.z = cz; break; } if (t <= .33) { camPos.x = p.x + (camPos.x - p.x) * .18; camPos.z = p.z + (camPos.z - p.z) * .18; camPos.y = Math.max(camPos.y, 11); } } }
    if (zone === 'air') { const inA = (x, z) => { const lx = x - AIR.x, lz = z - AIR.z; return AIR_AREAS.some(r => airInRect(lx, lz, r)) || AIR_DOORS.some(d => Math.abs(lx - d) < 3 && lz > 42 && lz < 48); }; const pin = inA(p.x, p.z) && (p.z - AIR.z) < 45; if (pin) for (let t = 1; t > .2; t -= .08) { const cx = p.x + (camPos.x - p.x) * t, cz = p.z + (camPos.z - p.z) * t; if (inA(cx, cz) && (cz - AIR.z) < 43.6 && (cz - AIR.z) > -63) { camPos.x = cx; camPos.z = cz; break; } } }
    let rideLook = null;
    if (me.ride && (zone === 'plaza' || zone === 'zoo' || zone === 'beach')) {
      // 타는 중에는 내 어깨 뒤에서, 화면을 끄는 대로 사방·위아래를 둘러봐요
      const yaw = camYaw, pitch = (1 - camTilt) * .75, hx = p.x, hy = p.y + (me.ride.type === 'wheel' ? .85 : 1.35), hz = p.z;
      const dx0 = -Math.sin(yaw) * Math.cos(pitch), dy0 = Math.sin(pitch), dz0 = -Math.cos(yaw) * Math.cos(pitch), back = me.ride.type === 'wheel' || (me.ride.type === 'train' && me.ride.tr.float) ? 0 : me.ride.type === 'cart' ? 6.5 : 3.4;
      camPos.set(hx - dx0 * back, hy - dy0 * back + (back ? .9 : me.ride.type === 'wheel' ? 0 : .25), hz - dz0 * back); me.g.visible = !!back; if (me.ride.type === 'cart') camPos.y += 2.6; if (me.ride.type === 'wheel') camPos.x -= 1.8; rideLook = [camPos.x + dx0 * 20, camPos.y + dy0 * 20, camPos.z + dz0 * 20];
      if (me.ride.type === 'train' && me.ride.tr.float) { const tr0 = me.ride.tr, ox = hx - tr0.ox - (tr0.cx || 0), oz = hz - tr0.oz - (tr0.cz || 0), ol = Math.hypot(ox, oz) || 1; camPos.x -= ox / ol * 4.5; camPos.z -= oz / ol * 4.5; camPos.y += 2.2; rideLook = null; rideLook = [camPos.x + dx0 * 20, camPos.y + dy0 * 20, camPos.z + dz0 * 20]; } rideLook = [hx + dx0 * 20, hy + dy0 * 20, hz + dz0 * 20];
    }
    if (zone === 'fly') { const rl = flyCamera(); if (rl) rideLook = rl; }
    if (camSnap) { camera.position.copy(camPos); camSnap = false; } else camera.position.lerp(camPos, 1 - Math.exp(-dt * 7.7));   // 프레임 간격과 상관없이 같은 속도로 따라와요 (대각선 이동 떨림 방지)
    if (zone === 'room') camLook.set(p.x * .6 + ROOM.x * .4, 2.2, p.z - 2.5); else camLook.set(p.x, (zone === 'plaza' || zone === 'air' || zone === 'beach' ? 2.6 : 1) + (zone === 'room' || zone === 'shop' || zone === 'cafe' ? 0 : Math.max(0, .55 - camTilt) / 1.45 * (zone === 'aqua' ? 11 : 26)), p.z); if (ROOF.on) camLook.y += ROOF.y; else if (zone === 'hroom') camLook.y += HR.y; if (rideLook) camLook.set(...rideLook); if (lookDir) camLook.set(...lookDir); camera.lookAt(camLook); if (zone === 'hotel' || zone === 'hroom') hotelCut();
    sunFollow(p.x, p.z); { const lite = zone === 'hotel' || zone === 'hroom' || zone === 'aqua'; renderer.shadowMap.autoUpdate = !lite; if (lite && (++shadowTick % 20 === 0 || camSnap)) renderer.shadowMap.needsUpdate = true; }
    if (zone === 'room') { if (!RDOG.g) buildRoomDog(); roomDogFrame(dt); roomBabyFrame(dt); weekBookFrame(dt); } else { if (RDOG.el) RDOG.el.style.display = 'none'; if (RBABY.el) RBABY.el.style.display = 'none'; }
    if (zone === 'room') { cutWalls(); MEM.acc += dt; if (MEM.acc > ($('memView').hidden ? 1 / 15 : 1 / 30)) { memDraw(MEM.acc); MEM.acc = 0; } }
    if (zone === 'zoo') { zooFrame(dt); trainFrame(dt, 'zoo'); }
    if (zone === 'air') airFrame(dt);
    if (zone === 'cafe') { cutWallsOf(CU.walls, CAFE); if (CU.npc) { animPerson(CU.npc, dt, false); placeLabel(CU.npc.el, CU.npc.g.position.x, 2.05, CU.npc.g.position.z); CU.chatT -= dt; if (CU.chatT < 0) { CU.chatT = 22 + Math.random() * 14; say(CU.npc, CAFE_LINES[Math.floor(Math.random() * CAFE_LINES.length)], 4200); } } }
    if (zone === 'shop' && curShop) { const TH = THEMES[curShop.theme]; if (TH && TH.frame && (SU.floor || 1) === 1) TH.frame(dt); else if (SU.crowd && SU.crowd.length) crowdFrame(dt); }
    if (zone === 'shop') { cutShopWalls(); drawShopScreen(dt); stairFrame(dt); if (SU.hero) SU.hero.rotation.y += dt * .6; if (SU.chand) SU.chand.rotation.y += dt * .15; if (SU.npc) { animPerson(SU.npc, dt, false); placeLabel(SU.npc.el, SU.npc.g.position.x, 2.05, SU.npc.g.position.z); } SU.anim.forEach(a => a.position.y = 3.6 + Math.sin(T * 2) * .08); }
    if (zone !== 'aqua' && (zone === 'plaza' || zone === 'hroom') !== nightOn) setNight(zone === 'plaza' || zone === 'hroom');
    const fogFar = zone === 'aqua' ? 130 : zone === 'hroom' ? 360 : zone === 'plaza' ? 190 : zone === 'air' ? 260 : zone === 'fly' ? 1500 : zone === 'beach' ? (BEACH.under ? 80 : 700) : 105; if (scene.fog.far !== fogFar) { scene.fog.far = fogFar; scene.fog.near = zone === 'aqua' ? 30 : zone === 'hroom' ? 140 : zone === 'plaza' ? 70 : zone === 'air' ? 110 : zone === 'fly' ? 260 : zone === 'beach' ? (BEACH.under ? 6 : 150) : 40; }
    placeLabel(me.el, p.x, p.y + 2.05, p.z);
    for (const v of peers.values()) { if (v.p.g.visible) placeLabel(v.p.el, v.p.g.position.x, v.p.g.position.y + 2.05, v.p.g.position.z, 40); else v.p.el.style.display = 'none'; }
    for (const o of itemObjs) if (o.el) placeLabel(o.el, o.x, o.row.kind === 'balloon' ? 2.6 : 1.15, o.z, 16);
    target = nearTarget(); const show = !!target && sheetsClosed() && !placing && !editing; actBtn.hidden = !show; if (show && actBtn.textContent !== target.label) actBtn.textContent = target.label;
  }
  if (!reduce) {
    ducks.forEach(k => { k.a += dt * .3; k.d.position.set(POND.x + Math.cos(k.a) * k.r, .18 + Math.sin(T * 3 + k.r) * .02, POND.z + Math.sin(k.a) * k.r); k.d.rotation.y = -k.a; });
    clouds.forEach(c => { c.position.x += dt * .6; if (c.position.x > 110) c.position.x = -110; });
    butterflies.forEach(b => { const u = b.userData; u.a += dt * .8; b.position.set(u.cx + Math.cos(u.a) * u.r, 1.2 + Math.sin(u.a * 3) * .4, u.cz + Math.sin(u.a * 1.3) * u.r); b.children.forEach(w => { w.rotation.y = w.userData.s * (.3 + Math.abs(Math.sin(T * 14)) * 1.1); }); b.rotation.y = -u.a; });
    for (const r of houses.values()) if (r.g.userData.star) r.g.userData.star.rotation.y = Math.sin(T) * .3;
    if (plazaGroup && zone === 'plaza') { plazaGroup.userData.star.rotation.y = T * .6; (plazaGroup.userData.jets || []).forEach((j, i) => { j.scale.y = 1 + Math.sin(T * 3 + i) * .25; }); (plazaGroup.userData.balloons || []).forEach((b, i) => { b.position.y += Math.sin(T * .8 + i) * .004; }); if (plazaGroup.userData.seesaw) plazaGroup.userData.seesaw.rotation.x = Math.sin(T * 1.4) * .22; }
    RU.spin.rotation.y += dt * .5; mills.forEach(m => m.rotation.z += dt * .7);
    for (const o of itemObjs) if (o.row.kind === 'balloon') o.g.position.y = Math.sin(T * 1.5 + o.x) * .08;
  }
  for (let i = floaters.length - 1; i >= 0; i--) { const s = floaters[i], u = s.userData; u.t += dt; if (u.t < 0) continue; s.position.y += dt * 1.2; s.position.x += u.vx * dt; s.material.opacity = Math.max(0, 1 - u.t / 1.6); if (u.t > 1.6) { scene.remove(s); floaters.splice(i, 1); } }
  lightPoolFrame(dt); batchFrame(); personLOD();
  renderer.render(scene, camera);
}

/* ---------- 부드럽게: 조명 풀(가까운 조명 4개만) + 정적 메시 자동 합치기(그리기 횟수 줄이기) ---------- */
const LPOOL = { slots: [], src: [], t: 0, ready: false };
function lightPoolInit() {
  LPOOL.src = window.__plights || []; THREE.__noPool = true;
  for (let k = 0; k < 4; k++) { const l = new THREE.PointLight('#ffffff', 0, 10, 2); l.userData.pool = true; scene.add(l); LPOOL.slots.push(l); }
  THREE.__noPool = false; LPOOL.ready = true;
}
const _lw = new THREE.Vector3();
function lightPoolFrame(dt) {
  if (!LPOOL.ready) return; LPOOL.t += dt; if (LPOOL.t > 3) { LPOOL.t = 0; const keep = LPOOL.src.filter(l => { let q = l; while (q && q !== scene) q = q.parent; return !!q || !l.parent; }); LPOOL.src.length = 0; LPOOL.src.push(...keep); }
  const c = camera.position, p = me.g.position, cand = [];
  for (const l of LPOOL.src) { if (!(l.intensity > 0)) continue; let v = l.visible, q = l.parent; while (v && q) { if (!q.visible) v = false; q = q.parent; } if (!v) continue; l.getWorldPosition(_lw); const d = Math.min(_lw.distanceTo(p), _lw.distanceTo(c)); if (d > (l.distance || 60) + 6) continue; cand.push([d - l.intensity * 4 - (l.distance > 100 ? 40 : 0), l, _lw.clone()]); }
  cand.sort((a, b) => a[0] - b[0]);
  LPOOL.slots.forEach((s, k) => { const e = cand[k]; if (!e) { s.intensity = 0; return; } const l = e[1]; s.position.copy(e[2]); s.color.copy(l.color); s.intensity = l.intensity; s.distance = l.distance; s.decay = l.decay; });
}
// 정적 메시 합치기: 몇 초 지켜봐서 움직이지 않는 것만 재질별·구역별로 하나로 합쳐요. 나중에 바뀌면 자동으로 원래대로 풀어요
const BATCH = { roots: [], t: 0 };
function batchRoot(root, active) { BATCH.roots.push({ root: typeof root === 'function' ? null : root, rootFn: typeof root === 'function' ? root : null, active, st: 'wait', t: 0, samples: [], chunks: [], bad: new Set() }); }
function _effVis(o, root) { let q = o; while (q && q !== root) { if (!q.visible) return false; q = q.parent; } return !!q; }
function _batchCands(R) { const out = []; R.root.updateMatrixWorld(true); R.root.traverse(o => { if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || o.userData.batch || o.children.length || R.bad.has(o)) return; const m = o.material, g = o.geometry; if (!m || Array.isArray(m) || m.transparent || m.map || m.vertexColors || !g || !g.attributes.position || !g.attributes.normal || g.attributes.position.count > 6000 || Object.keys(o.userData).length || o.onBeforeRender !== THREE.Object3D.prototype.onBeforeRender || g.morphAttributes.position) return; if (!_effVis(o, R.root)) return; if (o.matrixWorld.determinant() <= 0) return; out.push(o); }); return out; }
function _msig(m) { return [m.type, m.color ? m.color.getHex() : '', m.emissive ? m.emissive.getHex() : '', m.emissiveIntensity, m.roughness, m.metalness, m.flatShading, m.side, m.fog, m.toneMapped, m.opacity, m.wireframe, m.gradientMap ? m.gradientMap.uuid : '', m.depthWrite, m.depthTest, m.polygonOffset, m.visible].join('|'); }
function _sig(o) { return o.matrixWorld.elements.map(v => v.toFixed(3)).join(',') + (_effVis(o, BATCH.cur) ? 1 : 0) + _msig(o.material); }
function _mergeChunk(R, list) {
  let nv = 0, ni = 0; list.forEach(o => { const g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; });
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  const inv = new THREE.Matrix4().copy(R.root.matrixWorld).invert(), mt = new THREE.Matrix4(), nm = new THREE.Matrix3(), v = new THREE.Vector3();
  let vo = 0, io = 0;
  list.forEach(o => { const g = o.geometry, P = g.attributes.position, N = g.attributes.normal, n = P.count; mt.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(mt);
    for (let i = 0; i < n; i++) { v.fromBufferAttribute(P, i).applyMatrix4(mt); pos[(vo + i) * 3] = v.x; pos[(vo + i) * 3 + 1] = v.y; pos[(vo + i) * 3 + 2] = v.z; v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor[(vo + i) * 3] = v.x; nor[(vo + i) * 3 + 1] = v.y; nor[(vo + i) * 3 + 2] = v.z; }
    if (g.index) { const I = g.index.array; for (let i = 0; i < g.index.count; i++) idx[io + i] = I[i] + vo; io += g.index.count; } else { for (let i = 0; i < n; i++) idx[io + i] = vo + i; io += n; }
    vo += n; });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); geo.computeBoundingSphere(); geo.computeBoundingBox();
  const m = new THREE.Mesh(geo, list[0].material); m.castShadow = list[0].castShadow; m.receiveShadow = list[0].receiveShadow; m.userData.batch = true; m.matrixAutoUpdate = false; m.raycast = () => { }; R.root.add(m); m.updateMatrix();
  const members = list.map(o => ({ o, sig: o.matrixWorld.elements.slice(), mat: o.material, ms: _msig(o.material) })); list.forEach(o => o.layers.disable(0));
  R.chunks.push({ m, members });
}
function _unchunk(R, ch, badOnes) { R.root.remove(ch.m); ch.m.geometry.dispose(); ch.members.forEach(e => e.o.layers.enable(0)); badOnes.forEach(o => R.bad.add(o)); R.chunks = R.chunks.filter(c => c !== ch); const ok = ch.members.map(e => e.o).filter(o => !R.bad.has(o) && _attached(o, R.root)); if (ok.length > 1) _mergeChunk(R, ok); }
function _attached(o, root) { let q = o; while (q) { if (q === root) return true; q = q.parent; } return false; }
function _build(R) {
  const S1 = R.samples[0], cands = _batchCands(R).filter(o => S1.has(o) && R.samples.every(s => s.get(o) === S1.get(o)));
  const groups = new Map(); const inv = new THREE.Matrix4().copy(R.root.matrixWorld).invert(), v = new THREE.Vector3();
  cands.forEach(o => { v.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv); const key = _msig(o.material) + '|' + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + '|' + Math.floor(v.x / 45) + ',' + Math.floor(v.z / 45); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(o); });
  groups.forEach(list => { if (list.length > 1) _mergeChunk(R, list); });
}
function _check(R) {
  for (const ch of [...R.chunks]) { const bad = []; for (const e of ch.members) { const o = e.o; if (!_attached(o, R.root) || !o.visible || o.material !== e.mat || _msig(o.material) !== e.ms) { bad.push(o); continue; } const a = o.matrixWorld.elements; for (let i = 0; i < 16; i++) if (Math.abs(a[i] - e.sig[i]) > 1e-3) { bad.push(o); break; } if (bad[bad.length - 1] === o) continue; let q = o.parent; while (q && q !== R.root) { if (!q.visible) { bad.push(o); break; } q = q.parent; } } if (bad.length) _unchunk(R, ch, bad); }
}
function batchFrame() {
  const nw = performance.now(), dt = Math.min(1, (nw - (BATCH.last || nw)) / 1000); BATCH.last = nw;
  for (const R of BATCH.roots) { if (!R.root && R.rootFn) R.root = R.rootFn() || null; if (!R.root || !R.active()) continue; R.t += dt; BATCH.cur = R.root;
    if (R.st === 'wait' && R.t > 1.2) { R.st = 'obs'; R.t = 0; }
    if (R.st === 'obs' && R.t > R.samples.length * 1.4) { const mp = new Map(); _batchCands(R).forEach(o => mp.set(o, _sig(o))); R.samples.push(mp); if (R.samples.length >= 4) { if (R.night) { const was = nightOn; [true, false].forEach(nv => { setNight(nv); const m2 = new Map(); _batchCands(R).forEach(o => m2.set(o, _sig(o))); R.samples.push(m2); }); setNight(was); } _build(R); R.samples = []; R.st = 'on'; R.t = 0; } }
    if (R.st === 'on' && R.t > 1) { R.t = 0; _check(R); } }
}

batchRoot(plazaGroup, () => zone === 'plaza' || zone === 'hroom'); BATCH.roots[0].night = true;
batchRoot(() => AIR.g, () => zone === 'air'); batchRoot(() => BEACH.g, () => zone === 'beach'); batchRoot(() => AQUA.g, () => zone === 'aqua'); batchRoot(() => HT.g, () => zone === 'hotel');
/* ---------- 시작 ---------- */
(async () => {
  resize(); lightPoolInit(); requestAnimationFrame(frame);
  if (!sb) { $('loading').innerHTML = '<p>연결하지 못했어요. 새로고침해 주세요.</p>'; return; }
  try { await loadMine(); } catch {}
  if (mainHouse) { const { data } = await sb.from('bv_houses').select('village').eq('id', mainHouse).maybeSingle(); if (data) village = data.village; }
  const m = location.hash.match(/^#i-([a-z0-9]{8,40})$/);
  if (m && await showInvite(m[1])) return;
  if (mainHouse) await enterWorld(mainHouse); else { showScreen('intro'); kakaoReady().then(ok => { $('kakaoLogin').hidden = !ok || !AUTH.anon; }); }
  kakaoReturn().catch(() => { }); loadAdmins();
})();
$('kakaoLogin').onclick = () => kakaoConnect('hi', true);
addEventListener('hashchange', () => { const m = location.hash.match(/^#i-([a-z0-9]{8,40})$/); if (m) showInvite(m[1]); });
