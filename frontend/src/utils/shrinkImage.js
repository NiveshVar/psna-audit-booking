// Shrinks photos in the browser before upload so they take far less database space.
// Letters stay readable: the longest side is kept at up to 2000 px (about 200 DPI for an A4 page).
// PDFs and anything that is not a JPG/PNG/WEBP photo are returned unchanged, and on any
// failure the original file is returned, so uploading never breaks because of this step.

const SHRINKABLE = /^image\/(jpeg|jpg|png|webp)$/i
const SKIP_BELOW_BYTES = 350 * 1024 // already small: keep as is
const MAX_INPUT_BYTES = 30 * 1024 * 1024 // too large to decode safely on a phone

async function decode(file) {
  if (typeof createImageBitmap === 'function') {
    try {
      // Applies the camera's rotation (EXIF) so photos are not stored sideways
      return await createImageBitmap(file, { imageOrientation: 'from-image' })
    } catch {
      /* fall back to <img> below */
    }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.decoding = 'async'
    img.src = url
    await img.decode()
    return img
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function shrinkImage(file, { maxDimension = 2000, quality = 0.82 } = {}) {
  try {
    if (!file || !SHRINKABLE.test(file.type || '') || file.size > MAX_INPUT_BYTES) return file

    const source = await decode(file)
    const width = source.width || source.naturalWidth
    const height = source.height || source.naturalHeight
    if (!width || !height) return file

    const scale = Math.min(1, maxDimension / Math.max(width, height))
    if (scale === 1 && file.size <= SKIP_BELOW_BYTES) {
      if (typeof source.close === 'function') source.close()
      return file
    }

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d')
    // White behind transparent PNG areas (JPEG has no transparency)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    if (typeof source.close === 'function') source.close()

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (!blob || blob.size >= file.size) return file // no gain: keep the original

    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '')
    return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg', lastModified: Date.now() })
  } catch {
    return file
  }
}
