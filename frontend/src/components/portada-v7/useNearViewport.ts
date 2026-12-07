// ES-446: true cuando el elemento está a menos de `margin` de la pantalla (y se queda así). Sin IntersectionObserver, true.
import { useEffect, useRef, useState } from 'react'

export function useNearViewport<T extends Element>(margin = '400px') {
  const ref = useRef<T>(null)
  const [near, setNear] = useState(() => typeof window !== 'undefined' && !('IntersectionObserver' in window))
  useEffect(() => {
    const element = ref.current
    if (near || !element || !('IntersectionObserver' in window)) return
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) { setNear(true); observer.disconnect() } }, { rootMargin: margin })
    observer.observe(element)
    return () => observer.disconnect()
  }, [near, margin])
  return [ref, near] as const
}
