import { useRef } from 'react'

/**
 * Gives focus back to whatever opened a dialog when it closes.
 *
 * Radix returns focus to its own `Dialog.Trigger`. These dialogs are opened by state, from buttons,
 * menus or a shortcut, so there is no trigger and focus would fall to <body>. `onOpenAutoFocus`
 * fires before Radix moves focus in, so `document.activeElement` is still the opener.
 * https://www.radix-ui.com/primitives/docs/components/dialog#content
 *
 * `fallback` names where focus goes when the opener is gone, e.g. a Withdraw button whose version
 * is now withdrawn; without one, focus fell to <body>.
 */
export function useReturnFocus(fallback?: () => HTMLElement | null) {
  const opener = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    },
    onCloseAutoFocus: (event: Event) => {
      const opened = opener.current
      opener.current = null
      const target = opened?.isConnected ? opened : fallback?.()
      if (target?.isConnected) {
        event.preventDefault()
        target.focus()
      }
    },
  }
}
