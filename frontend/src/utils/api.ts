/**
 * Requests that change something (acknowledge, reset, maintenance, login) need the login session
 * cookie, which the browser sends by itself, and the CSRF token. The backend puts the token in the
 * readable XSRF-TOKEN cookie; sending it back in a header proves the request comes from this
 * dashboard and not from another web site (OWASP CSRF protection).
 */
function csrfToken() {
  const match = document.cookie.split('; ').find((cookie) => cookie.startsWith('XSRF-TOKEN='))
  return match ? decodeURIComponent(match.slice('XSRF-TOKEN='.length)) : ''
}

export function postAction(url: string, body?: unknown) {
  return sendAction('POST', url, body)
}

export function sendAction(method: 'POST' | 'PUT' | 'DELETE', url: string, body?: unknown) {
  return fetch(url, {
    method,
    credentials: 'same-origin',
    headers: {
      Accept: 'application/json',
      'X-XSRF-TOKEN': csrfToken(),
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

export function postForm(url: string, fields: Record<string, string>) {
  return fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: { Accept: 'application/json', 'X-XSRF-TOKEN': csrfToken() },
    body: new URLSearchParams(fields),
  })
}

/** A readable message for a failed action. */
export const SESSION_ENDED_EVENT = 'werkmonitor:session-ended'

export async function actionError(response: Response, fallback: string) {
  if (response.status === 401) {
    // Let useAuth reload the user, so the top bar no longer shows someone who is logged out.
    window.dispatchEvent(new Event(SESSION_ENDED_EVENT))
    return 'Your session has ended. Please log in again.'
  }
  if (response.status === 403) return 'Your role is not allowed to do this.'
  try {
    const body = await response.json() as { message?: string; detail?: string }
    return body.detail ?? body.message ?? fallback
  } catch {
    return fallback
  }
}
