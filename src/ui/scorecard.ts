import { formatStopBadge, formatStopTiming, type Service, type StopResult } from '../sim/service'

export function createStopFeedback(service: Service, directionLabel: string) {
  const badge = document.getElementById('stop-badge')!
  const modal = document.getElementById('scorecard-modal')!
  const subEl = document.getElementById('scorecard-sub')!
  const stopsEl = document.getElementById('sc-stops')!
  const avgEl = document.getElementById('sc-avg')!
  const overrunsEl = document.getElementById('sc-overruns')!
  const ontimeEl = document.getElementById('sc-ontime')!
  const distEl = document.getElementById('sc-dist')!
  const listEl = document.getElementById('scorecard-list')!
  const againBtn = document.getElementById('scorecard-again')!

  let badgeTimer = 0
  let modalTimer = 0
  let lastEvents = service.stopResultEvents
  let autoShown = false

  function showBadge(result: StopResult) {
    badge.textContent = formatStopBadge(result)
    badge.className = `stop-badge is-${result.grade.toLowerCase()} is-visible`
    badge.hidden = false
    if (badgeTimer) clearTimeout(badgeTimer)
    badgeTimer = window.setTimeout(() => {
      badge.classList.remove('is-visible')
      badgeTimer = window.setTimeout(() => {
        badge.hidden = true
      }, 260)
    }, 4000)
  }

  function showScorecard(force = false) {
    if (!force && !modal.hidden) return
    const summary = service.getRunSummary()
    subEl.textContent = `${directionLabel} · ${summary.stopsCompleted}/${summary.totalStops} stops`
    stopsEl.textContent = `${summary.stopsCompleted}`
    avgEl.textContent = summary.stopsCompleted ? `±${summary.averageStopErrorM.toFixed(2)} m` : '—'
    overrunsEl.textContent = `${summary.overruns}`
    ontimeEl.textContent = summary.stopsCompleted ? `${summary.onTimeRatePct}%` : '—'
    distEl.textContent = `${(summary.distanceDrivenM / 1000).toFixed(2)} km`
    listEl.innerHTML = ''
    if (!summary.results.length) {
      const empty = document.createElement('div')
      empty.className = 'sc-empty'
      empty.textContent = 'No completed station stops recorded yet.'
      listEl.append(empty)
    } else {
      for (const r of summary.results) {
        const row = document.createElement('div')
        row.className = 'sc-row'
        const name = document.createElement('span')
        name.className = 'sc-row-name'
        name.textContent = `${r.code} ${r.nameEn}`
        const detail = document.createElement('span')
        detail.className = 'sc-row-detail'
        const sign = r.deltaM >= 0 ? '+' : ''
        detail.textContent = `${sign}${r.deltaM.toFixed(1)} m · ${formatStopTiming(r.lateS)}`
        const grade = document.createElement('span')
        grade.className = `sc-grade is-${r.grade.toLowerCase()}`
        grade.textContent = r.grade
        row.append(name, detail, grade)
        listEl.append(row)
      }
    }
    modal.hidden = false
    againBtn.focus()
  }

  againBtn.addEventListener('click', () => location.reload())
  modal.addEventListener('click', (event) => {
    if (event.target === modal) modal.hidden = true
  })

  function sync() {
    if (service.stopResultEvents !== lastEvents) {
      lastEvents = service.stopResultEvents
      if (service.lastStopResult) showBadge(service.lastStopResult)
    }
    const done = service.complete || (service.waiting && service.index === service.stops.length - 1)
    if (done && !autoShown) {
      autoShown = true
      modalTimer = window.setTimeout(() => showScorecard(true), 1800)
    }
  }

  return {
    sync,
    showBadge,
    showScorecard: () => {
      if (modalTimer) clearTimeout(modalTimer)
      showScorecard(true)
    },
    hideScorecard: () => {
      modal.hidden = true
    },
  }
}
