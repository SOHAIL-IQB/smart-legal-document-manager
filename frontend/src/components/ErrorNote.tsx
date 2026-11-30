import { describeError } from '@/lib/errors'

/** A failure, in the API's words, with its request reference and, when it helps, a retry. */
export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  const { message, requestId } = describeError(error)
  return (
    <div role="alert" className="form-alert">
      <p>{message}</p>
      {requestId && <p className="form-alert__reference">Reference: {requestId}</p>}
      {retry && (
        <p>
          <button type="button" className="text-button" onClick={retry}>
            Try again
          </button>
        </p>
      )}
    </div>
  )
}
