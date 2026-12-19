import {
  Blocks,
  anvil,
  crate,
  cream,
  fence,
  gold,
  iron,
  land,
  oak,
  pine,
  red,
  rock,
  shelf,
  spider,
  table,
  tree,
  trim,
} from './blocks'
import type { Island } from '../types'
import { bridges } from './islands'
export function terrain(id: Island) {
  const b = new Blocks(),
    big = id === 'dashboard'
  land(b, big ? 9 : 7, big ? 7 : 6, id)
  if (big) {
    tree(b, -7, -2, 1.06)
    tree(b, 6, -4, 0.93)
    tree(b, -8, 1, 0.63)
    fence(b, -8, 2, 3, 0, 1)
    fence(b, 4, 6, 3)
    fence(b, 8, 1, 2, 0, 1)
  } else {
    tree(b, -5, -3, 1.05)
    fence(b, -6, 3, 3)
    fence(b, 4, 4, 2)
    if (id !== 'settings') tree(b, 5, -4, 0.78)
  }
  return b
}
function cottage(b: Blocks) {
  const k = b.box
  // Three exposed levels and a half-timbered rear wall.
  k(0, 1, -1.55, 9.9, 2, 3.2, rock, 'stone')
  k(0, 4.5, -2.3, 9.8, 5.3, 0.35, '#ffe2aa', 'tile')
  for (const y of [2, 4.55]) {
    for (let i = 0; i < 12; i++) k(0, y, -2.36 + i * 0.445, 10.24, 0.23, 0.445, pine, 'wood')
    k(0, y - 0.17, 2.56, 10.3, 0.22, 0.2, trim, 'wood')
    for (const x of [-4.9, 4.9]) {
      k(x, y + 1.34, 0, 0.25, 2.51, 4.76, '#f4d19a')
      k(x - 0.16, y + 1.39, -0.3, 0.16, 1.46, 1.7, trim)
      for (const i of [-1, 1])
        for (const j of [-1, 1])
          k(x - 0.26, y + 1.39 + i * 0.31, -0.3 + j * 0.34, 0.08, 0.54, 0.59, '#95dcea')
      k(x - 0.26, y + 0.61, -0.3, 0.44, 0.16, 2, pine, 'wood')
    }
  }
  for (const x of [-4.94, -2.54, 4.94])
    for (const z of [-2.35, 2.46]) k(x, 3.72, z, 0.43, 7.45, 0.43, trim, 'wood')
  for (const x of [-4.86, 4.86])
    for (const y of [2, 4.55, 7.08]) k(x, y, 0, 0.48, 0.33, 5.4, oak, 'wood')
  k(-3.72, 4.54, 2.32, 2.2, 5, 0.26, cream)
  k(-3.72, 3.21, 2.51, 1.55, 2.32, 0.14, trim)
  for (let i = 0; i < 4; i++) k(-4.23 + i * 0.34, 3.18, 2.62, 0.32, 2.17, 0.14, oak, 'wood')
  k(-3.72, 3.63, 2.71, 0.91, 0.63, 0.1, '#654122')
  k(-3.72, 3.63, 2.78, 0.72, 0.48, 0.08, '#ffcc56')
  k(-3.23, 3, 2.79, 0.14, 0.16, 0.19, gold)
  for (let i = 0; i < 7; i++) k(-3.72, 1.88 - i * 0.298, 2.92 + i * 0.37, 2.22, 0.37, 0.45, rock, 'tile')
  k(-3.75, 5.8, 2.55, 1.69, 1.58, 0.2, trim)
  for (const i of [-1, 1])
    for (const j of [-1, 1]) k(-3.75 + i * 0.34, 5.79 + j * 0.32, 2.68, 0.57, 0.54, 0.11, '#a1dbeb')
  k(-3.7, 4.62, 3.16, 3.11, 0.23, 1.42, oak, 'wood')
  for (let i = 0; i <= 6; i++) k(-5.12 + i * 0.47, 5.13, 3.75, 0.13, 0.97, 0.13, trim)
  k(-3.7, 5.61, 3.75, 3.13, 0.15, 0.21, pine, 'wood')
  for (const z of [-2.54, 2.48]) k(0, 7.13, z, 10.63, 0.39, 0.41, trim, 'wood')
  for (let i = 0; i < 8; i++) {
    const y = 7.64 + i * 0.29
    for (const sign of [-1, 1]) {
      const z = sign * (2.73 - i * 0.36)
      k(0, y, z, 11.26, 0.34, 0.55, '#b67437', 'wood')
      k(0, y + 0.154, z, 11.31, 0.09, 0.57, '#f4b75e', 'wood')
      for (let j = -5; j <= 5; j++)
        k(j + (i % 2 ? 0.29 : -0.2), y + 0.204, z, 0.027, 0.02, 0.45, '#9f612b')
    }
    k(-4.92, y, 0, 0.29, 0.31, 6.08 - i * 0.8, oak, 'wood')
  }
  k(0, 10, 0, 11.46, 0.34, 0.57, pine, 'wood')
  k(-3.42, 9.36, -0.7, 1.12, 2.83, 1.15, rock, 'stone')
  k(-3.42, 10.82, -0.7, 1.39, 0.32, 1.39, '#b8b1a3')
  k(-3.42, 11, -0.7, 0.82, 0.06, 0.82, iron)
  shelf(b, -0.8, 4.68, 0.33, 3, 3.47)
  shelf(b, 2.27, 4.68, -0.27, 3, 2.42)
  table(b, -0.63, 4.68, 1.68, 2.37)
  k(-0.63, 5.72, 1.68, 1.74, 0.08, 1.02, '#55b8cb')
  for (let i = 0; i < 9; i++)
    k(-1.3 + b.random() * 1.4, 5.78, 1.36 + b.random() * 0.65, 0.32, 0.042, 0.25, '#95bf4b')
  crate(b, 3.83, 4.68, 1.31, 1.29, true)
  table(b, -1.05, 2.14, 1.67)
  k(-1, 3.18, 1.67, 0.98, 0.11, 0.66, '#fffbde')
  shelf(b, 0.43, 2.15, 0.47, 3, 3.3)
  for (let i = 0; i < 9; i++) k(2.54, 4.44 - i * 0.28, -0.18 + i * 0.31, 1.45, 0.29, 0.42, oak, 'wood')
  for (let i = 0; i < 7; i++) k(0.52, 1.9 - i * 0.29, 2.88 + i * 0.355, 1.28, 0.31, 0.4, oak, 'wood')
  for (let i = 0; i < 3; i++) crate(b, -1.8 + i * 0.94, 0, 1, 0.88, i === 0)
  crate(b, -1.69, 0.84, 1, 0.85)
  crate(b, 4, 0, 1, 1.42, true)
  for (const x of [1.52, 2.73]) {
    k(x, 0.67, 0.95, 1, 1.33, 1, oak, 'wood')
    for (const h of [0.23, 1.04]) k(x, h, 0.95, 1.06, 0.11, 1.06, iron)
  }
  for (const x of [-2.49, 4.88]) {
    k(x, 3.86, 2.85, 0.35, 0.54, 0.35, iron)
    k(x, 3.86, 2.88, 0.32, 0.35, 0.39, '#ffcf41', 'plain')
  }
  // Annex and forge.
  for (const x of [5.56, 8.31])
    for (const z of [-1.65, 1.44]) k(x, 1.67, z, 0.25, 3.34, 0.25, trim, 'wood')
  for (let i = 0; i < 7; i++) k(6.93, 3.82 - i * 0.104, -1.86 + i * 0.62, 3.9, 0.29, 0.67, pine, 'wood')
  k(7.58, 3, -1.02, 0.9, 3.66, 1, rock, 'stone')
  k(7.58, 4.83, -1.02, 1.18, 0.23, 1.23, rock)
  k(7.65, 0.91, 0.2, 1.33, 1.82, 1.44, rock, 'stone')
  k(7.65, 0.82, 0.95, 0.91, 0.93, 0.07, iron)
  for (let i = 0; i < 5; i++)
    k(7.32 + i * 0.16, 0.61, 1.03, 0.148, 0.22 + b.random() * 0.65, 0.14, i % 2 ? red : gold)
  anvil(b, 6.07, 1, 0.68)
  spider(b, 2.63, 0.08, 4.02, '#452720', 0.91)
  spider(b, 4.95, 0.04, 4.5, '#8932ac', 0.64)
  for (let i = 0; i < 5; i++) {
    const x = -2.37 + i * 0.32
    k(x, 0.31, 4.54, 0.38, i === 0 || i === 4 ? 0.36 : 0.56, 0.69, '#9a9ea2')
    k(x, 0.17, 4.54, 0.12, 0.26, 1.01, iron)
  }
  for (const x of [-2.44, -2.25]) k(x, 0.33, 4.91, 0.084, 0.097, 0.06, '#211c1b')
  spider(b, 2.98, 8.96, 1.76, gold, 0.73)
  ;['11110', '10011', '00011', '00110', '00100', '00000', '00100'].forEach((row, i) =>
    [...row].forEach((v, j) => {
      if (v === '1') {
        k(2.45 + j * 0.24, 11 - i * 0.24, 2.12, 0.32, 0.32, 0.3, trim)
        k(2.45 + j * 0.24, 11 - i * 0.24, 2.21, 0.25, 0.25, 0.19, '#ffe048', 'plain')
      }
    }),
  )
  b.dotted([
    [-2.76, 2.21, 2.81],
    [-1.62, 2.24, 2.9],
    [0.46, 2.22, 2.77],
    [0.61, 0.28, 5.28],
    [2.65, 0.19, 5.18],
    [2.65, 0.19, 4.07],
  ])
  b.dotted([
    [2.88, 8.67, 2.23],
    [1.62, 7.48, 3.33],
    [1.62, 4.83, 2.8],
    [2.61, 4.78, 2.75],
    [2.62, 2.42, 2.82],
    [0.62, 2.29, 2.83],
  ])
}
function workshop(b: Blocks) {
  const k = b.box
  anvil(b, -4, 1, 1.48)
  k(-2.6, 1, -1.65, 1.87, 2, 1.87, oak, 'wood')
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) k(-2.6 + i * 0.59, 2.04, -1.65 + j * 0.59, 0.54, 0.12, 0.54, pine)
  for (const i of [-1, 1]) k(-2.6 + i * 0.74, 0.97, -0.68, 0.21, 1.94, 0.12, trim)
  k(-0.11, 0.91, -2.16, 2, 1.82, 2, iron)
  k(-0.11, 1.85, -2.16, 1.64, 0.1, 1.64, '#38bafa')
  for (let i = 0; i < 4; i++) k(-0.11 + i * 0.22, 1.91, -2.3, 0.13, 0.04, 0.38, '#87e4ff')
  k(2.38, 1, 0.23, 8.68, 0.43, 1.57, '#454047')
  for (let i = 0; i < 20; i++) {
    k(-1.62 + i * 0.42, 1.24, 0.23, 0.381, 0.102, 1.59, '#695f57')
    k(-1.62 + i * 0.42, 1, 1.05, 0.15, 0.15, 0.09, rock)
  }
  for (const x of [-1, 2, 5, 6.3]) k(x, 0.45, 0.18, 0.34, 0.88, 1, iron)
  table(b, 0.38, 0, 3.49, 4)
  for (let i = 0; i < 3; i++) {
    k(i - 0.83, 1.04, 3.52, 0.12, 0.08, 0.78, trim, 'wood', -0.4)
    k(i - 0.67, 1.13, 3.2, 0.58, 0.18, 0.23, i === 1 ? red : rock)
  }
  for (const x of [-3.85, 4.74]) {
    k(x, 0.12, 3.74, 2.69, 0.24, 1.88, x < 0 ? rock : gold)
    k(x, 0.29, 3.74, 2.13, 0.14, 1.49, x < 0 ? '#c5bfb2' : '#fff06c')
  }
}
function archive(b: Blocks) {
  const k = b.box
  k(-1.13, 0.21, -1, 9.7, 0.42, 6.1, rock, 'stone')
  k(-1.13, 2.43, -3.77, 9.69, 4.1, 0.58, rock, 'stone')
  k(-5.73, 2.43, -1.02, 0.52, 4.1, 5.72, rock, 'stone')
  for (let i = 0; i < 3; i++) shelf(b, -3.96 + i * 2.99, 0.41, -3.2, 5, 2.76)
  for (const x of [-5.31, -2.47, 0.57, 3.35]) k(x, 2.34, -2.97, 0.24, 4, 0.77, oak, 'wood')
  for (const x of [-4.26, -2.78, 0.54]) crate(b, x, 0.42, -1.52, 1.42, true)
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < 2 + (i % 4); j++)
      k(
        i - 4.4,
        0.53 + j * 0.22,
        0.77,
        0.72,
        0.21,
        0.61,
        ['#b03529', pine, '#38785f', '#3c6093'][j % 4],
        'tile',
        b.random() * 0.32,
      )
  table(b, -0.63, 0, 3.59, 3)
  for (const i of [-1, 1])
    k(-0.63 + i * 0.48, 1.13, 3.58, 0.96, 0.17, 1.13, '#fff1c7', 'tile', 0, 0, i * 0.16)
  tree(b, -3.5, 3.48, 0.8)
  crate(b, 4.22, 0, 2.08, 2.97)
  for (let i = 0; i < 6; i++)
    k(
      3.3 + i * 0.37,
      2.91 + b.random() * 0.58,
      1.98 + b.random() * 0.61,
      0.85,
      1.01,
      0.16,
      '#fff9db',
      'tile',
      0,
      0,
      b.random() * 0.6 - 0.3,
    )
  k(4.22, 1.46, 3.62, 1.68, 1.76, 0.16, '#2a833a')
  k(4.22, 1.73, 3.75, 0.42, 0.82, 0.16, '#c4ff62')
  for (let i = 0; i < 4; i++) k(4.22, 1.42 - i * 0.16, 3.75, 1.28 - i * 0.32, 0.167, 0.17, '#c4ff62')
}
function tower(b: Blocks) {
  const k = b.box
  k(-1.87, 0.21, -1, 4.73, 0.42, 4.72, rock)
  k(-1.87, 3.17, -1, 3.67, 6.15, 3.68, rock, 'stone')
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      k(-1.87 + i * 1.79, 3, -1 + j * 1.79, 0.42, 6.1, 0.42, '#797878', 'stone')
      k(-1.87 + i * 1.94, 7.56, -1 + j * 1.94, 0.28, 3, 0.28, trim, 'wood')
    }
  for (const y of [1.57, 4.26]) {
    k(-1.87, y, 0.91, 1, 1.83, 0.14, trim)
    k(-1.87, y, 1, 0.69, 1.46, 0.1, y > 2 ? '#ffd34f' : oak)
    k(-3.77, y, -1, 0.15, 1.34, 0.71, iron)
  }
  k(-1.87, 6.16, -1, 4.82, 0.49, 4.89, oak, 'wood')
  for (let i = 0; i <= 8; i++) {
    k(-3.86 + i * 0.5, 6.99, 1, 0.13, 1.34, 0.14, trim)
    k(-3.86, 6.99, -3 + i * 0.5, 0.13, 1.34, 0.14, trim)
  }
  k(-1.86, 7.66, 1, 4.23, 0.18, 0.23, pine, 'wood')
  k(-3.86, 7.66, -1, 0.23, 0.18, 4.23, pine, 'wood')
  for (let i = 0; i < 6; i++)
    k(-1.87, 8.84 + i * 0.39, -1, 5.62 - i * 0.93, 0.43, 5.62 - i * 0.93, i % 2 ? oak : pine, 'wood')
  for (const x of [-3, 0, 3]) {
    k(x, 0.17, 3, 0.99, 0.34, 1.34, rock)
    for (const z of [2.65, 3.34]) {
      k(x, 0.55, z, 0.14, 0.48, 0.14, trim)
      k(x, 0.86, z, 0.3, 0.31, 0.3, red, 'plain')
    }
  }
  b.dotted([
    [-3, 0.11, 3],
    [3, 0.11, 3],
    [4, 0.11, 1],
    [4, 0.11, -2],
    [0.5, 0.11, -2],
  ])
  for (const z of [1, -2]) {
    k(4, 0.55, z, 1.92, 1.1, 1.61, iron)
    k(4, 1.08, z, 1.68, 0.24, 1.37, rock)
    k(4.56, 1.24, z, 0.24, 0.16, 0.31, red)
  }
  k(3.76, 1.38, -2, 0.86, 0.38, 0.88, iron)
  k(3.76, 1.61, -2, 0.14, 0.09, 0.77, cream, 'tile', 0.72)
}
export function building(id: Island) {
  const b = new Blocks()
  ;({ dashboard: cottage, fixes: workshop, reports: archive, settings: tower })[id](b)
  return b
}
export function bridgeBlocks() {
  const b = new Blocks()
  for (const { curve } of bridges) {
    const n = Math.ceil(curve.getLength() / 0.46)
    for (let i = 0; i <= n; i++) {
      const p = curve.getPointAt(i / n),
        v = curve.getTangentAt(i / n),
        yaw = Math.atan2(v.x, v.z)
      b.box(p.x, p.y, p.z, 1.85, 0.16, 0.43, i % 3 ? oak : pine, 'wood', yaw, -Math.asin(v.y))
      for (const side of [-1, 1]) {
        const rail = (j: number, h: number): [number, number, number] => {
          const q = curve.getPointAt(j / n),
            t = curve.getTangentAt(j / n)
          return [q.x + side * 0.82 * t.z, q.y + h, q.z - side * 0.82 * t.x]
        }
        if (i % 6 === 0 || i === n) b.box(...rail(i, 0.55), 0.16, 1.54, 0.16, trim, 'wood')
        else if (i % 2 === 0) b.box(...rail(i, 0.52), 0.054, 1.06, 0.054, pine)
        if (i)
          for (const h of [0.08, 1.09])
            b.line(rail(i - 1, h), rail(i, h), 0.082, h < 1 ? trim : '#d29a51')
      }
    }
  }
  return b
}
