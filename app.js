'use strict';
/* 아기별 마을
   - 예정일의 해 = 마을, 예정일의 달 = 골목. 같은 달 아기들 집이 옆집으로 붙어요.
   - 엄마가 집을 짓고 초대 링크를 보내면, 가족은 이름만 적고 들어와 선물·편지를 남겨요.
   - 지금 마을에 있는 사람들은 실시간으로 같이 걸어요(저장 안 함). 선물·편지는 저장돼요. */
if (!window.THREE) { document.getElementById('err').hidden = false; throw new Error('three'); }
const $ = id => document.getElementById(id);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
let toastT = 0;
function toast(t, ms = 2600) { const el = $('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), ms); }
const BAD = ['씨발', '시발', '씨팔', '시팔', 'ㅅㅂ', 'ㅆㅂ', '병신', 'ㅂㅅ', '븅신', '개새끼', '개새', '좆', '존나', '졸라', 'ㅈㄴ', '지랄', 'ㅈㄹ', '닥쳐', '엿먹', '느금', '니애미', '니엄마', '창녀', '죽어라', '미친놈', '미친년', 'fuck', 'shit', 'bitch'];
const BAD_RE = new RegExp(BAD.map(w => [...w].map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('[\\s\\d_.~!*-]{0,2}')).join('|'), 'gi');
const clean = t => String(t || '').replace(BAD_RE, m => '♡'.repeat(Math.min(3, [...m.replace(/[\s\d_.~!*-]/g, '')].length)));
const errText = (e, d) => (e && /[가-힣]/.test(e.message || '') ? e.message.replace(/^.*?:\s*/, '') : d);

/* ---------- Supabase ---------- */
const SB_URL = 'https://wagwdnoqcvrumpjxypov.supabase.co';
const SB_KEY = 'sb_publishable_6C1i4Rkzzqlyps9bmlrhWQ_nyXk-atm';   // 공개용 키. 실제 권한은 DB의 RLS가 정해요
const sb = window.supabase ? window.supabase.createClient(SB_URL, SB_KEY) : null;
let myUid = null;
async function ensureAuth() {
  if (myUid) return myUid;
  const { data: s } = await sb.auth.getSession();
  if (s && s.session) { myUid = s.session.user.id; return myUid; }
  const { data, error } = await sb.auth.signInAnonymously();
  if (error) throw error; myUid = data.user.id; return myUid;
}

/* ---------- 주수 ---------- */
const DAY = 86400000;
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const parseDue = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
function weekInfo(due) {
  const left = Math.round((parseDue(due) - today0()) / DAY);
  const gone = 280 - left; const w = Math.max(0, Math.floor(gone / 7)), d = Math.max(0, gone % 7);
  return { left, w, d };
}
const SIZES = { 7: '블루베리', 8: '라즈베리', 9: '체리', 10: '딸기', 11: '무화과', 12: '라임', 13: '레몬', 14: '복숭아', 15: '사과', 16: '아보카도', 17: '배', 18: '파프리카', 19: '망고', 20: '바나나', 21: '당근', 22: '파파야', 23: '자몽', 24: '옥수수', 25: '콜리플라워', 26: '양상추', 27: '브로콜리', 28: '가지', 29: '단호박', 30: '양배추', 31: '코코넛', 32: '배추', 33: '파인애플', 34: '멜론', 35: '허니듀 멜론', 36: '로메인 상추', 37: '근대', 38: '호박', 39: '수박' };
const sizeOf = w => SIZES[Math.min(39, Math.max(7, w))];
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) ? a : b; };
const ddayText = due => { const { left } = weekInfo(due); return left > 0 ? 'D-' + left : left === 0 ? 'D-day' : '곧 만나요'; };

/* ---------- 3D 무대 ---------- */
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(); scene.background = new THREE.Color('#bfe3f2'); scene.fog = new THREE.Fog('#bfe3f2', 45, 110);
const camera = new THREE.PerspectiveCamera(48, 1, .1, 400);
const hemi = new THREE.HemisphereLight('#fff6e8', '#7fae6a', .85); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff1d6', .95); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 }); scene.add(sun, sun.target);
const matCache = new Map();
const M = c => { const k = 'f' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: .85, flatShading: true })); return matCache.get(k); };
const S = (c, o) => { if (o) return new THREE.MeshStandardMaterial({ color: c, roughness: .7, ...o }); const k = 's' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: .7 })); return matCache.get(k); };
const mesh = (g, m, x = 0, y = 0, z = 0, parent) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); if (parent) parent.add(o); return o; };
function shadows(g, cast = true) { g.traverse(o => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = true; } }); return g; }
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w < h ? 56 : 46; camera.updateProjectionMatrix(); document.documentElement.style.setProperty('--hudH', (($('hud') && $('hud').offsetHeight) || 82) + 14 + 'px'); }
addEventListener('resize', resize);
function textTex(lines, w, h, bg, fg, size) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  g.fillStyle = bg; g.beginPath(); if (g.roundRect) g.roundRect(0, 0, w, h, 24); else g.rect(0, 0, w, h); g.fill();
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.font = '400 ' + (i === 0 ? size : Math.round(size * .62)) + 'px "Jua", sans-serif'; g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.05); });
  return new THREE.CanvasTexture(c);
}

/* ---------- 마을 배치: 1~6월 골목은 왼쪽, 7~12월은 오른쪽. 북쪽으로 갈수록 뒷 달 ---------- */
const ROW_GAP = 26, ROW0 = -26, LOT = 14, LOT0 = 17;
const rowZ = lane => ROW0 - ((lane - 1) % 6) * ROW_GAP;          // 집의 z
const side = lane => (lane <= 6 ? -1 : 1);
const housePos = h => ({ x: side(h.lane) * (LOT0 + h.slot * LOT), z: rowZ(h.lane) });
const streetZ = lane => rowZ(lane) + 12.2;
const WX = 150, WZ0 = ROW0 - 5 * ROW_GAP - 18, WZ1 = 40;
const POND = { x: 0, z: 22, r: 7 };
const solids = [];   // 부딪히는 것들

function buildGround() {
  const ground = mesh(new THREE.BoxGeometry(WX * 2, 2, WZ1 - WZ0), M('#8fc77a'), 0, -1, (WZ0 + WZ1) / 2); ground.receiveShadow = true; scene.add(ground);
  const road = M('#efe2cf');
  for (let l = 1; l <= 6; l++) { const z = streetZ(l); const r = mesh(new THREE.BoxGeometry(WX * 2 - 4, .06, 4.4), road, 0, .03, z); r.receiveShadow = true; scene.add(r); }
  const blvd = mesh(new THREE.BoxGeometry(6, .05, -WZ0 + 14), M('#e6d5bd'), 0, .025, (WZ0 + 14) / 2); blvd.receiveShadow = true; scene.add(blvd);
  // 공원과 연못 (마을 입구)
  scene.add(mesh(new THREE.CylinderGeometry(POND.r + 3.4, POND.r + 3.4, .04, 48), M('#eadbc4'), POND.x, .02, POND.z));
  scene.add(mesh(new THREE.CylinderGeometry(POND.r + 1.6, POND.r + 1.6, .05, 48), M('#8fc77a'), POND.x, .03, POND.z));
  scene.add(mesh(new THREE.CylinderGeometry(POND.r, POND.r, .1, 48), S('#7cc6e8', { roughness: .15, metalness: .1 }), POND.x, .06, POND.z));
  const rock = new THREE.DodecahedronGeometry(.4, 0);
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; scene.add(shadows(mesh(rock, M('#c9c3b8'), POND.x + Math.cos(a) * (POND.r + .2), .12, POND.z + Math.sin(a) * (POND.r + .2)))); }
  // 골목 표지판
  for (let l = 1; l <= 12; l++) {
    const x = side(l) * 5.2, z = streetZ(l) - 3;
    const g = new THREE.Group(); mesh(new THREE.BoxGeometry(.14, 1.6, .14), M('#7a5a46'), 0, .8, 0, g);
    const p = mesh(new THREE.PlaneGeometry(2.4, .9), new THREE.MeshBasicMaterial({ map: textTex([l + '월 골목'], 360, 130, '#fff8ee', '#5a3e4e', 64) }), side(l) * .2, 1.75, .02, g);
    g.position.set(x, 0, z); scene.add(shadows(g)); solids.push({ x, z, r: .5 });
  }
  // 벤치
  [[-6.8, 30.5], [6.8, 30.5], [-9.5, 17]].forEach(([x, z]) => {
    const g = new THREE.Group();
    mesh(new THREE.BoxGeometry(2, .12, .6), M('#c98e62'), 0, .55, 0, g); mesh(new THREE.BoxGeometry(2, .5, .1), M('#c98e62'), 0, .85, -.25, g);
    [-.8, .8].forEach(lx => mesh(new THREE.BoxGeometry(.1, .55, .5), M('#7a5a46'), lx, .27, 0, g));
    g.position.set(x, 0, z); scene.add(shadows(g));
  });
  // 나무: 집 뒤편과 마을 가장자리
  const trunk = new THREE.CylinderGeometry(.18, .26, 1.6, 6), leaf = [new THREE.IcosahedronGeometry(1.25, 0), new THREE.IcosahedronGeometry(.85, 0), new THREE.IcosahedronGeometry(.9, 0)];
  const tree = (x, z, k, c) => { const g = new THREE.Group(); mesh(trunk, M('#9a6c48'), 0, .8, 0, g); [[0, 2.1, 0], [.6, 1.7, .2], [-.55, 1.8, -.1]].forEach(([a, b, d], i) => mesh(leaf[i], M(c), a, b, d, g)); g.scale.setScalar(k); g.position.set(x, 0, z); scene.add(shadows(g)); solids.push({ x, z, r: 1 * k }); };
  const tc = ['#6fb36a', '#8cc46e', '#f2a7b8', '#79b98a'];
  let i = 0;
  for (let l = 1; l <= 6; l++) for (let s = 0; s < 9; s++) for (const sd of [-1, 1]) { const x = sd * (LOT0 + s * LOT + 7), z = rowZ(l) - 5 + ((s + l) % 2) * 1.5; tree(x, z, .8 + (i % 3) * .15, tc[i++ % 4]); }
  for (let x = -WX + 6; x <= WX - 6; x += 11) { tree(x, WZ0 + 4, 1, tc[i++ % 4]); }
  [[-16, 20], [16, 20], [-18, 30], [18, 29], [-24, 12], [24, 12], [-30, 32], [30, 32]].forEach(([x, z]) => tree(x, z, 1, tc[i++ % 4]));
  // 꽃
  const n = 1400, fl = new THREE.InstancedMesh(new THREE.SphereGeometry(.12, 6, 4), new THREE.MeshStandardMaterial({ roughness: .8 }), n);
  const m4 = new THREE.Matrix4(), col = new THREE.Color(), pal = ['#ffb3c7', '#ffe08a', '#ffffff', '#c9b8f2', '#ffc49a'];
  for (let k = 0; k < n; k++) {
    let x, z, tries = 0;
    do { x = (Math.random() - .5) * (WX * 2 - 4); z = WZ0 + 2 + Math.random() * (WZ1 - WZ0 - 4); tries++; }
    while (tries < 20 && (Math.abs(x) < 4 || Math.hypot(x - POND.x, z - POND.z) < POND.r + 4 || [1, 2, 3, 4, 5, 6].some(l => Math.abs(z - streetZ(l)) < 3 || (z > rowZ(l) - 3 && z < rowZ(l) + 10 && Math.abs(x) > 9))));
    m4.makeTranslation(x, .14, z); fl.setMatrixAt(k, m4); fl.setColorAt(k, col.set(pal[k % 5]));
  }
  scene.add(fl);
}
buildGround();
const clouds = [];
for (let i = 0; i < 9; i++) { const g = new THREE.Group(); for (let j = 0; j < 4; j++) mesh(new THREE.SphereGeometry(1.4 + Math.random(), 10, 8), S('#ffffff'), j * 1.6 - 2.4, Math.random() * .6, Math.random() - .5, g); g.position.set(-90 + i * 22, 17 + Math.random() * 6, -40 - Math.random() * 120); scene.add(g); clouds.push(g); }
const ducks = [];
for (let i = 0; i < 3; i++) { const d = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.32, 10, 8), S('#fff6d6'), 0, 0, 0, d); b.scale.set(1, .8, 1.3); mesh(new THREE.SphereGeometry(.2, 10, 8), S('#fff6d6'), 0, .3, .32, d); const bk = mesh(new THREE.ConeGeometry(.07, .2, 6), S('#f4a64a'), 0, .28, .55, d); bk.rotation.x = Math.PI / 2; scene.add(d); ducks.push({ d, a: i * 2.1, r: 2.5 + i * 1.3 }); }
const butterflies = [];
for (let i = 0; i < 14; i++) { const g = new THREE.Group(); const c = ['#ffb3c7', '#ffe08a', '#c9b8f2', '#9fb4f2'][i % 4]; [-1, 1].forEach(s => { const w = mesh(new THREE.CircleGeometry(.14, 8), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }), .12 * s, 0, 0, g); w.userData.s = s; }); g.userData = { cx: (Math.random() - .5) * 120, cz: WZ0 + 20 + Math.random() * (WZ1 - WZ0 - 20), a: Math.random() * 6, r: 1.5 + Math.random() * 2 }; scene.add(g); butterflies.push(g); }

/* ---------- 집 ---------- */
const STYLES = { mushroom: { wall: '#fff0e2', roof: '#f08e75' }, cloud: { wall: '#eef0ff', roof: '#ffffff' }, star: { wall: '#fff4d6', roof: '#7a8ad8' }, forest: { wall: '#eaf6ec', roof: '#5f9a6a' } };
const houses = new Map();   // id -> { data, g, pos, sign, swing }
const D = 5, H = 3.2;
function makeHouseMesh(h) {
  const st = STYLES[h.style] || STYLES.mushroom, g = new THREE.Group(), W = 6;
  mesh(new THREE.BoxGeometry(W, H, D), M(st.wall), 0, H / 2, 0, g);
  if (h.style === 'mushroom') {
    const cap = mesh(new THREE.SphereGeometry(4.6, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), S(st.roof), 0, H, 0, g); cap.scale.set(1, .7, .95);
    [[1.6, 2.2, 1.8], [-1.8, 2.6, .6], [.2, 3.1, -.8], [-.6, 1.6, 3], [2.4, 1.2, -2.2], [-2.8, 1.4, -1.9]].forEach(([x, y, z]) => mesh(new THREE.SphereGeometry(.42, 10, 8), S('#fff8ee'), x, H + y * .72, z * .95, g));
  } else if (h.style === 'cloud') {
    [[0, .9, 0, 2.2], [-1.9, .5, .3, 1.6], [1.9, .5, .2, 1.7], [-.9, 1.6, -.3, 1.4], [1, 1.5, .2, 1.3]].forEach(([x, y, z, r]) => mesh(new THREE.SphereGeometry(r, 14, 10), S(st.roof), x, H + y, z, g));
  } else {
    const roof = mesh(new THREE.ConeGeometry(4.3, 2.4, 4), M(st.roof), 0, H + 1.2, 0, g); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, .8);
    if (h.style === 'star') {
      const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .45 : 1, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
      const s = mesh(new THREE.ExtrudeGeometry(sh, { depth: .25, bevelEnabled: false }), S('#ffd85a', { emissive: '#ffb020', emissiveIntensity: .4 }), 0, H + 3.2, 0, g); s.rotation.z = Math.PI; g.userData.star = s;
    } else mesh(new THREE.BoxGeometry(.6, 1.4, .6), M('#a77b5a'), 1.6, H + 1.8, -.8, g);
  }
  mesh(new THREE.BoxGeometry(1.2, 2, .12), M('#a7714e'), 0, 1, D / 2 + .04, g);
  mesh(new THREE.SphereGeometry(.07, 8, 6), S('#ffd85a'), .4, 1, D / 2 + .13, g);
  [-1.9, 1.9].forEach(x => { mesh(new THREE.PlaneGeometry(1, 1), S('#ffe6a8', { emissive: '#ffc870', emissiveIntensity: .5 }), x, 1.8, D / 2 + .01, g); mesh(new THREE.BoxGeometry(1.2, 1.2, .06), M('#ffffff'), x, 1.8, D / 2 - .02, g); });
  mesh(new THREE.BoxGeometry(1.8, .16, .8), M('#d9cbb6'), 0, .08, D / 2 + .4, g);
  // 마당 울타리
  const fence = M('#fffaf2'), post = new THREE.BoxGeometry(.14, .8, .1), postS = new THREE.BoxGeometry(.1, .8, .14);
  for (let x = -5.6; x <= 5.61; x += .7) { if (Math.abs(x) < 1.1) continue; mesh(post, fence, x, .4, D / 2 + 7, g); }
  [-5.7, 5.7].forEach(x => { for (let z = D / 2 + .6; z <= D / 2 + 7; z += .7) mesh(postS, fence, x, .4, z, g); });
  mesh(new THREE.BoxGeometry(11.4, .08, .08), fence, 0, .62, D / 2 + 7, g);
  [-5.7, 5.7].forEach(x => mesh(new THREE.BoxGeometry(.08, .08, 6.4), fence, x, .62, D / 2 + 3.8, g));
  mesh(new THREE.BoxGeometry(1.6, .04, 6.6), M('#efe2cf'), 0, .03, D / 2 + 3.7, g);
  // 우편함
  const mb = new THREE.Group(); mesh(new THREE.BoxGeometry(.12, 1, .12), M('#7a5a46'), 0, .5, 0, mb); mesh(new THREE.BoxGeometry(.5, .4, .7), M(st.roof === '#ffffff' ? '#9fb4f2' : st.roof), 0, 1.15, 0, mb); mesh(new THREE.BoxGeometry(.04, .3, .14), M('#ffd85a'), .28, 1.3, .1, mb);
  mb.position.set(-1.6, 0, D / 2 + 7.4); g.add(mb);
  for (let i = 0; i < 9; i++) mesh(new THREE.SphereGeometry(.16, 6, 4), S(['#ffb3c7', '#ffe08a', '#c9b8f2'][i % 3]), -4.6 + (i % 3) * .6, .2, D / 2 + 1.2 + Math.floor(i / 3) * .6, g);
  // 팻말
  mesh(new THREE.BoxGeometry(.12, 1.3, .12), M('#7a5a46'), 2.6, .65, D / 2 + 6.6, g);
  const sign = mesh(new THREE.PlaneGeometry(2.6, 1.1), new THREE.MeshBasicMaterial({ color: '#ffffff' }), 2.6, 1.6, D / 2 + 6.68, g);
  // 그네 나무
  const tg = new THREE.Group(); mesh(new THREE.CylinderGeometry(.22, .3, 2.6, 6), M('#9a6c48'), 0, 1.3, 0, tg); mesh(new THREE.BoxGeometry(1.8, .16, .16), M('#9a6c48'), -.8, 2.5, 0, tg);
  [[0, 3.2, 0, 1.3], [-.9, 3, .3, 1], [.7, 3.4, -.2, .9]].forEach(([a, b, c, r]) => mesh(new THREE.IcosahedronGeometry(r, 0), M('#7cc07a'), a, b, c, tg));
  const swing = new THREE.Group(); swing.position.set(-1.2, 2.45, 0);
  [-.32, .32].forEach(x => mesh(new THREE.CylinderGeometry(.02, .02, 1.6, 4), M('#efe2cf'), x, -.8, 0, swing));
  mesh(new THREE.BoxGeometry(.8, .08, .36), M('#f08e75'), 0, -1.6, 0, swing); tg.add(swing);
  tg.position.set(4.3, 0, D / 2 + 3.6); g.add(tg);
  return { g: shadows(g), sign, swing };
}
function signFor(h) {
  const wi = weekInfo(h.due), fam = myHouses.has(h.id);
  const sub = h.is_demo ? `예시 · ${wi.w}주` : fam ? ddayText(h.due) : wi.left < 0 ? '곧 만나요' : `${wi.w}주`;
  return textTex([h.nick + '네', sub], 520, 220, fam ? '#fff1c9' : '#fff8ee', '#5a3e4e', 64);
}
function addHouse(h) {
  if (houses.has(h.id)) return houses.get(h.id);
  const m = makeHouseMesh(h), pos = housePos(h);
  m.g.position.set(pos.x, 0, pos.z); scene.add(m.g);
  m.sign.material.map = signFor(h); m.sign.material.needsUpdate = true;
  const rec = { data: h, ...m, pos, gifts: [] };
  houses.set(h.id, rec);
  return rec;
}
function removeHouse(id) { const r = houses.get(id); if (!r) return; scene.remove(r.g); r.gifts.forEach(dropGiftObj); houses.delete(id); }
// 집 기준 좌표
const local = (rec, p) => ({ x: p.x - rec.pos.x, z: p.z - rec.pos.z });
const inYard = (rec, p) => { const l = local(rec, p); return Math.abs(l.x) < 5.5 && l.z > D / 2 + .3 && l.z < D / 2 + 6.9; };
function houseAt(p, r = 0) { for (const rec of houses.values()) { const l = local(rec, p); if (Math.abs(l.x) < 6 + r && l.z > -D / 2 - r && l.z < D / 2 + 8.5 + r) return rec; } return null; }

/* ---------- 아기 방 (멀리 따로 만들어 두고 현관으로 오가요) ---------- */
const ROOM = { x: 600, z: 0 };
const room = new THREE.Group(); room.position.set(ROOM.x, 0, ROOM.z); scene.add(room);
const RU = {};
{
  mesh(new THREE.BoxGeometry(11, .3, 9), M('#e8c9a6'), 0, -.15, 0, room);
  mesh(new THREE.BoxGeometry(11, 4.4, .2), M('#fdeee6'), 0, 2.2, -4.5, room);
  mesh(new THREE.BoxGeometry(.2, 4.4, 9), M('#f8e3da'), -5.5, 2.2, 0, room);
  mesh(new THREE.CylinderGeometry(2.4, 2.4, .03, 40), M('#cfe9df'), .6, .02, .6, room);
  RU.winC = document.createElement('canvas'); RU.winC.width = 128; RU.winC.height = 160; RU.winT = new THREE.CanvasTexture(RU.winC);
  mesh(new THREE.PlaneGeometry(2.2, 2.6), new THREE.MeshBasicMaterial({ map: RU.winT }), 2.8, 2.4, -4.37, room);
  mesh(new THREE.BoxGeometry(2.5, 2.9, .1), M('#ffffff'), 2.8, 2.4, -4.42, room);
  mesh(new THREE.BoxGeometry(1.3, 1.5, .08), M('#c9a58a'), -2.4, 2.5, -4.36, room);
  const usC = document.createElement('canvas'); usC.width = 110; usC.height = 130; { const g = usC.getContext('2d'); g.fillStyle = '#1a1a22'; g.fillRect(0, 0, 110, 130); const r = g.createRadialGradient(55, 70, 4, 55, 70, 50); r.addColorStop(0, 'rgba(220,220,230,.9)'); r.addColorStop(1, 'rgba(40,40,50,0)'); g.fillStyle = r; g.beginPath(); g.ellipse(55, 70, 42, 34, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(30,30,40,.9)'; g.beginPath(); g.ellipse(58, 72, 18, 13, .4, 0, 7); g.fill(); }
  mesh(new THREE.PlaneGeometry(1.1, 1.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(usC) }), -2.4, 2.5, -4.31, room);
  RU.banner = mesh(new THREE.PlaneGeometry(3.2, .7), new THREE.MeshBasicMaterial({ color: '#ffffff' }), -.2, 3.9, -4.36, room);
  const crib = new THREE.Group();
  mesh(new THREE.BoxGeometry(2.4, .5, 1.3), M('#ffffff'), 0, .7, 0, crib); mesh(new THREE.BoxGeometry(2.2, .14, 1.1), M('#cfe9df'), 0, 1, 0, crib);
  for (let x = -1.15; x <= 1.16; x += .23) [-.6, .6].forEach(z => mesh(new THREE.BoxGeometry(.06, .7, .06), M('#ffffff'), x, 1.3, z, crib));
  [-1.2, 1.2].forEach(x => mesh(new THREE.BoxGeometry(.1, 1.7, 1.3), M('#ffffff'), x, .85, 0, crib));
  mesh(new THREE.BoxGeometry(1, .1, .8), M('#ffc4b8'), .4, 1.1, 0, crib);
  crib.position.set(-3, 0, -2.6); room.add(crib); RU.crib = crib;
  const mobile = new THREE.Group(); mobile.position.set(-3, 3.6, -2.6); mesh(new THREE.CylinderGeometry(.02, .02, .6, 4), M('#c9a58a'), 0, .3, 0, mobile);
  const spin = new THREE.Group(); mobile.add(spin);
  ['#ffd85a', '#f4a99a', '#9ed9c3', '#c9b8f2', '#9fb4f2'].forEach((c, i) => { const a = i / 5 * Math.PI * 2; mesh(new THREE.CylinderGeometry(.005, .005, .6, 3), M('#c9a58a'), Math.cos(a) * .6, -.3, Math.sin(a) * .6, spin); mesh(i % 2 ? new THREE.SphereGeometry(.14, 8, 6) : new THREE.OctahedronGeometry(.16, 0), S(c), Math.cos(a) * .6, -.66, Math.sin(a) * .6, spin); });
  room.add(mobile); RU.mobile = mobile; RU.spin = spin;
  const bag = new THREE.Group(); mesh(new THREE.BoxGeometry(1, .7, .5), M('#f4a99a'), 0, .35, 0, bag); mesh(new THREE.TorusGeometry(.25, .04, 6, 12, Math.PI), M('#c9715a'), 0, .7, 0, bag);
  bag.position.set(4, 0, 2.6); room.add(bag); RU.bag = bag;
  mesh(new THREE.BoxGeometry(1.6, .03, .9), M('#c9b8f2'), 4, .02, 3.6, room);
  const lamp = new THREE.PointLight('#ffd9a8', .8, 14, 2); lamp.position.set(0, 3.6, 0); room.add(lamp);
  shadows(room);
}
const ROOM_DOOR = { x: ROOM.x + 4, z: ROOM.z + 3.6 };
let inRoom = null;   // 들어가 있는 집 기록
function dressRoom(rec) {
  const { w } = weekInfo(rec.data.due);
  RU.banner.material.map = textTex([rec.data.nick + ' 방'], 480, 100, '#ffffff', '#c9614a', 60); RU.banner.material.needsUpdate = true;
  RU.crib.visible = w >= 20; RU.mobile.visible = w >= 30; RU.bag.visible = w >= 37;
  const g = RU.winC.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 160), p = Math.min(1, Math.max(0, (w - 12) / 28));
  gr.addColorStop(0, `hsl(${230 - p * 30},${40 + p * 20}%,${28 + p * 45}%)`); gr.addColorStop(1, `hsl(${20 + p * 15},85%,${60 + p * 18}%)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 160); g.fillStyle = '#ffd36b'; g.beginPath(); g.arc(70, 150 - p * 110, 18, 0, 7); g.fill(); RU.winT.needsUpdate = true;
}

/* ---------- 사람 ---------- */
const LOOKS = { peach: ['#f4a99a', '#fff8ee', '#5a3e4e'], mint: ['#9ed9c3', '#4a5a7a', '#3a2f45'], lilac: ['#c9b8f2', '#8a7a9a', '#d0ccd8'], butter: ['#ffd85a', '#5a6a8a', '#2b2a3a'], sky: ['#9fb4f2', '#fff8ee', '#7a5a46'], rose: ['#ffb3c7', '#6e6a8a', '#3a2f45'] };
const STYLE_HAIR = ['long', 'bun', 'short', 'hat'];
function makePerson(o) {
  const [top, bottom, hair] = LOOKS[o.look] || LOOKS.mint;
  const g = new THREE.Group(), skin = S('#fbe0d2'), tm = S(top), bm = S(bottom), hm = S(hair);
  const legs = [-.13, .13].map(x => { const p = new THREE.Group(); p.position.set(x, .62, 0); mesh(new THREE.CylinderGeometry(.09, .08, .6, 8), bm, 0, -.3, 0, p); const f = mesh(new THREE.SphereGeometry(.11, 8, 6), S('#4a3f55'), 0, -.6, .04, p); f.scale.set(1, .6, 1.4); g.add(p); return p; });
  mesh(new THREE.CylinderGeometry(.26, .34, .7, 12), tm, 0, .98, 0, g);
  if (o.belly) mesh(new THREE.SphereGeometry(.24, 12, 10), tm, 0, .9, .2, g);
  const arms = [-1, 1].map(s => { const p = new THREE.Group(); p.position.set(.33 * s, 1.26, 0); mesh(new THREE.CylinderGeometry(.07, .06, .55, 8), tm, 0, -.27, 0, p); mesh(new THREE.SphereGeometry(.08, 8, 6), skin, 0, -.56, 0, p); p.rotation.z = .12 * s; g.add(p); return p; });
  const head = new THREE.Group(); head.position.y = 1.62; g.add(head);
  mesh(new THREE.SphereGeometry(.36, 16, 12), skin, 0, 0, 0, head);
  const cap = mesh(new THREE.SphereGeometry(.39, 16, 12, 0, Math.PI * 2, 0, Math.PI * .55), hm, 0, .03, 0, head); cap.rotation.x = -.25;
  const style = o.style || STYLE_HAIR[(o.seed || 0) % 4];
  if (style === 'bun') mesh(new THREE.SphereGeometry(.16, 10, 8), hm, 0, .36, -.12, head);
  if (style === 'long') mesh(new THREE.CylinderGeometry(.34, .3, .6, 12, 1, true, Math.PI * .65, Math.PI * 1.7), hm, 0, -.18, -.02, head);
  if (style === 'hat') { mesh(new THREE.CylinderGeometry(.44, .44, .05, 16), S(top), 0, .22, 0, head); mesh(new THREE.CylinderGeometry(.3, .33, .26, 16), S(top), 0, .36, 0, head); }
  [-1, 1].forEach(s => { mesh(new THREE.SphereGeometry(.04, 8, 6), S('#2b2a3a'), .13 * s, .02, .33, head); const c = mesh(new THREE.CircleGeometry(.06, 10), new THREE.MeshBasicMaterial({ color: '#ffb3b3', transparent: true, opacity: .7 }), .21 * s, -.08, .31, head); c.rotation.y = .5 * s; });
  const mouth = mesh(new THREE.TorusGeometry(.05, .012, 6, 10, Math.PI), S('#c9614a'), 0, -.1, .34, head); mouth.rotation.z = Math.PI;
  g.traverse(m => { if (m.isMesh) m.castShadow = true; });
  scene.add(g);
  const el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<u></u><i></i>';
  const tag = el.querySelector('i'); tag.textContent = clean(o.name); if (o.cls) tag.className = o.cls;
  $('labels').appendChild(el);
  return { g, legs, arms, el, walk: 0, emote: null, emoteT: 0, bubbleT: 0, sit: false };
}
function dropPerson(p) { scene.remove(p.g); p.el.remove(); }
function say(p, text, ms = 4500) { const u = p.el.querySelector('u'); u.textContent = clean(text); clearTimeout(p.bubbleT); p.bubbleT = setTimeout(() => { u.textContent = ''; }, ms); }
function animPerson(p, dt, moving) {
  p.walk += dt * (moving ? 9 : 0); const sw = moving ? Math.sin(p.walk) * .7 : 0;
  p.legs[0].rotation.x = sw; p.legs[1].rotation.x = -sw;
  if (!p.emote) { p.arms[0].rotation.x = -sw * .8; p.arms[1].rotation.x = sw * .8; p.arms[0].rotation.z = .12; p.arms[1].rotation.z = -.12; }
  let y = moving ? Math.abs(Math.sin(p.walk)) * .06 : 0;
  if (p.emote) {
    p.emoteT += dt; const t = p.emoteT;
    if (p.emote === 'wave') { p.arms[1].rotation.z = -2.5 + Math.sin(t * 14) * .4; p.arms[1].rotation.x = 0; }
    if (p.emote === 'jump') y += Math.max(0, Math.sin(t * Math.PI / .55)) * 1.1;
    if (p.emote === 'dance') { p.g.rotation.y += dt * 6; p.arms[0].rotation.z = 2.4 + Math.sin(t * 10) * .5; p.arms[1].rotation.z = -2.4 - Math.sin(t * 10) * .5; y += Math.abs(Math.sin(t * 8)) * .25; }
    if (p.emote === 'heart') { p.arms[0].rotation.z = 2.6; p.arms[1].rotation.z = -2.6; }
    if (t > (p.emote === 'dance' ? 2.4 : p.emote === 'jump' ? 1.1 : 1.6)) { p.emote = null; p.emoteT = 0; }
  }
  p.g.position.y = (p.sit ? .1 : 0) + y;
}
function doEmote(p, e) { p.emote = e; p.emoteT = 0; if (e === 'heart') hearts(p.g.position, 8); }
const heartTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#ff7f9f'; g.font = '56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥', 32, 36); return new THREE.CanvasTexture(c); })();
const floaters = [];
function hearts(pos, n) { for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false })); s.scale.set(.5, .5, 1); s.position.set(pos.x + (Math.random() - .5), 1.8, pos.z + (Math.random() - .5)); s.userData = { t: -i * .08, vx: (Math.random() - .5) * .6 }; scene.add(s); floaters.push(s); } }

/* ---------- 선물 ---------- */
const GIFTS = [
  { key: 'shoe', name: '아기 신발', c: '#f4a99a' }, { key: 'bear', name: '곰인형', c: '#d9a57a' }, { key: 'rattle', name: '딸랑이', c: '#9ed9c3' },
  { key: 'balloon', name: '풍선', c: '#ffb3c7' }, { key: 'flower', name: '꽃다발', c: '#ffe08a' }, { key: 'star', name: '별 쿠션', c: '#ffd85a' }
];
function giftMesh(key) {
  const g = new THREE.Group();
  if (key === 'shoe') [-.16, .16].forEach(x => { const s = mesh(new THREE.SphereGeometry(.16, 10, 8), S('#f4a99a'), x, .1, 0, g); s.scale.set(.8, .6, 1.4); mesh(new THREE.CylinderGeometry(.1, .11, .12, 10), S('#ffffff'), x, .2, -.08, g); });
  if (key === 'bear') { [[0, .3, 0, .26], [0, .7, 0, .2], [-.14, .86, 0, .08], [.14, .86, 0, .08], [-.2, .3, .12, .09], [.2, .3, .12, .09]].forEach(([x, y, z, r]) => mesh(new THREE.SphereGeometry(r, 10, 8), S('#d9a57a'), x, y, z, g)); mesh(new THREE.SphereGeometry(.07, 8, 6), S('#f2d3b8'), 0, .66, .18, g); }
  if (key === 'rattle') { mesh(new THREE.SphereGeometry(.2, 12, 10), S('#9ed9c3'), 0, .55, 0, g); mesh(new THREE.CylinderGeometry(.05, .05, .4, 8), S('#f4a99a'), 0, .25, 0, g); }
  if (key === 'balloon') { [['#ffb3c7', -.25], ['#9fb4f2', .05], ['#ffe08a', .3]].forEach(([c, x], i) => { const b = mesh(new THREE.SphereGeometry(.26, 12, 10), S(c), x, 1.6 + i * .2, 0, g); b.scale.set(1, 1.2, 1); const st = mesh(new THREE.CylinderGeometry(.008, .008, 1.5 + i * .2, 3), S('#ffffff'), x / 2, .75 + i * .1, 0, g); st.rotation.z = -x * .3; }); mesh(new THREE.BoxGeometry(.18, .12, .18), S('#c9a58a'), 0, .06, 0, g); }
  if (key === 'flower') { [['#ffb3c7', -.1, 0], ['#ffe08a', .1, 0], ['#c9b8f2', 0, -.05]].forEach(([c, x, z], i) => mesh(new THREE.SphereGeometry(.13, 8, 6), S(c), x, .55 + (i === 2 ? .1 : 0), z, g)); const w = mesh(new THREE.ConeGeometry(.2, .5, 8, 1, true), S('#fff8ee', { side: THREE.DoubleSide }), 0, .3, 0, g); w.rotation.x = Math.PI; }
  if (key === 'star') { const sh = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .18 : .38, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } const s = mesh(new THREE.ExtrudeGeometry(sh, { depth: .18, bevelEnabled: true, bevelSize: .05, bevelThickness: .05 }), S('#ffd85a'), 0, .42, 0, g); s.rotation.z = Math.PI; }
  g.traverse(m => { if (m.isMesh) m.castShadow = true; }); return g;
}
const giftObjs = [];   // 화면에 있는 선물 (마당 + 지금 들어간 방)
function addGiftObj(row, base) {
  const g = giftMesh(row.kind); const x = base.x + row.x, z = base.z + row.z;
  g.position.set(x, 0, z); g.rotation.y = ((row.id || 0) % 7 - 3) * .1; scene.add(g);
  const el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<i class="gift"></i>'; el.querySelector('i').textContent = clean(row.name); $('labels').appendChild(el);
  const o = { row, g, el, x, z }; giftObjs.push(o); return o;
}
function dropGiftObj(o) { scene.remove(o.g); o.el.remove(); const i = giftObjs.indexOf(o); if (i >= 0) giftObjs.splice(i, 1); }
async function loadYardGifts(ids) {
  if (!sb || !ids.length) return;
  const { data } = await sb.from('bv_gifts').select('id,house_id,kind,x,z,name,in_room').in('house_id', ids).eq('in_room', false).order('id').limit(2000);
  (data || []).forEach(r => { const rec = houses.get(r.house_id); if (!rec || rec.gifts.some(o => o.row.id === r.id)) return; rec.gifts.push(addGiftObj(r, rec.pos)); });
}
async function reloadHouseGifts(id) {
  const rec = houses.get(id); if (!rec) return;
  rec.gifts.forEach(dropGiftObj); rec.gifts = [];
  await loadYardGifts([id]);
  if (inRoom === rec) await loadRoomGifts(rec);
}
let roomGifts = [];
async function loadRoomGifts(rec) {
  roomGifts.forEach(dropGiftObj); roomGifts = [];
  if (!sb || !myUid) return;
  const { data } = await sb.from('bv_gifts').select('id,house_id,kind,x,z,name,in_room').eq('house_id', rec.data.id).eq('in_room', true).order('id').limit(300);
  if (inRoom !== rec) return;
  (data || []).forEach(r => roomGifts.push(addGiftObj(r, ROOM)));
}

/* ---------- 나 ---------- */
const myHouses = new Map();   // 내가 가족인 집: id -> { name, look, is_mom }
let village = 2027, me = null, myName = '방문자', myLook = 'mint', mainHouse = null;

/* ---------- 조작 ---------- */
const keys = {};
addEventListener('keydown', e => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; keys[e.key.toLowerCase()] = true; });
addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
const joy = $('joy'), knob = $('knob'); let jx = 0, jz = 0, jid = null;
joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); moveJoy(e); e.preventDefault(); });
joy.addEventListener('pointermove', e => { if (e.pointerId === jid) moveJoy(e); });
const endJoy = e => { if (e.pointerId !== jid) return; jid = null; jx = jz = 0; knob.style.transform = ''; };
joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
function moveJoy(e) { const r = joy.getBoundingClientRect(); let dx = e.clientX - r.left - r.width / 2, dz = e.clientY - r.top - r.height / 2; const d = Math.hypot(dx, dz), m = r.width / 2 - 14; if (d > m) { dx *= m / d; dz *= m / d; } knob.style.transform = `translate(${dx}px,${dz}px)`; jx = dx / m; jz = dz / m; walkTo = null; }
let walkTo = null; const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
const tps = new Map(); let pd0 = 0, z0 = 1, zoom = 1, downAt = null;
canvas.addEventListener('pointerdown', e => { tps.set(e.pointerId, [e.clientX, e.clientY]); downAt = tps.size === 1 ? [e.clientX, e.clientY] : null; if (tps.size === 2) { const [a, b] = [...tps.values()]; pd0 = Math.hypot(a[0] - b[0], a[1] - b[1]); z0 = zoom; } });
canvas.addEventListener('pointermove', e => { if (!tps.has(e.pointerId)) return; tps.set(e.pointerId, [e.clientX, e.clientY]); if (tps.size === 2 && pd0) { const [a, b] = [...tps.values()]; zoom = Math.max(.6, Math.min(2.2, z0 * pd0 / Math.max(1, Math.hypot(a[0] - b[0], a[1] - b[1])))); } });
['pointerup', 'pointercancel'].forEach(t => canvas.addEventListener(t, e => {
  const was = tps.size; tps.delete(e.pointerId); if (tps.size < 2) pd0 = 0;
  if (t === 'pointerup' && was === 1 && downAt && me && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < 10) {
    ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(groundPlane, hit)) { walkTo = hit.clone(); stopSwing(); }
  }
  downAt = null;
}));
canvas.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.max(.6, Math.min(2.2, zoom * Math.exp(e.deltaY * .001))); }, { passive: false });

/* ---------- 충돌 ---------- */
function blocked(x, z) {
  if (inRoom) return x < ROOM.x - 5 || x > ROOM.x + 5.2 || z < ROOM.z - 4 || z > ROOM.z + 4.2 || (RU.crib.visible && Math.abs(x - (ROOM.x - 3)) < 1.4 && Math.abs(z - (ROOM.z - 2.6)) < .9);
  if (Math.abs(x) > WX - 1 || z < WZ0 + 1 || z > WZ1 - 1) return true;
  if (Math.hypot(x - POND.x, z - POND.z) < POND.r + .3) return true;
  for (const s of solids) if (Math.abs(x - s.x) < s.r + 1 && Math.abs(z - s.z) < s.r + 1 && Math.hypot(x - s.x, z - s.z) < s.r) return true;
  const rec = houseAt({ x, z }, .5);
  if (rec) {
    const l = local(rec, { x, z });
    if (Math.abs(l.x) < 3.3 && Math.abs(l.z) < D / 2 + .3) return true;                                     // 집 벽
    if (Math.abs(l.z - (D / 2 + 7)) < .25 && Math.abs(l.x) < 5.75 && Math.abs(l.x) > 1.1) return true;       // 앞 울타리 (대문은 열려 있어요)
    if (Math.abs(Math.abs(l.x) - 5.7) < .25 && l.z > D / 2 && l.z < D / 2 + 7.1) return true;                // 옆 울타리
    if (Math.hypot(l.x - 4.3, l.z - (D / 2 + 3.6)) < .45) return true;                                       // 그네 나무
  }
  return false;
}
function stepMove(p, dx, dz, sp, dt) {
  const len = Math.hypot(dx, dz); if (len < .01) return false;
  dx /= len; dz /= len; const nx = p.g.position.x + dx * sp * dt, nz = p.g.position.z + dz * sp * dt;
  if (!blocked(nx, nz)) { p.g.position.x = nx; p.g.position.z = nz; } else if (!blocked(nx, p.g.position.z)) p.g.position.x = nx; else if (!blocked(p.g.position.x, nz)) p.g.position.z = nz; else return false;
  const ry = Math.atan2(dx, dz); let d = ry - p.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); p.g.rotation.y += d * Math.min(1, dt * 12);
  return true;
}

/* ---------- 근처에서 할 수 있는 것 ---------- */
let target = null, swinging = null, swingT = 0;
function stopSwing() { if (swinging) { swinging.swing.rotation.x = 0; swinging = null; me.sit = false; } }
const actBtn = $('act');
function nearTarget() {
  const p = me.g.position;
  if (inRoom) return Math.hypot(p.x - ROOM_DOOR.x, p.z - ROOM_DOOR.z) < 1.8 ? { k: 'out', label: '마당으로 나가기' } : null;
  const rec = houseAt(p, 1.5); if (!rec) {
    const b = [[-6.8, 30.5], [6.8, 30.5], [-9.5, 17]].find(([x, z]) => Math.hypot(p.x - x, p.z - z) < 1.6);
    return b ? { k: 'bench', b, label: '벤치에 앉기' } : null;
  }
  const l = local(rec, p), fam = myHouses.has(rec.data.id), nick = rec.data.nick;
  if (Math.hypot(l.x, l.z - (D / 2 + 1.2)) < 1.7) return fam || rec.data.is_demo ? { k: 'in', rec, label: `${nick} 방 들어가기` } : { k: 'knock', rec, label: '똑똑 두드리기' };
  if (Math.hypot(l.x + 1.6, l.z - (D / 2 + 8.1)) < 1.5) return fam ? { k: 'mail', rec, label: '우편함 열기' } : null;
  if (Math.hypot(l.x - 3.1, l.z - (D / 2 + 3.6)) < 1.6) return { k: 'swing', rec, label: swinging ? '그네에서 내리기' : '그네 타기' };
  return null;
}
actBtn.onclick = () => {
  const t = target; if (!t) return;
  if (t.k === 'in') goRoom(t.rec); else if (t.k === 'out') goRoom(null);
  else if (t.k === 'mail') openMail(t.rec);
  else if (t.k === 'knock') { say(me, '똑똑!', 1800); toast(`${t.rec.data.nick} 방은 가족만 들어갈 수 있어요`); }
  else if (t.k === 'swing') { if (swinging) stopSwing(); else { swinging = t.rec; me.sit = true; swingT = 0; say(me, '야호~', 2000); } }
  else if (t.k === 'bench') { me.g.position.set(t.b[0], 0, t.b[1] + .1); me.g.rotation.y = 0; me.sit = true; say(me, '잠깐 쉬어 갈까', 2500); }
};
function goRoom(rec) {
  const f = $('fade'); f.classList.add('on');
  setTimeout(async () => {
    const from = inRoom; inRoom = rec; stopSwing(); me.sit = false; walkTo = null;
    if (rec) { dressRoom(rec); me.g.position.set(ROOM_DOOR.x - .5, 0, ROOM_DOOR.z - 1.2); me.g.rotation.y = Math.PI; loadRoomGifts(rec); }
    else { roomGifts.forEach(dropGiftObj); roomGifts = []; const r = from || mainRec(); if (r) { me.g.position.set(r.pos.x, 0, r.pos.z + D / 2 + 1.6); me.g.rotation.y = 0; } }
    camSnap = true; refreshCard(); f.classList.remove('on'); pushMe(true);
  }, 300);
}
function mainRec() { return mainHouse ? houses.get(mainHouse) : null; }
function goHouse(rec, msg) {
  if (inRoom) { inRoom = null; roomGifts.forEach(dropGiftObj); roomGifts = []; }
  stopSwing(); me.sit = false; walkTo = null;
  me.g.position.set(rec.pos.x + .8, 0, rec.pos.z + D / 2 + 8.6); me.g.rotation.y = Math.PI; camSnap = true; refreshCard(); pushMe(true);
  if (msg) toast(msg);
}

/* ---------- 시트 ---------- */
function openSheet(id) { closeSheets(); $(id).hidden = false; $('emo').hidden = true; }
function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.hidden = true); }
const sheetsClosed = () => [...document.querySelectorAll('.sheet')].every(s => s.hidden);
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheets);
$('giftList').innerHTML = GIFTS.map(q => `<button type="button" data-g="${q.key}"><i style="background:${q.c}"></i>${q.name}</button>`).join('');

// 선물은 가족인 집의 마당이나 방 안에서만
function giftSpot() {
  if (inRoom) return myHouses.has(inRoom.data.id) ? { rec: inRoom, room: true } : null;
  const rec = houseAt(me.g.position); return rec && myHouses.has(rec.data.id) && inYard(rec, me.g.position) ? { rec, room: false } : null;
}
$('bGift').onclick = () => {
  if (!myHouses.size) { toast('가족으로 초대받거나 집을 지으면 선물을 놓을 수 있어요'); return; }
  const spot = giftSpot();
  if (!spot) { const r = mainRec(); toast(r ? `${r.data.nick}네 마당이나 방 안에서 놓을 수 있어요` : '가족 집 마당에서 놓을 수 있어요'); if (r && !inRoom) goHouse(r); return; }
  $('giftTitle').textContent = `${spot.rec.data.nick}에게 선물 놓기`;
  $('giftSub').textContent = spot.room ? '방 안 선물은 가족만 볼 수 있어요.' : '마당 선물은 지나가는 이웃도 볼 수 있어요.';
  openSheet('sheetGift');
};
$('giftList').onclick = async e => {
  const b = e.target.closest('button[data-g]'); if (!b) return;
  const spot = giftSpot(); if (!spot) { closeSheets(); return; }
  const fwd = { x: Math.sin(me.g.rotation.y), z: Math.cos(me.g.rotation.y) };
  let wx = me.g.position.x + fwd.x * 1.1, wz = me.g.position.z + fwd.z * 1.1;
  const base = spot.room ? ROOM : spot.rec.pos;
  let lx = wx - base.x, lz = wz - base.z;
  if (spot.room) { lx = Math.max(-4.8, Math.min(5, lx)); lz = Math.max(-3.8, Math.min(4, lz)); }
  else { lx = Math.max(-5.2, Math.min(5.2, lx)); lz = Math.max(D / 2 + .6, Math.min(D / 2 + 6.6, lz)); }
  const name = myHouses.get(spot.rec.data.id).name || myName;
  closeSheets(); b.disabled = true;
  const row = { id: -Date.now(), kind: b.dataset.g, x: lx, z: lz, name, in_room: spot.room };
  const obj = addGiftObj(row, base); (spot.room ? roomGifts : spot.rec.gifts).push(obj); doEmote(me, 'heart');
  try {
    const { data, error } = await sb.from('bv_gifts').insert({ house_id: spot.rec.data.id, kind: row.kind, x: lx, z: lz, name, in_room: spot.room }).select('id').single();
    if (error) throw error; row.id = data.id;
    toast(`${GIFTS.find(q => q.key === row.kind).name}${josa(GIFTS.find(q => q.key === row.kind).name, '을', '를')} 놓았어요`);
    broadcast('gift', { h: spot.rec.data.id });
  } catch (err) { dropGiftObj(obj); const arr = spot.room ? roomGifts : spot.rec.gifts; const i = arr.indexOf(obj); if (i >= 0) arr.splice(i, 1); toast(errText(err, '선물을 놓지 못했어요. 다시 해 주세요')); }
  finally { b.disabled = false; }
};

// 편지
let mailRec = null;
$('bMail').onclick = () => { const r = inRoom && myHouses.has(inRoom.data.id) ? inRoom : (houseAt(me.g.position) && myHouses.has(houseAt(me.g.position).data.id) ? houseAt(me.g.position) : mainRec()); if (!r) { toast('가족으로 초대받으면 편지를 쓸 수 있어요'); return; } openMail(r); };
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
  if (!data.length) { box.innerHTML = `<p class="empty">아직 편지가 없어요. 첫 편지를 남겨 주세요.</p>`; return; }
  data.forEach(l => {
    const d = document.createElement('div'); d.className = 'letter';
    const b = document.createElement('b'); b.textContent = 'To. ' + rec.data.nick; if (l.mom_only) { const k = document.createElement('span'); k.className = 'lock'; k.textContent = '엄마만 보기'; b.appendChild(k); }
    const p = document.createElement('div'); p.textContent = clean(l.body);
    const meta = document.createElement('div'); meta.className = 'meta';
    const s = document.createElement('span'); s.textContent = `From. ${clean(l.name)}` + (l.week ? ` · ${l.week}주` : '');
    meta.appendChild(s);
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
$('bEmo').onclick = () => { $('emo').hidden = !$('emo').hidden; };
$('emo').onclick = e => { const b = e.target.closest('button[data-e]'); if (!b) return; $('emo').hidden = true; stopSwing(); me.sit = false; doEmote(me, b.dataset.e); emoteSeq++; myEmote = b.dataset.e; pushMe(true); };
let emoteSeq = 0, myEmote = '', saySeq = 0, mySay = '';
$('say').onsubmit = e => { e.preventDefault(); const t = $('sayIn').value.trim().slice(0, 40); if (!t) return; say(me, t); mySay = t; saySeq++; pushMe(true); $('sayIn').value = ''; $('sayIn').blur(); };

// 우리 집 / 집 짓기 버튼
$('bHome').onclick = () => {
  closeSheets();
  if (!myHouses.size) { showScreen('make'); return; }
  const r = mainRec(); if (!r) { toast('집을 찾지 못했어요'); return; }
  if (inRoom) { goRoom(null); return; }
  goHouse(r, `${r.data.nick}네 마당이에요`);
};

// 카드 누르면: 엄마는 초대하기, 가족은 우리 집으로
$('houseCard').onclick = () => {
  const r = mainRec(); if (!r) { $('bLanes').onclick(); return; }
  const info = myHouses.get(r.data.id);
  if (info && info.is_mom) openShare(r); else goHouse(r);
};
async function openShare(rec) {
  $('shareLink').textContent = '링크를 만드는 중…'; openSheet('sheetShare');
  $('closeHouse').textContent = rec.data.closed ? '집 다시 열기' : '집 잠시 닫기';
  const { data, error } = await sb.rpc('bv_invite', { h: rec.data.id });
  if (error || !data) { $('shareLink').textContent = '링크를 불러오지 못했어요'; return; }
  const url = location.origin + location.pathname + '#i-' + data;
  $('shareLink').textContent = url;
  $('copyLink').onclick = async () => { try { await navigator.clipboard.writeText(url); toast('링크를 복사했어요. 가족 단톡방에 붙여 넣어 주세요'); } catch { const r = document.createRange(); r.selectNodeContents($('shareLink')); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast('링크를 길게 눌러 복사해 주세요'); } };
  const ns = $('nativeShare'); ns.hidden = !navigator.share;
  ns.onclick = () => navigator.share({ title: `${rec.data.nick}네 집에 놀러 오세요`, text: `${rec.data.nick} 방에 선물 하나 놓아 주세요 · ${ddayText(rec.data.due)}`, url }).catch(() => {});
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

// 골목 지도
$('bLanes').onclick = () => {
  const counts = Array(13).fill(0); for (const r of houses.values()) counts[r.data.lane]++;
  const mine = new Set([...myHouses.keys()].map(id => houses.get(id)).filter(Boolean).map(r => r.data.lane));
  $('lanesTitle').textContent = `${village}년생 마을`;
  const box = $('laneList'); box.innerHTML = '';
  for (let l = 1; l <= 12; l++) {
    const b = document.createElement('button'); b.type = 'button'; if (mine.has(l)) b.className = 'mine';
    b.innerHTML = `${l}월 골목<span>${counts[l] ? '집 ' + counts[l] + '채' : '아직 빈 골목'}</span>`;
    b.onclick = () => { closeSheets(); if (inRoom) { inRoom = null; roomGifts.forEach(dropGiftObj); roomGifts = []; } me.g.position.set(side(l) * 9, 0, streetZ(l)); me.g.rotation.y = side(l) > 0 ? Math.PI / 2 : -Math.PI / 2; camSnap = true; refreshCard(); pushMe(true); toast(`${l}월 골목이에요`); };
    box.appendChild(b);
  }
  openSheet('sheetLanes');
};

/* ---------- 위 카드 ---------- */
function refreshCard() {
  const r = mainRec();
  if (!r) { $('cardTitle').textContent = `${village}년생 마을`; $('cardLine').textContent = `집 ${houses.size}채 · 같은 달 아기들은 한 골목에 살아요`; $('cardSize').hidden = true; $('bHomeT').textContent = '집 짓기'; return; }
  const h = r.data, wi = weekInfo(h.due), info = myHouses.get(h.id);
  $('bHomeT').textContent = inRoom ? '마당으로' : '우리 집';
  $('cardTitle').textContent = inRoom ? `${inRoom.data.nick} 방` : `${h.nick}네 ${({ mushroom: '버섯집', cloud: '구름집', star: '별집', forest: '숲속집' })[h.style] || '집'}`;
  $('cardLine').innerHTML = '';
  const line = wi.left >= 0 ? `${wi.w}주 ${wi.d}일 · 만나기까지 ` : '예정일이 지났어요 · ';
  $('cardLine').append(line); const b = document.createElement('b'); b.textContent = wi.left >= 0 ? ddayText(h.due) : '곧 만나요'; $('cardLine').append(b);
  if (info && info.is_mom) $('cardLine').append(h.closed ? ' · 닫힌 집' : ' · 눌러서 가족 초대');
  const sz = wi.left >= 0 && wi.w >= 7 ? sizeOf(wi.w) : null;
  $('cardSize').hidden = !sz; if (sz) $('cardSize').textContent = `이번 주 ${h.nick}${josa(h.nick, '는', '는')} ${sz}만큼 컸어요`;
  resize();
}

/* ---------- 실시간: 같은 마을에 지금 있는 사람들 ---------- */
let ch = null, chReady = false, lastPush = 0, lastSent = '';
const peers = new Map();   // key -> { p, tx, tz, tr, rm, es, ss, name }
const myKey = Math.random().toString(36).slice(2, 10);
function myState() {
  const p = me.g.position;
  return { n: myName.slice(0, 12), k: myLook, b: [...myHouses.values()].some(v => v.is_mom) ? 1 : 0, h: mainHouse || '', x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: +me.g.rotation.y.toFixed(2), rm: inRoom ? inRoom.data.id : '', e: myEmote, es: emoteSeq, s: mySay, ss: saySeq, sw: swinging ? swinging.data.id : '' };
}
function pushMe(force) {
  if (!ch || !chReady || !me) return;
  const now = performance.now(); if (!force && now - lastPush < 220) return;
  const st = myState(), s = JSON.stringify(st); if (s === lastSent) return;
  lastPush = now; lastSent = s; ch.track(st).catch(() => {});
}
function broadcast(event, payload) { if (ch && chReady) ch.send({ type: 'broadcast', event, payload }).catch(() => {}); }
function joinChannel() {
  if (!sb) return;
  if (ch) { sb.removeChannel(ch); peers.forEach(v => dropPerson(v.p)); peers.clear(); }
  ch = sb.channel('bv-' + village, { config: { presence: { key: myKey }, broadcast: { self: false } } });
  ch.on('presence', { event: 'sync' }, () => {
    const ps = ch.presenceState(), seen = new Set();
    for (const [k, arr] of Object.entries(ps)) {
      if (k === myKey || !arr || !arr.length) continue; const s = arr[arr.length - 1]; if (typeof s.x !== 'number') continue;
      seen.add(k); let v = peers.get(k);
      const fam = s.h && myHouses.has(s.h);
      if (!v || v.k !== s.k || v.name !== s.n) { if (v) dropPerson(v.p); const p = makePerson({ name: String(s.n || '이웃').slice(0, 12), look: s.k, belly: !!s.b, seed: k.charCodeAt(0), cls: fam ? 'fam' : '' }); p.g.position.set(s.x, 0, s.z); v = { p, k: s.k, name: s.n, es: s.es, ss: s.ss }; peers.set(k, v); }
      v.tx = s.x; v.tz = s.z; v.tr = s.r; v.rm = s.rm || ''; v.sw = s.sw || '';
      if (s.es !== v.es) { v.es = s.es; if (['wave', 'jump', 'heart', 'dance'].includes(s.e)) doEmote(v.p, s.e); }
      if (s.ss !== v.ss) { v.ss = s.ss; if (typeof s.s === 'string' && s.s) say(v.p, s.s.slice(0, 40)); }
    }
    for (const [k, v] of peers) if (!seen.has(k)) { dropPerson(v.p); peers.delete(k); }
  });
  ch.on('broadcast', { event: 'gift' }, ({ payload }) => { if (payload && houses.has(payload.h)) reloadHouseGifts(payload.h); });
  ch.on('broadcast', { event: 'mail' }, ({ payload }) => { if (payload && myHouses.has(payload.h)) { const r = houses.get(payload.h); if (r) toast(`${r.data.nick}네 우편함에 새 편지가 왔어요`); } });
  ch.on('broadcast', { event: 'house' }, () => loadVillage(true));
  ch.subscribe(s => { if (s === 'SUBSCRIBED') { chReady = true; lastSent = ''; pushMe(true); } });
}

/* ---------- 데이터 불러오기 ---------- */
async function loadMine() {
  myHouses.clear(); mainHouse = null;
  if (!sb) return;
  const { data: s } = await sb.auth.getSession(); if (!s || !s.session) return;
  myUid = s.session.user.id;
  const { data } = await sb.from('bv_members').select('house_id,name,look,is_mom,created_at').eq('uid', myUid).order('created_at');
  (data || []).forEach(m => myHouses.set(m.house_id, { name: m.name, look: m.look, is_mom: m.is_mom }));
  const pref = store.get('bvMain');
  mainHouse = pref && myHouses.has(pref) ? pref : (data && data.length ? (data.find(m => m.is_mom) || data[0]).house_id : null);
  if (mainHouse) { const m = myHouses.get(mainHouse); myName = m.name || myName; myLook = m.look || myLook; }
}
async function loadVillage(keep) {
  if (!sb) return;
  const { data, error } = await sb.from('bv_houses').select('id,nick,due,village,lane,slot,style,is_demo,closed').eq('village', village).order('lane').order('slot').limit(1000);
  if (error) { toast('마을을 불러오지 못했어요. 새로고침해 주세요'); return; }
  const ids = new Set(data.map(h => h.id));
  for (const id of [...houses.keys()]) if (!ids.has(id)) removeHouse(id);
  const added = [];
  data.forEach(h => { if (houses.has(h.id)) { houses.get(h.id).data = h; return; } addHouse(h); added.push(h.id); });
  await loadYardGifts(added);
}

/* ---------- 화면 전환 ---------- */
const SCREENS = ['intro', 'make', 'join', 'loading'];
function showScreen(id) { SCREENS.forEach(s => $(s).hidden = s !== id); const inWorld = !id; ['hud', 'say', 'joy', 'dock'].forEach(s => $(s).hidden = !inWorld); if (!inWorld) { actBtn.hidden = true; closeSheets(); } if (id === 'make') prepMake(); }
document.querySelectorAll('[data-back]').forEach(b => b.onclick = () => showScreen(me ? null : 'intro'));
$('goMake').onclick = () => showScreen('make');
$('goLook').onclick = () => enterWorld(null);

function prepMake() {
  const d = new Date(Date.now() + 150 * DAY), min = new Date(Date.now() - 14 * DAY), max = new Date(Date.now() + 300 * DAY);
  const f = x => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
  if (!$('mDue').value) $('mDue').value = f(d); $('mDue').min = f(min); $('mDue').max = f(max);
  laneHint();
}
function laneHint() { const v = $('mDue').value; if (!v) { $('makeLane').textContent = ''; return; } const [y, m] = v.split('-').map(Number); $('makeLane').textContent = `${y}년생 마을 ${m}월 골목에 집이 지어져요. 같은 달 아기들이 이웃이에요.`; }
$('mDue').addEventListener('input', laneHint);
$('mNick').addEventListener('input', () => { $('mName').placeholder = ($('mNick').value.trim() || '콩이') + ' 엄마'; });
$('mStyle').onclick = e => { const b = e.target.closest('button[data-v]'); if (!b) return; $('mStyle').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
$('makeForm').onsubmit = async e => {
  e.preventDefault(); const btn = $('makeBtn'); btn.disabled = true; btn.textContent = '집 짓는 중…';
  try {
    await ensureAuth();
    const nick = clean($('mNick').value.trim()).slice(0, 10), due = $('mDue').value, style = $('mStyle').querySelector('[aria-pressed=true]').dataset.v;
    const name = clean($('mName').value.trim() || nick + ' 엄마').slice(0, 12);
    const { data, error } = await sb.rpc('bv_create_house', { p_nick: nick, p_due: due, p_style: style, p_name: name });
    if (error) throw error;
    const row = Array.isArray(data) ? data[0] : data;
    store.set('bvMain', row.id);
    await loadMine(); village = Number(due.slice(0, 4));
    await enterWorld(row.id, true);
    broadcast('house', {});
    setTimeout(() => { const r = houses.get(row.id); if (r) openShare(r); }, 900);
  } catch (err) { toast(errText(err, '집을 짓지 못했어요. 잠시 후 다시 해 주세요')); }
  finally { btn.disabled = false; btn.textContent = '집 짓기'; }
};

// 초대 링크
let inviteCode = null, invitePeek = null, joinLook = 'lilac';
$('jLook').innerHTML = Object.entries(LOOKS).map(([k, v]) => `<button type="button" data-k="${k}" aria-label="${k}" aria-pressed="${k === joinLook}" style="background:${v[0]}"></button>`).join('');
$('jLook').onclick = e => { const b = e.target.closest('button[data-k]'); if (!b) return; joinLook = b.dataset.k; $('jLook').querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); };
async function showInvite(code) {
  inviteCode = code;
  const { data } = await sb.rpc('bv_peek', { p_invite: code });
  const h = Array.isArray(data) ? data[0] : data;
  if (!h) { history.replaceState(null, '', location.pathname); toast('초대 링크가 맞지 않거나 집이 닫혀 있어요'); return false; }
  invitePeek = h;
  if (myHouses.has(h.id)) { village = h.village; mainHouse = h.id; store.set('bvMain', h.id); history.replaceState(null, '', location.pathname); await enterWorld(h.id); return true; }
  const wi = weekInfo(h.due);
  $('jLane').textContent = `${h.village}년생 마을 · ${h.lane}월 골목`;
  $('jTitle').textContent = `${h.nick}네 가족으로 초대받았어요`;
  $('jLine').textContent = wi.left >= 0 ? `${h.nick}${josa(h.nick, '는', '는')} 지금 ${wi.w}주예요. 만나기까지 ${ddayText(h.due)}. 놀러 가서 선물 하나 놓아 주세요.` : `${h.nick}${josa(h.nick, '를', '를')} 곧 만나요. 놀러 가서 선물 하나 놓아 주세요.`;
  showScreen('join'); return true;
}
$('joinForm').onsubmit = async e => {
  e.preventDefault(); const btn = $('joinBtn'); btn.disabled = true; btn.textContent = '들어가는 중…';
  try {
    await ensureAuth();
    const name = clean($('jName').value.trim()).slice(0, 12);
    const { data, error } = await sb.rpc('bv_join', { p_invite: inviteCode, p_name: name, p_look: joinLook });
    if (error) throw error;
    store.set('bvMain', data); history.replaceState(null, '', location.pathname);
    await loadMine(); mainHouse = data; myName = name; myLook = joinLook; village = invitePeek.village;
    await enterWorld(data, true);
    setTimeout(() => { toast('마당에 선물 하나 놓아 줄래요?', 3200); $('bGift').onclick(); }, 1300);
  } catch (err) { toast(errText(err, '들어가지 못했어요. 링크를 다시 확인해 주세요')); }
  finally { btn.disabled = false; btn.textContent = '놀러 가기'; }
};

/* ---------- 마을로 들어가기 ---------- */
async function enterWorld(houseId, first) {
  showScreen('loading');
  await loadVillage();
  if (!me || me.look !== myLook || me.name !== myName) {
    if (me) dropPerson(me);
    me = makePerson({ name: myName, look: myLook, belly: [...myHouses.values()].some(v => v.is_mom), style: [...myHouses.values()].some(v => v.is_mom) ? 'long' : undefined, seed: myKey.charCodeAt(1), cls: 'me' });
    me.look = myLook; me.name = myName;
  }
  inRoom = null;
  for (const id of myHouses.keys()) { const r = houses.get(id); if (r) { r.sign.material.map = signFor(r.data); r.sign.material.needsUpdate = true; } }
  const rec = houseId && houses.get(houseId);
  if (rec) { me.g.position.set(rec.pos.x + .8, 0, rec.pos.z + D / 2 + (first ? 5 : 8.6)); me.g.rotation.y = Math.PI; }
  else { me.g.position.set(0, 0, 33); me.g.rotation.y = Math.PI; }
  camSnap = true; showScreen(null); refreshCard();
  joinChannel();
  if (!rec) setTimeout(() => toast('바닥을 누르거나 조이스틱으로 걸어 보세요. 위쪽이 골목이에요', 3600), 500);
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
let last = performance.now(), T = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  if (me) {
    let dx = jx + ((keys.d || keys.arrowright) ? 1 : 0) - ((keys.a || keys.arrowleft) ? 1 : 0);
    let dz = jz + ((keys.s || keys.arrowdown) ? 1 : 0) - ((keys.w || keys.arrowup) ? 1 : 0);
    if (walkTo && Math.hypot(dx, dz) < .1) { dx = walkTo.x - me.g.position.x; dz = walkTo.z - me.g.position.z; if (Math.hypot(dx, dz) < .3) { walkTo = null; dx = dz = 0; } }
    if (Math.hypot(dx, dz) > .1) { stopSwing(); me.sit = false; }
    const moving = !swinging && Math.hypot(dx, dz) > .1 && stepMove(me, dx, dz, 5.5, dt);
    if (walkTo && !moving && Math.hypot(dx, dz) > .3) walkTo = null;
    animPerson(me, dt, moving);
    if (swinging) { swingT += dt; const a = Math.sin(swingT * 2.6) * .55; swinging.swing.rotation.x = a; const sp = { x: swinging.pos.x + 3.1, z: swinging.pos.z + D / 2 + 3.6 }; me.g.position.set(sp.x, .7, sp.z + Math.sin(a) * 1.45); me.g.rotation.y = 0; }
    pushMe(false);
    // 다른 사람들
    const myRm = inRoom ? inRoom.data.id : '';
    for (const v of peers.values()) {
      const vis = v.rm === myRm; v.p.g.visible = vis;
      const ddx = v.tx - v.p.g.position.x, ddz = v.tz - v.p.g.position.z, dist = Math.hypot(ddx, ddz);
      if (dist > 12) { v.p.g.position.x = v.tx; v.p.g.position.z = v.tz; }
      else if (dist > .05) { const k = Math.min(1, dt * 6); v.p.g.position.x += ddx * k; v.p.g.position.z += ddz * k; }
      let d = v.tr - v.p.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); if (!v.p.emote || v.p.emote !== 'dance') v.p.g.rotation.y += d * Math.min(1, dt * 8);
      animPerson(v.p, dt, dist > .15 && !v.sw);
      if (v.sw) { v.p.g.position.y = .7; const r = houses.get(v.sw); if (r) r.swing.rotation.x = Math.sin(T * 2.6) * .55; }
    }
    // 카메라
    const p = me.g.position, far = (innerWidth < innerHeight ? 1.45 : 1) * zoom;
    camPos.set(p.x, 7 * far + 1, p.z + 10 * far); if (camSnap) { camera.position.copy(camPos); camSnap = false; } else camera.position.lerp(camPos, .08);
    camLook.set(p.x, 1, p.z - 1.5); camera.lookAt(camLook);
    sun.position.set(p.x - 12, 22, p.z + 10); sun.target.position.set(p.x, 0, p.z);
    // 이름표
    placeLabel(me.el, p.x, p.y + 2.35, p.z);
    for (const v of peers.values()) { if (v.p.g.visible) placeLabel(v.p.el, v.p.g.position.x, v.p.g.position.y + 2.35, v.p.g.position.z, 40); else v.p.el.style.display = 'none'; }
    for (const o of giftObjs) placeLabel(o.el, o.x, o.row.kind === 'balloon' ? 2.6 : 1.15, o.z, 16);
    // 근처 할 일
    target = nearTarget(); const show = !!target && sheetsClosed(); actBtn.hidden = !show; if (show && actBtn.textContent !== target.label) actBtn.textContent = target.label;
  }
  if (!reduce) {
    ducks.forEach(k => { k.a += dt * .3; k.d.position.set(POND.x + Math.cos(k.a) * k.r, .18 + Math.sin(T * 3 + k.r) * .02, POND.z + Math.sin(k.a) * k.r); k.d.rotation.y = -k.a; });
    clouds.forEach(c => { c.position.x += dt * .6; if (c.position.x > 110) c.position.x = -110; });
    butterflies.forEach(b => { const u = b.userData; u.a += dt * .8; b.position.set(u.cx + Math.cos(u.a) * u.r, 1.2 + Math.sin(u.a * 3) * .4, u.cz + Math.sin(u.a * 1.3) * u.r); b.children.forEach(w => { w.rotation.y = w.userData.s * (.3 + Math.abs(Math.sin(T * 14)) * 1.1); }); b.rotation.y = -u.a; });
    for (const r of houses.values()) { if (r.g.userData.star) r.g.userData.star.rotation.y = Math.sin(T) * .3; }
    RU.spin.rotation.y += dt * .5;
    for (const o of giftObjs) if (o.row.kind === 'balloon') o.g.position.y = Math.sin(T * 1.5 + o.x) * .08;
  }
  for (let i = floaters.length - 1; i >= 0; i--) { const s = floaters[i], u = s.userData; u.t += dt; if (u.t < 0) continue; s.position.y += dt * 1.2; s.position.x += u.vx * dt; s.material.opacity = Math.max(0, 1 - u.t / 1.6); if (u.t > 1.6) { scene.remove(s); floaters.splice(i, 1); } }
  renderer.render(scene, camera);
}

/* ---------- 시작 ---------- */
(async () => {
  resize(); requestAnimationFrame(frame);
  if (!sb) { $('loading').innerHTML = '<p>연결하지 못했어요. 새로고침해 주세요.</p>'; return; }
  try { await loadMine(); } catch {}
  if (mainHouse) { const { data } = await sb.from('bv_houses').select('village').eq('id', mainHouse).maybeSingle(); if (data) village = data.village; }
  const m = location.hash.match(/^#i-([a-z0-9]{8,40})$/);
  if (m && await showInvite(m[1])) return;
  if (mainHouse) await enterWorld(mainHouse); else showScreen('intro');
})();
addEventListener('hashchange', () => { const m = location.hash.match(/^#i-([a-z0-9]{8,40})$/); if (m) showInvite(m[1]); });
