/** Hands the sound of the microphone to the page, about thirty times a second. */
class Tap extends AudioWorkletProcessor {
  constructor() {
    super()
    this.held = new Float32Array(Math.round(sampleRate / 30))
    this.count = 0
    this.port.onmessage = () => {
      this.port.postMessage(this.held.slice(0, this.count))
      this.port.postMessage(null)
      this.over = true
    }
  }

  process([input]) {
    const samples = input[0]
    if (this.over) return false
    if (!samples) return true
    for (const sample of samples) {
      this.held[this.count++] = sample
      if (this.count === this.held.length) {
        this.port.postMessage(this.held)
        this.held = new Float32Array(this.held.length)
        this.count = 0
      }
    }
    return true
  }
}

registerProcessor('tap', Tap)
