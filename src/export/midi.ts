import type { ScoreEvent, ScoreEvents, ScoreTrack } from '../contracts/score.js'

const TICKS_PER_QUARTER = 480

function u32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff]
}

function u16(value: number): number[] {
  return [(value >>> 8) & 0xff, value & 0xff]
}

function variableLength(value: number): number[] {
  let remaining = Math.max(0, Math.round(value))
  const bytes = [remaining & 0x7f]
  while ((remaining >>= 7) > 0) bytes.unshift((remaining & 0x7f) | 0x80)
  return bytes
}

function textBytes(value: string): number[] {
  return [...new TextEncoder().encode(value)]
}

function chunk(kind: string, body: number[]): number[] {
  return [...textBytes(kind), ...u32(body.length), ...body]
}

function secondsToTicks(score: ScoreEvents, seconds: number): number {
  const tempos = score.tempoMap.length
    ? [...score.tempoMap].sort((a, b) => a.startSeconds - b.startSeconds)
    : [{ startSeconds: 0, bpm: 120, confidence: 1 }]
  let ticks = 0
  let cursor = 0
  let bpm = tempos[0]?.bpm ?? 120
  for (const tempo of tempos) {
    if (tempo.startSeconds <= cursor) {
      bpm = tempo.bpm
      continue
    }
    if (tempo.startSeconds >= seconds) break
    ticks += (tempo.startSeconds - cursor) * bpm / 60 * TICKS_PER_QUARTER
    cursor = tempo.startSeconds
    bpm = tempo.bpm
  }
  ticks += (Math.max(cursor, seconds) - cursor) * bpm / 60 * TICKS_PER_QUARTER
  return Math.max(0, Math.round(ticks))
}

interface MidiEvent {
  tick: number
  priority: number
  bytes: number[]
}

function serializeEvents(events: MidiEvent[]): number[] {
  const sorted = [...events].sort((a, b) => a.tick - b.tick || a.priority - b.priority)
  const body: number[] = []
  let lastTick = 0
  for (const event of sorted) {
    body.push(...variableLength(event.tick - lastTick), ...event.bytes)
    lastTick = event.tick
  }
  body.push(0x00, 0xff, 0x2f, 0x00)
  return body
}

function conductorTrack(score: ScoreEvents): number[] {
  const events: MidiEvent[] = []
  for (const tempo of score.tempoMap) {
    const micros = Math.max(1, Math.round(60_000_000 / Math.max(1, tempo.bpm)))
    events.push({
      tick: secondsToTicks(score, tempo.startSeconds),
      priority: 0,
      bytes: [0xff, 0x51, 0x03, (micros >>> 16) & 0xff, (micros >>> 8) & 0xff, micros & 0xff],
    })
  }
  for (const meter of score.meterMap) {
    const denominatorPower = Math.max(0, Math.round(Math.log2(Math.max(1, meter.denominator))))
    events.push({
      tick: secondsToTicks(score, meter.startSeconds),
      priority: 1,
      bytes: [0xff, 0x58, 0x04, meter.numerator & 0xff, denominatorPower & 0xff, 24, 8],
    })
  }
  return chunk('MTrk', serializeEvents(events))
}

function eventPitches(event: ScoreEvent): number[] {
  if (event.pitch) return [event.pitch.midi]
  return event.pitches?.map((pitch) => pitch.midi) ?? []
}

function defaultProgram(track: ScoreTrack): number {
  if (track.instrument?.program !== undefined) return track.instrument.program
  if (track.role === 'bass') return 33
  if (track.role === 'percussion') return 0
  if (track.role === 'vocal') return 52
  if (track.role === 'texture') return 88
  return 0
}

function musicalTrack(score: ScoreEvents, track: ScoreTrack, channel: number): number[] {
  const name = textBytes(track.name)
  const events: MidiEvent[] = [
    { tick: 0, priority: 0, bytes: [0xff, 0x03, ...variableLength(name.length), ...name] },
    { tick: 0, priority: 1, bytes: [0xc0 | channel, Math.max(0, Math.min(127, defaultProgram(track)))] },
  ]
  for (const event of track.events) {
    const startTick = secondsToTicks(score, event.startSeconds)
    const endTick = Math.max(startTick + 1, secondsToTicks(score, event.endSeconds))
    const velocity = Math.max(1, Math.min(127, Math.round(event.velocity * 127)))
    for (const rawPitch of eventPitches(event)) {
      const pitch = Math.max(0, Math.min(127, Math.round(rawPitch)))
      events.push({ tick: startTick, priority: 2, bytes: [0x90 | channel, pitch, velocity] })
      events.push({ tick: endTick, priority: 1, bytes: [0x80 | channel, pitch, 0] })
    }
  }
  return chunk('MTrk', serializeEvents(events))
}

export function encodeScoreAsMidi(score: ScoreEvents): Uint8Array {
  const tracks: number[][] = [conductorTrack(score)]
  let melodicChannel = 0
  for (const track of score.tracks) {
    const channel = track.role === 'percussion' ? 9 : melodicChannel
    tracks.push(musicalTrack(score, track, channel))
    if (track.role !== 'percussion') {
      melodicChannel = (melodicChannel + 1) % 16
      if (melodicChannel === 9) melodicChannel += 1
    }
  }
  const header = chunk('MThd', [...u16(1), ...u16(tracks.length), ...u16(TICKS_PER_QUARTER)])
  return new Uint8Array([...header, ...tracks.flat()])
}

export function downloadScoreAsMidi(score: ScoreEvents, baseName = 'opc-analysis'): void {
  const safeName = baseName.replace(/\.[^.]+$/, '').replace(/[^\p{L}\p{N}._-]+/gu, '-') || 'opc-analysis'
  const encoded = encodeScoreAsMidi(score)
  const bytes = new Uint8Array(encoded.byteLength)
  bytes.set(encoded)
  const blob = new Blob([bytes.buffer], { type: 'audio/midi' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `${safeName}.mid`
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
