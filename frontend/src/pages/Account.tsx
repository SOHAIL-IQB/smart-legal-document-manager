import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'

import { deleteAccount, downloadExport } from '@/api/account'
import { ApiError } from '@/api/client'
import { currentWorkspace } from '@/api/demo'
import { endSession, useSession } from '@/auth/session'
import { ErrorNote } from '@/components/ErrorNote'
import { Field } from '@/components/Field'
import { exactTime, timeAgo } from '@/lib/time'

import './account-page/account-page.css'

const date = new Intl.DateTimeFormat('en', { dateStyle: 'long' })

/** Who you are, everything kept about you, and the one irreversible act, set apart. */
export function Account() {
  const user = useSession().data
  const workspace = useQuery({
    queryKey: ['demo-workspace', user?.id],
    queryFn: ({ signal }) => currentWorkspace(signal),
    enabled: Boolean(user?.is_demo), // members have none, and asking got a 404
    retry: false,
    meta: { silent: true },
  })
  const exportData = useMutation({
    mutationFn: downloadExport,
    meta: { silent: true },
    onSuccess: (name) => toast.success(`Downloaded ${name}.`),
  })
  if (!user) return null

  return (
    <main className="account-page">
      <title>Account · Inkstep</title>
      <section className="page-band" aria-labelledby="account-page-title">
        <h1 id="account-page-title" className="page-band__title">
          Account.
        </h1>
        <span className="tag tag--label">
          <span className="sr-only">Signed in as </span>
          {user.name}
        </span>
      </section>

      <div className="account-page__body">
        <section className="account-section" aria-labelledby="you">
          <h2 id="you" className="account-section__title">
            You
          </h2>
          <dl className="account-facts">
            <div>
              <dt>Name</dt>
              <dd>{user.name}</dd>
            </div>
            <div>
              <dt>Email</dt>
              <dd>{user.email}</dd>
            </div>
            <div>
              <dt>Member since</dt>
              <dd>
                <time dateTime={user.created_at}>{date.format(new Date(user.created_at))}</time>
              </dd>
            </div>
          </dl>
        </section>

        <section className="account-section" aria-labelledby="your-data">
          <h2 id="your-data" className="account-section__title">
            Your data
          </h2>
          <p>
            One JSON file with everything Inkstep keeps about you: your profile, the documents you belong
            to and your role on each, every version you wrote, your activity and your notifications.
          </p>
          <button
            type="button"
            className="tag tag--large"
            disabled={exportData.isPending}
            onClick={() => exportData.mutate()}
          >
            <Download aria-hidden size={18} />
            {exportData.isPending ? 'Preparing your file…' : 'Download your data'}
          </button>
          {exportData.isError && <ErrorNote error={exportData.error} />}
        </section>

        <section className="account-section account-section--last" aria-labelledby="delete">
          <h2 id="delete" className="account-section__title">
            Delete your account
          </h2>
          {workspace.isSuccess ? (
            <p>
              This is a demo account, deleted with its workspace{' '}
              <time dateTime={workspace.data.workspace.expires_at} title={exactTime(workspace.data.workspace.expires_at)}>
                {timeAgo(workspace.data.workspace.expires_at)}
              </time>
              , with its documents and the other two sample people. It has no password, so there is
              nothing to delete here first.
            </p>
          ) : (
            <DeleteForm />
          )}
        </section>
      </div>
    </main>
  )
}

function DeleteForm() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [fieldError, setFieldError] = useState<string>()
  const passwordField = useRef<HTMLInputElement>(null)
  const remove = useMutation({
    mutationFn: () => deleteAccount(password),
    meta: { silent: true },
    onSuccess: async () => {
      // Leave first, committed at once: clearing the session while a signed-in page is still
      // mounted lets its guard send the visitor to sign-in instead. Awaiting alone wasn't enough on
      // a slow device, because the new page renders in a transition (flushSync skips it).
      await navigate('/', { replace: true, flushSync: true })
      endSession(queryClient)
      toast.success('Your account is deleted.')
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 403) {
        setFieldError(error.message)
        passwordField.current?.focus() // to the field the answer is about (accessibility audit)
      }
    },
  })

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!password) {
      setFieldError('Enter your password to confirm.')
      return passwordField.current?.focus()
    }
    setFieldError(undefined)
    remove.mutate()
  }

  const owned =
    remove.error instanceof ApiError && remove.error.status === 409
      ? ((remove.error.details as { documents?: { id: number; title: string }[] } | undefined)?.documents ?? [])
      : []

  return (
    <form noValidate onSubmit={submit} className="account-delete">
      <p>What happens, before you decide:</p>
      <ul className="account-delete__list">
        <li>Your name and email are removed, and you can’t sign in again.</li>
        <li>Documents only you belong to are deleted.</li>
        <li>
          Documents you share stay with the others. The versions you wrote stay on their record, signed
          “Deleted user”.
        </li>
        <li>If you are the last owner of a document others still use, make someone else an owner first.</li>
      </ul>
      <Field
        ref={passwordField}
        label="Password"
        type="password"
        autoComplete="current-password"
        error={fieldError}
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {remove.isError && !(remove.error instanceof ApiError && remove.error.status === 403) && (
        <div role="alert" className="form-alert">
          <p>{remove.error.message}</p>
          {owned.length > 0 && (
            <ul className="account-delete__owned">
              {owned.map((document) => (
                <li key={document.id}>
                  <Link to={`/documents/${document.id}`}>{document.title}</Link>
                </li>
              ))}
            </ul>
          )}
          {remove.error instanceof ApiError && remove.error.requestId && (
            <p className="form-alert__reference">Reference: {remove.error.requestId}</p>
          )}
        </div>
      )}
      <button type="submit" className="button-primary account-delete__button" disabled={remove.isPending}>
        {remove.isPending ? 'Deleting…' : 'Delete my account'}
      </button>
    </form>
  )
}
