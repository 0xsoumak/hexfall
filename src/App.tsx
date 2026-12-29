import { Canvas } from '@react-three/fiber'
import { Arena } from './scene/Arena'
import { FollowCamera } from './scene/FollowCamera'
import { Ghost, Popups } from './scene/Ghost'
import { Players } from './scene/Player'
import { Simulation } from './scene/Simulation'
import { SoundEffects } from './scene/SoundEffects'
import { Stars } from './scene/Stars'
import { Sun } from './scene/Sun'
import { Hud } from './ui/Hud'
import { SoundControl } from './ui/SoundControl'

export function App() {
  return (
    <>
      <Canvas shadows="percentage" camera={{ fov: 50 }}>
        <color attach="background" args={['#1b1f3b']} />
        <ambientLight intensity={0.8} />
        <Sun />
        <Simulation />
        <Arena />
        <Players />
        <Ghost />
        <Popups />
        <Stars />
        <FollowCamera />
        <SoundEffects />
      </Canvas>
      <Hud />
      <SoundControl />
    </>
  )
}
