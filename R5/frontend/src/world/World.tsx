import { memo, useLayoutEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { OrthographicCamera } from '@react-three/drei'
import * as T from 'three'
import { Blocks, land, texture, oak, trim } from './blocks'
import { building, terrain, bridgeBlocks } from './scenery'
import { islands, mapPose, order, view } from './islands'
import type { Flight } from './useBridgeNavigation'
import type { Island } from '../types'
import { useUI, state } from '../store'
type Props = { flight: Flight | null; id: Island; reduced: boolean; map: boolean }
const geometry = new T.BoxGeometry()
const Voxels = memo(function Voxels({ blocks }: { blocks: Blocks }) {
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
      mesh.computeBoundingSphere()
      result.add(mesh)
    }
    return result
  }, [blocks])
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
  const { stage, job } = state()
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
function Camera({ flight, id, map, reduced }: Props) {
  const camera = useThree((s) => s.camera) as T.OrthographicCamera
  const avatar = useRef<T.Group>(null!),
    limbs = useRef<T.Group>(null!)
  const { width, height } = useThree((s) => s.size)
  const smooth = (t: number) => t * t * (3 - 2 * t)
  const anchor = useRef(waypoint(id))
  const initial = useRef(waypoint(id))
  const started = useRef<Flight | null>(null)
  const phase = useRef(0)
  useFrame(({ clock }, dt) => {
    if (!camera.isOrthographicCamera) return
    const pose = map ? mapPose : islands[id]
    let aim = pose.target.clone(),
      span = pose.height,
      distance = 76
    const actor = avatar.current
    const elapsed = reduced ? 0 : clock.elapsedTime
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
      point.y += 0.14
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
      target.y += Math.sin(elapsed * 0.7 + order.indexOf(id)) * 0.14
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
    const question = !walking && state().stage === 'questions' && id === 'dashboard'
    limbs.current.children.forEach((limb, i) => {
      limb.rotation.x = swing * (i % 2 ? 0.71 : -0.71)
      limb.rotation.z = i === 3 && question ? -1.95 + Math.sin(elapsed * 3) * 0.12 : 0
    })
    camera.position.copy(aim).addScaledVector(view, distance)
    camera.lookAt(aim)
    camera.zoom = Math.min(height / span, width / (span * (map ? 1.62 : 1.46)))
    camera.updateProjectionMatrix()
  }, -1)
  return (
    <group
      ref={avatar}
      position={initial.current}
      onClick={(e) => {
        e.stopPropagation()
        state().show('chat')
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
function Smoke({ reduced }: { reduced: boolean }) {
  const ref = useRef<T.Group>(null!)
  useFrame(({ clock }) =>
    ref.current.children.forEach((p, i) => {
      const t = ((reduced ? 0 : clock.elapsedTime * 0.32) + i / 5) % 1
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
function Belt({ reduced }: { reduced: boolean }) {
  const { verification, plan, stage, job } = useUI()
  const candidates = (verification || plan)?.candidates || []
  const start = Math.max(
    0,
    candidates.findIndex(
      (c) => c.id === (job?.summary?.candidate || verification?.recommendation?.candidate_id),
    ) - 1,
  )
  const visible = candidates.slice(start, start + 3)
  const running = stage === 'verifying' && job?.stage === 'testing_candidate',
    ref = useRef<T.Group>(null!)
  useFrame(({ clock }) =>
    ref.current.children.forEach((o, i) => {
      const moving = running && !reduced && visible[i]?.id === job?.summary?.candidate
      o.position.x = -0.94 + ((i * 2.65 + (moving ? clock.elapsedTime * 1.45 : 0)) % 7.95)
    }),
  )
  return (
    <group ref={ref}>
      {visible.map((c) => {
        const status = c.status
        return (
          <group key={c.id}>
            <Box
              p={[0, 1.87, 0.23]}
              size={[1.11, 1.14, 1.17]}
              color={status === 'verified' ? '#4bce55' : status === 'rejected' ? '#e94132' : '#d38f44'}
            />
            <Box p={[0, 1.91, 0.23]} size={[0.23, 1.13, 1.2]} color="#ffe0a1" />
          </group>
        )
      })}
    </group>
  )
}
function Lever({ reduced }: { reduced: boolean }) {
  const opened = useUI((s) => s.drawer === 'ai'),
    ref = useRef<T.Group>(null!)
  useFrame(() => {
    ref.current.rotation.z = T.MathUtils.lerp(
      ref.current.rotation.z,
      opened ? 0.68 : -0.68,
      reduced ? 1 : 0.16,
    )
  })
  return (
    <>
      <group position={[4, 1.4, -2]} onClick={() => useUI.getState().show('performance')}>
        <mesh>
          <boxGeometry args={[1.88, 1, 1.48]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
      <group ref={ref} position={[4, 1.2, 1]} onClick={() => state().show('ai')}>
        <Box p={[0, 0.61, 0]} size={[0.22, 1.22, 0.22]} color={oak} />
        <Box p={[0, 1.2, 0]} size={[0.41, 0.4, 0.41]} color="#f34328" />
      </group>
    </>
  )
}
const Land = memo(function Land({ id, reduced }: { id: Island; reduced: boolean }) {
  const base = useMemo(() => terrain(id), [id]),
    house = useMemo(() => building(id), [id])
  const ref = useRef<T.Group>(null!)
  useFrame(({ clock }) => {
    ref.current.position.y = reduced ? 0 : Math.sin(clock.elapsedTime * 0.7 + order.indexOf(id)) * 0.14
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
          {id === 'dashboard' ? (
            <Smoke reduced={reduced} />
          ) : id === 'fixes' ? (
            <Belt reduced={reduced} />
          ) : id === 'settings' ? (
            <Lever reduced={reduced} />
          ) : null}
        </group>
      </group>
    </group>
  )
})
function Scape({ reduced }: { reduced: boolean }) {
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
  useFrame(({ clock }) => {
    clouds.current.position.x = reduced ? 0 : Math.sin(clock.elapsedTime * 0.052) * 3
  })
  return (
    <>
      <group ref={clouds}>
        <Voxels blocks={sky} />
      </group>
      <Voxels blocks={paths} />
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
      <Camera {...props} />
      <Light id={props.id} map={props.map} />
      <Scape reduced={props.reduced} />
    </Canvas>
  )
}
