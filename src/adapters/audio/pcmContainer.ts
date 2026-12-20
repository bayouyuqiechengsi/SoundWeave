export interface PlanarPcmF32 {
  sampleRate: number
  channels: Float32Array[]
}

const HEADER_BYTES = 16
const MAGIC = [0x4f, 0x50, 0x43, 0x4d] as const // OPCM

export function encodePlanarPcmF32(input: PlanarPcmF32): ArrayBuffer {
  if (!Number.isInteger(input.sampleRate) || input.sampleRate <= 0) {
    throw new Error('PCM sample rate must be a positive integer')
  }
  if (!input.channels.length) throw new Error('PCM requires at least one channel')
  const frameCount = input.channels[0]?.length ?? 0
  if (!frameCount || input.channels.some((channel) => channel.length !== frameCount)) {
    throw new Error('PCM channels must have the same non-zero length')
  }
  const buffer = new ArrayBuffer(HEADER_BYTES + frameCount * input.channels.length * 4)
  const view = new DataView(buffer)
  MAGIC.forEach((value, index) => view.setUint8(index, value))
  view.setUint16(4, 1, true)
  view.setUint16(6, input.channels.length, true)
  view.setUint32(8, input.sampleRate, true)
  view.setUint32(12, frameCount, true)
  let offset = HEADER_BYTES
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (const channel of input.channels) {
      view.setFloat32(offset, channel[frame] ?? 0, true)
      offset += 4
    }
  }
  return buffer
}

export function decodePlanarPcmF32(buffer: ArrayBuffer): PlanarPcmF32 {
  if (buffer.byteLength < HEADER_BYTES) throw new Error('Invalid OPCM container')
  const view = new DataView(buffer)
  if (MAGIC.some((value, index) => view.getUint8(index) !== value)) {
    throw new Error('Invalid OPCM magic')
  }
  if (view.getUint16(4, true) !== 1) throw new Error('Unsupported OPCM version')
  const channelCount = view.getUint16(6, true)
  const sampleRate = view.getUint32(8, true)
  const frameCount = view.getUint32(12, true)
  const expectedBytes = HEADER_BYTES + frameCount * channelCount * 4
  if (!channelCount || buffer.byteLength !== expectedBytes) throw new Error('Invalid OPCM dimensions')
  const channels = Array.from({ length: channelCount }, () => new Float32Array(frameCount))
  let offset = HEADER_BYTES
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (const channel of channels) {
      channel[frame] = view.getFloat32(offset, true)
      offset += 4
    }
  }
  return { sampleRate, channels }
}
