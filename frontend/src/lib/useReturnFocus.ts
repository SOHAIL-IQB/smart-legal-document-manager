import { useRef } from 'react'

/**
 * Gives focus back to whatever opened a dialog when it closes.
 *
 * Radix returns focus to its own `Dialog.Trigger`. These dialogs are opened by state, from buttons,
 * menus or a shortcut, so there is no trigger and focus would fall to <body>. `onOpenAutoFocus`
 * fires before Radix moves focus in, so `document.activeElement` is still the opener.
 * https://www.radix-ui.com/primitives/docs/components/dialog#content
 */
export function useReturnFocus() {
  const opener = useRef<HTMLElement | null>(null)
  return {
    onOpenAutoFocus: () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    },
    onCloseAutoFocus: (event: Event) => {
      const target = opener.current
      opener.current = null
      if (target?.isConnected) {
        event.preventDefault()
        target.focus()
      }
    },
  }
}
