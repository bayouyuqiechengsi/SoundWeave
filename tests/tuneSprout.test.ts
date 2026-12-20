import assert from 'node:assert/strict'
import test from 'node:test'
import { demoProfile, demoScore } from '../src/app/demoData.js'
import { frontierAt, generateTuneSproutEvents, viewHeightAt } from '../src/app/tuneSprout/events.js'
import { TUNE_SPROUT_MODES, resolveTuneSproutMode } from '../src/app/tuneSprout/modes.js'

test('generates a deterministic cumulative background timeline', () => {
  const first = generateTuneSproutEvents(demoScore, demoProfile, 'blossoms', 0.6, 1)
  const second = generateTuneSproutEvents(demoScore, demoProfile, 'blossoms', 0.6, 1)
  assert.deepEqual(first, second)
  assert.ok(first.length > 150, `expected a persistent field, received ${first.length} events`)
  assert.ok(first.filter((event) => event.time <= 8).length < first.filter((event) => event.time <= 24).length)
})

test('expands the frontier and camera view instead of stopping at a fixed ring', () => {
  assert.ok(frontierAt(28, 0.6) > frontierAt(6, 0.6))
  assert.ok(viewHeightAt(28, 0.6) > viewHeightAt(6, 0.6))
})

test('exposes six distinct Tune Sprout worlds and resolves auto mode from style', () => {
  assert.deepEqual(Object.keys(TUNE_SPROUT_MODES), ['plumes', 'blossoms', 'cosmos', 'lotus', 'waves', 'peony'])
  assert.equal(resolveTuneSproutMode('auto', demoProfile), 'blossoms')
  assert.equal(new Set(Object.values(TUNE_SPROUT_MODES).map((mode) => mode.background)).size, 6)
})

test('auto mode is derived from the current uploaded profile instead of a prior manual choice', () => {
  const rhythmicProfile = {
    ...demoProfile,
    profileId: 'rhythmic-profile',
    globalEnergy: 0.82,
    bpm: { value: 148, confidence: 0.8 },
    genres: [{ value: 'rhythmic', confidence: 0.8 }],
    moods: [{ value: 'energetic', confidence: 0.8 }],
    visual: { ...demoProfile.visual, worldPreset: 'electric-crystal', geometry: 'crystal' as const },
  }
  const acousticProfile = {
    ...demoProfile,
    profileId: 'acoustic-profile',
    genres: [{ value: 'organic', confidence: 0.8 }],
    moods: [{ value: 'balanced', confidence: 0.7 }],
    visual: { ...demoProfile.visual, worldPreset: 'organic-garden', geometry: 'garden' as const },
  }
  assert.equal(resolveTuneSproutMode('auto', rhythmicProfile), 'cosmos')
  assert.equal(resolveTuneSproutMode('auto', acousticProfile), 'plumes')
  assert.equal(resolveTuneSproutMode('peony', rhythmicProfile), 'peony')
})
