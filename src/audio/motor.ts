import { Inverter } from './model'

declare const sampleRate: number
declare class AudioWorkletProcessor {}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class Motor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'speed', automationRate: 'k-rate' }, { name: 'load', automationRate: 'k-rate' }]
  }
  private inverter = new Inverter()
  process(_: unknown, outputs: Float32Array[][], params: Record<string, Float32Array>) {
    this.inverter.render(outputs[0][0], sampleRate, params.speed[0], params.load[0])
    return true
  }
}
registerProcessor('sic-vvvf', Motor)
