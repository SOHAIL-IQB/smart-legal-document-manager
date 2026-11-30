import { renderHook } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'

import { useReturnFocus } from './useReturnFocus'

afterEach(() => document.body.replaceChildren())

function button(name: string) {
  const b = document.createElement('button')
  b.textContent = name
  document.body.append(b)
  return b
}

test('remembers what had focus when the dialog opened and gives it back on close', () => {
  const opener = button('Share')
  opener.focus()
  const { result } = renderHook(() => useReturnFocus())
  result.current.onOpenAutoFocus()
  button('inside the dialog').focus()

  const close = new Event('closeAutoFocus', { cancelable: true })
  result.current.onCloseAutoFocus(close)
  expect(close.defaultPrevented).toBe(true) // Radix then skips its own (empty) trigger focus
  expect(document.activeElement).toBe(opener)
})

test('an opener that has left the page is not focused; Radix keeps its default', () => {
  const opener = button('Withdraw version 2')
  opener.focus()
  const { result } = renderHook(() => useReturnFocus())
  result.current.onOpenAutoFocus()
  opener.remove() // the version was withdrawn and its button is gone

  const close = new Event('closeAutoFocus', { cancelable: true })
  result.current.onCloseAutoFocus(close)
  expect(close.defaultPrevented).toBe(false)
})
