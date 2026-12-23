import { Train, DT } from '../../src/sim/train'
import { Service } from '../../src/sim/service'

// Test-only driver. Predict B4 stopping distance using the actual route grade
// and brake-cylinder state; trim with manual notches. Never modifies train pose.
export function testNotch(run: Service): number {
  if (run.waiting) return 5
  const t = run.train
  const remaining = run.next.s - t.s
  if (remaining > Math.max(15, t.v*t.v/1.0 + 15)) return 5
  // At most one brake prediction every tenth of a second except at crawl.
  const prediction = new Train(t.mass - 330000)
  const spacing = run.route.lengthM / run.profile.grade.length
  function stopping(notch: number) {
    Object.assign(prediction, t)
    for (let i = 0; i < 16000 && (i === 0 || prediction.v > 0); i++) {
      const k = ((run.position + prediction.s - t.s) % run.route.lengthM + run.route.lengthM) % run.route.lengthM / spacing
      const j = Math.floor(k)
      const grade = run.profile.grade[j] + (run.profile.grade[(j+1)%run.profile.grade.length]-run.profile.grade[j])*(k-j)
      prediction.step(notch, grade, 1/run.profile.curvature[j])
    }
    return prediction.s - t.s
  }
  if (remaining < 0.45 && t.v < 0.6) return -7
  if (t.v < 0.12 && remaining > 0.35) return 1
  const error = remaining - stopping(-4)
  if (error > Math.max(0.1,t.v*DT*10)) return t.cylinder > 0.1 ? -3 : remaining < 15 ? 1 : 5
  if (error < -0.12) return -5
  return -4
}

export function installTestDriver(run: Service) {
  const step = run.step.bind(run)
  let next = 5
  run.step = notch => {
    if (run.ticks % 10 === 0 || run.train.v < 1) next = testNotch(run)
    step(notch === 5 ? next : notch)
  }
}

// Precompute driver commands before browser frame timing starts so the
// benchmark measures the simulator, not the test driver's predictions.
export function installRecordedDriver(run: Service) {
  const rehearsal = new Service(
    run.route,
    run.profile,
    run.stops.length,
    run.position,
    run.direction,
    undefined,
    run.strictAtc,
  )
  const commands = new Int8Array(650000)
  let notch = 5
  while (rehearsal.ticks < commands.length && !(rehearsal.waiting && rehearsal.index === rehearsal.stops.length - 1)) {
    if (rehearsal.ticks % 10 === 0 || rehearsal.train.v < 1) notch = testNotch(rehearsal)
    commands[rehearsal.ticks] = notch
    rehearsal.step(notch)
  }
  if (!rehearsal.waiting || rehearsal.index !== rehearsal.stops.length - 1) throw Error('Test driver did not finish')
  const step = run.step.bind(run)
  run.step = input => step(input === 5 ? commands[run.ticks] : input)
}
