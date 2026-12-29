import { useEffect, useRef } from 'react'

/** Run something every frame while a component is shown, without re-rendering it. */
export function useEveryFrame(callback: () => void) {
  const latest = useRef(callback)
  useEffect(() => {
    latest.current = callback
  })
  useEffect(() => {
    let frame = 0
    const update = () => {
      latest.current()
      frame = requestAnimationFrame(update)
    }
    update()
    return () => cancelAnimationFrame(frame)
  }, [])
}

type Props = { className: string; read: () => string; pop?: boolean }

/** Text that changes often. `pop` makes it bounce on each change. */
export function LiveText({ className, read, pop }: Props) {
  const element = useRef<HTMLDivElement>(null!)
  const shown = useRef<string | null>(null)

  useEveryFrame(() => {
    const text = read()
    if (text === shown.current) return
    shown.current = text
    // The game font's digits differ in width. Fixed-width boxes stop them jittering.
    element.current.replaceChildren(
      ...[...text].map((character) => {
        const span = document.createElement('span')
        span.textContent = character
        if (/\d/.test(character)) span.className = 'digit'
        return span
      }),
    )
    if (pop) {
      element.current.animate(
        [{ transform: 'scale(2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }],
        { duration: 250, easing: 'ease-out' },
      )
    }
  })

  return <div className={className} ref={element} />
}
