'use strict';
/* 아기별 마을
   - 예정일의 해 = 마을, 예정일의 달 = 골목. 같은 달 아기들 집이 옆집으로 붙어요.
   - 엄마가 집을 짓고 초대 링크를 보내면, 가족은 이름만 적고 들어와 선물·편지를 남기고 집을 함께 꾸며요.
   - 모두의 광장: 모든 마을 사람이 모이는 곳. 제휴 가게 자리가 있어요.
   - 지금 같은 곳에 있는 사람들은 실시간으로 같이 걸어요(저장 안 함). 선물·꾸미기·편지는 저장돼요. */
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
const josa = (w, a, b) => { const c = String(w).charCodeAt(String(w).length - 1); return (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28) ? a : b; };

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
const sun = new THREE.DirectionalLight('#ffe7c4', .78); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 80 }); scene.add(sun, sun.target);
const matCache = new Map();
const M = c => { const k = 'f' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: .9, flatShading: true })); return matCache.get(k); };
const S = (c, o) => { if (o) return new THREE.MeshStandardMaterial({ color: c, roughness: .75, ...o }); const k = 's' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color: c, roughness: .75 })); return matCache.get(k); };
const toonGrad = (() => { const t = new THREE.DataTexture(new Uint8Array([110, 185, 255]), 3, 1, THREE.LuminanceFormat); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
const TN = c => { const k = 't' + c; if (!matCache.has(k)) matCache.set(k, new THREE.MeshToonMaterial({ color: c, gradientMap: toonGrad })); return matCache.get(k); };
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
const signMesh = (lines, w, h, bg = '#fbf3e6', fg = '#5a3e4e') => mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: textTex(lines, Math.round(w * 160), Math.round(h * 160), bg, fg, Math.round(h * 160 * (lines.length > 1 ? .42 : .6))), toneMapped: false }));

/* ---------- 마을 배치: 1~6월 골목은 왼쪽, 7~12월은 오른쪽. 북쪽으로 갈수록 뒷 달 ---------- */
const ROW_GAP = 26, ROW0 = -26, LOT = 14, LOT0 = 17;
const rowZ = lane => ROW0 - ((lane - 1) % 6) * ROW_GAP;
const side = lane => (lane <= 6 ? -1 : 1);
const housePos = h => ({ x: side(h.lane) * (LOT0 + h.slot * LOT), z: rowZ(h.lane) });
const streetZ = lane => rowZ(lane) + 12.2;
const WX = 150, WZ0 = ROW0 - 5 * ROW_GAP - 18, WZ1 = 44;
const POND = { x: 0, z: 22, r: 7 };
const GATE = { x: 0, z: 40 };   // 광장 가는 길
const solids = [];
const BENCHES = [[-6.8, 30.5], [6.8, 30.5], [-9.5, 17]];

const treeParts = { trunk: new THREE.CylinderGeometry(.18, .26, 1.6, 6), leaf: [new THREE.IcosahedronGeometry(1.25, 0), new THREE.IcosahedronGeometry(.85, 0), new THREE.IcosahedronGeometry(.9, 0)] };
function tree(x, z, k, c, parent = scene, solid = true) { const g = new THREE.Group(); mesh(treeParts.trunk, M('#8a6044'), 0, .8, 0, g); [[0, 2.1, 0], [.6, 1.7, .2], [-.55, 1.8, -.1]].forEach(([a, b, d], i) => mesh(treeParts.leaf[i], M(c), a, b, d, g)); g.scale.setScalar(k); g.position.set(x, 0, z); parent.add(shadows(g)); if (solid) solids.push({ x, z, r: 1 * k }); return g; }
const TC = ['#5f9a5a', '#78ad60', '#e09aa8', '#69a57a'];
function bench(x, z, ry = 0, parent = scene) { const g = new THREE.Group(); mesh(new THREE.BoxGeometry(2, .12, .6), M('#b07e57'), 0, .55, 0, g); mesh(new THREE.BoxGeometry(2, .5, .1), M('#b07e57'), 0, .85, -.25, g); [-.8, .8].forEach(lx => mesh(new THREE.BoxGeometry(.1, .55, .5), M('#6a4e3e'), lx, .27, 0, g)); g.position.set(x, 0, z); g.rotation.y = ry; parent.add(shadows(g)); return g; }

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
  for (let l = 1; l <= 12; l++) {
    const x = side(l) * 5.2, z = streetZ(l) - 3, g = new THREE.Group();
    mesh(new THREE.BoxGeometry(.14, 1.6, .14), M('#6a4e3e'), 0, .8, 0, g);
    const p = signMesh([l + '월 골목'], 2.4, .9); p.position.set(side(l) * .2, 1.75, .02); g.add(p);
    g.position.set(x, 0, z); scene.add(shadows(g)); solids.push({ x, z, r: .5 });
  }
  BENCHES.forEach(([x, z]) => bench(x, z));
  // 광장 가는 아치
  const arch = new THREE.Group();
  [-2.4, 2.4].forEach(x => mesh(new THREE.CylinderGeometry(.22, .26, 3.6, 8), M('#e7d9c2'), x, 1.8, 0, arch));
  const top = mesh(new THREE.TorusGeometry(2.4, .2, 8, 24, Math.PI), M('#e2826b'), 0, 3.6, 0, arch);
  const sg = signMesh(['모두의 광장', '여기로 가요'], 2.6, 1.1, '#fbf3e6', '#5a3e4e'); sg.position.set(0, 3.1, .25); arch.add(sg);
  arch.position.set(GATE.x, 0, GATE.z); scene.add(shadows(arch)); solids.push({ x: -2.4, z: GATE.z, r: .4 }, { x: 2.4, z: GATE.z, r: .4 });
  let i = 0;
  for (let l = 1; l <= 6; l++) for (let s = 0; s < 9; s++) for (const sd of [-1, 1]) tree(sd * (LOT0 + s * LOT + 7), rowZ(l) - 5 + ((s + l) % 2) * 1.5, .8 + (i % 3) * .15, TC[i++ % 4]);
  for (let x = -WX + 6; x <= WX - 6; x += 11) tree(x, WZ0 + 4, 1, TC[i++ % 4]);
  [[-16, 20], [16, 20], [-18, 30], [18, 29], [-24, 12], [24, 12], [-30, 34], [30, 34], [-10, 40], [10, 40]].forEach(([x, z]) => tree(x, z, 1, TC[i++ % 4]));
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
const clouds = [];
for (let i = 0; i < 9; i++) { const g = new THREE.Group(); for (let j = 0; j < 4; j++) mesh(new THREE.SphereGeometry(1.4 + Math.random(), 10, 8), S('#eef2f4'), j * 1.6 - 2.4, Math.random() * .6, Math.random() - .5, g); g.position.set(-90 + i * 22, 17 + Math.random() * 6, -40 - Math.random() * 120); scene.add(g); clouds.push(g); }
const ducks = [];
for (let i = 0; i < 3; i++) { const d = new THREE.Group(); const b = mesh(new THREE.SphereGeometry(.32, 10, 8), S('#f4ead0'), 0, 0, 0, d); b.scale.set(1, .8, 1.3); mesh(new THREE.SphereGeometry(.2, 10, 8), S('#f4ead0'), 0, .3, .32, d); const bk = mesh(new THREE.ConeGeometry(.07, .2, 6), S('#e0954a'), 0, .28, .55, d); bk.rotation.x = Math.PI / 2; scene.add(d); ducks.push({ d, a: i * 2.1, r: 2.5 + i * 1.3 }); }
const butterflies = [];
for (let i = 0; i < 14; i++) { const g = new THREE.Group(); const c = ['#e89aae', '#efcf78', '#b6a6e0', '#8fa6e0'][i % 4]; [-1, 1].forEach(s => { const w = mesh(new THREE.CircleGeometry(.14, 8), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }), .12 * s, 0, 0, g); w.userData.s = s; }); g.userData = { cx: (Math.random() - .5) * 120, cz: WZ0 + 20 + Math.random() * (WZ1 - WZ0 - 20), a: Math.random() * 6, r: 1.5 + Math.random() * 2 }; scene.add(g); butterflies.push(g); }

/* ---------- 모두의 광장 (마을과 따로, 모든 마을 사람이 모여요) ---------- */
const PLAZA = { x: -700, z: 0, r: 30 };
const SHOPS = [
  { n: '아기옷 가게', c: '#e8a7b6', t: '배냇저고리, 우주복, 첫 신발까지. 마음에 드는 옷을 골라 가족 아기에게 선물할 수 있게 준비하고 있어요.' },
  { n: '장난감 가게', c: '#8cc4af', t: '딸랑이, 모빌, 첫 그림책. 아기 방에 바로 놓아 줄 수 있는 선물을 준비하고 있어요.' },
  { n: '사진관', c: '#a9a0d8', t: '만삭 사진, 50일·백일 촬영. 찍은 사진은 아기 방 액자에 걸 수 있게 할 거예요.' },
  { n: '육아용품점', c: '#e8c26e', t: '유모차, 카시트, 젖병. 가족이 함께 출산 준비물을 고를 수 있는 곳이 될 거예요.' },
  { n: '카페', c: '#c9946c', t: '엄마들이 쉬어 가는 곳. 같은 달 엄마들과 이야기 나누는 공간을 준비하고 있어요.' },
  { n: '안내소', c: '#8fa6dc', t: '아기별 광장 안내소예요. 제휴·입점 문의를 받고 있어요.' }
];
const plazaSolids = [];
const shopDoors = [];
let plazaGroup = null;
(function buildPlaza() {
  const g = new THREE.Group(); g.position.set(PLAZA.x, 0, PLAZA.z); scene.add(g);
  const gr = mesh(new THREE.CylinderGeometry(46, 46, 2, 48), M('#78a862'), 0, -1, 0, g); gr.receiveShadow = true;
  const tile = mesh(new THREE.CylinderGeometry(PLAZA.r, PLAZA.r, .06, 64), M('#d3c2a4'), 0, .03, 0, g); tile.receiveShadow = true;
  for (let r = 6; r < PLAZA.r; r += 6) { const ring = mesh(new THREE.TorusGeometry(r, .08, 4, 64), M('#c1ad8b'), 0, .07, 0, g); ring.rotation.x = Math.PI / 2; }
  // 분수
  mesh(new THREE.CylinderGeometry(3.4, 3.6, .7, 32), M('#e7dcc8'), 0, .35, 0, g);
  mesh(new THREE.CylinderGeometry(3, 3, .1, 32), S('#6aa9c6', { roughness: .2 }), 0, .66, 0, g);
  mesh(new THREE.CylinderGeometry(.4, .6, 1.8, 12), M('#e7dcc8'), 0, 1.2, 0, g);
  mesh(new THREE.CylinderGeometry(1.2, .9, .3, 16), M('#e7dcc8'), 0, 2.1, 0, g);
  const star = new THREE.Shape(); for (let i = 0; i < 10; i++) { const r = i % 2 ? .3 : .7, a = i / 10 * Math.PI * 2 - Math.PI / 2; i ? star.lineTo(Math.cos(a) * r, Math.sin(a) * r) : star.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const st = mesh(new THREE.ExtrudeGeometry(star, { depth: .2, bevelEnabled: false }), S('#f0c75a', { emissive: '#c98a20', emissiveIntensity: .35 }), 0, 3, 0, g); st.rotation.z = Math.PI; g.userData.star = st;
  plazaSolids.push({ x: PLAZA.x, z: PLAZA.z, r: 3.8 });
  // 가게들 (북쪽 반원)
  SHOPS.forEach((s, i) => {
    const a = (-170 + i * 32) * Math.PI / 180, r = 22, x = Math.cos(a) * r, z = Math.sin(a) * r;
    const b = new THREE.Group(); b.position.set(x, 0, z); b.rotation.y = Math.atan2(-x, -z); g.add(b);
    mesh(new THREE.BoxGeometry(6, 4, 4.6), M('#efe5d5'), 0, 2, 0, b);
    const roof = mesh(new THREE.ConeGeometry(4.6, 2, 4), M(s.c), 0, 5, 0, b); roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, .8);
    for (let k = 0; k < 6; k++) { const aw = mesh(new THREE.BoxGeometry(1, .12, 1.3), M(k % 2 ? '#f6efe4' : s.c), -2.5 + k, 3, 2.85, b); aw.rotation.x = .35; }
    mesh(new THREE.BoxGeometry(1.4, 2.3, .1), M('#8a6044'), 0, 1.15, 2.33, b);
    [-1.9, 1.9].forEach(wx => mesh(new THREE.PlaneGeometry(1.3, 1.2), S('#f6d896', { emissive: '#d9a65a', emissiveIntensity: .35 }), wx, 1.7, 2.31, b));
    const sgn = signMesh([s.n, s.n === '안내소' ? '입점 문의' : '입점 준비중'], 3.4, 1.15, '#fbf3e6', '#5a3e4e'); sgn.position.set(0, 3.75, 2.32); b.add(sgn);
    shadows(b);
    const dir = { x: -x / r, z: -z / r };
    plazaSolids.push({ box: true, x: PLAZA.x + x, z: PLAZA.z + z, r: 3.6 });
    shopDoors.push({ shop: s, x: PLAZA.x + x + dir.x * 3.3, z: PLAZA.z + z + dir.z * 3.3 });
  });
  // 벤치와 나무
  [[30, 10], [70, 10], [110, 10], [150, 10]].forEach(([deg, r]) => { const a = deg * Math.PI / 180; bench(Math.cos(a) * r, Math.sin(a) * r, Math.atan2(-Math.cos(a), -Math.sin(a)) + Math.PI, g); });
  for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; if (Math.abs(a - Math.PI / 2) < .25) continue; const tx = Math.cos(a) * 32.5, tz = Math.sin(a) * 32.5; tree(tx, tz, 1.1, TC[k % 4], g, false); }
  // 남쪽 문: 마을로
  const arch = new THREE.Group(); [-2.4, 2.4].forEach(x => mesh(new THREE.CylinderGeometry(.22, .26, 3.6, 8), M('#e7d9c2'), x, 1.8, 0, arch));
  mesh(new THREE.TorusGeometry(2.4, .2, 8, 24, Math.PI), M('#7fb36b'), 0, 3.6, 0, arch);
  const sg = signMesh(['아기별 광장', '모든 마을 사람이 모여요'], 3, 1.15); sg.position.set(0, 3.1, -.25); sg.rotation.y = Math.PI; arch.add(sg);
  arch.position.set(0, 0, 28); g.add(shadows(arch));
  // 광장 꽃길
  for (let k = 0; k < 60; k++) { const a = Math.random() * Math.PI * 2, r = 30.5 + Math.random() * 1.5; if (Math.abs(a - Math.PI / 2) < .15) continue; mesh(new THREE.SphereGeometry(.14, 6, 4), S(['#e89aae', '#efcf78', '#b6a6e0'][k % 3]), Math.cos(a) * r, .14, Math.sin(a) * r, g); }
  plazaGroup = g;
})();
const PLAZA_GATE = { x: PLAZA.x, z: PLAZA.z + 26.5 };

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
  mesh(new THREE.BoxGeometry(11.4, .08, .08), fence, 0, .62, D / 2 + 7, g);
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
  return { g: shadows(g), sign, swing };
}
function signFor(h) {
  const wi = weekInfo(h.due), fam = myHouses.has(h.id);
  const sub = h.is_demo ? `예시 · ${wi.w}주` : fam ? ddayText(h.due) : wi.left < 0 ? '곧 만나요' : `${wi.w}주`;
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

/* ---------- 집 안: 아기방 · 거실 · 주방 (인형집처럼 카메라 쪽 벽은 낮아져요) ---------- */
const ROOM = { x: 600, z: 0 }, RW = 10, RD = 6.5, PART = 3.5, GAP = [1, 4];
const WALLS = { cream: '#f2e2d6', mint: '#d6eadf', sky: '#d7e1f2', peach: '#f3d6c8', lilac: '#e2daf2', butter: '#f3e7c2' };
const FLOORS = { oak: '#c09a72', walnut: '#8c6346', white: '#ddd3c4', mint: '#b3cdbd', pink: '#dfbcb5' };
const room = new THREE.Group(); room.position.set(ROOM.x, 0, ROOM.z); scene.add(room);
const RU = { walls: [], parts: [], boxes: [] };
{
  RU.wallMat = new THREE.MeshStandardMaterial({ color: WALLS.cream, roughness: .95 });
  RU.floorMat = new THREE.MeshStandardMaterial({ color: FLOORS.oak, roughness: .85 });
  mesh(new THREE.BoxGeometry(RW * 2 + .4, .3, RD * 2 + .4), RU.floorMat, 0, -.15, 0, room);
  mesh(new THREE.BoxGeometry(RW * 2 + 6, .1, RD * 2 + 6), M('#6d9a59'), 0, -.32, 0, room);
  const WH = 3.2;
  const wall = (w, d, x, z, nx, nz, h = WH) => { const geo = new THREE.BoxGeometry(w, h, d); geo.translate(0, h / 2, 0); const m = mesh(geo, RU.wallMat, x, 0, z, room); m.userData = { nx, nz, x, z }; return m; };
  RU.walls.push(wall(RW * 2 + .4, .2, 0, -RD - .1, 0, -1));
  RU.walls.push(wall(.2, RD * 2, -RW - .1, 0, -1, 0));
  RU.walls.push(wall(.2, RD * 2, RW + .1, 0, 1, 0));
  RU.walls.push(wall(RW - .8, .2, -(RW + .8) / 2, RD + .1, 0, 1));
  RU.walls.push(wall(RW - .8, .2, (RW + .8) / 2, RD + .1, 0, 1));
  const door = mesh(new THREE.BoxGeometry(1.5, 2.2, .08).translate(0, 1.1, 0), M('#9a6748'), 0, 0, RD + .12, room); RU.walls.push(Object.assign(door, { userData: { nx: 0, nz: 1, x: 0, z: RD, door: true } }));
  // 칸막이 (문 구멍 있음)
  [-PART, PART].forEach(px => {
    const a = (GAP[0] + RD) , b = RD - GAP[1];
    const p1 = mesh(new THREE.BoxGeometry(.18, 2.6, a).translate(0, 1.3, 0), RU.wallMat, px, 0, -RD + a / 2, room);
    const p2 = mesh(new THREE.BoxGeometry(.18, 2.6, b).translate(0, 1.3, 0), RU.wallMat, px, 0, RD - b / 2, room);
    RU.parts.push({ px, ms: [p1, p2] });
  });
  // 방 이름
  [['아기방', -6.75], ['거실', 0], ['주방', 6.75]].forEach(([t, x]) => { const s = signMesh([t], 1.6, .6, '#fbf3e6', '#c9614a'); s.position.set(x, 2.75, -RD + .02); room.add(s); });
  // ── 아기방 ──
  RU.winC = document.createElement('canvas'); RU.winC.width = 128; RU.winC.height = 160; RU.winT = new THREE.CanvasTexture(RU.winC);
  mesh(new THREE.PlaneGeometry(1.8, 1.6), new THREE.MeshBasicMaterial({ map: RU.winT, toneMapped: false }), -5.2, 1.7, -RD + .02, room);
  mesh(new THREE.BoxGeometry(2, 1.8, .06), M('#efe6d6'), -5.2, 1.7, -RD + .01, room);
  const usC = document.createElement('canvas'); usC.width = 110; usC.height = 130; { const c = usC.getContext('2d'); c.fillStyle = '#1a1a22'; c.fillRect(0, 0, 110, 130); const r = c.createRadialGradient(55, 70, 4, 55, 70, 50); r.addColorStop(0, 'rgba(220,220,230,.9)'); r.addColorStop(1, 'rgba(40,40,50,0)'); c.fillStyle = r; c.beginPath(); c.ellipse(55, 70, 42, 34, 0, 0, 7); c.fill(); c.fillStyle = 'rgba(30,30,40,.9)'; c.beginPath(); c.ellipse(58, 72, 18, 13, .4, 0, 7); c.fill(); }
  mesh(new THREE.BoxGeometry(.9, 1.05, .06), M('#b08a6c'), -8.2, 1.95, -RD + .03, room);
  mesh(new THREE.PlaneGeometry(.75, .9), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(usC), toneMapped: false }), -8.2, 1.95, -RD + .07, room);
  const crib = new THREE.Group();
  mesh(new THREE.BoxGeometry(2.2, .45, 1.2), M('#f1e9de'), 0, .55, 0, crib); mesh(new THREE.BoxGeometry(2, .14, 1), M('#c5ddd2'), 0, .84, 0, crib);
  for (let x = -1.05; x <= 1.06; x += .21) [-.55, .55].forEach(z => mesh(new THREE.BoxGeometry(.05, .6, .05), M('#f1e9de'), x, 1.1, z, crib));
  [-1.1, 1.1].forEach(x => mesh(new THREE.BoxGeometry(.1, 1.5, 1.2), M('#f1e9de'), x, .75, 0, crib));
  mesh(new THREE.BoxGeometry(.9, .1, .8), M('#eab3a6'), .4, .95, 0, crib);
  mesh(new THREE.SphereGeometry(.18, 10, 8), M('#f6f0e6'), -.6, .98, 0, crib);
  crib.position.set(-8.2, 0, -5.2); room.add(crib); RU.crib = crib; RU.boxes.push({ x: -8.2, z: -5.2, hx: 1.25, hz: .75, crib: true });
  const mobile = new THREE.Group(); mobile.position.set(-8.2, 2.9, -5.2); mesh(new THREE.CylinderGeometry(.02, .02, .5, 4), M('#b08a6c'), 0, .25, 0, mobile);
  const spin = new THREE.Group(); mobile.add(spin);
  ['#f0c75a', '#e8907c', '#8cc4af', '#b3a0e0', '#86a0de'].forEach((c, i) => { const a = i / 5 * Math.PI * 2; mesh(new THREE.CylinderGeometry(.005, .005, .5, 3), M('#b08a6c'), Math.cos(a) * .5, -.25, Math.sin(a) * .5, spin); mesh(i % 2 ? new THREE.SphereGeometry(.12, 8, 6) : new THREE.OctahedronGeometry(.14, 0), S(c), Math.cos(a) * .5, -.55, Math.sin(a) * .5, spin); });
  room.add(mobile); RU.mobile = mobile; RU.spin = spin;
  mesh(new THREE.CylinderGeometry(1.6, 1.6, .03, 36), M('#c8dccf'), -6.7, .02, -.6, room);
  const bag = new THREE.Group(); mesh(new THREE.BoxGeometry(1, .7, .5), M('#e8907c'), 0, .35, 0, bag); mesh(new THREE.TorusGeometry(.25, .04, 6, 12, Math.PI), M('#b8644f'), 0, .7, 0, bag);
  bag.position.set(-4.6, 0, 5.2); room.add(bag); RU.bag = bag;
  // ── 거실 ──
  mesh(new THREE.BoxGeometry(2.6, .5, .55), M('#8c6346'), 0, .25, -RD + .4, room);
  mesh(new THREE.BoxGeometry(2.3, 1.35, .1), M('#2b2a33'), 0, 1.3, -RD + .35, room);
  RU.tvC = document.createElement('canvas'); RU.tvC.width = 256; RU.tvC.height = 150; RU.tvT = new THREE.CanvasTexture(RU.tvC);
  mesh(new THREE.PlaneGeometry(2.1, 1.18), new THREE.MeshBasicMaterial({ map: RU.tvT, toneMapped: false }), 0, 1.3, -RD + .41, room);
  RU.boxes.push({ x: 0, z: -RD + .4, hx: 1.35, hz: .35 });
  const sofa = new THREE.Group(), sc = '#7f98b8';
  mesh(new THREE.BoxGeometry(3, .45, 1.1), M(sc), 0, .32, 0, sofa); mesh(new THREE.BoxGeometry(3, .75, .3), M(sc), 0, .7, .45, sofa);
  [-1.5, 1.5].forEach(x => mesh(new THREE.BoxGeometry(.3, .6, 1.1), M(sc), x, .5, 0, sofa));
  [-.7, .7].forEach(x => mesh(new THREE.BoxGeometry(1.25, .14, .9), M('#93abc8'), x, .6, -.05, sofa));
  mesh(new THREE.BoxGeometry(.45, .45, .15), M('#e8c26e'), -.9, .85, .25, sofa);
  sofa.position.set(0, 0, -1.2); room.add(sofa); RU.boxes.push({ x: 0, z: -1.2, hx: 1.6, hz: .65 });
  mesh(new THREE.BoxGeometry(1.3, .08, .7), M('#a77b5a'), 0, .45, -3.5, room);
  [[-.55, -.28], [.55, -.28], [-.55, .28], [.55, .28]].forEach(([x, z]) => mesh(new THREE.CylinderGeometry(.04, .04, .42, 6), M('#6a4e3e'), x, .21, -3.5 + z, room));
  RU.boxes.push({ x: 0, z: -3.5, hx: .7, hz: .4 });
  mesh(new THREE.BoxGeometry(4.2, .02, 3.2), M('#d9c3a6'), 0, .012, -2.6, room);
  // ── 주방 ──
  mesh(new THREE.BoxGeometry(4.6, .95, .7), M('#f1ebe2'), 6.3, .48, -RD + .4, room);
  mesh(new THREE.BoxGeometry(4.7, .06, .76), M('#b08a6c'), 6.3, .98, -RD + .4, room);
  mesh(new THREE.BoxGeometry(.8, .05, .45), M('#aeb6bd'), 5.4, 1.02, -RD + .4, room);
  RU.boxes.push({ x: 6.3, z: -RD + .4, hx: 2.4, hz: .45 });
  mesh(new THREE.BoxGeometry(1.05, 2.2, .85), M('#e3e8ea'), 9.3, 1.1, -RD + .5, room);
  mesh(new THREE.BoxGeometry(.05, .5, .05), M('#9aa3aa'), 8.85, 1.4, -RD + .95, room);
  RU.boxes.push({ x: 9.3, z: -RD + .5, hx: .6, hz: .5 });
  mesh(new THREE.BoxGeometry(2.4, .08, 1.3), M('#b5875f'), 6.8, .82, -1.6, room);
  [[-1.05, -.55], [1.05, -.55], [-1.05, .55], [1.05, .55]].forEach(([x, z]) => mesh(new THREE.BoxGeometry(.08, .8, .08), M('#8c6346'), 6.8 + x, .4, -1.6 + z, room));
  [[6.2, -2.65, 0], [7.4, -2.65, 0], [6.2, -.55, Math.PI], [7.4, -.55, Math.PI]].forEach(([x, z, ry]) => {
    const c = new THREE.Group(); mesh(new THREE.BoxGeometry(.5, .07, .5), M('#c79a6e'), 0, .48, 0, c); mesh(new THREE.BoxGeometry(.5, .55, .07), M('#c79a6e'), 0, .78, -.22, c);
    [[-.2, -.2], [.2, -.2], [-.2, .2], [.2, .2]].forEach(([lx, lz]) => mesh(new THREE.BoxGeometry(.05, .48, .05), M('#8c6346'), lx, .24, lz, c));
    c.position.set(x, 0, z); c.rotation.y = ry; room.add(c);
  });
  RU.boxes.push({ x: 6.8, z: -1.6, hx: 1.35, hz: 1.35 });
  mesh(new THREE.CylinderGeometry(.03, .03, 1.2, 4), M('#6a4e3e'), 6.8, 2.6, -1.6, room);
  mesh(new THREE.ConeGeometry(.4, .35, 16, 1, true), S('#e8c26e', { side: THREE.DoubleSide, emissive: '#d99a3a', emissiveIntensity: .4 }), 6.8, 1.95, -1.6, room);
  [[-6.75, 2.6, -1], [0, 2.8, 0], [6.75, 2.6, -1]].forEach(([x, y, z]) => { const l = new THREE.PointLight('#ffdcae', .55, 11, 2); l.position.set(x, y, z); room.add(l); });
  shadows(room);
}
const ROOM_DOOR = { x: ROOM.x, z: ROOM.z + RD - .9 };
let inRoom = null;
function dressRoom(rec) {
  const h = rec.data, { w } = weekInfo(h.due);
  RU.wallMat.color.set(WALLS[h.wall] || WALLS.cream); RU.floorMat.color.set(FLOORS[h.floor] || FLOORS.oak);
  RU.crib.visible = w >= 20; RU.mobile.visible = w >= 30; RU.bag.visible = w >= 37;
  const g = RU.winC.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 160), p = Math.min(1, Math.max(0, (w - 12) / 28));
  gr.addColorStop(0, `hsl(${230 - p * 30},${40 + p * 20}%,${28 + p * 40}%)`); gr.addColorStop(1, `hsl(${20 + p * 15},75%,${55 + p * 15}%)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 160); g.fillStyle = '#f0c75a'; g.beginPath(); g.arc(70, 150 - p * 110, 18, 0, 7); g.fill(); RU.winT.needsUpdate = true;
  const t = RU.tvC.getContext('2d'); const tg = t.createLinearGradient(0, 0, 0, 150); tg.addColorStop(0, '#2a3a5a'); tg.addColorStop(1, '#5a4a7a'); t.fillStyle = tg; t.fillRect(0, 0, 256, 150);
  t.fillStyle = '#f6efe4'; t.textAlign = 'center'; t.font = '30px "Jua", sans-serif'; t.fillText(`${h.nick} 만나기까지`, 128, 62); t.font = '44px "Jua", sans-serif'; t.fillStyle = '#f0c75a'; t.fillText(ddayText(h.due), 128, 112); RU.tvT.needsUpdate = true;
}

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
  const legs = [-.11, .11].map(x => { const p = new THREE.Group(); p.position.set(x, .46, 0); mesh(new THREE.CylinderGeometry(.08, .075, .36, 10), bm, 0, -.18, 0, p); const f = mesh(new THREE.SphereGeometry(.1, 10, 8), TN('#5a4a58'), 0, -.39, .04, p); f.scale.set(1, .6, 1.45); g.add(p); return p; });
  const body = mesh(new THREE.CylinderGeometry(.19, .27, .52, 14), tm, 0, .72, 0, g);
  mesh(new THREE.CylinderGeometry(.275, .28, .1, 14), bm, 0, .5, 0, g);
  if (o.belly) { const b = mesh(new THREE.SphereGeometry(.2, 14, 10), tm, 0, .68, .13, g); b.scale.set(1, 1, .9); }
  const collar = mesh(new THREE.TorusGeometry(.13, .035, 6, 16), TN('#f6efe4'), 0, .97, 0, g); collar.rotation.x = Math.PI / 2;
  const arms = [-1, 1].map(s => { const p = new THREE.Group(); p.position.set(.25 * s, .93, 0); mesh(new THREE.CylinderGeometry(.065, .055, .38, 10), tm, 0, -.19, 0, p); mesh(new THREE.SphereGeometry(.07, 10, 8), skin, 0, -.41, 0, p); p.rotation.z = .14 * s; g.add(p); return p; });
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
  if (L.hair === 0) { const b = mesh(new THREE.CylinderGeometry(.4, .36, .75, 16, 1, true, Math.PI * .62, Math.PI * 1.76), hm, 0, -.26, -.03, head); b.material.side = THREE.DoubleSide; }
  if (L.hair === 1) { const b = mesh(new THREE.CylinderGeometry(.44, .42, .38, 18, 1, true, Math.PI * .6, Math.PI * 1.8), hm, 0, -.08, -.02, head); b.material.side = THREE.DoubleSide; }
  if (L.hair === 2) { mesh(new THREE.SphereGeometry(.09, 8, 6), TN(OUTFITS[L.out][0]), 0, .2, -.4, head); const t = mesh(new THREE.ConeGeometry(.13, .5, 10), hm, 0, -.08, -.48, head); t.rotation.x = Math.PI + .35; }
  if (L.hair === 3) { [[-.15, .38, -.05], [.12, .4, .02], [0, .42, -.15]].forEach(([x, y, z]) => { const s = mesh(new THREE.ConeGeometry(.08, .16, 6), hm, x, y, z, head); s.rotation.z = x * 1.5; }); }
  if (L.hair === 4) { mesh(new THREE.SphereGeometry(.17, 12, 10), hm, 0, .42, -.12, head); }
  if (L.hair === 5) { for (let i = 0; i < 9; i++) { const a = Math.PI * .15 + i / 8 * Math.PI * .7; mesh(new THREE.SphereGeometry(.13, 8, 6), hm, Math.cos(a) * .4 * (i % 2 ? 1 : -1) * (i < 1 ? 0 : 1), -.12 + (i % 3) * .08, -Math.sin(a) * .3, head); } }
  if (L.acc === 1) { [-1, 1].forEach(s => mesh(new THREE.TorusGeometry(.075, .014, 6, 16), TN('#4a3f55'), .14 * s, -.02, .39, head)); mesh(new THREE.BoxGeometry(.08, .014, .014), TN('#4a3f55'), 0, -.01, .4, head); }
  if (L.acc === 2) { mesh(new THREE.CylinderGeometry(.52, .52, .04, 20), TN(topC), 0, .3, 0, head); mesh(new THREE.CylinderGeometry(.33, .38, .26, 20), TN(topC), 0, .44, 0, head); mesh(new THREE.CylinderGeometry(.385, .385, .06, 20), TN('#f6efe4'), 0, .34, 0, head); }
  return { legs, arms, head, body };
}
function makePerson(o) {
  const g = new THREE.Group(); const parts = buildBody(o, g);
  g.traverse(m => { if (m.isMesh) m.castShadow = true; });
  scene.add(g);
  const el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<u></u><i></i>';
  const tag = el.querySelector('i'); tag.textContent = clean(o.name); if (o.cls) tag.className = o.cls;
  $('labels').appendChild(el);
  return { g, ...parts, el, walk: 0, emote: null, emoteT: 0, bubbleT: 0, sit: false };
}
function dropPerson(p) { scene.remove(p.g); p.el.remove(); }
function say(p, text, ms = 4500) { const u = p.el.querySelector('u'); u.textContent = clean(text); clearTimeout(p.bubbleT); p.bubbleT = setTimeout(() => { u.textContent = ''; }, ms); }
function animPerson(p, dt, moving) {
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
  p.g.position.y = (p.sit ? .1 : 0) + y;
}
function doEmote(p, e) { p.emote = e; p.emoteT = 0; if (e === 'heart') hearts(p.g.position, 8); }
const heartTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#ef7f9a'; g.font = '56px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('♥', 32, 36); return new THREE.CanvasTexture(c); })();
const floaters = [];
function hearts(pos, n) { for (let i = 0; i < n; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: heartTex, transparent: true, depthWrite: false, toneMapped: false })); s.scale.set(.5, .5, 1); s.position.set(pos.x + (Math.random() - .5), 1.8, pos.z + (Math.random() - .5)); s.userData = { t: -i * .08, vx: (Math.random() - .5) * .6 }; scene.add(s); floaters.push(s); } }

/* ---------- 선물·꾸미기 물건 ---------- */
const ITEMS = {
  shoe: { n: '아기 신발', cat: 'gift', c: '#e8907c' }, bear: { n: '곰인형', cat: 'gift', c: '#cf9a70' }, rattle: { n: '딸랑이', cat: 'gift', c: '#8cc4af' },
  balloon: { n: '풍선', cat: 'gift', c: '#ec9fb6' }, flower: { n: '꽃다발', cat: 'gift', c: '#e8c26e' }, star: { n: '별 쿠션', cat: 'gift', c: '#f0c75a' },
  tulip: { n: '튤립 화단', cat: 'garden', c: '#e88aa0' }, sunflower: { n: '해바라기', cat: 'garden', c: '#e8c25a' }, sapling: { n: '작은 나무', cat: 'garden', c: '#6aa866' },
  bench: { n: '벤치', cat: 'garden', c: '#b07e57' }, lamp: { n: '정원등', cat: 'garden', c: '#f0d58a' }, stones: { n: '징검돌', cat: 'garden', c: '#b3ada2' },
  bunny: { n: '토끼 조각', cat: 'garden', c: '#efe8de' }, parasol: { n: '파라솔', cat: 'garden', c: '#86a0de' },
  plant: { n: '화분', cat: 'home', c: '#6aa866' }, shelf: { n: '책장', cat: 'home', c: '#a77b5a' }, toybox: { n: '장난감 상자', cat: 'home', c: '#e8907c' },
  rug: { n: '동그란 러그', cat: 'home', c: '#b3a0e0' }, lampf: { n: '스탠드', cat: 'home', c: '#f0d58a' }, rocking: { n: '흔들의자', cat: 'home', c: '#c79a6e' },
  babychair: { n: '아기 의자', cat: 'home', c: '#8cc4af' }, drawer: { n: '서랍장', cat: 'home', c: '#e3d4c0' }
};
const isGift = k => ITEMS[k] && ITEMS[k].cat === 'gift';
function itemMesh(key) {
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
  }
  g.traverse(m => { if (m.isMesh) m.castShadow = true; }); return g;
}
const itemObjs = [];
function addItemObj(row, base) {
  const g = itemMesh(row.kind); const x = base.x + row.x, z = base.z + row.z;
  g.position.set(x, 0, z); g.rotation.y = row.rot || 0; scene.add(g);
  let el = null;
  if (isGift(row.kind)) { el = document.createElement('div'); el.className = 'nm'; el.innerHTML = '<i class="gift"></i>'; el.querySelector('i').textContent = clean(row.name); $('labels').appendChild(el); }
  const o = { row, g, el, x, z }; itemObjs.push(o); return o;
}
function dropItemObj(o) { scene.remove(o.g); if (o.el) o.el.remove(); const i = itemObjs.indexOf(o); if (i >= 0) itemObjs.splice(i, 1); }
const ITEM_COLS = 'id,house_id,kind,x,z,name,in_room,rot,owner';
async function loadYardItems(ids) {
  if (!sb || !ids.length) return;
  const { data } = await sb.from('bv_gifts').select(ITEM_COLS).in('house_id', ids).eq('in_room', false).order('id').limit(3000);
  (data || []).forEach(r => { const rec = houses.get(r.house_id); if (!rec || rec.items.some(o => o.row.id === r.id)) return; rec.items.push(addItemObj(r, rec.pos)); });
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
  const { data } = await sb.from('bv_gifts').select(ITEM_COLS).eq('house_id', rec.data.id).eq('in_room', true).order('id').limit(500);
  if (inRoom !== rec) return;
  (data || []).forEach(r => roomItems.push(addItemObj(r, ROOM)));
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
  if (drag && drag.id === e.pointerId) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) drag.moved = true;
    if (drag.moved) { camYaw -= (e.clientX - drag.lx) * .0075; camTilt = Math.max(.55, Math.min(1.6, camTilt + (e.clientY - drag.ly) * .004)); }
    drag.lx = e.clientX; drag.ly = e.clientY;
  }
});
['pointerup', 'pointercancel'].forEach(t => canvas.addEventListener(t, e => {
  tps.delete(e.pointerId); if (tps.size < 2) pd0 = 0;
  const d = drag; if (!d || d.id !== e.pointerId) return; drag = null;
  if (t !== 'pointerup' || d.moved || performance.now() - d.t > 450 || !me) return;
  ndc.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
  if (!ray.ray.intersectPlane(groundPlane, hit)) return;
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
  if (zone === 'room') {
    const lx = x - ROOM.x, lz = z - ROOM.z;
    if (Math.abs(lx) > RW - .3 || Math.abs(lz) > RD - .3) return true;
    for (const p of [-PART, PART]) if (Math.abs(lx - p) < .32 && !(lz > GAP[0] + .3 && lz < GAP[1] - .3)) return true;
    for (const b of RU.boxes) { if (b.crib && !RU.crib.visible) continue; if (Math.abs(lx - b.x) < b.hx + .2 && Math.abs(lz - b.z) < b.hz + .2) return true; }
    return false;
  }
  if (zone === 'plaza') {
    const lx = x - PLAZA.x, lz = z - PLAZA.z;
    if (Math.hypot(lx, lz) > PLAZA.r - .6) return true;
    for (const s of plazaSolids) { if (s.box) { if (Math.hypot(x - s.x, z - s.z) < s.r) return true; } else if (Math.hypot(x - s.x, z - s.z) < s.r) return true; }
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
  if (zone === 'room') {
    if (Math.hypot(p.x - ROOM_DOOR.x, p.z - ROOM_DOOR.z) < 1.4) return { k: 'out', label: '마당으로 나가기' };
    if (RU.crib.visible && Math.hypot(p.x - (ROOM.x - 8.2), p.z - (ROOM.z - 4)) < 1.4) return { k: 'crib', label: '아기 침대 들여다보기' };
    return null;
  }
  if (zone === 'plaza') {
    if (Math.hypot(p.x - PLAZA_GATE.x, p.z - PLAZA_GATE.z) < 2) return { k: 'toVillage', label: '마을로 돌아가기' };
    const s = shopDoors.find(d => Math.hypot(p.x - d.x, p.z - d.z) < 1.8); if (s) return { k: 'shop', s, label: `${s.shop.n} 들어가기` };
    return null;
  }
  if (Math.hypot(p.x - GATE.x, p.z - (GATE.z - 1)) < 2.2) return { k: 'toPlaza', label: '모두의 광장으로 가기' };
  const rec = houseAt(p, 1.5); if (!rec) {
    const b = BENCHES.find(([x, z]) => Math.hypot(p.x - x, p.z - z) < 1.6);
    return b ? { k: 'bench', b, label: '벤치에 앉기' } : null;
  }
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
  else if (t.k === 'swing') { if (swinging) stopSwing(); else { swinging = t.rec; me.sit = true; swingT = 0; say(me, '야호~', 2000); } }
  else if (t.k === 'bench') { me.g.position.set(t.b[0], 0, t.b[1] + .1); me.g.rotation.y = 0; me.sit = true; say(me, '잠깐 쉬어 갈까', 2500); }
  else if (t.k === 'crib') { const wi = weekInfo(inRoom.data.due); toast(wi.left >= 0 && wi.w >= 7 ? `이번 주 ${inRoom.data.nick}${josa(inRoom.data.nick, '는', '는')} ${sizeOf(wi.w)}만큼 컸어요` : `${inRoom.data.nick}${josa(inRoom.data.nick, '를', '를')} 곧 만나요`, 3200); doEmote(me, 'heart'); }
  else if (t.k === 'toPlaza') goPlaza();
  else if (t.k === 'toVillage') leavePlaza();
  else if (t.k === 'shop') { $('shopTitle').textContent = t.s.shop.n; $('shopText').textContent = t.s.shop.t; openSheet('sheetShop'); }
};
function fadeTo(fn) { const f = $('fade'); f.classList.add('on'); setTimeout(async () => { await fn(); camSnap = true; f.classList.remove('on'); pushMe(true); }, 300); }
function resetMove() { stopSwing(); me.sit = false; stopWalk(); }
function goRoom(rec) {
  fadeTo(async () => {
    const from = inRoom; inRoom = rec; resetMove();
    if (rec) { zone = 'room'; dressRoom(rec); me.g.position.set(ROOM_DOOR.x, 0, ROOM_DOOR.z - .8); me.g.rotation.y = Math.PI; camYaw = 0; loadRoomItems(rec); }
    else { zone = 'village'; roomItems.forEach(dropItemObj); roomItems = []; restoreWalls(); const r = from || mainRec(); if (r) { me.g.position.set(r.pos.x, 0, r.pos.z + D / 2 + 1.6); me.g.rotation.y = 0; } }
    refreshCard();
  });
}
function leaveRoomNow() { if (zone === 'room') { inRoom = null; roomItems.forEach(dropItemObj); roomItems = []; restoreWalls(); zone = 'village'; } }
function mainRec() { return mainHouse ? houses.get(mainHouse) : null; }
function goHouse(rec, msg) {
  const wasPlaza = zone === 'plaza'; leaveRoomNow(); zone = 'village'; resetMove();
  me.g.position.set(rec.pos.x + .8, 0, rec.pos.z + D / 2 + 8.6); me.g.rotation.y = Math.PI; camYaw = 0; camSnap = true; refreshCard();
  if (wasPlaza) joinChannel('bv-' + village); else pushMe(true);
  if (msg) toast(msg);
}
function goPlaza() {
  fadeTo(async () => { leaveRoomNow(); zone = 'plaza'; resetMove(); me.g.position.set(PLAZA.x, 0, PLAZA.z + 11); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard(); joinChannel('bv-plaza'); toast('모두의 광장이에요. 모든 마을 사람이 여기 모여요', 3000); });
}
function leavePlaza() {
  fadeTo(async () => { zone = 'village'; resetMove(); me.g.position.set(GATE.x, 0, GATE.z - 3); me.g.rotation.y = Math.PI; camYaw = 0; refreshCard(); joinChannel('bv-' + village); });
}
// 인형집: 카메라 쪽 벽은 낮게
function restoreWalls() { RU.walls.forEach(w => w.scale.y = 1); RU.parts.forEach(p => p.ms.forEach(m => m.scale.y = 1)); }
function cutWalls() {
  const cx = camera.position.x - ROOM.x, cz = camera.position.z - ROOM.z, px = me.g.position.x - ROOM.x;
  RU.walls.forEach(w => { const u = w.userData, facing = u.nx * (cx - u.x) + u.nz * (cz - u.z) > 0; const t = facing ? (u.door ? .05 : .12) : 1; w.scale.y += (t - w.scale.y) * .25; });
  RU.parts.forEach(p => { const between = Math.sign(cx - p.px) !== Math.sign(px - p.px); const t = between ? .1 : 1; p.ms.forEach(m => m.scale.y += (t - m.scale.y) * .25); });
}

/* ---------- 시트 ---------- */
function openSheet(id) { closeSheets(); $(id).hidden = false; $('emo').hidden = true; stopWalk(); }
function closeSheets() { document.querySelectorAll('.sheet').forEach(s => s.hidden = true); }
const sheetsClosed = () => [...document.querySelectorAll('.sheet')].every(s => s.hidden);
document.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheets);
const itemButtons = cat => Object.entries(ITEMS).filter(([, v]) => v.cat === cat).map(([k, v]) => `<button type="button" data-g="${k}"><i style="background:${v.c}"></i>${v.n}</button>`).join('');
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
  openSheet('sheetGift');
};
$('bDecor').onclick = () => {
  const spot = needSpot(); if (!spot) return;
  $('decorTitle').textContent = spot.room ? `${spot.rec.data.nick}네 집 안 꾸미기` : `${spot.rec.data.nick}네 정원 꾸미기`;
  $('decorList').innerHTML = itemButtons(spot.room ? 'home' : 'garden');
  $('interiorBox').hidden = !spot.room;
  if (spot.room) {
    const h = spot.rec.data;
    $('wallList').innerHTML = Object.entries(WALLS).map(([k, c]) => `<button type="button" data-w="${k}" aria-label="벽지 ${k}" aria-pressed="${(h.wall || 'cream') === k}" style="background:${c}"></button>`).join('');
    $('floorList').innerHTML = Object.entries(FLOORS).map(([k, c]) => `<button type="button" data-f="${k}" aria-label="바닥 ${k}" aria-pressed="${(h.floor || 'oak') === k}" style="background:${c}"></button>`).join('');
  }
  openSheet('sheetDecor');
};
async function placeItem(kind, spot) {
  const fwd = { x: Math.sin(me.g.rotation.y), z: Math.cos(me.g.rotation.y) }, dist = isGift(kind) ? 1.1 : 1.5;
  const base = spot.room ? ROOM : spot.rec.pos;
  let lx = me.g.position.x + fwd.x * dist - base.x, lz = me.g.position.z + fwd.z * dist - base.z;
  if (spot.room) { lx = Math.max(-RW + .6, Math.min(RW - .6, lx)); lz = Math.max(-RD + .6, Math.min(RD - .6, lz)); }
  else { lx = Math.max(-5.1, Math.min(5.1, lx)); lz = Math.max(D / 2 + .7, Math.min(D / 2 + 6.5, lz)); }
  const rot = Math.round((me.g.rotation.y + Math.PI) / (Math.PI / 4)) * (Math.PI / 4);
  const name = (myHouses.get(spot.rec.data.id) || {}).name || myName;
  const row = { id: -Date.now(), kind, x: lx, z: lz, name, in_room: spot.room, rot, owner: myUid };
  const arr = spot.room ? roomItems : spot.rec.items, obj = addItemObj(row, base); arr.push(obj);
  if (isGift(kind)) doEmote(me, 'heart');
  try {
    const { data, error } = await sb.from('bv_gifts').insert({ house_id: spot.rec.data.id, kind, x: lx, z: lz, name, in_room: spot.room, rot }).select('id').single();
    if (error) throw error; row.id = data.id;
    toast(`${ITEMS[kind].n}${josa(ITEMS[kind].n, '을', '를')} 놓았어요`);
    broadcast('gift', { h: spot.rec.data.id });
  } catch (err) { dropItemObj(obj); const i = arr.indexOf(obj); if (i >= 0) arr.splice(i, 1); toast(errText(err, '놓지 못했어요. 다시 해 주세요')); }
}
$('giftList').onclick = e => { const b = e.target.closest('button[data-g]'); if (!b) return; const spot = placeSpot(); closeSheets(); if (spot) placeItem(b.dataset.g, spot); };
$('decorList').onclick = e => { const b = e.target.closest('button[data-g]'); if (!b) return; const spot = placeSpot(); closeSheets(); if (spot) placeItem(b.dataset.g, spot); };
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
$('removeNear').onclick = async () => {
  const spot = placeSpot(); if (!spot) { closeSheets(); return; }
  const arr = spot.room ? roomItems : spot.rec.items, isMom = (myHouses.get(spot.rec.data.id) || {}).is_mom;
  const p = me.g.position, fwd = { x: p.x + Math.sin(me.g.rotation.y) * 1.2, z: p.z + Math.cos(me.g.rotation.y) * 1.2 };
  const can = o => o.row.id > 0 && (!isGift(o.row.kind) || o.row.owner === myUid || isMom);
  const cand = arr.filter(can).map(o => ({ o, d: Math.hypot(o.x - fwd.x, o.z - fwd.z) })).filter(c => c.d < 2.4).sort((a, b) => a.d - b.d)[0];
  if (!cand) { toast(arr.some(o => Math.hypot(o.x - fwd.x, o.z - fwd.z) < 2.4) ? '이름표 붙은 선물은 놓은 사람과 엄마만 치울 수 있어요' : '내 앞에 치울 물건이 없어요. 물건 쪽으로 가까이 가 주세요'); return; }
  const o = cand.o; closeSheets();
  const { error } = await sb.from('bv_gifts').delete().eq('id', o.row.id);
  if (error) { toast('치우지 못했어요'); return; }
  dropItemObj(o); const i = arr.indexOf(o); if (i >= 0) arr.splice(i, 1);
  toast(`${ITEMS[o.row.kind].n}${josa(ITEMS[o.row.kind].n, '을', '를')} 치웠어요`); broadcast('gift', { h: spot.rec.data.id });
};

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
$('say').onsubmit = e => { e.preventDefault(); const t = $('sayIn').value.trim().slice(0, 40); if (!t) return; say(me, t); mySay = t; saySeq++; pushMe(true); $('sayIn').value = ''; $('sayIn').blur(); };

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
  const L = lookStr(pickers.edit); closeSheets(); if (L === myLook) return;
  myLook = L; for (const v of myHouses.values()) v.look = L;
  if (myUid && myHouses.size) await sb.from('bv_members').update({ look: L }).eq('uid', myUid);
  rebuildMe(); pushMe(true); toast('새 모습이 됐어요');
};
function rebuildMe() {
  const pos = me ? me.g.position.clone() : null, ry = me ? me.g.rotation.y : Math.PI;
  if (me) dropPerson(me);
  const mom = [...myHouses.values()].some(v => v.is_mom);
  me = makePerson({ name: myName, look: myLook, belly: mom, cls: 'me' }); me.look = myLook; me.name = myName;
  if (pos) me.g.position.copy(pos); me.g.rotation.y = ry;
}

// 우리 집 / 광장 / 집 짓기
$('bHome').onclick = () => {
  closeSheets();
  if (!myHouses.size) { showScreen('make'); return; }
  const r = mainRec(); if (!r) { toast('집을 찾지 못했어요'); return; }
  if (zone === 'room') { goRoom(null); return; }
  goHouse(r, `${r.data.nick}네 마당이에요`);
};
$('bPlaza').onclick = () => { closeSheets(); if (zone === 'plaza') leavePlaza(); else goPlaza(); };
$('goPlazaMap').onclick = () => { closeSheets(); if (zone !== 'plaza') goPlaza(); };
$('houseCard').onclick = () => {
  const r = mainRec(); if (!r) { $('bLanes').onclick(); return; }
  const info = myHouses.get(r.data.id);
  if (info && info.is_mom) openShare(r); else goHouse(r);
};
async function openShare(rec) {
  $('shareLink').textContent = '링크를 만드는 중…'; openSheet('sheetShare');
  $('closeHouse').textContent = rec.data.closed ? '집 다시 열기' : '집 잠시 닫기'; $('closeHouse').dataset.sure = '';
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
$('bLanes').onclick = () => {
  const counts = Array(13).fill(0); for (const r of houses.values()) counts[r.data.lane]++;
  const mine = new Set([...myHouses.keys()].map(id => houses.get(id)).filter(Boolean).map(r => r.data.lane));
  $('lanesTitle').textContent = `${village}년생 마을 지도`;
  const box = $('laneList'); box.innerHTML = '';
  for (let l = 1; l <= 12; l++) {
    const b = document.createElement('button'); b.type = 'button'; if (mine.has(l)) b.className = 'mine';
    b.innerHTML = `${l}월 골목<span>${counts[l] ? '집 ' + counts[l] + '채' : '아직 빈 골목'}</span>`;
    b.onclick = () => { closeSheets(); const wasPlaza = zone === 'plaza'; leaveRoomNow(); zone = 'village'; resetMove(); me.g.position.set(side(l) * 9, 0, streetZ(l)); me.g.rotation.y = side(l) > 0 ? Math.PI / 2 : -Math.PI / 2; camYaw = 0; camSnap = true; refreshCard(); if (wasPlaza) joinChannel('bv-' + village); else pushMe(true); toast(`${l}월 골목이에요`); };
    box.appendChild(b);
  }
  openSheet('sheetLanes');
};

/* ---------- 위 카드 ---------- */
function refreshCard() {
  $('bPlazaT').textContent = zone === 'plaza' ? '마을로' : '광장';
  const r = mainRec();
  $('bHomeT').textContent = !myHouses.size ? '집 짓기' : zone === 'room' ? '마당으로' : '우리 집';
  if (zone === 'plaza') { $('cardTitle').textContent = '모두의 광장'; $('cardLine').textContent = '모든 마을 사람이 모이는 곳 · 가게는 곧 문을 열어요'; $('cardSize').hidden = true; resize(); return; }
  if (!r) { $('cardTitle').textContent = `${village}년생 마을`; $('cardLine').textContent = `집 ${houses.size}채 · 같은 달 아기들은 한 골목에 살아요`; $('cardSize').hidden = true; resize(); return; }
  const h = r.data, wi = weekInfo(h.due), info = myHouses.get(h.id);
  $('cardTitle').textContent = zone === 'room' && inRoom ? `${inRoom.data.nick}네 집 안` : `${h.nick}네 ${({ mushroom: '버섯집', cloud: '구름집', star: '별집', forest: '숲속집' })[h.style] || '집'}`;
  $('cardLine').innerHTML = '';
  $('cardLine').append(wi.left >= 0 ? `${wi.w}주 ${wi.d}일 · 만나기까지 ` : '예정일이 지났어요 · ');
  const b = document.createElement('b'); b.textContent = wi.left >= 0 ? ddayText(h.due) : '곧 만나요'; $('cardLine').append(b);
  if (info && info.is_mom) $('cardLine').append(h.closed ? ' · 닫힌 집' : ' · 눌러서 가족 초대');
  const sz = wi.left >= 0 && wi.w >= 7 ? sizeOf(wi.w) : null;
  $('cardSize').hidden = !sz; if (sz) $('cardSize').textContent = `이번 주 ${h.nick}${josa(h.nick, '는', '는')} ${sz}만큼 컸어요`;
  resize();
}

/* ---------- 실시간: 같은 곳(마을 또는 광장)에 지금 있는 사람들 ---------- */
let ch = null, chReady = false, lastPush = 0, lastSent = '', chName = '';
const peers = new Map();
const myKey = Math.random().toString(36).slice(2, 10);
function myState() {
  const p = me.g.position;
  return { n: myName.slice(0, 12), k: myLook, b: [...myHouses.values()].some(v => v.is_mom) ? 1 : 0, h: mainHouse || '', x: +p.x.toFixed(2), z: +p.z.toFixed(2), r: +me.g.rotation.y.toFixed(2), rm: zone === 'room' && inRoom ? inRoom.data.id : '', e: myEmote, es: emoteSeq, s: mySay, ss: saySeq, sw: swinging ? swinging.data.id : '' };
}
function pushMe(force) {
  if (!ch || !chReady || !me) return;
  const now = performance.now(); if (!force && now - lastPush < 200) return;
  const st = myState(), s = JSON.stringify(st); if (s === lastSent) return;
  lastPush = now; lastSent = s; ch.track(st).catch(() => {});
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
      seen.add(k); let v = peers.get(k);
      const fam = s.h && myHouses.has(s.h);
      if (!v || v.k !== s.k || v.name !== s.n) { if (v) dropPerson(v.p); const p = makePerson({ name: String(s.n || '이웃').slice(0, 12), look: s.k, belly: !!s.b, cls: fam ? 'fam' : '' }); p.g.position.set(s.x, 0, s.z); v = { p, k: s.k, name: s.n, es: s.es, ss: s.ss }; peers.set(k, v); }
      v.tx = s.x; v.tz = s.z; v.tr = s.r; v.rm = s.rm || ''; v.sw = s.sw || '';
      if (s.es !== v.es) { v.es = s.es; if (['wave', 'jump', 'heart', 'dance'].includes(s.e)) doEmote(v.p, s.e); }
      if (s.ss !== v.ss) { v.ss = s.ss; if (typeof s.s === 'string' && s.s) say(v.p, s.s.slice(0, 40)); }
    }
    for (const [k, v] of peers) if (!seen.has(k)) { dropPerson(v.p); peers.delete(k); }
  });
  c.on('broadcast', { event: 'gift' }, ({ payload }) => { if (payload && houses.has(payload.h)) reloadHouseItems(payload.h); });
  c.on('broadcast', { event: 'interior' }, ({ payload }) => { if (!payload) return; const r = houses.get(payload.h); if (!r) return; r.data.wall = String(payload.wall || 'cream'); r.data.floor = String(payload.floor || 'oak'); if (inRoom === r) dressRoom(r); });
  c.on('broadcast', { event: 'mail' }, ({ payload }) => { if (payload && myHouses.has(payload.h)) { const r = houses.get(payload.h); if (r) toast(`${r.data.nick}네 우편함에 새 편지가 왔어요`); } });
  c.on('broadcast', { event: 'house' }, () => loadVillage());
  c.subscribe(s => { if (ch === c && s === 'SUBSCRIBED') { chReady = true; lastSent = ''; pushMe(true); } });
}

/* ---------- 데이터 ---------- */
async function loadMine() {
  myHouses.clear(); mainHouse = null;
  if (!sb) return;
  const { data: s } = await sb.auth.getSession(); if (!s || !s.session) return;
  myUid = s.session.user.id;
  const { data } = await sb.from('bv_members').select('house_id,name,look,is_mom,created_at').eq('uid', myUid).order('created_at');
  (data || []).forEach(m => myHouses.set(m.house_id, { name: m.name, look: m.look, is_mom: m.is_mom }));
  const pref = store.get('bvMain');
  mainHouse = pref && myHouses.has(pref) ? pref : (data && data.length ? (data.find(m => m.is_mom) || data[0]).house_id : null);
  if (mainHouse) { const m = myHouses.get(mainHouse); myName = m.name || myName; myLook = LEGACY[m.look] || m.look || myLook; }
}
async function loadVillage() {
  if (!sb) return;
  const { data, error } = await sb.from('bv_houses').select('id,nick,due,village,lane,slot,style,is_demo,closed,wall,floor').eq('village', village).order('lane').order('slot').limit(1000);
  if (error) { toast('마을을 불러오지 못했어요. 새로고침해 주세요'); return; }
  const ids = new Set(data.map(h => h.id));
  for (const id of [...houses.keys()]) if (!ids.has(id)) removeHouse(id);
  const added = [];
  data.forEach(h => { if (houses.has(h.id)) { houses.get(h.id).data = h; return; } addHouse(h); added.push(h.id); });
  await loadYardItems(added);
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
    const look = lookStr(pickers.make); await sb.from('bv_members').update({ look }).eq('house_id', row.id).eq('uid', myUid);
    store.set('bvMain', row.id);
    await loadMine(); village = Number(due.slice(0, 4));
    await enterWorld(row.id, true);
    broadcast('house', {});
    setTimeout(() => { const r = houses.get(row.id); if (r) openShare(r); }, 900);
  } catch (err) { toast(errText(err, '집을 짓지 못했어요. 잠시 후 다시 해 주세요')); }
  finally { btn.disabled = false; btn.textContent = '집 짓기'; }
};
let inviteCode = null, invitePeek = null;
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
  $('jLine').textContent = wi.left >= 0 ? `${h.nick}${josa(h.nick, '는', '는')} 지금 ${wi.w}주예요. 만나기까지 ${ddayText(h.due)}. 놀러 가서 선물도 놓고 집도 같이 꾸며 주세요.` : `${h.nick}${josa(h.nick, '를', '를')} 곧 만나요. 놀러 가서 선물 하나 놓아 주세요.`;
  showScreen('join'); setTimeout(() => drawPreview(document.querySelector('.lookpick[data-for=join]'), pickers.join), 50); return true;
}
$('joinForm').onsubmit = async e => {
  e.preventDefault(); const btn = $('joinBtn'); btn.disabled = true; btn.textContent = '들어가는 중…';
  try {
    await ensureAuth();
    const name = clean($('jName').value.trim()).slice(0, 12), look = lookStr(pickers.join);
    const { data, error } = await sb.rpc('bv_join', { p_invite: inviteCode, p_name: name, p_look: look });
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
  showScreen('loading');
  await loadVillage();
  if (!me || me.look !== myLook || me.name !== myName) rebuildMe();
  leaveRoomNow(); zone = 'village';
  for (const id of myHouses.keys()) { const r = houses.get(id); if (r) { r.sign.material.map = signFor(r.data); r.sign.material.needsUpdate = true; } }
  const rec = houseId && houses.get(houseId);
  if (rec) { me.g.position.set(rec.pos.x + .8, 0, rec.pos.z + D / 2 + (first ? 5 : 8.6)); me.g.rotation.y = Math.PI; }
  else { me.g.position.set(0, 0, 33); me.g.rotation.y = Math.PI; }
  camYaw = 0; camSnap = true; showScreen(null); refreshCard();
  joinChannel('bv-' + village);
  if (!rec) setTimeout(() => toast('바닥을 톡 누르면 걸어가요. 화면을 끌면 돌아가요', 3600), 500);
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
let last = performance.now(), T = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now; T += dt;
  if (me) {
    // 입력은 화면 기준 → 카메라 방향으로 돌려서 월드 방향으로
    const ix = jx + ((keys.d || keys.arrowright) ? 1 : 0) - ((keys.a || keys.arrowleft) ? 1 : 0);
    const iz = jz + ((keys.s || keys.arrowdown) ? 1 : 0) - ((keys.w || keys.arrowup) ? 1 : 0);
    const cy = Math.cos(camYaw), sy = Math.sin(camYaw);
    let dx = ix * cy + iz * sy, dz = -ix * sy + iz * cy;
    const manual = Math.hypot(dx, dz) > .1;
    if (manual) { stopWalk(); stopSwing(); me.sit = false; }
    else if (walkTo) {
      dx = walkTo.x - me.g.position.x; dz = walkTo.z - me.g.position.z; const d = Math.hypot(dx, dz);
      if (d < .35) { stopWalk(); dx = dz = 0; }
      else { walkT += dt; if (d < walkBest - .25) { walkBest = d; walkT = 0; } if (walkT > .7) { stopWalk(); dx = dz = 0; } }
    }
    const moving = !swinging && Math.hypot(dx, dz) > .1 && stepMove(me, dx, dz, 5.5, dt);
    if (walkTo && !moving) stopWalk();
    animPerson(me, dt, moving);
    if (swinging) { swingT += dt; const a = Math.sin(swingT * 2.6) * .55; swinging.swing.rotation.x = a; me.g.position.set(swinging.pos.x + 3.1, .7, swinging.pos.z + D / 2 + 3.6 + Math.sin(a) * 1.45); me.g.rotation.y = 0; }
    if (marker.visible) { marker.material.opacity = .5 + Math.sin(T * 6) * .3; marker.scale.setScalar(1 + Math.sin(T * 6) * .08); }
    pushMe(false);
    const myRm = zone === 'room' && inRoom ? inRoom.data.id : '';
    for (const v of peers.values()) {
      const inPlazaArea = v.tx < PLAZA.x + 100 && v.tx > PLAZA.x - 100;
      const vis = v.rm === myRm && (zone === 'plaza') === inPlazaArea; v.p.g.visible = vis;
      const ddx = v.tx - v.p.g.position.x, ddz = v.tz - v.p.g.position.z, dist = Math.hypot(ddx, ddz);
      if (dist > 12) { v.p.g.position.x = v.tx; v.p.g.position.z = v.tz; }
      else if (dist > .05) { const k = Math.min(1, dt * 6); v.p.g.position.x += ddx * k; v.p.g.position.z += ddz * k; }
      let d = v.tr - v.p.g.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); if (v.p.emote !== 'dance') v.p.g.rotation.y += d * Math.min(1, dt * 8);
      animPerson(v.p, dt, dist > .15 && !v.sw);
      if (v.sw) { v.p.g.position.y = .7; const r = houses.get(v.sw); if (r) r.swing.rotation.x = Math.sin(T * 2.6) * .55; }
    }
    // 카메라: 내 뒤에서 따라오고, 끌면 돌아가요
    const p = me.g.position, far = (innerWidth < innerHeight ? 1.45 : 1) * zoom * (zone === 'room' ? .95 : 1);
    const dist = 10 * far, hgt = (6 * camTilt) * far + 1;
    camPos.set(p.x + Math.sin(camYaw) * dist, hgt, p.z + Math.cos(camYaw) * dist);
    if (camSnap) { camera.position.copy(camPos); camSnap = false; } else camera.position.lerp(camPos, .12);
    camLook.set(p.x, 1, p.z); camera.lookAt(camLook);
    sun.position.set(p.x - 12, 22, p.z + 10); sun.target.position.set(p.x, 0, p.z);
    if (zone === 'room') cutWalls();
    placeLabel(me.el, p.x, p.y + 2.05, p.z);
    for (const v of peers.values()) { if (v.p.g.visible) placeLabel(v.p.el, v.p.g.position.x, v.p.g.position.y + 2.05, v.p.g.position.z, 40); else v.p.el.style.display = 'none'; }
    for (const o of itemObjs) if (o.el) placeLabel(o.el, o.x, o.row.kind === 'balloon' ? 2.6 : 1.15, o.z, 16);
    target = nearTarget(); const show = !!target && sheetsClosed(); actBtn.hidden = !show; if (show && actBtn.textContent !== target.label) actBtn.textContent = target.label;
  }
  if (!reduce) {
    ducks.forEach(k => { k.a += dt * .3; k.d.position.set(POND.x + Math.cos(k.a) * k.r, .18 + Math.sin(T * 3 + k.r) * .02, POND.z + Math.sin(k.a) * k.r); k.d.rotation.y = -k.a; });
    clouds.forEach(c => { c.position.x += dt * .6; if (c.position.x > 110) c.position.x = -110; });
    butterflies.forEach(b => { const u = b.userData; u.a += dt * .8; b.position.set(u.cx + Math.cos(u.a) * u.r, 1.2 + Math.sin(u.a * 3) * .4, u.cz + Math.sin(u.a * 1.3) * u.r); b.children.forEach(w => { w.rotation.y = w.userData.s * (.3 + Math.abs(Math.sin(T * 14)) * 1.1); }); b.rotation.y = -u.a; });
    for (const r of houses.values()) if (r.g.userData.star) r.g.userData.star.rotation.y = Math.sin(T) * .3;
    if (plazaGroup && plazaGroup.userData.star) plazaGroup.userData.star.rotation.y = T * .6;
    RU.spin.rotation.y += dt * .5;
    for (const o of itemObjs) if (o.row.kind === 'balloon') o.g.position.y = Math.sin(T * 1.5 + o.x) * .08;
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
