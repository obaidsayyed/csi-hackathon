import { createContext, useContext, useEffect, memo, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrthographicCamera } from '@react-three/drei'
import * as T from 'three'
import { Blocks, land, texture, trim } from './blocks'
import { building, terrain, bridgeBlocks } from './scenery'
import { islands, mapPose, order, view, bridges } from './islands'
import type { Flight } from './useBridgeNavigation'
import type { Island } from '../types'
import { useUI, state as currentState, active } from '../store'
import { MotionRig, type MotionState } from './motion'
type Props = {
  ready: () => void
  close: boolean
  flight: Flight | null
  id: Island
  reduced: boolean
  map: boolean
}
const Time = createContext({ current: 0 })
function Timeline({ reduced, children }: { reduced: boolean; children: React.ReactNode }) {
  const elapsed = useRef(0)
  useFrame((_, dt) => {
    if (!reduced) elapsed.current += Math.min(0.12, dt)
  }, -3)
  return <Time.Provider value={elapsed}>{children}</Time.Provider>
}
const geometry = new T.BoxGeometry()
const Voxels = memo(function Voxels({ blocks }: { blocks: Blocks }) {
  const time = useContext(Time)
  const group = useMemo(() => {
    const result = new T.Group()
    for (const [key, list] of blocks.items) {
      const mat =
        key === 'cloud'
          ? new T.MeshLambertMaterial({
              emissive: '#b4dcf5',
              color: '#8c999d',
              transparent: true,
              opacity: 0.9,
            })
          : key === 'plain'
            ? new T.MeshBasicMaterial()
            : new T.MeshLambertMaterial({ map: texture(key), flatShading: true })
      const mesh = new T.InstancedMesh(geometry, mat, list.length)
      list.forEach(({ m, c }, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, c)
      })
      mesh.castShadow = mesh.receiveShadow = key !== 'cloud'
      mesh.name = key
      mesh.computeBoundingSphere()
      result.add(mesh)
    }
    return result
  }, [blocks])
  const leaves = useMemo(() => group.getObjectByName('leaf') as T.InstancedMesh | undefined, [group])
  useFrame(() => {
    const foliage = blocks.items.get('leaf')
    if (!leaves || !foliage) return
    foliage.forEach(({ m }, i) => {
      const x = m.elements[12],
        y = m.elements[13],
        z = m.elements[14]
      leaves.instanceMatrix.array[16 * i + 12] =
        x + 0.009 * y * y * Math.sin(time.current * 1.61 + x * 0.47 + z * 0.28)
      leaves.instanceMatrix.array[16 * i + 13] =
        y + 0.018 * y * Math.sin(time.current * 2.21 + x * 0.52 + z * 0.24)
    })
    leaves.instanceMatrix.needsUpdate = true
  })
  useEffect(
    () => () => {
      for (const entry of group.children) {
        const mesh = entry as T.InstancedMesh<T.BoxGeometry, T.MeshLambertMaterial>
        mesh.dispose()
        mesh.material.map?.dispose()
        mesh.material.dispose()
      }
    },
    [group],
  )
  return <primitive object={group} />
})
function Box({ p, size, color }: { p: number[]; size: number[]; color: string }) {
  return (
    <mesh
      geometry={geometry}
      position={p as T.Vector3Tuple}
      scale={size as T.Vector3Tuple}
      castShadow
      receiveShadow
    >
      <meshLambertMaterial color={color} />
    </mesh>
  )
}
// Waypoints sit in front of each building, in world coordinates.
function waypoint(id: Island) {
  const { stage, job } = currentState()
  const x =
    id === 'dashboard'
      ? stage === 'questions'
        ? 2.8
        : stage === 'scanning'
          ? job?.stage === 'matching'
            ? -2
            : 1.2
          : -0.4
      : id === 'fixes'
        ? job?.stage === 'testing_candidate'
          ? 2
          : -1
        : id === 'reports'
          ? 1
          : 0.5
  return islands[id].position
    .clone()
    .add(new T.Vector3(x, 0.12, id === 'dashboard' ? 5.15 : id === 'reports' ? 4.7 : 3.65))
}
function Camera({ flight, id, map, reduced, close }: Props) {
  const time = useContext(Time)
  const previous = useRef({ aim: new T.Vector3(), zoom: 0, yaw: 0 })
  const focus = useRef(0)
  const lastHome = useRef(id)
  const onBridge = useRef(false)
  const camera = useThree((s) => s.camera) as T.OrthographicCamera
  const avatar = useRef<T.Group>(null!),
    limbs = useRef<T.Group>(null!)
  const { width, height } = useThree((s) => s.size)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const anchor = useRef(waypoint(id))
  const initial = useRef(waypoint(id))
  const started = useRef<Flight | null>(null)
  const phase = useRef(0)
  useFrame((_, dt) => {
    if (!camera.isOrthographicCamera) return
    const pose = map ? mapPose : islands[id]
    let aim = pose.target.clone(),
      span = pose.height,
      distance = 76
    const blendRate = 1 - Math.exp(-Math.min(0.12, dt) * 7.8)
    focus.current = T.MathUtils.lerp(focus.current, close ? 1 : 0, reduced ? 1 : blendRate)
    const closeAim = { dashboard: 3.45, settings: 4.92, fixes: 1.02, reports: 1.6 }
    if (close) {
      span = { dashboard: 18, settings: 18.3, fixes: 12.65, reports: 13.34 }[id]
      aim.y = closeAim[id]
    }
    let yaw = close ? (reduced ? previous.current.yaw : Math.sin(time.current * 0.33) * 0.22) : 0
    const actor = avatar.current
    const elapsed = time.current
    actor.visible = !map
    let walking = false
    if (flight) {
      const index = Math.min(Math.floor(flight.progress), flight.legs.length - 1)
      const leg = flight.legs[index],
        u = flight.progress - index
      const a = islands[leg.reverse ? leg.to : leg.from],
        b = islands[leg.destination]
      if (started.current !== flight) {
        started.current = flight
        anchor.current.copy(actor.position)
      }
      // Ease from the last island pose to the bridge and off it again.
      const t = T.MathUtils.clamp((u - 0.21) / 0.58, 0, 1)
      const v = leg.reverse ? 1 - t : t
      const point = leg.curve.getPointAt(v)
      const dir = leg.curve.getTangentAt(v).multiplyScalar(leg.reverse ? -1 : 1)
      point.y += 0.14 + bridgeHeight(leg.from, leg.to, v, elapsed)
      if (u < 0.21) {
        const from = index ? waypoint(leg.reverse ? leg.to : leg.from) : anchor.current
        dir.subVectors(point, from).normalize()
        point.lerp(from, 1 - smooth(u / 0.21))
      } else if (u > 0.79) {
        const to = waypoint(leg.destination)
        dir.subVectors(to, point).normalize()
        point.lerp(to, smooth((u - 0.79) / 0.21))
      }
      actor.position.copy(point)
      actor.rotation.y = Math.atan2(dir.x, dir.z)
      walking = true
      const blend = smooth(Math.min(1, u / 0.35, (1 - u) / 0.35))
      aim = a.target
        .clone()
        .lerp(b.target, smooth(u))
        .lerp(
          point
            .clone()
            .addScaledVector(dir, 0.58)
            .add(new T.Vector3(0, 0.85, 0)),
          blend,
        )
      span = T.MathUtils.lerp(T.MathUtils.lerp(a.height, b.height, smooth(u)), 10.4, blend)
      distance -= blend * 25
    } else {
      const target = waypoint(id)
      target.y += islandHeight(id, elapsed)
      const d = target.clone().sub(actor.position)
      walking = !reduced && d.length() > 0.09 && d.length() < 10
      if (walking) {
        actor.position.addScaledVector(d, Math.min(1, (dt * 4.8) / d.length()))
        actor.rotation.y = Math.atan2(d.x, d.z)
      } else {
        actor.position.copy(target)
        actor.rotation.y = 0.18 + Math.sin(elapsed * 1.6) * 0.07
      }
    }
    phase.current += dt * 15
    const swing = walking ? Math.sin(phase.current) : 0
    actor.position.y += walking && flight ? Math.abs(swing) * 0.11 : 0
    const question = !walking && currentState().stage === 'questions' && id === 'dashboard'
    limbs.current.children.forEach((limb, i) => {
      limb.rotation.x = swing * (i % 2 ? 0.71 : -0.71)
      limb.rotation.z = i === 3 && question ? -1.95 + Math.sin(elapsed * 3) * 0.12 : 0
    })
    const prev = previous.current
    const zoom = Math.min(height / span, width / (span * (map ? 1.62 : 1.46)))
    const landing = !flight && (onBridge.current || lastHome.current !== id)
    lastHome.current = id
    onBridge.current = !!flight
    const mix =
      landing || reduced || !prev.zoom
        ? 1
        : flight
          ? T.MathUtils.lerp(blendRate, 1, smooth(Math.min(flight.progress / 0.18, 1)))
          : blendRate
    prev.aim.lerp(aim, mix)
    prev.zoom = T.MathUtils.lerp(prev.zoom, zoom, mix)
    prev.yaw = T.MathUtils.lerp(prev.yaw, yaw, mix)
    yaw = prev.yaw
    const pitch = Math.asin(view.y) + (id === 'settings' ? -0.105 : 0.05) * focus.current
    camera.position
      .set(Math.cos(pitch) * Math.sin(yaw), Math.sin(pitch), Math.cos(pitch) * Math.cos(yaw))
      .multiplyScalar(distance)
      .add(prev.aim)
    camera.lookAt(prev.aim)
    camera.zoom = prev.zoom
    camera.updateProjectionMatrix()
  }, -1)
  return (
    <group
      ref={avatar}
      position={initial.current}
      onClick={(e) => {
        e.stopPropagation()
        currentState().show('chat')
      }}
    >
      <mesh position={[0, 1.4, 0]}>
        <boxGeometry args={[1.5, 2.8, 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <Box p={[0, 1.15, 0]} size={[0.69, 0.84, 0.4]} color="#138e8b" />
      <Box p={[0, 1.98, 0]} size={[0.77, 0.77, 0.77]} color="#d48d5a" />
      <Box p={[0, 2.31, 0]} size={[0.84, 0.24, 0.84]} color={trim} />
      <Box p={[0, 2, -0.34]} size={[0.8, 0.55, 0.21]} color={trim} />
      {[-1, 1].map((i) => (
        <Box key={i} p={[0.18 * i, 2, 0.39]} size={[0.1, 0.13, 0.04]} color="#312734" />
      ))}
      <group ref={limbs}>
        {[-0.18, 0.18, 0.49, -0.49].map((x) => (
          <group key={x} position={[x, Math.abs(x) < 0.3 ? 0.78 : 1.54, 0]}>
            <Box
              p={[0, -0.37, 0]}
              size={[0.294, 0.74, 0.32]}
              color={Math.abs(x) < 0.3 ? '#293866' : '#b37045'}
            />
          </group>
        ))}
      </group>
    </group>
  )
}
function Smoke() {
  const time = useContext(Time)
  const ref = useRef<T.Group>(null!)
  useFrame(() =>
    ref.current.children.forEach((p, i) => {
      const t = (time.current * 0.32 + i / 5) % 1
      p.position.set(-3.42 + t * 0.86, 11 + 2.8 * t, -0.7)
      p.scale.setScalar(0.22 + 0.51 * t)
      ;((p as T.Mesh).material as T.MeshBasicMaterial).opacity = (1 - t) * 0.6
    }),
  )
  return (
    <group ref={ref}>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh key={i} geometry={geometry}>
          <meshBasicMaterial color="#ede8df" transparent depthWrite={false} />
        </mesh>
      ))}
    </group>
  )
}
function Machinery({ id, reduced }: { id: Island; reduced: boolean }) {
  const time = useContext(Time)
  const rig = useMemo(() => new MotionRig(id), [id])
  const ui = useUI()
  const { exportTick } = ui
  const data = useMemo(
    () => ({
      candidates: (ui.verification || ui.plan)?.candidates || [],
      findings: ui.scan?.findings || [],
    }),
    [ui.verification, ui.plan, ui.scan],
  )
  const busy = active(ui),
    running = busy && ui.stage === 'verifying'
  const results = useMemo(
    () =>
      Object.fromEntries(
        data.candidates.map((c, i) => [
          i + 1,
          c.status === 'verified' ? 'passed' : c.status === 'rejected' ? 'failed' : 'unverified',
        ]),
      ) as MotionState['results'],
    [data],
  )
  const invalidate = useThree((state) => state.invalidate)
  const lastExport = useRef(-10)
  const lastTick = useRef(exportTick)
  const state = useRef<MotionState>({
    time: 0,
    belt: 0,
    engine: 0,
    lever: 0.68,
    preset: 0.72,
    running: false,
    busy: false,
    exportAge: 10,
    candidates: [],
    results: {},
    findings: [],
  })
  const speed = useRef(0.96)
  useLayoutEffect(() => {
    const s = state.current
    s.candidates = data.candidates.map((_, i) => i + 1)
    s.findings = data.findings.slice(0, 5).map((_, i) => i + 1)
    s.results = results
    s.running = running
    s.busy = busy
    if (lastTick.current !== exportTick) {
      lastTick.current = exportTick
      lastExport.current = reduced ? -10 : time.current
    }
    invalidate()
  }, [data, results, running, busy, exportTick, time, reduced, invalidate])
  useEffect(() => () => rig.release(), [rig])
  useFrame(() => {
    const s = state.current
    const dt = time.current - s.time
    s.time = time.current
    s.exportAge = s.time - lastExport.current
    speed.current = T.MathUtils.damp(speed.current, running ? 2.79 : 0.96, 5.4, dt)
    s.belt += speed.current * dt
    s.engine += dt * (busy ? 1.85 : 1)
    const lever = 0.68,
      preset = 0.32
    s.lever = reduced ? lever : T.MathUtils.damp(s.lever, lever, 11, dt)
    s.preset = reduced ? preset : T.MathUtils.damp(s.preset, preset, 6, dt)
    rig.update(s)
  })
  return (
    <>
      <primitive object={rig} />
      {id === 'settings' &&
        [1, -2].map((z) => (
          <mesh
            key={z}
            position={[4, 1.63, z]}
            onClick={() => {
              if (useUI.getState().arrived !== 'settings' || useUI.getState().map) return
              if (z < 0) useUI.getState().show('performance')
              else useUI.getState().show('database')
            }}
          >
            <boxGeometry args={[2.14, 1.98, 1.54]} />
            <meshBasicMaterial transparent opacity={0} depthWrite={false} />
          </mesh>
        ))}
    </>
  )
}
function islandHeight(id: Island, t: number) {
  return Math.sin(t * 0.78 + order.indexOf(id)) * 0.16
}
function bridgeHeight(from: Island, to: Island, u: number, t: number) {
  return (
    T.MathUtils.lerp(islandHeight(from, t), islandHeight(to, t), u) +
    0.105 * Math.sin(Math.PI * u) * Math.sin(1.62 * t + order.indexOf(to))
  )
}
const Land = memo(function Land({ id, reduced }: { id: Island; reduced: boolean }) {
  const time = useContext(Time)
  const base = useMemo(() => terrain(id), [id]),
    house = useMemo(() => building(id), [id])
  const ref = useRef<T.Group>(null!)
  useFrame(() => {
    ref.current.position.y = islandHeight(id, time.current)
  })
  return (
    <group position={islands[id].position}>
      <group ref={ref}>
        <Voxels blocks={base} />
        <group
          rotation-y={id === 'dashboard' ? 0.42 : 0.39}
          position={id === 'dashboard' ? [-0.95, 0, -0.87] : [0, 0, 0]}
        >
          <Voxels blocks={house} />
          {id === 'dashboard' && <Smoke />}
          <Machinery id={id} reduced={reduced} />
        </group>
      </group>
    </group>
  )
})
function Bridges({ blocks }: { blocks: Blocks }) {
  const time = useContext(Time)
  const ref = useRef<T.Group>(null!)
  const links = useMemo(
    () =>
      bridges.map((b) => {
        const start = b.curve.getPoint(0),
          dir = b.curve.getPoint(1).sub(start)
        return { ...b, start, dir }
      }),
    [],
  )
  // Bind each plank, rail and post to the nearest spline once.
  const bindings = useMemo(
    () =>
      [...blocks.items.values()].map((rows) =>
        rows.map(({ m }) => {
          const p = new T.Vector3().setFromMatrixPosition(m)
          let best = Infinity,
            link = links[0],
            u = 0
          for (const item of links) {
            const v = T.MathUtils.clamp(
              p.clone().sub(item.start).dot(item.dir) / item.dir.lengthSq(),
              0,
              1,
            )
            const d = item.curve.getPointAt(v).distanceToSquared(p)
            if (d < best) {
              best = d
              link = item
              u = v
            }
          }
          return { y: p.y, u, link }
        }),
      ),
    [blocks, links],
  )
  useFrame(() => {
    const group = ref.current.children[0]
    group.children.forEach((o, i) => {
      const mesh = o as T.InstancedMesh
      bindings[i].forEach(({ y, u, link }, j) => {
        mesh.instanceMatrix.array[16 * j + 13] = y + bridgeHeight(link.from, link.to, u, time.current)
      })
      mesh.instanceMatrix.needsUpdate = true
    })
  })
  return (
    <group ref={ref}>
      <Voxels blocks={blocks} />
    </group>
  )
}
function Scape({ reduced }: { reduced: boolean }) {
  const time = useContext(Time)
  const clouds = useRef<T.Group>(null!)
  const [paths, decor, sky] = useMemo(() => {
    const d = new Blocks(),
      c = new Blocks()
    land(d, 3, 3, 'decor')
    for (let i = 0; i < 30; i++) {
      const x = c.random() * 95 - 47,
        z = c.random() * 87 - 69,
        y = -16
      for (let j = 0; j < 5; j++)
        c.box(
          x + c.random() * 5,
          y + c.random() * 0.74,
          z + c.random() * 2,
          2 + c.random() * 3,
          0.84,
          2.48,
          '#ffffff',
          'cloud',
          0.48,
        )
    }
    return [bridgeBlocks(), d, c]
  }, [])
  useFrame(() => {
    clouds.current.position.x = Math.sin(time.current * 0.078) * 4.3
  })
  return (
    <>
      <group ref={clouds}>
        <Voxels blocks={sky} />
      </group>
      <Bridges blocks={paths} />
      {[
        [-21, 0, -4],
        [39, -2, -5],
        [5, 0, -44],
        [-35, 0, 18],
        [39, 1, 20],
        [2, -3, 36],
      ].map(([x, y, z]) => (
        <group key={x + ',' + z} position={[x, y, z]}>
          <Voxels blocks={decor} />
        </group>
      ))}
      {order.map((id) => (
        <Land id={id} key={id} reduced={reduced} />
      ))}
    </>
  )
}
function Light({ id, map }: { id: Island; map: boolean }) {
  const sun = useRef<T.DirectionalLight>(null!)
  const p = map ? mapPose.target : islands[id].position
  useLayoutEffect(() => {
    sun.current.target.position.copy(p)
    sun.current.target.updateMatrixWorld()
  }, [p])
  return (
    <>
      <hemisphereLight args={['#fff8ec', '#ede4ed', 1.76]} />
      <directionalLight
        ref={sun}
        position={[p.x - 15, 29, p.z + 13]}
        intensity={2.08}
        color="#fff1d4"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={16}
        shadow-camera-bottom={-16}
        shadow-camera-far={75}
        shadow-bias={-0.00045}
        shadow-normalBias={0.028}
      />
    </>
  )
}
function FirstFrame({ ready }: { ready: () => void }) {
  const sent = useRef(false)
  useFrame(() => {
    if (!sent.current) {
      sent.current = true
      ready()
    }
  })
  return null
}
export default function World(props: Props) {
  return (
    <Canvas
      frameloop={props.reduced ? 'demand' : 'always'}
      dpr={[1, 1.65]}
      shadows="soft"
      gl={{ antialias: true, alpha: true, toneMapping: T.NoToneMapping }}
      aria-hidden="true"
    >
      <OrthographicCamera makeDefault near={0.1} far={180} position={[0, 35, 65]} />
      <Timeline reduced={props.reduced}>
        <FirstFrame ready={props.ready} />
        <Camera {...props} />
        <Light id={props.id} map={props.map} />
        <Scape reduced={props.reduced} />
      </Timeline>
    </Canvas>
  )
}
