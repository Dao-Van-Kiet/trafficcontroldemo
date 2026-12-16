// ============================================================
//  Mini Motorways Web - 20 Days = 4 Mins + Top-Right Day HUD
// ============================================================

const PALETTE = {
  pink: { main: '#ff6fae', top: '#ff93c4', dark: '#bd367a' },
  blue: { main: '#26c6f9', top: '#5adcff', dark: '#1f74b0' },
  red: { main: '#f2434f', top: '#ff6a72', dark: '#a81e34' },
  purple: { main: '#8f8bd0', top: '#aeaaea', dark: '#5a5798' }
};
const COLOR_KEYS = Object.keys(PALETTE);

const COLS = 26;
const ROWS = 15;
const CELL = 48;
const W_PX = COLS * CELL;
const H_PX = ROWS * CELL;

const BG = '#fcbd5c';
const BLOB = '#f6963f';
const ROAD = '#474b61';
const ROAD_EDGE = '#262a3b';
const BRIDGE_EDGE = '#0b0d14';

// Sông hẹp (21px -> rộng 42px < 1 ô 48px) => 1 cầu bắc trọn qua sông
const RIVER_HALF = 21;

// 20 ngày kéo dài đúng 4 phút (240 giây) => 1 ngày = 12 giây
const DAYS_PER_CHOICE = 20;
const DAY_DURATION = 12.0; // 20 * 12s = 240s (4 phút)
const OVERLOAD_LIMIT = 60.0;

// ---------- Âm thanh Web Audio API ----------
let soundOn = true;
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function beep(freq, type = 'sine', dur = 0.08, vol = 0.06) {
  if (!soundOn) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  gain.gain.setValueAtTime(vol, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + dur);
}

// ---------- Tạo 3 Màn Sông Ngẫu Nhiên ----------
function chaikin(p, n) {
  let cur = p;
  for (let k = 0; k < n; k++) {
    const out = [cur[0]];
    for (let i = 0; i < cur.length - 1; i++) {
      const a = cur[i];
      const b = cur[i + 1];
      out.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
      out.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
    }
    out.push(cur[cur.length - 1]);
    cur = out;
  }
  return cur;
}

function generateRiverBranches(mapIndex) {
  const jx = (Math.random() - 0.5) * 2.2;
  const jy = (Math.random() - 0.5) * 1.4;
  const toPts = (raw) =>
    chaikin(
      raw.map(([x, y]) => ({ x: (x + 0.5) * CELL, y: (y + 0.5) * CELL })),
      3
    );

  if (mapIndex === 1) {
    // Màn 2: Bán đảo vòng cung nhô lên từ cạnh dưới
    const peakY = 6.2 + (Math.random() - 0.5) * 1.6;
    const centerX = 14.5 + jx;
    const loopRaw = [
      [centerX - 3.6, 15.8],
      [centerX - 3.1, 11.5],
      [centerX - 1.8, peakY + 1.8],
      [centerX + 0.4, peakY],
      [centerX + 2.2, peakY + 2.2],
      [centerX + 2.8, 11.2],
      [centerX + 2.6, 15.8]
    ];
    return [toPts(loopRaw)];
  }

  if (mapIndex === 2) {
    // Màn 3: Ngã ba sông rẽ nhánh chữ Y
    const forkX = 7.4 + jx * 0.7;
    const forkY = 8.4 + jy;
    const mainStream = [
      [10.2 + jx, -1.0],
      [9.4 + jx, 3.2],
      [forkX, forkY],
      [5.4 + jx * 0.6, 12.2],
      [3.6 + jx * 0.5, 16.0]
    ];
    const sideBranch = [
      [forkX, forkY],
      [forkX + 1.4, forkY + 1.8],
      [forkX + 1.9, 12.6],
      [forkX + 2.1, 16.0]
    ];
    return [toPts(mainStream), toPts(sideBranch)];
  }

  // Màn 1: Sông chéo
  const diagRaw = [
    [23.5 + jx, -1.2],
    [20.2 + jx, 2.8],
    [17.4 + jx, 6.4],
    [14.6 + jx, 9.4],
    [12.2 + jx, 12.2],
    [10.8 + jx, 16.0]
  ];
  return [toPts(diagRaw)];
}

function distToSeg(px, py, a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy || 1;
  let t = ((px - a.x) * dx + (py - a.y) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + t * dx), py - (a.y + t * dy));
}

function isWaterOnBranches(px, py, branches) {
  for (const pts of branches) {
    for (let i = 0; i < pts.length - 1; i++) {
      if (distToSeg(px, py, pts[i], pts[i + 1]) < RIVER_HALF) return true;
    }
  }
  return false;
}

// ---------- Tiện ích tọa độ ----------
const keyOf = (x, y) => `${x},${y}`;
const parseKey = (k) => {
  const [x, y] = k.split(',').map(Number);
  return { x, y };
};
const centerOf = (c) => ({ x: (c.x + 0.5) * CELL, y: (c.y + 0.5) * CELL });
const midOf = (a, b) => ({
  x: ((a.x + b.x) / 2 + 0.5) * CELL,
  y: ((a.y + b.y) / 2 + 0.5) * CELL
});
const edgeKey = (a, b) => {
  const first = a.x < b.x || (a.x === b.x && a.y < b.y);
  return first ? `${a.x},${a.y}|${b.x},${b.y}` : `${b.x},${b.y}|${a.x},${a.y}`;
};
const quad = (a, c, b, t) => {
  const u = 1 - t;
  return {
    x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
    y: u * u * a.y + 2 * u * t * c.y + t * t * b.y
  };
};

// ============================================================
//  CLASS WORLD
// ============================================================
class World {
  constructor(mapIndex = 0) {
    this.mapIndex = mapIndex;
    this.riverBranches = generateRiverBranches(mapIndex);
    this.settings = { roadW: 26, carW: 8, carL: 15, speed: 85 };

    this.edges = new Set();
    this.houses = [];
    this.depots = [];
    this.cars = [];
    this.score = 0;

    this.totalRoads = 0;
    this.totalBridges = 0;
    this.roadsLeft = 0;
    this.bridgesLeft = 0;
    this.nextId = 1;

    this.occ = new Array(COLS * ROWS).fill(null);
    this.adj = new Map();
    this.water = [];
    this.geo = { path: new Path2D(), bridge: new Path2D(), ticks: [] };

    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const c = centerOf({ x, y });
        this.water.push(isWaterOnBranches(c.x, c.y, this.riverBranches));
      }
    }
    this.rebuild();
  }

  inBounds(c) {
    return c.x >= 0 && c.y >= 0 && c.x < COLS && c.y < ROWS;
  }
  isWaterCell(c) {
    return this.water[c.y * COLS + c.x];
  }
  occAt(c) {
    return this.inBounds(c) ? this.occ[c.y * COLS + c.x] : null;
  }
  degree(c) {
    return this.adj.get(keyOf(c.x, c.y))?.length ?? 0;
  }

  countBridgeSpans(edgeSet) {
    const waterAdj = new Map();
    const addNode = (k) => {
      if (!waterAdj.has(k)) waterAdj.set(k, []);
    };

    for (const e of edgeSet) {
      const [ka, kb] = e.split('|');
      const a = parseKey(ka);
      const b = parseKey(kb);
      const wa = this.isWaterCell(a);
      const wb = this.isWaterCell(b);

      if (wa) addNode(ka);
      if (wb) addNode(kb);
      if (wa && wb) {
        waterAdj.get(ka).push(kb);
        waterAdj.get(kb).push(ka);
      }
    }

    let spans = 0;
    const visited = new Set();
    for (const start of waterAdj.keys()) {
      if (visited.has(start)) continue;
      spans++;
      const q = [start];
      visited.add(start);
      while (q.length) {
        const curr = q.shift();
        for (const nxt of waterAdj.get(curr)) {
          if (!visited.has(nxt)) {
            visited.add(nxt);
            q.push(nxt);
          }
        }
      }
    }
    return spans;
  }

  recalcResources() {
    this.roadsLeft = this.totalRoads - this.edges.size;
    this.bridgesLeft = this.totalBridges - this.countBridgeSpans(this.edges);
  }

  canPlaceHouse(c) {
    if (c.x < 1 || c.y < 1 || c.x >= COLS - 1 || c.y >= ROWS - 1) return false;
    return !this.isWaterCell(c) && !this.occAt(c) && this.degree(c) === 0;
  }

  addHouse(x, y, color) {
    if (!this.canPlaceHouse({ x, y })) return false;
    this.houses.push({
      id: this.nextId++,
      x,
      y,
      color,
      hasCar: true,
      noRoute: true,
      dir: null
    });
    this.rebuild();
    return true;
  }

  canPlaceDepot(x, y, w, h) {
    for (let j = -1; j <= h; j++) {
      for (let i = -1; i <= w; i++) {
        const c = { x: x + i, y: y + j };
        if (i >= 0 && i < w && j >= 0 && j < h) {
          if (!this.inBounds(c) || this.isWaterCell(c) || this.occAt(c) || this.degree(c) > 0) {
            return false;
          }
        } else if (this.inBounds(c) && this.occAt(c)) {
          return false;
        }
      }
    }
    return true;
  }

  addDepot(x, y, color, shape = 'small') {
    const w = shape === 'large' ? 3 : 2;
    const h = 2;
    const maxPins = shape === 'large' ? 7 : 4;
    if (!this.canPlaceDepot(x, y, w, h)) return false;

    this.depots.push({
      id: this.nextId++,
      x,
      y,
      w,
      h,
      color,
      shape,
      pins: 1,
      maxPins,
      overloadTimer: 0,
      pulse: 0
    });
    this.rebuild();
    return true;
  }

  spawnRandomHouse(color) {
    const candidates = [];
    for (let y = 1; y < ROWS - 1; y++) {
      for (let x = 1; x < COLS - 1; x++) {
        if (this.canPlaceHouse({ x, y })) candidates.push({ x, y });
      }
    }
    if (!candidates.length) return false;
    const pos = candidates[Math.floor(Math.random() * candidates.length)];
    return this.addHouse(pos.x, pos.y, color);
  }

  spawnRandomDepot(color, shape = 'small') {
    const w = shape === 'large' ? 3 : 2;
    const h = 2;
    const candidates = [];
    for (let y = 1; y < ROWS - h - 1; y++) {
      for (let x = 1; x < COLS - w - 1; x++) {
        if (this.canPlaceDepot(x, y, w, h)) candidates.push({ x, y });
      }
    }
    if (!candidates.length) return false;
    const pos = candidates[Math.floor(Math.random() * candidates.length)];
    return this.addDepot(pos.x, pos.y, color, shape);
  }

  canConnect(a, b) {
    if (!this.inBounds(a) || !this.inBounds(b)) return false;
    if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) !== 1) return false;
    const k = edgeKey(a, b);
    if (this.edges.has(k)) return true;

    const oa = this.occAt(a);
    const ob = this.occAt(b);
    if (oa && ob) return false;
    if (oa?.kind === 'house' && this.degree(a) > 0) return false;
    if (ob?.kind === 'house' && this.degree(b) > 0) return false;

    if (this.roadsLeft <= 0) return false;

    const testEdges = new Set(this.edges);
    testEdges.add(k);
    if (this.countBridgeSpans(testEdges) > this.totalBridges) return false;

    return true;
  }

  connect(a, b) {
    if (!this.canConnect(a, b)) return false;
    const k = edgeKey(a, b);
    if (this.edges.has(k)) return true;

    const prevBridges = this.bridgesLeft;
    this.edges.add(k);
    this.recalcResources();

    if (this.bridgesLeft < prevBridges) {
      beep(280, 'triangle', 0.08, 0.08);
    } else {
      beep(360 + Math.random() * 60, 'sine', 0.05, 0.05);
    }
    this.rebuild();
    return true;
  }

  disconnectCell(c) {
    const ns = [...(this.adj.get(keyOf(c.x, c.y)) ?? [])];
    if (!ns.length) return false;

    ns.forEach((n) => this.edges.delete(edgeKey(c, n)));
    this.recalcResources();
    beep(210, 'sine', 0.06, 0.05);
    this.rebuild();
    return true;
  }

  rebuild() {
    this.occ.fill(null);
    this.houses.forEach((h) => (this.occ[h.y * COLS + h.x] = { kind: 'house', house: h }));
    this.depots.forEach((d) => {
      for (let j = 0; j < d.h; j++) {
        for (let i = 0; i < d.w; i++) {
          this.occ[(d.y + j) * COLS + d.x + i] = { kind: 'depot', depot: d };
        }
      }
    });

    this.adj.clear();
    this.edges.forEach((e) => {
      const [ka, kb] = e.split('|');
      const a = parseKey(ka);
      const b = parseKey(kb);
      if (!this.adj.has(ka)) this.adj.set(ka, []);
      if (!this.adj.has(kb)) this.adj.set(kb, []);
      this.adj.get(ka).push(b);
      this.adj.get(kb).push(a);
    });

    const path = new Path2D();
    const bridge = new Path2D();
    const ticks = [];
    const segs = [];

    this.adj.forEach((ns, k) => {
      const cc = parseKey(k);
      const c = centerOf(cc);
      if (ns.length === 2) {
        const a = midOf(cc, ns[0]);
        const b = midOf(cc, ns[1]);
        segs.push({ a, c, b, curved: a.x !== b.x && a.y !== b.y });
      } else {
        ns.forEach((n) => {
          const m = midOf(cc, n);
          segs.push({ a: m, c: { x: (m.x + c.x) / 2, y: (m.y + c.y) / 2 }, b: c, curved: false });
        });
      }
    });

    segs.forEach((s) => {
      path.moveTo(s.a.x, s.a.y);
      path.quadraticCurveTo(s.c.x, s.c.y, s.b.x, s.b.y);
      const N = s.curved ? 10 : 6;
      const samples = [];
      const flags = [];
      for (let i = 0; i <= N; i++) {
        const p = quad(s.a, s.c, s.b, i / N);
        samples.push(p);
        flags.push(isWaterOnBranches(p.x, p.y, this.riverBranches));
      }
      let inRun = false;
      for (let i = 0; i <= N; i++) {
        if (flags[i]) {
          if (!inRun) bridge.moveTo(samples[i].x, samples[i].y);
          else bridge.lineTo(samples[i].x, samples[i].y);
          inRun = true;
        } else inRun = false;

        if (i > 0 && flags[i] !== flags[i - 1]) {
          const p0 = samples[i - 1];
          const p1 = samples[i];
          const dx = p1.x - p0.x;
          const dy = p1.y - p0.y;
          const l = Math.hypot(dx, dy) || 1;
          ticks.push({ x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2, nx: -dy / l, ny: dx / l });
        }
      }
    });
    this.geo = { path, bridge, ticks };

    this.houses.forEach((h) => {
      const ns = this.adj.get(keyOf(h.x, h.y));
      h.dir = ns && ns.length ? ns[0] : null;
      h.noRoute = !this.findRouteToDepot(h, null);
    });

    this.cars = this.cars.filter((c) => {
      const valid = c.edges.every((e) => this.edges.has(e));
      if (!valid && c.house) c.house.hasCar = true;
      return valid;
    });
  }

  findRouteToDepot(house, targetDepotId = null) {
    const startK = keyOf(house.x, house.y);
    if (!this.adj.has(startK)) return null;
    const prev = new Map();
    const seen = new Set([startK]);
    const q = [startK];

    while (q.length) {
      const k = q.shift();
      for (const n of this.adj.get(k) ?? []) {
        const nk = keyOf(n.x, n.y);
        if (seen.has(nk)) continue;
        const o = this.occAt(n);
        if (o) {
          if (
            o.kind === 'depot' &&
            o.depot.color === house.color &&
            (targetDepotId === null || o.depot.id === targetDepotId)
          ) {
            prev.set(nk, k);
            const out = [];
            let cur = nk;
            while (cur) {
              out.push(parseKey(cur));
              cur = prev.get(cur);
            }
            return out.reverse();
          }
          continue;
        }
        seen.add(nk);
        prev.set(nk, k);
        q.push(nk);
      }
    }
    return null;
  }

  buildRoute(nodes) {
    const R = this.settings.roadW / 4;
    const P = nodes.map(centerOf);
    const n = P.length;
    const d = [];
    const off = [];
    for (let i = 0; i < n - 1; i++) {
      const dx = Math.sign(P[i + 1].x - P[i].x);
      const dy = Math.sign(P[i + 1].y - P[i].y);
      d.push({ x: dx, y: dy });
      off.push({ x: -dy * R, y: dx * R });
    }
    const pts = [];
    const push = (p) => {
      const l = pts[pts.length - 1];
      if (!l || Math.hypot(l.x - p.x, l.y - p.y) > 0.01) pts.push(p);
    };
    push({ x: P[0].x + off[0].x, y: P[0].y + off[0].y });
    for (let i = 1; i < n - 1; i++) {
      const mi = { x: (P[i - 1].x + P[i].x) / 2 + off[i - 1].x, y: (P[i - 1].y + P[i].y) / 2 + off[i - 1].y };
      const mo = { x: (P[i].x + P[i + 1].x) / 2 + off[i].x, y: (P[i].y + P[i + 1].y) / 2 + off[i].y };
      const straight = d[i - 1].x === d[i].x && d[i - 1].y === d[i].y;
      push(mi);
      if (!straight) {
        const ctrl = { x: P[i].x + off[i - 1].x + off[i].x, y: P[i].y + off[i - 1].y + off[i].y };
        for (let k = 1; k < 8; k++) push(quad(mi, ctrl, mo, k / 8));
      }
      push(mo);
    }
    push({ x: P[n - 1].x + off[n - 2].x, y: P[n - 1].y + off[n - 2].y });
    const cum = [0];
    for (let i = 1; i < pts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    }
    return { pts, cum, total: cum[cum.length - 1] };
  }

  dispatchCars() {
    const sortedDepots = [...this.depots].sort((a, b) => b.overloadTimer - a.overloadTimer || b.pins - a.pins);

    for (const depot of sortedDepots) {
      if (depot.pins <= 0) continue;

      const incomingCount = this.cars.filter(
        (c) => c.depot && c.depot.id === depot.id && c.state === 'to_depot'
      ).length;

      if (incomingCount >= depot.pins) continue;

      for (const h of this.houses) {
        if (h.color === depot.color && h.hasCar && !h.noRoute) {
          const nodes = this.findRouteToDepot(h, depot.id);
          if (!nodes || nodes.length < 2) continue;

          const r = this.buildRoute(nodes);
          const start = r.pts[0];
          if (this.cars.some((c) => Math.hypot(c.x - start.x, c.y - start.y) < 18)) continue;

          const edges = [];
          for (let i = 0; i < nodes.length - 1; i++) edges.push(edgeKey(nodes[i], nodes[i + 1]));

          h.hasCar = false;
          this.cars.push({
            id: this.nextId++,
            color: h.color,
            house: h,
            depot,
            nodes,
            state: 'to_depot',
            pts: r.pts,
            cum: r.cum,
            total: r.total,
            s: 0,
            i: 0,
            v: 0,
            x: start.x,
            y: start.y,
            a: 0,
            edges
          });
          break;
        }
      }
    }
  }

  update(dt) {
    const { speed, carL, carW } = this.settings;
    this.dispatchCars();
    this.depots.forEach((d) => (d.pulse = Math.max(0, d.pulse - dt * 2.2)));

    const finished = [];
    for (const c of this.cars) {
      let target = speed;
      const fx = Math.cos(c.a);
      const fy = Math.sin(c.a);
      for (const o of this.cars) {
        if (o === c) continue;
        const dx = o.x - c.x;
        const dy = o.y - c.y;
        if (dx * dx + dy * dy > 1400) continue;
        const f = dx * fx + dy * fy;
        const lat = Math.abs(-dx * fy + dy * fx);
        if (f > 0 && f < carL + 7 && lat < carW + 2) {
          const align = Math.cos(o.a - c.a);
          if (align > 0.9 || (align > 0.4 && o.id < c.id)) {
            target = 0;
            break;
          }
        }
      }

      c.v += (target - c.v) * Math.min(1, dt * 10);
      c.s = Math.min(c.total, c.s + c.v * dt);
      while (c.i < c.pts.length - 2 && c.cum[c.i + 1] < c.s) c.i++;

      const p0 = c.pts[c.i];
      const p1 = c.pts[c.i + 1];
      const segL = c.cum[c.i + 1] - c.cum[c.i] || 1;
      const t = Math.max(0, Math.min(1, (c.s - c.cum[c.i]) / segL));
      c.x = p0.x + (p1.x - p0.x) * t;
      c.y = p0.y + (p1.y - p0.y) * t;

      const na = Math.atan2(p1.y - p0.y, p1.x - p0.x);
      let da = na - c.a;
      while (da > Math.PI) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      c.a = c.s < 1 ? na : c.a + da * Math.min(1, dt * 14);

      if (c.s >= c.total - 0.5) finished.push(c);
    }

    for (const c of finished) {
      if (c.state === 'to_depot') {
        if (c.depot && c.depot.pins > 0) {
          c.depot.pins--;
          c.depot.pulse = 1;
          if (c.depot.pins < c.depot.maxPins) {
            c.depot.overloadTimer = 0;
          }
          this.score++;
          beep(740, 'sine', 0.08, 0.06);
        }
        const returnNodes = [...c.nodes].reverse();
        const r = this.buildRoute(returnNodes);
        c.state = 'to_house';
        c.pts = r.pts;
        c.cum = r.cum;
        c.total = r.total;
        c.s = 0;
        c.i = 0;
      } else {
        if (c.house) c.house.hasCar = true;
        this.cars = this.cars.filter((item) => item !== c);
      }
    }
  }
}

// ============================================================
//  RENDERER (Vector render.ts)
// ============================================================
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function blob(ctx, pts) {
  ctx.fillStyle = BLOB;
  ctx.strokeStyle = BLOB;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 60;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function tree(ctx, x, y) {
  const dots = [
    [0, 0, 11],
    [14, 6, 10],
    [4, 16, 9]
  ];
  ctx.fillStyle = 'rgba(120,40,0,.25)';
  dots.forEach(([dx, dy, r]) => {
    ctx.beginPath();
    ctx.arc(x + dx + 6, y + dy + 8, r, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = '#c62a4d';
  dots.forEach(([dx, dy, r]) => {
    ctx.beginPath();
    ctx.arc(x + dx, y + dy, r, 0, Math.PI * 2);
    ctx.fill();
  });
}

function drawPin(ctx, x, y, r, fill = '#fff') {
  ctx.beginPath();
  ctx.arc(x, y - r * 0.6, r, Math.PI * 0.82, Math.PI * 0.18);
  ctx.lineTo(x, y + r * 1.2);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#2b2e42';
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(x, y - r * 0.6, r * 0.36, 0, Math.PI * 2);
  ctx.fillStyle = '#2b2e42';
  ctx.fill();
}

function drawHouse(ctx, h) {
  const c = centerOf(h);
  const p = PALETTE[h.color];
  const s = 27;

  ctx.fillStyle = 'rgba(110,45,0,.24)';
  rr(ctx, c.x - s / 2 + 7, c.y - s / 2 + 11, s, s, 5);
  ctx.fill();

  if (h.dir) {
    const dx = h.dir.x - h.x;
    const dy = h.dir.y - h.y;
    ctx.fillStyle = p.dark;
    rr(ctx, c.x + dx * (s / 2) - 4 + 2 * dx, c.y + dy * (s / 2) - 4 + 2 * dy + 3, 8, 8, 2);
    ctx.fill();
  }

  ctx.fillStyle = p.dark;
  rr(ctx, c.x - s / 2, c.y - s / 2 + 7, s, s, 5);
  ctx.fill();

  ctx.fillStyle = p.main;
  rr(ctx, c.x - s / 2, c.y - s / 2, s, s, 5);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,.18)';
  rr(ctx, c.x - s / 2 + 3, c.y - s / 2 + 3, s - 6, s / 2 - 3, 3);
  ctx.fill();
}

function depotRect(d) {
  const inset = 5;
  return {
    x: d.x * CELL + inset,
    y: d.y * CELL + inset,
    w: d.w * CELL - inset * 2,
    h: d.h * CELL - inset * 2
  };
}

function drawDepotBody(ctx, d) {
  const r = depotRect(d);
  const sz = Math.min(r.w, r.h) - 20;
  const bx = r.x + 10;
  const by = r.y + (r.h - sz) / 2;
  const p = PALETTE[d.color];

  if (d.shape === 'large') {
    const cx = bx + sz / 2;
    const cy = by + sz / 2;
    const rad = sz / 2 + 2;

    ctx.fillStyle = 'rgba(0,0,0,.24)';
    ctx.beginPath();
    ctx.arc(cx + 5, cy + 8, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.dark;
    ctx.beginPath();
    ctx.arc(cx + 3, cy + 6, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.main;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = p.top;
    ctx.beginPath();
    ctx.arc(cx, cy, rad - 6, 0, Math.PI * 2);
    ctx.fill();

    if (d.pulse > 0) {
      ctx.fillStyle = `rgba(255,255,255,${d.pulse * 0.65})`;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }

    for (let i = 0; i < d.pins; i++) {
      const row = i < 4 ? 0 : 1;
      const col = i < 4 ? i : i - 4;
      const countInRow = row === 0 ? Math.min(4, d.pins) : d.pins - 4;
      const px = cx + (col - (countInRow - 1) / 2) * 14;
      const py = cy + (row === 0 ? -7 : 10);
      drawPin(ctx, px, py, 5.2);
    }
  } else {
    ctx.fillStyle = 'rgba(0,0,0,.22)';
    rr(ctx, bx + 6, by + 8, sz, sz, 10);
    ctx.fill();

    ctx.fillStyle = p.dark;
    rr(ctx, bx + 4, by + 7, sz, sz, 10);
    ctx.fill();

    ctx.fillStyle = p.main;
    rr(ctx, bx, by, sz, sz, 10);
    ctx.fill();

    ctx.fillStyle = p.top;
    rr(ctx, bx + 6, by + 6, sz - 12, sz - 12, 7);
    ctx.fill();

    if (d.pulse > 0) {
      ctx.fillStyle = `rgba(255,255,255,${d.pulse * 0.65})`;
      rr(ctx, bx, by, sz, sz, 10);
      ctx.fill();
    }

    for (let i = 0; i < d.pins; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const px = bx + sz / 2 + (col - 0.5) * 18;
      const py = by + sz / 2 + (row - 0.5) * 18 + 3;
      drawPin(ctx, px, py, 5.8);
    }
  }

  ctx.strokeStyle = 'rgba(255,255,255,.2)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  const xx = bx + sz + 14;
  const cy = r.y + r.h / 2;
  ctx.moveTo(xx, cy + 12);
  ctx.lineTo(xx + 14, cy - 2);
  ctx.moveTo(xx + 4, cy + 18);
  ctx.lineTo(xx + 18, cy + 4);
  ctx.stroke();

  if (d.overloadTimer > 0) {
    const timerX = r.x + r.w / 2;
    const timerY = r.y - 12;
    const ratio = Math.min(1, d.overloadTimer / OVERLOAD_LIMIT);
    const remainSec = Math.ceil(OVERLOAD_LIMIT - d.overloadTimer);

    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(timerX, timerY, 15, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(timerX, timerY, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.stroke();

    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(remainSec, timerX, timerY);
  }
}

function renderWorld(ctx, w, ui) {
  const { roadW, carW, carL } = w.settings;
  ctx.clearRect(0, 0, W_PX, H_PX);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1. Nền vàng & mảng đồi + cây
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W_PX, H_PX);
  blob(ctx, [[0, 0], [250, 0], [150, 130], [0, 250]]);
  blob(ctx, [[0, 330], [40, 350], [30, 430], [0, 440]]);
  blob(ctx, [[640, H_PX], [680, 600], [780, 570], [880, 640], [920, H_PX]]);
  blob(ctx, [[1130, 0], [W_PX, 0], [W_PX, 70], [1180, 90]]);
  tree(ctx, 50, 80);
  tree(ctx, 660, 640);
  tree(ctx, 1190, 24);

  // 2. Sông
  const riverPath = new Path2D();
  w.riverBranches.forEach((pts) => {
    pts.forEach((p, i) => (i ? riverPath.lineTo(p.x, p.y) : riverPath.moveTo(p.x, p.y)));
  });

  ctx.lineCap = 'round';
  ctx.strokeStyle = '#f8eedb';
  ctx.lineWidth = RIVER_HALF * 2 + 16;
  ctx.stroke(riverPath);

  ctx.strokeStyle = '#8fd0d0';
  ctx.lineWidth = RIVER_HALF * 2;
  ctx.stroke(riverPath);

  ctx.strokeStyle = 'rgba(255,255,255,.22)';
  ctx.lineWidth = RIVER_HALF * 2 - 12;
  ctx.stroke(riverPath);

  // 3. Bóng đổ đường & bãi đỗ
  ctx.save();
  ctx.translate(9, 12);
  ctx.strokeStyle = 'rgba(70,30,0,.2)';
  ctx.lineWidth = roadW + 6;
  ctx.stroke(w.geo.path);
  ctx.restore();

  ctx.save();
  ctx.translate(12, 16);
  ctx.lineCap = 'butt';
  ctx.strokeStyle = 'rgba(0,60,90,.32)';
  ctx.lineWidth = roadW + 6;
  ctx.stroke(w.geo.bridge);
  ctx.restore();
  ctx.lineCap = 'round';

  ctx.fillStyle = 'rgba(70,30,0,.2)';
  w.depots.forEach((d) => {
    const r = depotRect(d);
    rr(ctx, r.x + 12, r.y + 15, r.w, r.h, d.shape === 'large' ? 28 : 16);
    ctx.fill();
  });

  // 4. Viền đường & bãi đỗ
  ctx.strokeStyle = ROAD_EDGE;
  ctx.lineWidth = roadW + 6;
  ctx.stroke(w.geo.path);

  ctx.lineCap = 'butt';
  ctx.strokeStyle = BRIDGE_EDGE;
  ctx.lineWidth = roadW + 6;
  ctx.stroke(w.geo.bridge);
  ctx.lineCap = 'round';

  ctx.fillStyle = ROAD_EDGE;
  w.depots.forEach((d) => {
    const r = depotRect(d);
    rr(ctx, r.x - 3, r.y - 3, r.w + 6, r.h + 6, d.shape === 'large' ? 30 : 17);
    ctx.fill();
  });

  // 5. Ruột đường & bãi đỗ
  ctx.strokeStyle = ROAD;
  ctx.lineWidth = roadW;
  ctx.stroke(w.geo.path);

  ctx.fillStyle = ROAD;
  w.depots.forEach((d) => {
    const r = depotRect(d);
    rr(ctx, r.x, r.y, r.w, r.h, d.shape === 'large' ? 27 : 14);
    ctx.fill();
  });

  // Vạch chắn đầu cầu
  ctx.strokeStyle = BRIDGE_EDGE;
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'butt';
  w.geo.ticks.forEach((t) => {
    const h = (roadW + 6) / 2;
    ctx.beginPath();
    ctx.moveTo(t.x - t.nx * h, t.y - t.ny * h);
    ctx.lineTo(t.x + t.nx * h, t.y + t.ny * h);
    ctx.stroke();
  });
  ctx.lineCap = 'round';

  // 6. Tòa nhà
  w.depots.forEach((d) => drawDepotBody(ctx, d));

  // 7. Nhà
  w.houses.forEach((h) => drawHouse(ctx, h));

  // 8. Xe
  w.cars.forEach((c) => {
    const p = PALETTE[c.color];
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.a);
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    rr(ctx, -carL / 2 + 2, -carW / 2 + 3, carL, carW, carW * 0.35);
    ctx.fill();

    ctx.fillStyle = p.main;
    rr(ctx, -carL / 2, -carW / 2, carL, carW, carW * 0.35);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,.35)';
    rr(ctx, carL * 0.08, -carW / 2 + 1.2, carL * 0.26, carW - 2.4, 1.5);
    ctx.fill();
    ctx.restore();
  });

  // 9. Bong bóng báo chưa nối đường
  w.houses.forEach((h) => {
    if (!h.noRoute) return;
    const c = centerOf(h);
    const bob = Math.sin(ui.t * 4 + h.id) * 3;
    ctx.save();
    ctx.translate(c.x, c.y - 30 + bob);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = PALETTE[h.color].dark;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE[h.color].main;
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // 10. Khung chọn ô khi di chuột
  if (ui.hover) {
    const h = ui.hover;
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(h.x * CELL + 3, h.y * CELL + 3, CELL - 6, CELL - 6);
    ctx.setLineDash([]);
  }
}

// ============================================================
//  ĐIỀU KHIỂN TOÀN MÀN HÌNH, CHU KỲ 20 NGÀY = 4 PHÚT & MENU ESC
// ============================================================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const dpr = Math.min(2, window.devicePixelRatio || 1);
canvas.width = W_PX * dpr;
canvas.height = H_PX * dpr;

let selectedMap = 0;
let world = new World(selectedMap);
let ui = { hover: null, t: 0 };
let isPaused = true;
let isGameOver = false;
let elapsedTime = 0;
let dayNumber = 1;
let lastChoiceDay = 0;
let lastSpawnCheck = 0;
let lastDemandCheck = 0;

function updateHUD() {
  document.getElementById('stat-roads').textContent = world.roadsLeft;
  document.getElementById('stat-bridges').textContent = world.bridgesLeft;
  document.getElementById('stat-day').textContent = dayNumber;
}

// ---------- Quản lý Menu Tạm dừng (Esc) ----------
const pauseOverlay = document.getElementById('pause-overlay');
const pauseMainList = document.getElementById('pause-main-list');
const pauseGuideView = document.getElementById('pause-guide-view');
const choiceOverlay = document.getElementById('choice-overlay');
const gameoverOverlay = document.getElementById('gameover-overlay');

function openPauseMenu() {
  if (isGameOver || !choiceOverlay.classList.contains('hidden')) return;
  isPaused = true;
  pauseMainList.classList.remove('hidden');
  pauseGuideView.classList.add('hidden');
  pauseOverlay.classList.remove('hidden');
}

function closePauseMenu() {
  pauseOverlay.classList.add('hidden');
  isPaused = false;
}

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') {
    e.preventDefault();
    if (!pauseOverlay.classList.contains('hidden')) {
      closePauseMenu();
    } else {
      openPauseMenu();
    }
  }
});

document.getElementById('menu-resume').addEventListener('click', closePauseMenu);

document.getElementById('menu-restart').addEventListener('click', () => {
  pauseOverlay.classList.add('hidden');
  startNewGame(selectedMap);
});

document.getElementById('menu-guide').addEventListener('click', () => {
  pauseMainList.classList.add('hidden');
  pauseGuideView.classList.remove('hidden');
});

document.getElementById('menu-guide-back').addEventListener('click', () => {
  pauseGuideView.classList.add('hidden');
  pauseMainList.classList.remove('hidden');
});

document.getElementById('menu-sound').addEventListener('click', (e) => {
  soundOn = !soundOn;
  e.target.textContent = soundOn ? 'Tắt âm lượng' : 'Bật âm lượng';
  if (soundOn) beep(520, 'sine', 0.08, 0.06);
});

// ---------- Màn hình 2 lựa chọn (Mở đầu & Sau mỗi 20 ngày) ----------
function showTwoChoices(isStart) {
  isPaused = true;
  const title = document.getElementById('choice-title');
  const desc = document.getElementById('choice-desc');
  const startMapRow = document.getElementById('start-map-row');
  const opt1 = document.getElementById('option-1');
  const opt2 = document.getElementById('option-2');

  choiceOverlay.classList.remove('hidden');

  if (isStart) {
    startMapRow.classList.remove('hidden');
    title.textContent = 'Mini Motorways';
    desc.textContent = 'Chọn màn chơi và gói khởi đầu:';
    opt1.innerHTML = 'Gói Cân Bằng<small>+50 Ô đường · +2 Cầu</small>';
    opt2.innerHTML = 'Gói Mở Rộng<small>+70 Ô đường · +1 Cầu</small>';

    opt1.onclick = () => {
      world.totalRoads = 50;
      world.totalBridges = 2;
      world.recalcResources();
      beginPlay();
    };
    opt2.onclick = () => {
      world.totalRoads = 70;
      world.totalBridges = 1;
      world.recalcResources();
      beginPlay();
    };
  } else {
    startMapRow.classList.add('hidden');
    title.textContent = `Cột mốc Ngày ${dayNumber}`;
    desc.textContent = 'Chọn gói hạ tầng tiếp tế cho chặng tiếp theo:';
    opt1.innerHTML = 'Gói Vượt Sông<small>+40 Ô đường · +1 Cầu</small>';
    opt2.innerHTML = 'Gói Đường Dài<small>+60 Ô đường</small>';

    opt1.onclick = () => {
      world.totalRoads += 40;
      world.totalBridges += 1;
      world.recalcResources();
      choiceOverlay.classList.add('hidden');
      isPaused = false;
      beep(620, 'triangle', 0.12, 0.08);
      updateHUD();
    };
    opt2.onclick = () => {
      world.totalRoads += 60;
      world.recalcResources();
      choiceOverlay.classList.add('hidden');
      isPaused = false;
      beep(620, 'triangle', 0.12, 0.08);
      updateHUD();
    };
  }
}

document.querySelectorAll('#start-map-row .text-item').forEach((btn) => {
  btn.addEventListener('click', () => {
    const m = Number(btn.dataset.map);
    selectedMap = m;
    document.querySelectorAll('#start-map-row .text-item').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    world = new World(m);
  });
});

function beginPlay() {
  choiceOverlay.classList.add('hidden');
  const firstColor = COLOR_KEYS[Math.floor(Math.random() * COLOR_KEYS.length)];
  world.spawnRandomDepot(firstColor, 'small');
  world.spawnRandomHouse(firstColor);
  world.spawnRandomHouse(firstColor);

  isPaused = false;
  beep(540, 'triangle', 0.15, 0.08);
  updateHUD();
}

function startNewGame(mapIdx = selectedMap) {
  selectedMap = Number(mapIdx);
  document.querySelectorAll('#start-map-row .text-item').forEach((btn) => {
    btn.classList.toggle('active', Number(btn.dataset.map) === selectedMap);
  });

  world = new World(selectedMap);
  elapsedTime = 0;
  dayNumber = 1;
  lastChoiceDay = 0;
  lastSpawnCheck = 0;
  lastDemandCheck = 0;
  isGameOver = false;
  gameoverOverlay.classList.add('hidden');
  updateHUD();
  showTwoChoices(true);
}

function handleSpawningAndOverload(dt) {
  elapsedTime += dt;

  // Cập nhật số ngày (1 ngày = 12 giây => 20 ngày = 240 giây = 4 phút)
  dayNumber = Math.floor(elapsedTime / DAY_DURATION) + 1;

  // Mỗi 20 ngày (Ngày 21, 41, 61... tức vừa tròn 20, 40, 60 ngày trôi qua) sẽ mở bảng lựa chọn
  const completedDays = Math.floor(elapsedTime / DAY_DURATION);
  if (completedDays > 0 && completedDays % DAYS_PER_CHOICE === 0 && completedDays !== lastChoiceDay) {
    lastChoiceDay = completedDays;
    showTwoChoices(false);
    return;
  }

  // Sinh thêm yêu cầu định kỳ
  if (elapsedTime - lastDemandCheck >= 7.6) {
    lastDemandCheck = elapsedTime;
    if (world.depots.length > 0) {
      const target = world.depots[Math.floor(Math.random() * world.depots.length)];
      if (target.pins < target.maxPins) {
        target.pins++;
        beep(440, 'sine', 0.05, 0.04);
      }
    }
  }

  // Sinh thêm nhà / tòa nhà mới
  if (elapsedTime - lastSpawnCheck >= 21) {
    lastSpawnCheck = elapsedTime;
    const activeColors = [...new Set(world.depots.map((d) => d.color))];

    if (activeColors.length < COLOR_KEYS.length && Math.random() < 0.45) {
      const unused = COLOR_KEYS.filter((c) => !activeColors.includes(c));
      const newColor = unused[Math.floor(Math.random() * unused.length)];
      if (world.spawnRandomDepot(newColor, 'small')) {
        world.spawnRandomHouse(newColor);
      }
    } else if (activeColors.length > 0) {
      const color = activeColors[Math.floor(Math.random() * activeColors.length)];
      if (Math.random() < 0.25 && world.depots.length < 7) {
        const shape = Math.random() < 0.5 ? 'large' : 'small';
        world.spawnRandomDepot(color, shape);
      } else {
        world.spawnRandomHouse(color);
      }
    }
  }

  // Kiểm tra quá tải 60 giây
  for (const d of world.depots) {
    if (d.pins >= d.maxPins) {
      d.overloadTimer += dt;
      if (d.overloadTimer >= OVERLOAD_LIMIT) {
        triggerGameOver(d);
        return;
      }
    } else {
      d.overloadTimer = 0;
    }
  }
}

function triggerGameOver(depot) {
  isGameOver = true;
  beep(140, 'sawtooth', 0.45, 0.12);

  const typeName = depot.shape === 'large' ? 'Nhà tròn lớn (7 yêu cầu)' : 'Nhà vuông nhỏ (4 yêu cầu)';
  document.getElementById('gameover-reason').textContent =
    `${typeName} màu ${depot.color.toUpperCase()} đầy yêu cầu suốt 60 giây không có xe xử lý.`;
  document.getElementById('final-days').textContent = dayNumber;
  document.getElementById('final-score').textContent = world.score;

  const storageKey = `mm_scores_map_${selectedMap}`;
  const scores = JSON.parse(localStorage.getItem(storageKey) || '[]');
  scores.push({
    score: world.score,
    days: dayNumber,
    date: new Date().toLocaleDateString('vi-VN')
  });
  scores.sort((a, b) => b.score - a.score);
  const top5 = scores.slice(0, 5);
  localStorage.setItem(storageKey, JSON.stringify(top5));

  document.getElementById('high-scores').innerHTML = top5
    .map((item, i) => `<div>#${i + 1} · ${item.score} chuyến · Ngày ${item.days || 1} (${item.date})</div>`)
    .join('');

  gameoverOverlay.classList.remove('hidden');
}

document.getElementById('btn-play-again').addEventListener('click', () => startNewGame(selectedMap));

// ---------- Thao tác chuột vẽ (Chuột trái) & xóa (Chuột phải) ----------
let dragState = null;

function cellFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  const x = ((e.clientX - r.left) / r.width) * W_PX;
  const y = ((e.clientY - r.top) / r.height) * H_PX;
  return {
    x: Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL))),
    y: Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL)))
  };
}

function walkAndConnect(from, to) {
  let cur = { ...from };
  let guard = 0;
  while ((cur.x !== to.x || cur.y !== to.y) && guard++ < 60) {
    const dx = to.x - cur.x;
    const dy = to.y - cur.y;
    const next =
      Math.abs(dx) >= Math.abs(dy)
        ? { x: cur.x + Math.sign(dx), y: cur.y }
        : { x: cur.x, y: cur.y + Math.sign(dy) };
    if (!world.connect(cur, next)) return to;
    cur = next;
  }
  return cur;
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  if (isPaused || isGameOver) return;
  const c = cellFromEvent(e);
  canvas.setPointerCapture(e.pointerId);

  const isErase = e.button === 2;
  dragState = { last: c, mode: isErase ? 'erase' : 'road' };

  if (isErase) {
    world.disconnectCell(c);
    updateHUD();
  }
});

canvas.addEventListener('pointermove', (e) => {
  const c = cellFromEvent(e);
  ui.hover = c;
  if (!dragState || isPaused || isGameOver) return;

  if (dragState.mode === 'road') {
    dragState.last = walkAndConnect(dragState.last, c);
  } else {
    if (c.x !== dragState.last.x || c.y !== dragState.last.y) {
      world.disconnectCell(c);
      dragState.last = c;
    }
  }
  updateHUD();
});

canvas.addEventListener('pointerup', () => (dragState = null));
canvas.addEventListener('pointercancel', () => (dragState = null));
canvas.addEventListener('pointerleave', () => (ui.hover = null));

// ---------- Vòng lặp 60 FPS ----------
let lastTime = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  ui.t += dt;

  if (!isPaused && !isGameOver) {
    handleSpawningAndOverload(dt);
    world.update(dt);
    updateHUD();
  }

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderWorld(ctx, world, ui);
  requestAnimationFrame(loop);
}

startNewGame(0);
requestAnimationFrame(loop);