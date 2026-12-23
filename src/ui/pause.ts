import type { Service } from '../sim/service'
import { savePrefs } from './prefs'

export function installDrivingShortcuts(
  service: Service,
  onDisplay: () => void,
  onEndRun?: () => void,
) {
  const hudStats = document.getElementById('hud')!
  const pauseMenu = document.getElementById('pause-menu')!
  const pauseResume = document.getElementById('pause-resume')!
  const pauseStrict = document.getElementById('pause-strict-atc') as HTMLInputElement
  const pauseMute = document.getElementById('pause-mute')!
  const pauseHud = document.getElementById('pause-hud')!
  const pauseStats = document.getElementById('pause-stats')!
  const pauseEndRun = document.getElementById('pause-end-run')

  let hudVisible = true
  let statsVisible = false
  let paused = false

  function toggleHud() {
    hudVisible = !hudVisible
    document.body.classList.toggle('hud-hidden', !hudVisible)
  }

  function toggleStats() {
    statsVisible = !statsVisible
    hudStats.hidden = !statsVisible
  }

  function setPaused(next: boolean) {
    paused = next
    pauseMenu.hidden = !paused
    if (paused) {
      pauseStrict.checked = service.strictAtc
      pauseResume.focus()
    }
  }

  function toggleMute() {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }))
  }

  pauseResume.addEventListener('click', () => setPaused(false))
  pauseStrict.addEventListener('change', () => {
    service.strictAtc = pauseStrict.checked
    const box = document.getElementById('strict-atc') as HTMLInputElement | null
    if (box) box.checked = service.strictAtc
    savePrefs({ strictAtc: service.strictAtc })
    onDisplay()
  })
  pauseMute.addEventListener('click', toggleMute)
  pauseHud.addEventListener('click', () => {
    toggleHud()
    setPaused(false)
  })
  pauseStats.addEventListener('click', () => {
    toggleStats()
    setPaused(false)
  })
  pauseEndRun?.addEventListener('click', () => {
    setPaused(false)
    onEndRun?.()
  })
  document.getElementById('mute')?.addEventListener('click', toggleMute)
  pauseMenu.addEventListener('click', (event) => {
    if (event.target === pauseMenu) setPaused(false)
  })

  window.addEventListener('keydown', (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const tag = (event.target as HTMLElement | null)?.tagName
    const inInput = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA'
    if (event.code === 'Escape') {
      event.preventDefault()
      setPaused(!paused)
      return
    }
    if (event.code === 'F3') {
      event.preventDefault()
      toggleStats()
      return
    }
    if (event.code === 'KeyV' && !inInput && !event.repeat) {
      event.preventDefault()
      toggleHud()
    }
  })

  return { toggleHud, toggleStats, setPaused }
}
