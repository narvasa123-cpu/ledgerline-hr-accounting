import { mkdirSync, writeFileSync } from 'node:fs'

const size = 256
const andMaskSize = Math.ceil(size / 32) * 4 * size
const header = Buffer.alloc(40)
header.writeUInt32LE(40, 0)
header.writeInt32LE(size, 4)
header.writeInt32LE(size * 2, 8)
header.writeUInt16LE(1, 12)
header.writeUInt16LE(32, 14)
header.writeUInt32LE(0, 16)
header.writeUInt32LE(size * size * 4 + andMaskSize, 20)

const pixels = Buffer.alloc(size * size * 4)
const insideRounded = (x, y, left, top, right, bottom, radius) => {
  const cx = x < left + radius ? left + radius : x >= right - radius ? right - radius - 1 : x
  const cy = y < top + radius ? top + radius : y >= bottom - radius ? bottom - radius - 1 : y
  return (x >= left && x < right && y >= top && y < bottom && ((x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2))
}
for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const navy = insideRounded(x, y, 8, 8, 248, 248, 48)
    const whiteL = navy && ((x >= 74 && x < 108 && y >= 56 && y < 194) || (x >= 74 && x < 186 && y >= 160 && y < 194))
    const offset = ((size - 1 - y) * size + x) * 4
    pixels[offset] = whiteL ? 248 : 20
    pixels[offset + 1] = whiteL ? 250 : 36
    pixels[offset + 2] = whiteL ? 252 : 60
    pixels[offset + 3] = navy ? 255 : 0
  }
}
const mask = Buffer.alloc(andMaskSize)
const dib = Buffer.concat([header, pixels, mask])
const icoHeader = Buffer.alloc(6)
icoHeader.writeUInt16LE(0, 0)
icoHeader.writeUInt16LE(1, 2)
icoHeader.writeUInt16LE(1, 4)
const entry = Buffer.alloc(16)
entry.writeUInt8(0, 0)
entry.writeUInt8(0, 1)
entry.writeUInt8(0, 2)
entry.writeUInt8(0, 3)
entry.writeUInt16LE(1, 4)
entry.writeUInt16LE(32, 6)
entry.writeUInt32LE(dib.length, 8)
entry.writeUInt32LE(22, 12)
mkdirSync('assets', { recursive: true })
writeFileSync('assets/app-icon.ico', Buffer.concat([icoHeader, entry, dib]))
