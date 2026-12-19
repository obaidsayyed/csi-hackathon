import * as T from 'three'
export type Point = [number, number, number]
export const oak = '#b07740',
  trim = '#61381d',
  pine = '#e8ac5e',
  rock = '#939294',
  iron = '#514c4c',
  cream = '#ffdfa2',
  gold = '#ffc220',
  red = '#fa3824'
export type Grain = 'tile' | 'wood' | 'grass' | 'soil' | 'stone' | 'leaf' | 'plain' | 'cloud'
export class Blocks {
  seed = 514
  random() {
    this.seed = (this.seed * 16807) % 2147483647
    return this.seed / 2147483647
  }
  items = new Map<Grain, { m: T.Matrix4; c: T.Color }[]>()
  box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    grain: Grain = 'tile',
    ry = 0,
    rx = 0,
    rz = 0,
  ) => {
    const m = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')),
      new T.Vector3(w, h, d),
    )
    if (!this.items.has(grain)) this.items.set(grain, [])
    this.items.get(grain)!.push({ m, c: new T.Color(color) })
  }
  line = (start: Point, end: Point, size: number, color: string, grain: Grain = 'plain') => {
    const a = new T.Vector3(...start),
      b = new T.Vector3(...end),
      v = b.clone().sub(a)
    this.box(
      ...a.lerp(b, 0.5).toArray(),
      size,
      size,
      v.length() + 0.025,
      color,
      grain,
      Math.atan2(v.x, v.z),
      -Math.asin(v.y / v.length()),
    )
  }
  dotted = (points: Point[], color = red) => {
    points.slice(1).forEach((p, i) => {
      const a = new T.Vector3(...points[i]),
        b = new T.Vector3(...p),
        n = Math.ceil(a.distanceTo(b) / 0.36)
      for (let j = 0; j < n; j++)
        this.box(
          ...a
            .clone()
            .lerp(b, j / n)
            .toArray(),
          0.185,
          0.17,
          0.185,
          color,
          'plain',
        )
    })
  }
}
export function texture(kind: Grain) {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const ctx = c.getContext('2d')!,
    rng = new Blocks()
  function px(x: number, y: number, w: number, h: number, v: number) {
    ctx.fillStyle = 'rgb(' + [v, v, v].join(',') + ')'
    ctx.fillRect(x, y, w, h)
  }
  px(0, 0, 32, 32, 241)
  const n = kind === 'wood' ? 1 : 2
  for (let y = 0; y < 32; y += n)
    for (let x = 0; x < 32; x += n) {
      const r = rng.random()
      const value =
        kind === 'leaf'
          ? 155 + r * 100
          : kind === 'wood'
            ? 211 + r * 43
            : kind === 'stone' || kind === 'soil'
              ? 190 + r * 65
              : 218 + r * 37
      px(x, y, n, n, value)
    }
  if (kind === 'wood')
    for (let i = 0; i < 42; i++)
      px(
        (rng.random() * 32) | 0,
        (rng.random() * 32) | 0,
        (2 + rng.random() * 13) | 0,
        1,
        175 + rng.random() * 80,
      )
  if (kind === 'stone') {
    for (let i = 0; i < 4; i++) {
      px(0, i * 8, 32, 1, 151)
      px(6 + (i % 2) * 14, i * 8, 1, 8, 157)
    }
  }
  if (kind === 'tile' || kind === 'wood') {
    px(0, 31, 32, 1, 162)
    px(0, 0, 32, 1, 255)
    px(0, 0, 1, 32, 250)
    px(31, 0, 1, 32, 191)
  }
  const map = new T.CanvasTexture(c)
  map.magFilter = T.NearestFilter
  map.minFilter = T.NearestMipmapLinearFilter
  map.colorSpace = T.SRGBColorSpace
  return map
}
export function tree(b: Blocks, x: number, z: number, s = 1, y = 0) {
  const box = (
    dx: number,
    h: number,
    dz: number,
    w: number,
    t: number,
    d: number,
    c: string,
    g: Grain,
  ) => b.box(x + dx * s, y + h * s, z + dz * s, w * s, t * s, d * s, c, g)
  box(0, 1.6, 0, 0.68, 3.2, 0.68, trim, 'wood')
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      if (i * j && b.random() < 0.45) continue
      box(
        i,
        3.1 + b.random() * 0.45,
        j,
        1.3,
        1.55,
        1.32,
        ['#498827', '#669c2c', '#3b762b'][Math.floor(b.random() * 3)],
        'leaf',
      )
    }
  box(0.1, 4.25, 0.1, 2, 1.18, 2, '#74aa31', 'leaf')
  box(0.35, 4.94, 0, 1.15, 0.5, 1.3, '#89bb40', 'leaf')
}
export function land(b: Blocks, r: number, d: number, kind: string) {
  const small = r < 5
  for (let x = -r; x <= r; x++)
    for (let z = -d; z <= d; z++) {
      const dist = Math.pow(Math.abs(x / (r + 0.32)), 3) + Math.pow(Math.abs(z / (d + 0.32)), 3)
      if (dist > 1 + 0.08 * b.random()) continue
      const path = small
        ? false
        : kind === 'dashboard'
          ? Math.abs(z - Math.round(x * 0.4)) < 1.35 ||
            (Math.abs(x + 5) < 1 && z > 0) ||
            (z === -3 && x > 0)
          : Math.abs(z - 2) < 1.1 || Math.abs(x + 2) < 1.1
      const depth = Math.max(1, Math.round((1 - dist) * r * 0.49 + b.random() * 1.6))
      const grass = ['#95bc47', '#a4c956', '#8cbb49', '#91bd3e'][Math.floor(b.random() * 4)]
      b.box(x, -0.19, z, 1.003, 0.38, 1.003, path ? '#daa65b' : grass, 'grass')
      b.box(x, -0.88, z, 1, 1, 1, b.random() < 0.5 ? '#98613c' : '#ae7044', 'soil')
      for (let i = 0; i < depth; i++)
        b.box(
          x,
          -1.88 - i,
          z,
          1,
          1,
          1,
          ['#76747a', '#87858a', '#68656b', '#969393'][Math.floor(b.random() * 4)],
          'soil',
        )
      if (!path && dist > 0.5 && b.random() < 0.37) {
        if (b.random() < 0.32) {
          b.box(x, 0.18, z, 0.06, 0.36, 0.06, '#4c9026')
          b.box(x, 0.39, z, 0.33, 0.13, 0.33, b.random() < 0.6 ? '#fffbea' : '#ff5433')
          b.box(x, 0.49, z, 0.15, 0.1, 0.15, gold)
        } else
          for (let i = 0; i < 4; i++) {
            const h = 0.15 + b.random() * 0.42
            b.box(
              x + b.random() * 0.55,
              h / 2,
              z + b.random() * 0.44,
              0.09,
              h,
              0.095,
              i % 2 ? '#689a30' : '#8cbc27',
            )
          }
      }
    }
  if (small) tree(b, 0, 0, 1.2)
}
export function fence(b: Blocks, x: number, z: number, n: number, dx = 1, dz = 0) {
  for (let i = 0; i <= n; i++) {
    const a = x + i * dx,
      c = z + i * dz
    b.box(a, 0.54, c, 0.19, 1.08, 0.19, oak, 'wood')
    b.box(a, 1.1, c, 0.22, 0.08, 0.22, pine)
    if (i) for (const y of [0.38, 0.82]) b.line([a - dx, y, c - dz], [a, y, c], 0.12, oak, 'wood')
  }
}
export function crate(b: Blocks, x: number, y: number, z: number, s = 1, chest = false) {
  const k = b.box
  k(x, y + s * 0.46, z, s, 0.92 * s, 0.91 * s, oak, 'wood')
  for (const h of [0.08, 0.68, 0.9])
    k(x, y + s * h, z, s * 1.04, 0.072 * s, 0.94 * s, chest ? iron : trim)
  for (const i of [-1, 1])
    k(x + i * 0.44 * s, y + 0.48 * s, z, 0.089 * s, 0.86 * s, 0.96 * s, chest ? iron : pine)
  if (chest) k(x, y + 0.57 * s, z + 0.49 * s, 0.18 * s, 0.29 * s, 0.11 * s, gold)
  else
    b.line(
      [x - 0.38 * s, y + 0.13 * s, z + 0.47 * s],
      [x + 0.38 * s, y + 0.81 * s, z + 0.47 * s],
      0.078 * s,
      pine,
    )
}
export function shelf(b: Blocks, x: number, y: number, z: number, levels: number, w = 2) {
  const k = b.box
  k(x, y + levels * 0.375, z, w, levels * 0.75, 0.38, trim, 'wood')
  for (let j = 0; j < levels; j++) {
    for (let i = 0; i < Math.floor(w / 0.2); i++) {
      const h = 0.36 + b.random() * 0.3,
        a = x - w / 2 + 0.11 + i * 0.2
      k(
        a,
        y + 0.1 + j * 0.75 + h * 0.5,
        z + 0.22,
        0.17,
        h,
        0.24,
        ['#bd4934', '#236b77', '#eba732', '#31487f', '#689035'][(b.random() * 5) | 0],
      )
      k(a, y + 0.21 + j * 0.75, z + 0.351, 0.17, 0.05, 0.026, cream)
    }
    k(x, y + j * 0.75 + 0.04, z + 0.15, w + 0.08, 0.11, 0.54, oak, 'wood')
  }
  k(x, y + levels * 0.75, z + 0.1, w + 0.08, 0.16, 0.59, pine, 'wood')
}
export function table(b: Blocks, x: number, y: number, z: number, w = 2.4) {
  b.box(x, y + 0.91, z, w, 0.18, 1.32, pine, 'wood')
  for (const i of [-1, 1])
    for (const j of [-1, 1])
      b.box(x + i * (w / 2 - 0.19), y + 0.42, z + j * 0.49, 0.18, 0.85, 0.18, trim, 'wood')
}
export function spider(b: Blocks, x: number, y: number, z: number, c: string, s: number) {
  const at = (a: number, h: number, d: number): Point => [x + a * s, y + h * s, z + d * s]
  const k = b.box
  k(...at(0, 0.59, -0.34), 1.2 * s, 0.85 * s, s, c)
  k(...at(0, 0.5, 0.37), 0.87 * s, 0.72 * s, 0.62 * s, c)
  for (const i of [-1, 1]) {
    for (let j = 0; j < 4; j++) {
      const p = at(i * 1, 0.77, 0.42 - 0.33 * j)
      b.line(at(i * 0.3, 0.45, 0.25 - 0.2 * j), p, 0.135 * s, c)
      b.line(p, at(i * 1.4, 0.05, 0.8 - 0.65 * j), 0.128 * s, c)
    }
    k(...at(i * 0.21, 0.56, 0.704), 0.21 * s, 0.17 * s, 0.07 * s, c === gold ? iron : '#ff1400', 'plain')
  }
}
export function anvil(b: Blocks, x: number, z: number, s: number) {
  for (const [y, w, h, d] of [
    [0.19, 1.6, 0.38, 1.2],
    [0.55, 1, 0.46, 0.78],
    [0.94, 1.5, 0.32, 0.91],
    [1.31, 2.25, 0.52, 1.02],
  ])
    b.box(x, y * s, z, w * s, h * s, d * s, iron, 'tile')
}
