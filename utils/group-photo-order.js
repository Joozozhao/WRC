const STORAGE_KEY_PREFIX = 'wrc_group_photo_order_'

function hasStorage() {
  return typeof wx !== 'undefined' &&
    typeof wx.getStorageSync === 'function' &&
    typeof wx.setStorageSync === 'function'
}

function orderStorageKey(actyId) {
  if (actyId === undefined || actyId === null || actyId === '') return ''
  return STORAGE_KEY_PREFIX + String(actyId)
}

function photoKey(item) {
  if (!item || typeof item !== 'object') return ''
  if (item.id !== undefined && item.id !== null && item.id !== '') {
    return 'id:' + String(item.id)
  }
  const url = typeof item.img_url === 'string' ? item.img_url.trim() : ''
  return url ? 'url:' + url : ''
}

function saveGroupPhotoOrder(actyId, photos) {
  const key = orderStorageKey(actyId)
  if (!key) return []
  const seen = Object.create(null)
  const keys = []
  const list = Array.isArray(photos) ? photos : []
  for (let i = 0; i < list.length; i++) {
    const k = photoKey(list[i])
    if (k && !seen[k]) {
      seen[k] = true
      keys.push(k)
    }
  }
  if (hasStorage()) {
    try {
      wx.setStorageSync(key, keys)
    } catch (e) {
      // Ignore storage quota or test mock errors
    }
  }
  return keys
}

function loadGroupPhotoOrder(actyId) {
  const key = orderStorageKey(actyId)
  if (!key || !hasStorage()) return []
  try {
    const saved = wx.getStorageSync(key)
    return Array.isArray(saved) ? saved : []
  } catch (e) {
    return []
  }
}

function applyGroupPhotoOrder(actyId, photos) {
  const list = Array.isArray(photos) ? photos.slice() : []
  if (list.length <= 1) return list
  const savedKeys = loadGroupPhotoOrder(actyId)
  if (!savedKeys.length) return list

  const orderMap = Object.create(null)
  for (let i = 0; i < savedKeys.length; i++) {
    const k = savedKeys[i]
    if (typeof k === 'string' && k && orderMap[k] === undefined) {
      orderMap[k] = i
    }
  }

  const known = []
  const added = []
  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    const k = photoKey(item)
    if (k && orderMap[k] !== undefined) {
      known.push({ item: item, rank: orderMap[k], index: i })
    } else {
      added.push(item)
    }
  }

  known.sort((a, b) => (a.rank !== b.rank ? a.rank - b.rank : a.index - b.index))
  return known.map(entry => entry.item).concat(added)
}

function reorderList(list, fromIndex, toIndex) {
  const arr = Array.isArray(list) ? list.slice() : []
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= arr.length ||
    toIndex >= arr.length ||
    fromIndex === toIndex
  ) {
    return arr
  }
  const moved = arr.splice(fromIndex, 1)[0]
  arr.splice(toIndex, 0, moved)
  return arr
}

function buildDragPermutation(length, sourceIndex, targetIndex) {
  const perm = []
  for (let i = 0; i < length; i++) perm.push(i)
  return reorderList(perm, sourceIndex, targetIndex)
}

function computeDragTransforms(slotRects, sourceIndex, targetIndex) {
  const rects = Array.isArray(slotRects) ? slotRects : []
  const len = rects.length
  if (!len || sourceIndex < 0 || targetIndex < 0 || sourceIndex >= len || targetIndex >= len) {
    return []
  }
  if (sourceIndex === targetIndex) {
    return new Array(len).fill('')
  }
  const perm = buildDragPermutation(len, sourceIndex, targetIndex)
  const transforms = new Array(len)
  for (let origIdx = 0; origIdx < len; origIdx++) {
    const visualSlot = perm.indexOf(origIdx)
    const fromRect = rects[origIdx]
    const toRect = rects[visualSlot]
    if (!fromRect || !toRect) {
      transforms[origIdx] = ''
      continue
    }
    const dx = Math.round((toRect.left - fromRect.left) * 10) / 10
    const dy = Math.round((toRect.top - fromRect.top) * 10) / 10
    transforms[origIdx] = dx === 0 && dy === 0 ? '' : 'translate3d(' + dx + 'px, ' + dy + 'px, 0)'
  }
  return transforms
}

function hitTestDeleteZone(clientX, clientY, deleteRect) {
  if (!deleteRect || !Number.isFinite(clientY)) return false
  const topEdge = Number(deleteRect.top)
  if (!Number.isFinite(topEdge)) return false
  if (clientY < topEdge - 8) return false
  if (Number.isFinite(deleteRect.left) && Number.isFinite(deleteRect.right) && Number.isFinite(clientX)) {
    return clientX >= deleteRect.left && clientX <= deleteRect.right
  }
  return true
}

function hitTestPhotoSlot(clientX, clientY, slotRects) {
  if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return -1
  const rects = Array.isArray(slotRects) ? slotRects : []
  if (!rects.length) return -1

  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]
    if (!r) continue
    if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
      return i
    }
  }

  const gapPad = 10
  let bestIdx = -1
  let bestDist = Infinity
  for (let i = 0; i < rects.length; i++) {
    const r = rects[i]
    if (!r) continue
    if (
      clientX >= r.left - gapPad &&
      clientX <= r.right + gapPad &&
      clientY >= r.top - gapPad &&
      clientY <= r.bottom + gapPad
    ) {
      const cx = (r.left + r.right) / 2
      const cy = (r.top + r.bottom) / 2
      const dist = (clientX - cx) * (clientX - cx) + (clientY - cy) * (clientY - cy)
      if (dist < bestDist) {
        bestDist = dist
        bestIdx = i
      }
    }
  }
  if (bestIdx >= 0) return bestIdx

  // Dragging to the trailing empty area of the last row snaps to the last photo slot
  const lastIdx = rects.length - 1
  const lastRect = rects[lastIdx]
  if (lastRect && clientY >= lastRect.top - gapPad && clientY <= lastRect.bottom + gapPad && clientX >= lastRect.left) {
    return lastIdx
  }

  return -1
}

function parseGroupPhotoUploadResponse(uploadRes) {
  if (uploadRes && typeof uploadRes.statusCode === 'number' && (uploadRes.statusCode < 200 || uploadRes.statusCode > 299)) {
    return null
  }
  const raw = uploadRes && uploadRes.data
  let obj = null
  if (typeof raw === 'string') {
    if (!raw) return null
    try {
      obj = JSON.parse(raw)
    } catch (e) {
      return null
    }
  } else if (raw && typeof raw === 'object') {
    obj = raw
  } else {
    return null
  }
  if (!obj || typeof obj !== 'object') return null
  if (obj.success === true) return obj
  if (obj.success !== false && obj.data && (obj.data.img || obj.data.img_url)) return obj
  return null
}

module.exports = {
  photoKey,
  saveGroupPhotoOrder,
  loadGroupPhotoOrder,
  applyGroupPhotoOrder,
  reorderList,
  buildDragPermutation,
  computeDragTransforms,
  hitTestDeleteZone,
  hitTestPhotoSlot,
  parseGroupPhotoUploadResponse
}
