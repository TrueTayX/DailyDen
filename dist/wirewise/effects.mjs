// Short synthesized sounds, so the game has no audio files to load.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16]
const pitch = (step, base = 392) => base * 2 ** (SCALE[step % SCALE.length] / 12)

export function createSound() {
  let context, output
  function ready() {
    if (!context) {
      const Audio = window.AudioContext ?? window.webkitAudioContext
      if (!Audio) return false
      context = new Audio()
      output = context.createGain()
      output.gain.value = .16
      output.connect(context.destination)
    }
    if (context.state === 'suspended') void context.resume().catch(() => {})
    return true
  }
  function note(frequency, delay, { length = .22, level = .5, type = 'triangle' } = {}) {
    const start = context.currentTime + delay
    const tone = context.createOscillator()
    const volume = context.createGain()
    tone.type = type
    tone.frequency.value = frequency
    volume.gain.setValueAtTime(0, start)
    volume.gain.linearRampToValueAtTime(level, start + .008)
    volume.gain.exponentialRampToValueAtTime(.001, start + length)
    tone.connect(volume).connect(output)
    tone.start(start)
    tone.stop(start + length + .02)
  }
  return {
    // Lights that come on ring higher than lights that go out.
    press(flips) {
      if (!ready()) return
      note(130, 0, { length: .07, level: .8, type: 'sine' })
      flips.slice(0, 8).forEach(({ on, delay }, i) =>
        note(pitch(i, on ? 523.25 : 261.63), .03 + delay / 1000, { level: on ? .42 : .3, length: on ? .28 : .16 }))
    },
    hint() { if (ready()) [2, 4].forEach((step, i) => note(pitch(step), i * .09)) },
    restart() { if (ready()) [4, 2, 0].forEach((step, i) => note(pitch(step, 261.63), i * .05, { length: .14 })) },
    win(steps, delay = 0) {
      if (!ready()) return
      for (let i = 0; i < steps; i += 1) note(pitch(i, 523.25), delay / 1000 + i * .085, { length: .55, level: .45 })
    },
  }
}

export const canVibrate = () => typeof navigator.vibrate === 'function' && matchMedia('(pointer: coarse)').matches
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function sparks(stage, x, y, count) {
  if (calm() || !stage.animate) return
  for (let i = 0; i < count; i += 1) {
    const spark = document.createElement('i')
    spark.className = 'spark'
    spark.setAttribute('aria-hidden', 'true')
    spark.style.left = `${x}%`
    spark.style.top = `${y}%`
    stage.append(spark)
    const angle = i / count * Math.PI * 2 + Math.random() * .5
    const reach = 70 + Math.random() * 130
    const dx = Math.cos(angle) * reach, dy = Math.sin(angle) * reach
    const turn = `rotate(${angle}rad)`
    spark.animate([
      { transform: `translate(0, 0) ${turn} scaleX(.4)`, opacity: 1 },
      { transform: `translate(${dx * .8}px, ${dy * .8}px) ${turn} scaleX(1)`, opacity: 1, offset: .45 },
      { transform: `translate(${dx}px, ${dy + 40}px) ${turn} scaleX(.2)`, opacity: 0 },
    ], { duration: 650 + Math.random() * 450, easing: 'cubic-bezier(.15,.7,.4,1)' }).finished
      .catch(() => {}).then(() => spark.remove())
  }
}
