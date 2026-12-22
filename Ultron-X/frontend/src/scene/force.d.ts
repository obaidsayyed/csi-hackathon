declare module 'd3-force-3d' {
  interface Simulation {
    stop(): Simulation
    force(key: string, value: unknown): Simulation
    tick(n: number): Simulation
  }
  export function forceSimulation(
    points: { x: number; y: number; z: number }[],
    dimensions: number,
  ): Simulation
  export function forceCollide<T>(radius: (node: T) => number): unknown
  export function forceManyBody(): { strength(n: number): unknown }
}
