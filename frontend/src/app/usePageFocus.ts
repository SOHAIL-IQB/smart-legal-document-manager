import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router'

/**
 * After a move to another page, focus its main heading, so the next Tab starts on the new page and
 * a screen reader says where the visitor is (Phase 10 accessibility audit: focus stayed on <body>).
 * Not on arrival, where the browser starts at the top anyway, and not when only the query changes
 * (a filter, the version being read). The heading may arrive with the page's data, so it is waited
 * for, briefly.
 */
export function usePageFocus() {
  const { pathname } = useLocation()
  const arrived = useRef(false)
  useEffect(() => {
    if (!arrived.current) {
      arrived.current = true
      return
    }
    let frame = 0
    let tries = 0
    const focusHeading = () => {
      const heading = document.querySelector<HTMLElement>('main h1')
      if (heading) {
        heading.tabIndex = -1
        heading.focus()
      } else if (++tries < 300) {
        frame = requestAnimationFrame(focusHeading) // about five seconds at 60 frames a second
      }
    }
    frame = requestAnimationFrame(focusHeading)
    return () => cancelAnimationFrame(frame)
  }, [pathname])
}
