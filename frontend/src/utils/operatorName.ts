const NAME_STORAGE_KEY = 'werkmonitor.acknowledgedBy'

/** The name last typed into an acknowledgement or reset; there is no login yet. */
export function storedOperatorName() {
  try {
    return window.localStorage.getItem(NAME_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function rememberOperatorName(name: string) {
  try {
    window.localStorage.setItem(NAME_STORAGE_KEY, name)
  } catch {
    // Remembering the name is only a convenience.
  }
}
