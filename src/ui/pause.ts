export function installDrivingShortcuts(
  onPauseChange: (paused: boolean) => void,
  onEndRun?: () => void,
) {
  const hudStats = document.getElementById('hud')!
  const pauseMenu = document.getElementById('pause-menu')!
  const pauseResume = document.getElementById('pause-resume')!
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
    if (paused === next) return
    paused = next
    pauseMenu.hidden = !paused
    onPauseChange(paused)
    if (paused) pauseResume.focus()
  }

  function toggleMute() {
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }))
  }

  pauseResume.addEventListener('click', () => setPaused(false))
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
    if (paused && event.code === 'Space') {
      event.preventDefault()
      return
    }
    if (event.code === 'F3') {
      event.preventDefault()
      toggleStats()
      return
    }
    if (event.code === 'KeyV' && !paused && !inInput && !event.repeat) {
      event.preventDefault()
      toggleHud()
    }
  })

  return { toggleHud, toggleStats, setPaused, isPaused: () => paused }
}
