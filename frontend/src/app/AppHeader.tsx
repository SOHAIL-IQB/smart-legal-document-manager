import { Search } from 'lucide-react'
import { Link, NavLink } from 'react-router'

import { AccountMenu } from './AccountMenu'
import { Inbox } from './Inbox'
import { useOpenPalette } from './paletteContext'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** The sheet's top edge: wordmark, the main places, the palette and the account menu. */
export function AppHeader() {
  const openPalette = useOpenPalette()
  return (
    <header className="app-header">
      {/* The first stop: past the header, to the page's heading (Phase 10 accessibility audit). */}
      <a
        href="#page"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault()
          const heading = document.querySelector<HTMLElement>('main h1')
          if (!heading) return
          heading.tabIndex = -1
          heading.focus()
        }}
      >
        Skip to the page
      </a>
      <Link to="/documents" className="app-header__wordmark" aria-label="Inkstep, your documents">
        <span className="app-header__mark" aria-hidden="true" />
        Inkstep
      </Link>
      <nav aria-label="Main" className="app-header__nav">
        <NavLink to="/documents" end className="tag">
          Documents
        </NavLink>
        <Inbox />
      </nav>
      <div className="app-header__tools">
        <button
          type="button"
          className="tag"
          onClick={openPalette}
          aria-keyshortcuts="Meta+K Control+K"
        >
          <Search aria-hidden size={15} />
          Jump to…
          <kbd className="tag__key">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <AccountMenu />
      </div>
    </header>
  )
}
