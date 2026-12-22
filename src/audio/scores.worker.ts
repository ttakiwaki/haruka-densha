import { melody, scores } from './melodies'

for (const name of Object.keys(scores)) {
  const samples = melody(name)
  postMessage({name, samples}, { transfer: [samples.buffer] })
}
postMessage(null)
