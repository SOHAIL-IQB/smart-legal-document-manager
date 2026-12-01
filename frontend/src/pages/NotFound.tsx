import { Link, useLocation } from 'react-router'

import { useSession } from '@/auth/session'

import './not-found/not-found.css'

/** An address with nothing filed under it: said plainly, with the ways back. */
export function NotFound() {
  const { pathname } = useLocation()
  const signedIn = Boolean(useSession().data)

  return (
    // One main landmark, holding the heading too (Phase 10 accessibility audit).
    <main className="not-found" aria-labelledby="not-found-title">
      <title>Page not found · Inkstep</title>
      <div className="not-found__face">
        <Link to="/" className="not-found__wordmark" aria-label="Inkstep, home">
          <span className="not-found__mark" aria-hidden="true" />
          Inkstep
        </Link>
        <h1 id="not-found-title" className="not-found__title">
          No such page.
        </h1>
      </div>
      <div className="not-found__underside">
        <p className="not-found__text">
          Nothing is filed at <code className="not-found__path">{pathname}</code>. The address may be
          mistyped, or the page was moved.
        </p>
        <p className="not-found__ways">
          <Link to="/" className="button-primary">
            Go to the start
          </Link>
          {signedIn && (
            <Link to="/documents" className="text-button">
              Your documents
            </Link>
          )}
        </p>
      </div>
    </main>
  )
}
