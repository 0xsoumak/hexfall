import { useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Object3D, type DirectionalLight } from 'three'
import { floorY } from '../game/world'
import { topVisibleFloor } from '../session'

const REACH = 34 // covers the widest floor and its shadows

/** Sunlight that moves down with the watched floor, so shadows stay sharp there. */
export function Sun() {
  const light = useRef<DirectionalLight>(null!)
  const [target] = useState(() => new Object3D())

  useFrame(() => {
    const y = floorY(topVisibleFloor())
    light.current.position.set(10, y + 20, 8)
    target.position.set(0, y, 0)
  })

  return (
    <>
      <primitive object={target} />
      <directionalLight
        ref={light}
        target={target}
        castShadow
        intensity={2}
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-REACH}
        shadow-camera-right={REACH}
        shadow-camera-top={REACH}
        shadow-camera-bottom={-REACH}
      />
    </>
  )
}
