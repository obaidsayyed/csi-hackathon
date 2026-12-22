import * as T from 'three'
import type { Island, Status } from '../types'
import { cream, gold, iron, oak, pine, trim, type Point } from './blocks'
import { circuit, roofPath, doorPath } from './scenery'

const { sin, cos, PI } = Math,
  tau = 2 * PI
const clamp = (n: number) => Math.min(1, Math.max(0, n))
const phase = (n: number) => n - Math.floor(n)
const ramp = (n: number) => {
  const t = clamp(n)
  return t * t * (3 - 2 * t)
}
const lerp = T.MathUtils.lerp
export interface MotionState {
  time: number
  belt: number
  engine: number
  lever: number
  preset: number
  running: boolean
  busy: boolean
  exportAge: number
  candidates: number[]
  results: Record<number, Status>
  findings: number[]
}
const cube = new T.BoxGeometry()
// Reuse transforms and two instance buffers per island. Effects have their own unlit palette.
export class MotionRig extends T.Group {
  private beam = this.makeBeam()
  private makeBeam() {
    const shape = new T.CylinderGeometry(1.64, 0.34, 7.25, 8, 1, true)
    shape.translate(0, 3.625, 0)
    shape.rotateX(PI / 2)
    const colors = []
    for (let i = 0; i < shape.attributes.position.count; i++) {
      const z = shape.attributes.position.getZ(i)
      colors.push(1, 0.92, 0.51, z > 4 ? 0 : 0.32)
    }
    shape.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
    const mat = new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
    })
    return new T.Mesh(shape, mat)
  }
  private solid = new T.InstancedMesh(cube, new T.MeshLambertMaterial({ flatShading: true }), 320)
  private light = new T.InstancedMesh(cube, new T.MeshBasicMaterial(), 256)
  private localMatrix = new T.Matrix4()
  private scaleVec = new T.Vector3()
  private quat = new T.Quaternion()
  private pos = new T.Vector3()
  private rot = new T.Euler()
  private colors = new Map<string, T.Color>()
  constructor(private island: Island) {
    super()
    this.add(this.solid, this.light)
    if (island === 'settings') {
      this.add(this.beam)
      this.beam.position.set(-1.87, 8.09, -1)
    }
    this.solid.castShadow = this.solid.receiveShadow = true
    for (const mesh of [this.solid, this.light]) {
      mesh.count = 0
      mesh.frustumCulled = false
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.setColorAt(0, new T.Color())
      mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
    }
  }
  private box = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    yaw = 0,
    tilt = 0,
    roll = 0,
    lit = false,
  ) => {
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return
    const mesh = lit ? this.light : this.solid
    this.quat.setFromEuler(this.rot.set(tilt, yaw, roll, 'YXZ'))
    this.localMatrix.compose(this.pos.set(x, y, z), this.quat, this.scaleVec.set(w, h, d))
    mesh.setMatrixAt(mesh.count, this.localMatrix)
    let color = this.colors.get(c)
    if (!color) {
      color = new T.Color(c)
      this.colors.set(c, color)
    }
    mesh.setColorAt(mesh.count++, color)
  }
  private glow = (x: number, y: number, z: number, s: number, c: string) =>
    this.box(x, y, z, s, s, s, c, 0, 0, 0, true)
  private edge = (a: Point, b: Point, r: number, c: string) => {
    const x = b[0] - a[0],
      y = b[1] - a[1],
      z = b[2] - a[2],
      l = Math.hypot(x, y, z)
    this.box(
      a[0] + x / 2,
      a[1] + y / 2,
      a[2] + z / 2,
      r,
      r,
      l + 0.02,
      c,
      Math.atan2(x, z),
      -Math.asin(y / l),
    )
  }
  update(s: MotionState) {
    this.solid.count = this.light.count = 0
    this[this.island](s)
    for (const mesh of [this.solid, this.light]) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }
  release() {
    this.beam.geometry.dispose()
    this.beam.material.dispose()
    for (const mesh of [this.solid, this.light]) {
      mesh.dispose()
      mesh.material.dispose()
    }
  }
  private gear(x: number, y: number, z: number, r: number, angle: number) {
    const k = this.box
    k(x, y, z, r * 1.55, r * 1.55, 0.18, '#3e3432', 0, 0, angle)
    for (let j = 0; j < 8; j++) {
      const a = angle + (j * PI) / 4
      k(x + r * cos(a) * 0.85, y + r * sin(a) * 0.85, z, r * 0.52, r * 0.45, 0.21, '#9c6336', 0, 0, a)
    }
    k(x, y, z + 0.12, r * 0.97, r * 0.97, 0.11, pine, 0, 0, angle)
    k(x, y, z + 0.21, r * 0.44, r * 0.44, 0.12, iron, 0, 0, -angle)
  }
  private fixes({ time: t, belt, running, results, candidates }: MotionState) {
    const k = this.box
    // Tread pitch and cog speed follow the same travelled distance as the packages.
    for (let i = 0; i < 20; i++) {
      const x = -1.68 + i * 0.42 + phase(belt / 0.42) * 0.42
      k(x, 1.24, 0.23, 0.378, 0.102, 1.59, i % 5 === 0 ? '#897d68' : '#675f58')
    }
    for (const x of [-1.48, 1.04, 3.56, 6.08]) this.gear(x, 0.93, 1.12, 0.39, -belt / 0.39)
    const period = 8.16,
      ids = candidates.length ? candidates : [0]
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i],
        p = phase((belt + 0.92) / period + i / ids.length)
      const x = -1.7 + p * period
      const lift = ramp(p / 0.105) * ramp((1 - p) / 0.105)
      const y = 1.3 + 0.022 * Math.abs(sin(x * 7.48))
      const status = results[id],
        c =
          status === 'passed'
            ? '#46ba57'
            : status === 'failed'
              ? '#e34b35'
              : status === 'unverified'
                ? '#99948b'
                : '#d88f45'
      const h = lift * 1.14
      k(x, y + h * 0.5, 0.23, 1.13, h, 1.12, c)
      k(x, y + h * 0.54, 0.23, 0.21, h * 0.96, 1.15, '#ffe1a6')
      k(x, y + h + 0.014, 0.23, 1.08, 0.034 * lift, 0.13, '#f4c080')
      k(x - 0.29, y + h * 0.61, 0.805, 0.32, 0.29 * lift, 0.022, '#fff6d4')
      for (let j = 0; j < Math.min(id, 3); j++)
        k(x - 0.38 + j * 0.087, y + h * 0.61, 0.824, 0.043, 0.17 * lift, 0.02, iron)
      if (status === 'passed' || status === 'failed') {
        const sign =
          status === 'passed'
            ? ['00001', '00010', '10100', '01000']
            : ['10001', '01010', '00100', '01010', '10001']
        sign.forEach((row, n) => {
          for (let j = 0; j < 5; j++)
            if (row[j] === '1')
              this.glow(
                x + (j - 2) * 0.14,
                y + h + (0.96 - n * 0.14) * lift,
                0.25,
                0.155 * lift,
                status === 'passed' ? '#80ff73' : '#ff4c39',
              )
        })
      }
    }
    // Scanner, moving inspection light and counter-rotating flywheel.
    const scan = 1.91 + 0.48 * sin(belt * 3.7)
    for (const z of [-0.64, 1.11]) {
      k(3.72, 1.94, z, 0.22, 1.94, 0.24, iron)
      k(3.72, 2.72, z, 0.32, 0.22, 0.32, pine)
      k(3.72, scan, z + 0.04, 0.29, 0.17, 0.33, running ? '#fff479' : '#51ffff', 0, 0, 0, true)
    }
    k(3.72, 2.96, 0.23, 0.48, 0.32, 2.28, '#564944')
    k(3.72, 2.78, 0.23, 0.19, 0.075, 1.61, '#82fff6', 0, 0, 0, true)
    for (let j = 0; j < 6; j++)
      this.glow(3.72, 1.48 + phase(belt * 0.73 + j / 6) * 1.16, 0.23, 0.072, '#bdffff')
    // A cam lifts the trip hammer. The short downstroke ends exactly on the billet.
    const u = phase(belt / 1.88 + 0.45)
    const angle = 0.06 + 1.04 * (ramp((u - 0.1) / 0.62) - ramp((u - 0.77) / 0.23))
    k(-5.94, 1.28, 1, 0.43, 2.56, 0.51, trim)
    k(-5.94, 2.62, 1, 0.67, 0.67, 0.78, iron)
    this.gear(-5.94, 2.62, 1.51, 0.48, -u * tau)
    k(-5.94 + 1.02 * cos(angle), 2.62 + 1.02 * sin(angle), 1, 2.43, 0.23, 0.29, oak, 0, 0, angle)
    k(-5.94 + 1.96 * cos(angle), 2.62 + 1.96 * sin(angle), 1, 0.83, 0.65, 0.77, '#474551', 0, 0, angle)
    k(
      -5.94 + 1.96 * cos(angle),
      2.62 + 1.96 * sin(angle),
      1.41,
      0.29,
      0.49,
      0.055,
      '#e9b254',
      0,
      0,
      angle,
    )
    k(-4, 2.39, 1, 1.45, 0.145, 0.57, u < 0.18 ? '#fff18a' : '#ff8137', 0, 0, 0, true)
    for (let j = 0; j < 18; j++) {
      const a = j * 2.399,
        v = u * 1.88
      const h = 2.49 + (3.4 + (j % 5) * 0.97) * v - 9.6 * v * v
      if (h < 1.88 || u > 0.49) continue
      this.glow(
        -4 + cos(a) * v * 3.14,
        h,
        1 + sin(a) * v * 2.97,
        0.145 * (1 - ramp((u - 0.11) / 0.37)),
        j % 3 ? '#ffd13d' : '#fff8b5',
      )
    }
    // Water, bubbles and pressure plates.
    k(-0.11, 1.84 + 0.026 * sin(t * 3), -2.16, 1.68, 0.1, 1.68, '#2faae1')
    for (let i = 0; i < 9; i++) {
      const v = phase(t * 0.65 + i * 0.37)
      const x = -0.11 + 0.58 * sin(i * 5.1 + v * 0.65),
        z = -2.16 + 0.56 * cos(i * 4)
      this.glow(x, 1.92 + v * 1.4, z, 0.16 * sin(PI * v), i % 2 ? '#b2efff' : '#75d6fa')
      if (i < 4) k(x, 1.924, z, 0.27 + 0.17 * sin(4 * t + i), 0.04, 0.11, '#d6faff')
    }
    k(-3.85, running ? 0.19 : 0.29, 3.74, 2.13, 0.14, 1.49, running ? '#77cedf' : '#c5bfb2')
    k(4.74, 0.29, 3.74, 2.13, 0.14, 1.49, '#fff06c')
    for (let i = 0; i < 4; i++) {
      const p = phase(t * 0.47 + i / 4)
      this.glow(
        4.74 + 0.93 * cos(i * 3.8),
        0.35 + p * 0.94,
        3.74 + 0.57 * sin(i * 4),
        0.156 * sin(PI * p),
        '#fffec4',
      )
    }
  }
  private signal(path: Point[], phaseTime: number, active = true) {
    let length = 0
    for (let i = 1; i < path.length; i++) {
      const [x, y, z] = path[i - 1],
        a = path[i][0] - x,
        b = path[i][1] - y,
        c = path[i][2] - z
      const n = Math.ceil(Math.hypot(a, b, c) / 0.36)
      for (let j = 0; j < n; j++) {
        const f = j / n
        const p = phase(phaseTime - (length + j) * 0.081)
        const energy = active ? Math.pow(1 - p, 3) : 0
        this.glow(
          x + a * f,
          y + b * f,
          z + c * f,
          0.162 + 0.195 * energy,
          !active
            ? '#863d38'
            : energy > 0.75
              ? '#fff5ad'
              : energy > 0.33
                ? '#ff9b2f'
                : energy > 0.1
                  ? '#ff4031'
                  : '#cd251d',
        )
      }
      length += n
    }
  }
  private settings({ time: t, engine, lever, preset, busy }: MotionState) {
    const k = this.box
    this.signal(circuit, engine * 0.76)
    for (let i = 0; i < 3; i++) {
      const x = 3 * i - 3,
        u = phase(engine * 0.76 - i * 0.702),
        lift = 0.18 * Math.pow(1 - u, 3)
      for (const z of [2.65, 3.34]) {
        k(x, 0.57 + lift / 2, z, 0.14, 0.51 + lift, 0.14, trim)
        this.glow(
          x,
          0.88 + lift,
          z,
          0.33 + lift * 0.63,
          u < 0.14 ? '#fff6ad' : u < 0.38 ? '#ff8925' : '#f03627',
        )
      }
      for (let j = 0; j < 3; j++) {
        const v = phase(u + j / 3)
        this.glow(
          x + 0.29 * sin(j * 5),
          1.1 + v * 0.92,
          3 + 0.23 * cos(j * 3),
          0.115 * sin(v * PI),
          '#ff982f',
        )
      }
    }
    // The actual switch position always follows the user's offline selection.
    const a = lever
    k(4 - 0.61 * sin(a), 1.2 + 0.61 * cos(a), 1, 0.21, 1.22, 0.22, oak, 0, 0, a)
    k(4 - 1.2 * sin(a), 1.2 + 1.2 * cos(a), 1, 0.46, 0.44, 0.45, '#ee4124', 0, 0, a)
    k(3.76, 1.61, -2, 0.15, 0.11, 0.78, cream, preset + 0.105 * sin(engine * 4))
    for (let i = 0; i < 2; i++)
      this.glow(
        4.56,
        1.26,
        1 - i * 3,
        0.21 + 0.046 * sin(engine * 4 + i),
        i === 0 && lever > 0 ? '#a6ff72' : '#ff5837',
      )
    // Rotating lantern behind the watchtower railing.
    const theta = engine * 1.59
    this.beam.rotation.set(0.062, theta, 0, 'YXZ')
    k(-1.87, 6.84, -1, 0.36, 0.92, 0.36, iron)
    k(-1.87, 7.52, -1, 1.65, 0.18, 1.65, trim, theta)
    k(-1.87, 8.65, -1, 1.61, 0.16, 1.61, trim, theta)
    k(-1.87, 8.1, -1, 1.27, 1, 1.27, '#ffad24', theta, 0, 0, true)
    for (let j = 0; j < 4; j++) {
      const q = theta + (j * PI) / 2
      k(
        -1.87 + 0.62 * cos(q) + 0.62 * sin(q),
        8.07,
        -1 + 0.62 * cos(q) - 0.62 * sin(q),
        0.15,
        1.13,
        0.15,
        iron,
        q,
      )
      k(
        -1.87 + 0.66 * sin(q),
        8.12,
        -1 + 0.66 * cos(q),
        0.7,
        0.74,
        0.12,
        j % 2 ? '#ffea84' : '#fffbd1',
        q,
        0,
        0,
        true,
      )
    }
    k(-1.87, 4.26, 1.07, 0.64, 1.36, 0.05, sin(theta * 2) > 0.54 ? '#fff0a7' : '#ffb144', 0, 0, 0, true)
    const flag = busy ? '#ffbb36' : lever > 0 ? '#139284' : '#d64b2f'
    k(-1.87, 12.64, -1, 0.13, 2.01, 0.13, trim)
    this.glow(-1.87, 13.68, -1, 0.25, '#ffdb6d')
    for (let i = 0; i < 12; i++) {
      const f = i / 12,
        wave = sin(4 * t - f * 5)
      k(
        -1.73 + i * 0.168,
        13.07 + 0.14 * wave * f,
        -1 + 0.4 * f * cos(4 * t - f * 5),
        0.205,
        0.89 - 0.54 * f,
        0.133,
        flag,
        0.62 * f * wave,
      )
    }
  }
  private dashboard({ time: t, findings, busy }: MotionState) {
    const k = this.box
    if (findings.includes(2)) {
      const signal = t * (busy ? 1.91 : 0.83)
      this.signal(doorPath, signal)
      this.signal(roofPath, signal + 0.29)
    }
    for (const [id, x, y, z, r, c] of [
      [2, 2.63, 0.08, 4.02, 0.91, '#432315'],
      [3, 4.95, 0.04, 4.5, 0.64, '#843ba5'],
      [4, 2.98, 8.96, 1.76, 0.73, gold],
    ] as const) {
      if (!findings.includes(id)) continue
      const cycle = t * 1.09 + id * 3.1,
        step = cycle * 5.5
      const cx = x + 0.36 * sin(cycle),
        cz = z + 0.13 * cos(cycle * 1.6),
        h = y + r * (0.53 + 0.055 * sin(2 * step))
      k(cx, h + 0.08, cz - 0.34 * r, 1.2 * r, 0.85 * r, r, c)
      k(cx, h, cz + 0.37 * r, 0.87 * r, 0.72 * r, 0.62 * r, c)
      for (const side of [-1, 1]) {
        for (let j = 0; j < 4; j++) {
          const a = step + j * PI + (side * PI) / 2
          const mid: Point = [cx + side * r, h + 0.26 * r, cz + (0.42 - 0.33 * j + 0.078 * sin(a)) * r]
          this.edge([cx + side * 0.28 * r, h, cz + (0.25 - 0.2 * j) * r], mid, 0.134 * r, c)
          this.edge(
            mid,
            [
              cx + side * (1.38 + 0.15 * cos(a)) * r,
              y + (0.068 + 0.21 * Math.max(0, sin(a))) * r,
              cz + (0.8 - 0.65 * j) * r,
            ],
            0.13 * r,
            c,
          )
        }
        k(
          cx + side * 0.21 * r,
          h + 0.06,
          cz + 0.704 * r,
          0.21 * r,
          0.172 * r,
          0.08 * r,
          c === gold ? iron : '#ff341f',
          0,
          0,
          0,
          true,
        )
      }
      if (id === 4) {
        const hover = 0.19 * sin(t * 2.88)
        ;['11110', '10011', '00011', '00110', '00100', '00000', '00100'].forEach((row, i) => {
          for (let j = 0; j < 5; j++)
            if (row[j] === '1') {
              const xx = cx - 0.53 + j * 0.24,
                yy = 11 - i * 0.24 + hover
              k(xx, yy, cz + 0.36, 0.32, 0.32, 0.3, trim)
              k(xx, yy, cz + 0.45, 0.25, 0.25, 0.19, '#ffe048', 0, 0, 0, true)
            }
        })
      }
    }
    if (findings.includes(1)) {
      const drift = 0.37 * sin(t * 1.94)
      for (let j = 0; j < 5; j++) {
        const x = -2.37 + j * 0.32 + drift
        const offset = 0.112 * sin(t * 7 - j)
        k(
          x,
          0.31 + offset * 0.62,
          4.54 + offset,
          0.38,
          j === 0 || j === 4 ? 0.36 : 0.56,
          0.69,
          '#9a9ea2',
        )
        k(x, 0.17, 4.54 + offset, 0.12, 0.26, 1.01, iron)
      }
      for (const x of [-2.44, -2.25])
        k(x + drift, 0.33 + 0.062 * sin(t * 7), 4.92 + 0.112 * sin(t * 7), 0.084, 0.097, 0.06, '#211c1b')
    }
    for (let i = 0; i < 5; i++) {
      const h = 0.45 + 0.18 * sin(t * 7.9 + i) + 0.17 * sin(t * 5.1 - i * 2.17)
      k(
        7.32 + i * 0.16,
        0.48 + h / 2,
        1.03,
        0.148,
        h,
        0.14,
        i % 2 ? '#ff4a0d' : '#ffc62d',
        0,
        0,
        0,
        true,
      )
    }
    for (let i = 0; i < 8; i++) {
      const p = phase(t * 0.61 + i / 8)
      this.glow(7.5 + 0.43 * sin(i * 7 + p * 3), 5.05 + 2.1 * p, -1 + 0.6 * p, 0.13 * (1 - p), '#ffb62e')
    }
    for (const x of [-2.49, 4.88]) this.glow(x, 3.86, 2.94, 0.31 + 0.036 * sin(t * 4 + x), '#ffcc4d')
  }
  private reports({ time: t, exportAge }: MotionState) {
    const k = this.box
    const turn = 0.15 + (PI - 0.3) * ramp((phase(t * 0.41) - 0.27) / 0.66)
    for (let i = 0; i < 7; i++) {
      const f = (i + 0.5) / 7,
        a = turn + 0.34 * sin(turn) * cos(PI * f)
      k(-0.63 + f * cos(a), 1.24 + f * sin(a), 3.58, 0.18, 0.04, 1.09, cream, 0, 0, a)
    }
    // Loose reports float from the writing desk into the crate on a successful export.
    const pulse = Math.max(0, 1 - exportAge / 2)
    for (let i = 0; i < 4; i++) {
      const v = (exportAge - i * 0.16) / 1.25
      if (v <= 0 || v >= 1) continue
      const x = lerp(-0.63, 4.22, ramp(v)),
        z = lerp(3.58, 2.08, v)
      k(x, 1.35 + 2 * v + 3.53 * sin(PI * v), z, 0.85, 0.063, 1.1, '#fffbe8', v * 2, v * 3.4, v * 1.8)
    }
    for (let j = 0; j < 6; j++) {
      const a = t * 2.21 + j * 1.77
      k(
        3.3 + j * 0.37,
        3.24 + 0.18 * sin(a) + pulse * 0.34,
        1.98 + 0.24 * cos(j * 1.26),
        0.85,
        1.01,
        0.16,
        '#fff9db',
        0,
        0,
        0.22 * sin(a * 0.68),
      )
    }
    const y = 1.66 + 0.16 * sin(t * 3.63) + pulse * 0.18
    k(4.22, y, 3.75, 0.42, 0.82, 0.16, '#c4ff62', 0, 0, 0, true)
    for (let i = 0; i < 4; i++)
      k(4.22, y - 0.31 - i * 0.16, 3.75, 1.28 - i * 0.32, 0.167, 0.17, '#c4ff62', 0, 0, 0, true)
    for (let i = 0; i < 13; i++) {
      const p = phase(t * 0.43 + i / 13),
        a = i * 2.4 + p
      this.glow(
        4.22 + 1.29 * sin(a),
        3 + p * 1.97,
        2.08 + 1.24 * cos(a),
        (0.114 + pulse * 0.12) * sin(p * PI),
        i % 2 ? '#e7ff98' : '#fff6b8',
      )
    }
  }
}
