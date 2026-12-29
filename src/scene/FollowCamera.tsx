import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Vector3 } from 'three'
import { focus } from '../session'

const OFFSET = new Vector3(0, 9, 11)

export function FollowCamera() {
  const target = useRef(focus.clone())

  useFrame(({ camera }, delta) => {
    // For a new round or a new player to watch, cut there instead of flying.
    if (target.current.distanceTo(focus) > 10) target.current.copy(focus)
    // Trail slightly behind the player instead of being glued to them.
    target.current.lerp(focus, 1 - Math.exp(-8 * delta))
    camera.position.copy(target.current).add(OFFSET)
    camera.lookAt(target.current)
  })

  return null
}
