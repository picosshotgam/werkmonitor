import { useCallback, useRef, useState } from 'react'
import type { Alert } from '../types/monitoring'
import { useNewAlarms } from './useNewAlarms'

const STORAGE_KEY = 'werkmonitor.alarmSound'

function storedEnabled() {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'on'
  } catch {
    return false
  }
}

/** A short two- or three-tone beep (three for critical alarms), made in the browser. */
function beep(context: AudioContext, critical: boolean) {
  const tones = critical ? [880, 660, 880] : [880, 660]
  tones.forEach((frequency, index) => {
    const start = context.currentTime + index * 0.22
    const oscillator = context.createOscillator()
    const gain = context.createGain()
    oscillator.type = 'sine'
    oscillator.frequency.value = frequency
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(0.25, start + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2)
    oscillator.connect(gain).connect(context.destination)
    oscillator.start(start)
    oscillator.stop(start + 0.21)
  })
}

/**
 * Sound and desktop notification when a new alarm opens while the dashboard is open. Browsers
 * only allow sound and the notification permission after a click, so the user turns it on.
 * Only alarms opened after the page was loaded count, so a page refresh stays quiet.
 */
export function useAlarmSound(openAlerts: Alert[]) {
  const [enabled, setEnabled] = useState(storedEnabled)
  const audioRef = useRef<AudioContext | null>(null)
  const [audioReady, setAudioReady] = useState(false)
  useNewAlarms(openAlerts, (alert) => {
    if (!enabled) return
    const critical = alert.severity === 'CRITICAL'
    if (audioRef.current) beep(audioRef.current, critical)
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification(`${critical ? 'CRITICAL' : 'Alarm'}: ${alert.ruleName}`, {
        body: `${alert.machineDisplayName} (${alert.machineId})`,
        tag: alert.id,
      })
    }
  })

  const toggle = useCallback(() => {
    // After a reload the "on" setting is remembered, but the browser needs a click before it plays
    // sound: the first click then switches the sound on instead of off.
    const next = !enabled || !audioReady
    if (next) {
      // Created on the click, so the browser lets it play.
      audioRef.current ??= new AudioContext()
      void audioRef.current.resume()
      beep(audioRef.current, false)
      setAudioReady(true)
      if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission()
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off')
    } catch {
      // Remembering the choice is only a convenience.
    }
    setEnabled(next)
  }, [audioReady, enabled])

  /** on: sounding; waiting: switched on before a reload, needs one click; off. */
  const mode: 'on' | 'waiting' | 'off' = !enabled ? 'off' : audioReady ? 'on' : 'waiting'
  return { mode, toggle }
}
