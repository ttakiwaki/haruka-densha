import { WeatherClock, type Weather } from '../shaders/weather'

export function conditions() {
  const params = new URLSearchParams(location.search)
  const clock = new WeatherClock()
  const hour = document.querySelector<HTMLInputElement>('#hour')!
  const rate = document.querySelector<HTMLInputElement>('#cycle')!
  const weather = document.querySelector<HTMLSelectElement>('#weather')!
  const quality = document.querySelector<HTMLSelectElement>('#quality')!
  const high = params.get('quality') === 'high'
  quality.value = high ? 'high' : 'medium'
  if (params.has('hour')) hour.value = params.get('hour')!
  if (params.has('cycle')) rate.value = params.get('cycle')!
  if (params.get('weather') === 'rain' || params.get('weather') === 'dynamic')
    weather.value = params.get('weather')!
  const initial = Number(params.get('hour'))
  clock.hour = params.has('hour') && initial >= 0 && initial < 24 ? initial : hour.valueAsNumber
  clock.speed = rate.valueAsNumber
  clock.mode = weather.value as Weather
  if (clock.mode === 'rain') clock.rain = clock.wet = 1

  function update() {
    const minutes = Math.floor(clock.hour * 60)
    document.getElementById('sky-time')!.textContent =
      String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
    document.getElementById('rate')!.textContent = clock.speed + '×'
    if (document.activeElement !== hour) hour.valueAsNumber = clock.hour
  }
  hour.oninput = () => {
    clock.hour = hour.valueAsNumber
    update()
  }
  rate.oninput = () => {
    clock.speed = rate.valueAsNumber
    update()
  }
  weather.onchange = () => {
    clock.mode = weather.value as Weather
  }
  quality.onchange = () => {
    params.set('quality', quality.value)
    params.set('weather', clock.mode)
    params.set('cycle', String(clock.speed))
    params.set('hour', String(clock.hour))
    location.search = params.toString()
  }
  for (const field of [hour, rate]) {
    field.addEventListener('pointerup', () => field.blur())
  }
  weather.addEventListener('change', () => weather.blur())
  update()
  setInterval(update, 500)
  return { high, clock }
}
