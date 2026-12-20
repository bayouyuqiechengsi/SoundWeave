import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'
import { demoScore } from '../src/app/demoData.js'
import {
  SCORE_OUTER_RADIUS,
  scorePlaneCenterNdc,
  syncBackgroundCameraToScore,
  tuneSproutWorldScale,
} from '../src/app/tuneSprout/cameraProjection.js'
import { createVisualTuningConfig, DEFAULT_CAMERAS } from '../src/app/visual/config.js'

test('uses the fixed camera, note and staff defaults', () => {
  const config = createVisualTuningConfig(demoScore)
  assert.equal(config.schemaVersion, '1.2.0')
  assert.deepEqual(config.cameras, DEFAULT_CAMERAS)
  assert.deepEqual(config.cameras.front, {
    id: 'front', name: '半圆视角', position: [1.2, 7.7, 0.11], target: [3.3, 0, 0], fov: 43,
  })
  assert.deepEqual(config.staff, {
    primaryColor: '#dcd4c7', secondaryColor: '#989286', lineWidth: 0.6, opacity: 1,
  })
  assert.deepEqual(config.background, {
    worldMode: 'auto', intensity: 0.7, density: 0.9, motionSpeed: 0.45, sizeScale: 1.7,
  })
  assert.deepEqual(Object.keys(config.tracks), [
    'track_df3c8e0f-82cc-4aa0-9ff7-ee3ce1254bcb',
    'track_e266302c-4612-42ff-8c3b-bcf9d9ccf485',
    'track_fe9d6594-dd33-48b3-9aa9-8023799a4767',
    'track_e090b15a-756b-4cc1-996b-42a44156f1b6',
  ])
  for (const track of Object.values(config.tracks)) {
    assert.equal(track.noteSize, 0.055)
    assert.equal(track.lineWidth, 0.9)
    assert.equal(track.opacity, 0.95)
  }
})

test('projects Tune Sprout with the same camera and visual diameter as the score', () => {
  const aspect = 16 / 9
  const viewHeight = 120
  for (const preset of Object.values(DEFAULT_CAMERAS)) {
    const backgroundCamera = new THREE.PerspectiveCamera(42, aspect, 0.1, 60)
    syncBackgroundCameraToScore(backgroundCamera, preset, aspect)
    const expected = scorePlaneCenterNdc(preset, aspect)
    const actual = new THREE.Vector3(0, 0, 0).project(backgroundCamera)
    assert.ok(Math.abs(actual.x - expected.x) < 1e-6, `${preset.id} x center drifted`)
    assert.ok(Math.abs(actual.y - expected.y) < 1e-6, `${preset.id} y center drifted`)

    const scale = tuneSproutWorldScale(viewHeight)
    assert.equal(viewHeight / 2 * scale, SCORE_OUTER_RADIUS)
    const scoreEdge = new THREE.Vector3(SCORE_OUTER_RADIUS, 0, 0).project(backgroundCamera)
    const backgroundEdge = new THREE.Vector3(viewHeight / 2 * scale, 0, 0).project(backgroundCamera)
    assert.ok(scoreEdge.distanceTo(backgroundEdge) < 1e-6, `${preset.id} scale drifted`)
  }
  const partialViewCenter = scorePlaneCenterNdc(DEFAULT_CAMERAS.side, aspect)
  assert.ok(Math.abs(partialViewCenter.x) > 0.1 || Math.abs(partialViewCenter.y) > 0.1)
})
