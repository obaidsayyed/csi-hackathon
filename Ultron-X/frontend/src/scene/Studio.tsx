import font from '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff?inline'
import { animated, useSpring } from '@react-spring/three'
import {
  CameraControls,
  ContactShadows,
  Environment,
  Float,
  Html,
  Lightformer,
  Line,
  MeshReflectorMaterial,
  MeshTransmissionMaterial,
  PerformanceMonitor,
  RoundedBox,
  Text,
} from '@react-three/drei'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Bloom, DepthOfField, EffectComposer, SSAO, Vignette } from '@react-three/postprocessing'
import { cubicBezier } from 'framer-motion'
import {
  ArrowRightToLine,
  Box,
  Check,
  CheckCircle2,
  HelpCircle,
  LockKeyhole,
  WifiOff,
  XCircle,
} from 'lucide-react'
import type { DepthOfFieldEffect } from 'postprocessing'
import {
  Component,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import {
  CanvasTexture,
  CatmullRomCurve3,
  DirectionalLight,
  DoubleSide,
  Group,
  InstancedMesh,
  Mesh,
  Object3D,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { icons } from '../console/ui'

import { gpu, prefer } from '../store'
import { links, bars, type SheetKind as ReportKind, type Snapshot } from './network'
import { dim, limits, panel, type Studio } from './model'
import { formats, hues, inventory, type Point } from './network'
import { point, pose } from './poses'
import { projection } from './Anchor'
const easing = cubicBezier(0.22, 1, 0.36, 1)
const config = { tension: 175, friction: 25, mass: 1, clamp: true }
type Props = { m: Studio }
function Rig({ m, quality }: { m: Studio; quality: number }) {
  const { camera, size, invalidate } = useThree(),
    controls = useRef<CameraControls>(null),
    dof = useRef<DepthOfFieldEffect>(null)
  const progress = useRef(1),
    path = useRef<CatmullRomCurve3>(),
    previous = useRef(m.step),
    target = useRef(new Vector3()),
    from = useRef(new Vector3())
  const focus = m.selected?.id,
    step = m.step
  const picked = m.selected ? point(m.selected) : undefined
  useFrame(() => {
    if (picked) {
      const p = picked.clone().project(camera)
      projection.x = ((p.x + 1) * size.width) / 2
      projection.y = ((1 - p.y) * size.height) / 2
    }
  })

  const distance = Math.max(
    step === 0 ? 15.45 : step === 3 ? 16 : 14.4,
    (12.9 * size.height) / size.width / 0.61,
  )
  const targetPoint = step === 0 && m.selected ? point(m.selected).multiplyScalar(0.38) : new Vector3()
  const [tx, ty, tz] = targetPoint.toArray()
  useLayoutEffect(() => {
    const ctrl = controls.current
    if (!ctrl) return
    const last = previous.current,
      wrap = last === 3 && step === 0 && history.state?.usr?.wrap
    const sign = wrap || step > last ? 1 : -1
    const t = new Vector3(tx, ty, tz),
      p = new Vector3(
        [0.15, 1.1, 0, 3.5][step],
        step === 0 ? 0.4 : step === 3 ? 3.4 : 2.15,
        distance * (step === 0 && focus ? 0.84 : 1),
      ).add(t)
    if (!path.current) {
      ctrl.setLookAt(p.x, p.y, p.z, tx, ty, tz, false)
      ctrl.update(0)
      target.current = t
      path.current = new CatmullRomCurve3([p, p])
      return
    }
    ctrl.stop()
    ctrl.getTarget(from.current)
    target.current = t
    const a = camera.position.clone(),
      b = a.clone().lerp(p, 0.33),
      c = a.clone().lerp(p, 0.72)
    if (step !== last) {
      b.x += sign * 2.6
      b.y += 1
      b.z += wrap ? -5 : 1.35
      c.x += sign * 1.3
      c.z += wrap ? -2.4 : 0.45
    }
    path.current = new CatmullRomCurve3([a, b, c, p])
    previous.current = step
    progress.current = 0
    invalidate()
  }, [step, distance, camera, invalidate, tx, ty, tz, focus])
  useFrame((_, dt) => {
    if (progress.current >= 1 || !controls.current || !path.current) return
    const v = (progress.current = Math.min(1, progress.current + Math.min(dt, 0.075) / 0.99))
    const p = path.current.getPoint(easing(v)),
      t = from.current.clone().lerp(target.current, easing(v))
    controls.current.setLookAt(p.x, p.y, p.z, t.x, t.y, t.z, false)
    controls.current.update(dt)
    if (dof.current) {
      dof.current.bokehScale = 0.045 + 1.45 * Math.sin(Math.PI * v)
      dof.current.target = t
    }
    invalidate()
  }, -2)
  return (
    <>
      <CameraControls
        ref={controls}
        enabled={step === 0}
        minDistance={distance * 0.64}
        maxDistance={distance * 1.42}
        minPolarAngle={1.08}
        maxPolarAngle={1.99}
        minAzimuthAngle={-0.57}
        maxAzimuthAngle={0.57}
        smoothTime={0.22}
      />
      {quality === 3 && (
        <EffectComposer enableNormalPass multisampling={0}>
          <SSAO
            samples={8}
            radius={0.09}
            intensity={0.43}
            worldDistanceThreshold={16}
            worldDistanceFalloff={5}
            worldProximityThreshold={1}
            worldProximityFalloff={0.5}
          />
          <DepthOfField
            ref={dof}
            target={[0, 0, 0]}
            focusRange={0.13}
            bokehScale={0.045}
            resolutionScale={0.5}
          />
          <Vignette offset={0.27} darkness={0.14} />
          <Bloom intensity={step === 0 && focus ? 0.12 : 0} luminanceThreshold={2.2} mipmapBlur />
        </EffectComposer>
      )}
    </>
  )
}
function Room({ m, quality }: Props & { quality: number }) {
  const night = m.prefs.night,
    background = night ? '#191b20' : '#efeee9',
    light = useRef<DirectionalLight>(null)
  useFrame(({ clock, invalidate }) => {
    if (light.current) light.current.position.x = -4 + Math.sin(clock.elapsedTime * 0.29) * 1.62
    if (!document.hidden && gpu > 1) invalidate()
  })
  const { floor } = useSpring({ floor: m.step === 0 ? -3.55 : -2.43, config })
  return (
    <>
      <color attach="background" args={[background]} />
      <fog
        attach="fog"
        args={[
          background,
          Math.max(16, (22 * innerHeight) / innerWidth),
          Math.max(31, (30 * innerHeight) / innerWidth),
        ]}
      />
      <hemisphereLight intensity={night ? 0.49 : 1.15} args={['#fffefa', '#87909e']} />
      <directionalLight ref={light} position={[-4, 7, 5]} intensity={2.17} />
      <Environment resolution={128} frames={1}>
        <Lightformer
          form="rect"
          intensity={3.1}
          position={[-4, 6, 3]}
          scale={[9, 4, 1]}
          rotation={[Math.PI / 3, 0.2, 0]}
        />
        <Lightformer
          form="rect"
          intensity={2.6}
          position={[6, 1, 0]}
          scale={[3, 9, 1]}
          rotation-y={-Math.PI / 2}
        />
        <Lightformer
          form="rect"
          intensity={1.9}
          position={[-5, 1, -4]}
          scale={[3, 8, 1]}
          rotation-y={0.71}
        />
        <Lightformer
          form="rect"
          intensity={1.6}
          position={[0, 1, 6]}
          scale={[7, 1, 1]}
          rotation-y={Math.PI}
        />
      </Environment>
      <animated.group position-y={floor}>
        <mesh rotation-x={-Math.PI / 2} position-y={-0.035}>
          <planeGeometry args={[160, 160]} />
          {quality >= 2 ? (
            <MeshReflectorMaterial
              resolution={256}
              blur={[122, 54]}
              mixBlur={0.95}
              mixStrength={0.24}
              mirror={0.13}
              roughness={0.89}
              color={night ? '#20232a' : '#dddcd7'}
            />
          ) : (
            <meshStandardMaterial color={night ? '#22242a' : '#dddcd7'} />
          )}
        </mesh>
        {quality >= 1 && (
          <ContactShadows
            position={[0, 0, 0]}
            opacity={0.36}
            scale={18}
            blur={2.7}
            resolution={256}
            far={8}
            frames={Infinity}
          />
        )}
      </animated.group>
    </>
  )
}
function Preview({ s, k }: { s: Snapshot; k: ReportKind }) {
  const map = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 526
    const g = canvas.getContext('2d')!
    g.fillStyle = '#f4f6f9'
    g.fillRect(0, 0, 384, 526)
    g.fillStyle = '#0569cf'
    g.font = 'bold 36px sans-serif'
    g.fillText(k.toUpperCase(), 32, 66)
    g.fillStyle = '#6e7d91'
    g.font = '16px monospace'
    g.fillText(s.project.name.slice(0, 22), 34, 105)
    g.save()
    g.translate(32, 152)
    g.scale(1.45, 1.58)
    if (k === 'sbom')
      inventory(s).forEach((n, j) => {
        g.fillStyle = n.data.value > 1 ? '#ff9f0a' : ['#679cd8', '#a4bad1', '#5689bd'][j % 3]
        g.fillRect(n.x0, n.y0, n.x1 - n.x0, n.y1 - n.y0)
      })
    else if (k === 'pdf')
      bars(s).forEach((bar, i) => {
        g.fillStyle = bar.color
        g.fillRect(14 + i * 68, 110 - bar.height, 50, bar.height)
      })
    else {
      g.font = '10px monospace'
      g.fillStyle = '#526475'
      g.fillText(k === 'vex' ? 'Original project · VEX' : s.findings.length + ' findings', 0, 0)
      s.findings
        .slice(0, 8)
        .forEach((f, i) => g.fillText((f.package + ' ' + f.advisoryId).slice(0, 35), 0, 16 + i * 13))
    }
    g.restore()
    g.fillStyle = '#c3ccd8'
    for (let j = 0; j < 5; j++) g.fillRect(32, 382 + j * 21, 300 - j * 27, 7)
    const t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    return t
  }, [s, k])
  useEffect(() => () => map.dispose(), [map])
  return (
    <mesh position-z={0.071}>
      <planeGeometry args={[1.9, 2.71]} />
      <meshBasicMaterial map={map} toneMapped={false} />
    </mesh>
  )
}
function ProgressEdge() {
  const bar = useRef<Mesh>(null),
    elapsed = useRef(0)
  useFrame(({ invalidate }, dt) => {
    if (!bar.current) return
    elapsed.current += Math.min(dt, 0.06)
    const x = Math.min(0.99, 1 - Math.exp(-elapsed.current * 8))
    bar.current.scale.x = x
    bar.current.position.x = (x - 1) * 0.92
    if (x < 0.99) invalidate()
  })
  return (
    <mesh ref={bar} position={[0, -1.38, 0.09]}>
      <boxGeometry args={[1.84, 0.046, 0.01]} />
      <meshBasicMaterial color="#0071e3" />
    </mesh>
  )
}
function Token({ m, i }: Props & { i: number }) {
  const p = pose(m, i),
    { step } = m,
    hide = step === 0 && (!p.n || dim(p.n, m)),
    unknown = p.n?.f?.reachability === 'unknown' && step === 0
  const spring = useSpring({
    pos: p.pos,
    rx: p.rot[0],
    ry: p.rot[1],
    rz: p.rot[2],
    size: p.size,
    color: p.color,
    opacity: hide ? 0.12 : unknown ? 0.06 : step === 3 ? 0.31 : step === 1 && !p.active ? 0.77 : 1,
    round: step === 0 ? 1 : 0,
    delay: 28 * (i % formats.length),
    config,
  })
  // Each corner normal on the rounded box maps continuously to a point on a sphere.
  const geometry = useMemo(() => {
    const g = new RoundedBoxGeometry(1, 1, 1, 5, 0.115)
    const sphere = new RoundedBoxGeometry(1, 1, 1, 5, 0.5)
    g.morphAttributes.position = [sphere.attributes.position]
    g.morphAttributes.normal = [sphere.attributes.normal]
    sphere.dispose()
    return g
  }, [])
  useEffect(() => () => geometry.dispose(), [geometry])
  const mesh = useRef<Mesh>(null),
    grp = useRef<Group>(null),
    drag = useRef(0)
  useFrame(({ clock, pointer }) => {
    if (mesh.current?.morphTargetInfluences) mesh.current.morphTargetInfluences[0] = spring.round.get()
    if (grp.current && step !== 3)
      grp.current.scale.setScalar(1 + 0.006 * Math.sin(clock.elapsedTime * 1.17 + i))
    if (grp.current) {
      grp.current.position.x =
        step === 2 && p.state === 'error' ? 0.032 * Math.sin(clock.elapsedTime * 29) : 0
      grp.current.rotation.y = step === 2 && m.o.hover === p.k ? pointer.x * 0.12 : 0
    }
  })
  const Icon = p.status === 'passed' ? CheckCircle2 : p.status === 'failed' ? XCircle : HelpCircle,
    Status = icons[p.n?.f?.reachability ?? 'library']
  function action() {
    if (step === 0 && p.n) m.pick(p.n)
    else if (step === 1 && p.c) m.toggle(p.c.id)
    else if (step === 2 && p.k) void m.download(p.k)
    else if (step === 3) panel({ config: 1 })
  }
  const title = step === 0 ? p.n?.id : step === 1 ? p.c?.label : p.k
  return (
    <animated.group
      position={spring.pos}
      rotation-x={spring.rx}
      rotation-y={spring.ry}
      rotation-z={spring.rz}
    >
      <group
        ref={grp}
        onClick={(e) => {
          e.stopPropagation()
          if (e.delta < 7) action()
        }}
        onPointerDown={(e) => {
          drag.current = e.clientX
          if (step === 1) (e.target as Element).setPointerCapture(e.pointerId)
        }}
        onPointerUp={(e) => {
          if (step === 1) (e.target as Element).releasePointerCapture(e.pointerId)
          if (step === 1 && p.c && Math.abs(e.clientX - drag.current) > 28) action()
        }}
        onPointerOver={(e) => {
          if (step !== 3) {
            e.stopPropagation()
            panel({ hover: title })
          }
        }}
        onPointerOut={() => panel({ hover: '' })}
      >
        <animated.mesh ref={mesh} args={[geometry]} scale={spring.size}>
          <animated.meshPhysicalMaterial
            color={spring.color}
            opacity={spring.opacity}
            transparent
            roughness={step === 1 ? 0.33 : 0.21}
            metalness={0.13}
            clearcoat={0.52}
            depthWrite={step !== 3 && !unknown}
          />
        </animated.mesh>
        {step === 0 && p.n && !hide && (
          <>
            {(unknown || p.n.f?.reachability === 'no_path_found' || m.selected === p.n) && (
              <Line
                points={Array.from(
                  { length: 65 },
                  (_, j) =>
                    new Vector3(
                      ((p.n!.r + 8) / 100) * Math.cos((j * Math.PI) / 32),
                      ((p.n!.r + 8) / 100) * Math.sin((j * Math.PI) / 32),
                      0,
                    ),
                )}
                dashed={unknown}
                dashSize={0.06}
                gapSize={0.05}
                color={m.selected === p.n ? '#0a84ff' : p.color}
                lineWidth={1.8}
              />
            )}
            <Html center zIndexRange={[4, 2]} style={{ pointerEvents: 'none' }}>
              <Status style={{ color: unknown ? 'var(--ink)' : 'white' }} />
            </Html>
            {(p.n.kind === 'package' || m.o.hover === p.n.id) && (
              <Html
                center
                position={[0, (p.n.y < 300 ? 1 : -1) * (p.n.r / 100 + 0.29), 0]}
                zIndexRange={[5, 2]}
                style={{ pointerEvents: 'none' }}
              >
                <span className="nodeLabel">
                  {p.n.name.slice(0, 25)}
                  {p.n.matches.length > 1 ? ' · ' + p.n.matches.length : ''}
                </span>
              </Html>
            )}
          </>
        )}
        {step === 1 && p.c && (
          <>
            <RoundedBox args={[1.53, 0.066, 0.05]} position={[0, -1.03, 0.224]} radius={0.025}>
              <meshStandardMaterial color={hues[p.status ?? 'unverified']} />
            </RoundedBox>
            <Html center zIndexRange={[6, 1]} position={[0, 0.06, 0.26]}>
              <button
                aria-pressed={p.active}
                disabled={m.locked}
                aria-label={p.c.id + ' ' + p.c.label + ' ' + p.c.record.status}
                className="tileLabel"
                onClick={action}
              >
                <Icon className={p.status} />
                <b>{p.c.label}</b>
                <small>{p.c.record.status ?? 'Planned'}</small>
              </button>
            </Html>
          </>
        )}
        {step === 2 &&
          p.k &&
          (p.state === 'done' ? (
            <Html center zIndexRange={[6, 1]}>
              <Check className="passed" />
            </Html>
          ) : (
            <>
              <Preview s={m.out} k={p.k} />
              {p.state === 'loading' && <ProgressEdge />}
              {p.state === 'error' && (
                <Html center>
                  <button className="btn" onClick={action}>
                    Retry
                  </button>
                </Html>
              )}
            </>
          ))}
      </group>
    </animated.group>
  )
}
function Markers({ curve }: { curve: CatmullRomCurve3 }) {
  const group = useRef<Group>(null),
    time = useRef(0)
  useFrame((state, dt) => {
    time.current += Math.min(dt, 0.05)
    group.current?.children.forEach((c, i) => {
      const t = time.current / 1.5 - i * 0.08
      c.visible = t > 0 && t < 1
      if (c.visible) c.position.copy(curve.getPoint(t))
    })
    if (time.current < 2) state.invalidate()
  })
  return (
    <group ref={group}>
      {[0, 1, 2].map((i) => (
        <mesh key={i}>
          <sphereGeometry args={[0.055, 12, 8]} />
          <meshStandardMaterial color="#fff2dd" emissive="#ff654e" emissiveIntensity={4} />
        </mesh>
      ))}
    </group>
  )
}
function Constellation({ m }: Props) {
  const leaves = m.nodes.filter((n) => n.kind === 'package' && !n.direct && !n.f)
  const refs = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const ob = new Object3D()
    leaves.forEach((n, i) => {
      ob.position.copy(point(n))
      ob.scale.setScalar(n.r / 100)
      ob.updateMatrix()
      refs.current?.setMatrixAt(i, ob.matrix)
    })
    if (refs.current) refs.current.instanceMatrix.needsUpdate = true
  }, [leaves])
  const path = m.nodes.filter((n) => n.kind === 'module' || n.kind === 'input')
  const hit = path.length
    ? m.nodes.find((n) => n.kind === 'package' && n.f?.id === path[0].f?.id)
    : undefined
  const curve = hit ? new CatmullRomCurve3([...path, hit].map(point)) : null
  const lines = links(m.nodes).flatMap(({ child, parent }) => [point(child), point(parent)])
  const attrs = (n: Point) => ({
    onClick: (e: { delta: number }) => {
      if (e.delta < 6) m.pick(n)
    },
    onPointerOver: () => panel({ hover: n.id }),
    onPointerOut: () => panel({ hover: '' }),
  })
  return (
    <>
      {!!lines.length && (
        <Line
          segments
          points={lines}
          color={m.prefs.night ? '#a5b8cf' : '#687788'}
          lineWidth={1.15}
          transparent
          opacity={m.ui.filter === 'All' ? 0.62 : 0.19}
        />
      )}
      <instancedMesh
        args={[undefined, undefined, leaves.length]}
        ref={refs}
        onClick={(e) => {
          if (e.delta < 6 && e.instanceId !== undefined) m.pick(leaves[e.instanceId])
        }}
        onPointerOver={(e) => panel({ hover: leaves[e.instanceId ?? 0]?.id })}
        onPointerOut={() => panel({ hover: '' })}
      >
        <sphereGeometry args={[1, 22, 14]} />
        <meshStandardMaterial
          color="#a7b3c4"
          roughness={0.58}
          transparent
          opacity={m.ui.filter === 'All' ? 1 : 0.18}
        />
      </instancedMesh>
      {m.nodes.map((n) => {
        const label = m.o.hover === n.id || n.kind === 'root' || n.kind === 'input'
        const core = n.kind === 'root'
        if (n.f && n.kind !== 'module' && n.kind !== 'input') return null
        return (
          <group key={n.id} position={point(n)} {...attrs(n)}>
            {n.direct ? (
              <mesh>
                <sphereGeometry args={[n.r / 100, 36, 24]} />
                <meshPhysicalMaterial
                  color={core ? '#0071e3' : m.prefs.night ? '#99aec9' : '#a1b2c6'}
                  roughness={0.2}
                  transmission={!core && gpu === 2 ? 0.31 : 0}
                  thickness={0.22}
                  metalness={0.24}
                  clearcoat={0.85}
                  transparent
                  opacity={dim(n, m) ? 0.2 : core ? 1 : 0.79}
                />
              </mesh>
            ) : n.kind !== 'package' ? (
              <RoundedBox
                args={[n.r / 50, n.r / 50, 0.26]}
                radius={0.07}
                rotation={[0.27, -0.28, -0.08]}
              >
                <meshStandardMaterial color="#f8f8f7" transparent opacity={dim(n, m) ? 0.12 : 1} />
              </RoundedBox>
            ) : null}
            {label && (
              <Html
                center
                zIndexRange={[5, 1]}
                position={[0, -n.r / 100 - 0.22, 0]}
                style={{ pointerEvents: 'none' }}
              >
                <span className="nodeLabel">{n.name}</span>
              </Html>
            )}
            {(core || n.kind === 'input') && (
              <Html center style={{ pointerEvents: 'none' }} zIndexRange={[3, 1]}>
                {core ? <Box color="white" /> : <ArrowRightToLine color="#c72d23" />}
              </Html>
            )}
          </group>
        )
      })}
      {curve && hit && !dim(hit, m) && (
        <>
          <mesh>
            <tubeGeometry args={[curve, 80, 0.021, 10, false]} />
            <meshStandardMaterial color="#ff453a" emissive="#ff453a" emissiveIntensity={0.38} />
          </mesh>
          {m.selected?.f?.id === hit.f?.id && <Markers key={m.selected?.name} curve={curve} />}
        </>
      )}
    </>
  )
}
function Platform({ m }: Props) {
  const device = m.step === 3
  const { lift } = useSpring({ lift: m.ui.running && !device ? 0.4 : 0, config })
  return (
    <animated.group position-y={lift}>
      <mesh position-y={-1.68}>
        <cylinderGeometry args={[device ? 3.23 : 4.65, device ? 3.26 : 4.69, 0.33, 96]} />
        <meshStandardMaterial color="#99a4b2" metalness={0.77} roughness={0.35} />
      </mesh>
      <mesh position-y={-1.49}>
        <cylinderGeometry args={[device ? 3.18 : 4.57, device ? 3.18 : 4.57, 0.06, 96]} />
        <meshStandardMaterial color={m.prefs.night ? '#353e49' : '#d4dbe2'} roughness={0.53} />
      </mesh>
      <mesh position-y={-1.98}>
        <cylinderGeometry args={[2.46, 2.59, 0.58, 64]} />
        <meshStandardMaterial color="#353c45" roughness={0.88} />
      </mesh>
      {(device || m.combo?.recommended) && (
        <mesh position-y={-1.425} rotation-x={-Math.PI / 2}>
          <torusGeometry
            args={[
              device ? 2.79 : 3.36,
              0.037,
              8,
              96,
              Math.PI * (device && !m.s.settings.offline ? 1.64 : 2),
            ]}
          />
          <meshBasicMaterial color={device && !m.s.settings.offline ? '#ff9f0a' : '#0a84ff'} />
        </mesh>
      )}
      {!device && m.ui.running && (
        <mesh position-y={-1.44} scale-y={0.89}>
          <sphereGeometry args={[4.47, 48, 24, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
          <meshPhysicalMaterial
            transparent
            opacity={0.15}
            color="#9abfec"
            roughness={0.17}
            depthWrite={false}
          />
        </mesh>
      )}
    </animated.group>
  )
}
function Tube({ m, index }: Props & { index: number }) {
  const [key, , , max] = limits[index],
    v = m.s.settings[key],
    level = (2.35 * v) / max
  const { h, y } = useSpring({ h: level, y: -0.99 + level / 2, config })
  return (
    <group position-x={(index - 1) * 0.82}>
      <mesh position-y={0.2}>
        <cylinderGeometry args={[0.269, 0.269, 2.56, 32]} />
        <meshPhysicalMaterial
          color="#b9d6f9"
          transparent
          opacity={0.26}
          depthWrite={false}
          clearcoat={1}
          roughness={0.16}
        />
      </mesh>
      <animated.mesh position-y={y} scale-y={h}>
        <cylinderGeometry args={[0.221, 0.221, 1, 32]} />
        <meshStandardMaterial color="#0a84ff" roughness={0.25} />
      </animated.mesh>
      <Suspense fallback={null}>
        <Text font={font} position={[0, -0.78, 0.32]} fontSize={0.13} color="white">
          {v ? String(v) : '—'}
        </Text>
      </Suspense>
    </group>
  )
}
function Device({ m }: Props) {
  return (
    <>
      <Platform m={m} />
      <group position={[0, 0.1, 0]}>
        {limits.map((l, i) => (
          <Tube key={l[0]} index={i} m={m} />
        ))}
        <RoundedBox args={[2.94, 2.89, 0.075]} radius={0.036} position={[0, 0.12, 1.45]}>
          <MeshTransmissionMaterial
            resolution={256}
            samples={3}
            thickness={0.12}
            roughness={0.12}
            chromaticAberration={0.012}
            transmission={0.92}
            color="#e6f3ff"
            side={DoubleSide}
          />
        </RoundedBox>
        <RoundedBox args={[0.97, 0.57, 0.11]} radius={0.05} position={[0, 0.88, 1.56]}>
          <meshStandardMaterial color="#444e5b" metalness={0.54} />
        </RoundedBox>
        <Html center position={[0, 0.88, 1.63]} zIndexRange={[3, 1]}>
          <button
            className="port"
            aria-label="Sandbox network locked"
            onClick={() => panel({ config: 1 })}
          >
            <LockKeyhole />
            <WifiOff />
          </button>
        </Html>
      </group>
    </>
  )
}
function SetPiece({ m }: Props) {
  const [quality, set] = useState(gpu === 1 ? 0 : 3),
    ref = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.scale.setScalar(1 + 0.005 * Math.sin(clock.elapsedTime * 0.88))
  })
  return (
    <PerformanceMonitor
      iterations={4}
      ms={550}
      bounds={() => [35, 56]}
      onDecline={() => set((n) => Math.max(0, n - 1))}
      flipflops={4}
      onFallback={() => set(0)}
    >
      <Rig m={m} quality={quality} />
      <Room m={m} quality={quality} />
      <group ref={ref}>
        {Array.from({ length: Math.max(formats.length, m.slots.length) }, (_, i) => (
          <Token key={i} i={i} m={m} />
        ))}
        {m.step === 0 ? (
          <Float
            speed={0.85}
            rotationIntensity={0.026}
            floatIntensity={0.09}
            floatingRange={[-0.12, 0.12]}
          >
            <Constellation m={m} />
          </Float>
        ) : m.step === 1 ? (
          <Platform m={m} />
        ) : m.step === 2 ? (
          <>
            <RoundedBox args={[11.1, 0.2, 2.93]} radius={0.095} position={[0, -1.67, 0.07]}>
              <meshStandardMaterial color="#abb6c1" roughness={0.31} metalness={0.72} />
            </RoundedBox>
            <RoundedBox args={[4.68, 0.13, 1.08]} radius={0.06} position={[0, -2.22, 1.69]}>
              <meshStandardMaterial color="#8b98a7" />
            </RoundedBox>
          </>
        ) : (
          <Device m={m} />
        )}
      </group>
    </PerformanceMonitor>
  )
}
class Guard extends Component<{ children: ReactNode }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  componentDidCatch() {
    prefer({ flat: true })
  }
  render() {
    return this.state.error ? null : this.props.children
  }
}
function Ready({ ready }: { ready: () => void }) {
  const sent = useRef(false)
  useFrame(() => {
    if (!sent.current) {
      sent.current = true
      ready()
    }
  })
  return null
}
export default function World({ m, ready }: Props & { ready: () => void }) {
  return (
    <Guard>
      <Canvas
        frameloop="demand"
        dpr={[1, gpu === 1 ? 1 : 1.75]}
        gl={{ antialias: true, alpha: false }}
        camera={{ position: [0, 0, 14.4], fov: 34, near: 0.1, far: 65 }}
        onCreated={({ gl }) =>
          gl.domElement.addEventListener('webglcontextlost', () => {
            // Three also releases the context on a normal mode switch.
            if (gl.domElement.isConnected) prefer({ flat: true })
          })
        }
      >
        <SetPiece m={m} />
        <Ready ready={ready} />
      </Canvas>
    </Guard>
  )
}
