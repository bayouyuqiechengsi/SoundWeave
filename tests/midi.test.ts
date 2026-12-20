import assert from 'node:assert/strict'
import test from 'node:test'
import { demoScore } from '../src/app/demoData.js'
import { encodeScoreAsMidi } from '../src/export/midi.js'

test('exports normalized score events as a type-1 MIDI file', () => {
  const bytes = encodeScoreAsMidi(demoScore)
  const text = new TextDecoder('latin1').decode(bytes)
  assert.equal(text.slice(0, 4), 'MThd')
  assert.equal(bytes[8], 0)
  assert.equal(bytes[9], 1)
  assert.equal((bytes[10] ?? 0) * 256 + (bytes[11] ?? 0), demoScore.tracks.length + 1)
  assert.equal(text.split('MTrk').length - 1, demoScore.tracks.length + 1)
  assert.ok(bytes.includes(0x90))
  assert.ok(bytes.includes(0xff))
})
