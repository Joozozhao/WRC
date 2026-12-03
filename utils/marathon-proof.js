const { parseCertificateOcr, certificateUrl, loadArchiveCertificate } = require('./marathon-records.js')

const UPLOAD_URL = 'https://applet.51welink.com/sport/user/uploadmarathon'
const UPDATE_URL = 'https://applet.51welink.com/sport/user/updatemarathon'
const EXTRA_PHOTO_TYPES = ['checkin', 'portrait']
const activeUpdates = new Set()

function currentUserId(app) {
  const id = Number(app.globalData.userId || wx.getStorageSync('userId'))
  return Number.isSafeInteger(id) && id > 0 ? id : 0
}

function isOwner(app, userId) {
  return userId > 0 && Number(userId) === currentUserId(app)
}

function storageKey(userId) {
  return 'wrc-marathon-proof-v1:' + userId
}

function readSaved(userId) {
  const saved = wx.getStorageSync(storageKey(userId))
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

function localFile(entry) {
  // 旧版直接存本机文件路径，上传后的条目还可包含服务端图片地址。
  return typeof entry === 'string' ? entry : entry && entry.localPath
}

function recordIdFromKey(key) {
  const match = /^id:(\d+)$/.exec(key)
  const id = match ? Number(match[1]) : 0
  return Number.isSafeInteger(id) && id > 0 ? id : 0
}

function availableLocalPath(entry) {
  const path = localFile(entry)
  if (path) {
    try {
      wx.getFileSystemManager().accessSync(path)
      return path
    } catch (error) { /* 本机文件可能已被清理。 */ }
  }
  return ''
}

function availablePath(entry) {
  return certificateUrl(entry && entry.remoteUrl) || availableLocalPath(entry)
}

function getImages(app, userId) {
  if (!isOwner(app, userId)) return {}
  try {
    const saved = readSaved(userId)
    const available = {}
    Object.entries(saved).forEach(([key, entry]) => {
      const path = availablePath(entry)
      if (path) available[key] = path
    })
    return available
  } catch (error) {
    return {}
  }
}

function pendingImage(app, userId, key) {
  const id = recordIdFromKey(key)
  if (!id || !isOwner(app, userId)) return ''
  const entry = readSaved(userId)[key]
  return entry && entry.updatedRecordId !== id ? availableLocalPath(entry) : ''
}

function call(api, options = {}) {
  return new Promise((success, fail) => api(Object.assign({}, options, { success, fail })))
}

function authorizePrivacy() {
  return typeof wx.requirePrivacyAuthorize === 'function' ? call(wx.requirePrivacyAuthorize) : Promise.resolve()
}

function forgetFile(fs, filePath) {
  if (!filePath) return
  try {
    fs.removeSavedFile({ filePath, fail: () => {} })
  } catch (error) { /* 图片可能已被系统清理。 */ }
}

async function chooseImage(app, userId, sourceType = ['album']) {
  if (!isOwner(app, userId)) return ''
  await authorizePrivacy()
  if (!isOwner(app, userId)) return ''
  const options = { count: 1, sourceType, sizeType: ['original'] }
  if (typeof wx.chooseMedia !== 'function') {
    const selected = await call(wx.chooseImage, options)
    return selected.tempFilePaths && selected.tempFilePaths[0]
  }
  const selected = await call(wx.chooseMedia, { ...options, mediaType: ['image'] })
  const image = selected.tempFiles && selected.tempFiles[0]
  return image && image.tempFilePath
}

function imageError(message) {
  return Object.assign(new Error(message), { userMessage: message })
}

async function uploadImage(app, userId, filePath) {
  if (!isOwner(app, userId)) {
    throw imageError('请重新登录后上传')
  }
  return requestImage(UPLOAD_URL, filePath, { userId: Number(userId) })
}

async function requestImage(url, filePath, fields) {
  const { statusCode, data } = await call(wx.uploadFile, {
    url,
    filePath, name: 'file',
    formData: { ...fields, fileId: 'file' }
  })
  if (statusCode >= 300 && statusCode < 400) {
    throw imageError('上传接口跳转（' + statusCode + '）')
  }
  if (!(statusCode >= 200 && statusCode < 300)) {
    throw imageError('上传失败（HTTP ' + statusCode + '）')
  }
  if (statusCode === 204) return {}
  let body
  try {
    body = typeof data === 'string' ? JSON.parse(data) : data
  } catch (error) {
    const loginPage = /<title>\s*sport login\s*<\/title>/i.test(data)
    throw imageError(loginPage ? '上传接口返回登录页' : '上传接口返回格式异常')
  }
  const certificate = parseCertificateOcr(body)
  if (certificate.img && !/^https:\/\//i.test(certificate.img)) certificate.img = ''
  const success = body && body.success
  if (!(success === true || success === 1 || success === '1' || (success == null && certificate.img))) {
    throw imageError('上传接口未确认成功')
  }
  return certificate
}

async function addImage(app, userId, key, { useSaved = false, allowLocal = false, request } = {}) {
  if (!isOwner(app, userId) || !key) return false
  const updateKey = storageKey(userId) + ':' + key
  if (activeUpdates.has(updateKey)) return false
  activeUpdates.add(updateKey)
  try {
    const path = useSaved ? pendingImage(app, userId, key) : await chooseImage(app, userId)
    if (!path || !isOwner(app, userId)) return false
    const id = recordIdFromKey(key)
    let certificate
    if (id) {
      try {
        certificate = await requestImage(UPDATE_URL, path, { id })
      } catch (error) {
        if (!allowLocal || useSaved || availablePath(readSaved(userId)[key])) throw error
      }
      if (certificate && !certificate.img && request && isOwner(app, userId)) {
        try {
          certificate.img = await loadArchiveCertificate(request, userId, key)
        } catch (error) { /* 成绩查询暂不可用时保留上传成功后的本机图片。 */ }
      }
    }
    return await storeImage(app, userId, key, path, certificate, useSaved)
  } finally {
    activeUpdates.delete(updateKey)
  }
}

async function storeImage(app, userId, key, path, certificate, useSaved = false) {
  if (!isOwner(app, userId) || !key || !path) return false
  const id = recordIdFromKey(key)
  const remoteUrl = certificate && certificate.img || ''
  const fs = wx.getFileSystemManager()
  let localPath = useSaved ? path : ''
  if (!useSaved) {
    try {
      const result = await call(options => fs.saveFile(options), { tempFilePath: path })
      localPath = result.savedFilePath || ''
    } catch (error) { /* 有服务端图片地址时，本机空间不足也可以查看。 */ }
  }
  if (!localPath && !remoteUrl) {
    throw imageError(id && certificate ? '服务端已更新，本机未缓存新图' : '本机未能保存证书图片，请重试')
  }
  let previous
  try {
    if (!isOwner(app, userId)) {
      if (!useSaved) forgetFile(fs, localPath)
      return false
    }
    const saved = readSaved(userId)
    if (useSaved && localFile(saved[key]) !== path) return false
    if (id && !certificate && availablePath(saved[key])) {
      forgetFile(fs, localPath)
      return false
    }
    previous = localFile(saved[key])
    const entry = certificate ? { localPath, remoteUrl } : localPath
    if (certificate && id) entry.updatedRecordId = id
    wx.setStorageSync(storageKey(userId), { ...saved, [key]: entry })
  } catch (error) {
    if (!useSaved) forgetFile(fs, localPath)
    throw imageError(id && certificate ? '服务端已更新，本机未保存关联' : '本机关联未保存，请重新选择证书')
  }
  if (previous !== localPath) forgetFile(fs, previous)
  return true
}

function reportImageSaved(app, userId, key) {
  if (!isOwner(app, userId)) return
  const id = recordIdFromKey(key)
  const entry = readSaved(userId)[key]
  if (id && (!entry || entry.updatedRecordId !== id)) {
    wx.showToast({ title: '上传未完成，截图已保存到本机', icon: 'none' })
  } else {
    wx.showToast({ title: id ? '成绩截图已上传' : '已保存到本机', icon: 'success' })
  }
}

function removeImage(app, userId, key) {
  if (!isOwner(app, userId)) return
  const saved = { ...readSaved(userId) }
  const path = localFile(saved[key])
  delete saved[key]
  wx.setStorageSync(storageKey(userId), saved)
  if (path) forgetFile(wx.getFileSystemManager(), path)
}

function previewImage(path) {
  wx.previewImage({ current: path, urls: [path], showmenu: true })
}

async function saveToAlbum(app, userId, path) {
  if (!isOwner(app, userId)) return false
  await authorizePrivacy()
  if (!isOwner(app, userId)) return false
  let filePath = path
  if (/^https:\/\//i.test(path)) {
    filePath = (await call(wx.getImageInfo, { src: path })).path
    if (!isOwner(app, userId)) return false
  }
  await call(wx.saveImageToPhotosAlbum, { filePath })
  return true
}

function extraStorageKey(userId) {
  return 'wrc-marathon-extras-v1:' + userId
}

function readSavedExtras(userId) {
  const saved = wx.getStorageSync(extraStorageKey(userId))
  return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}
}

function isExtraPhotoType(type) {
  return EXTRA_PHOTO_TYPES.indexOf(type) !== -1
}

function getExtraImages(app, userId) {
  if (!isOwner(app, userId)) return {}
  try {
    const saved = readSavedExtras(userId)
    const available = {}
    Object.entries(saved).forEach(([key, entry]) => {
      if (!entry || typeof entry !== 'object') return
      const item = {}
      EXTRA_PHOTO_TYPES.forEach(type => {
        const path = availablePath(entry[type])
        if (path) item[type] = path
      })
      if (Object.keys(item).length > 0) available[key] = item
    })
    return available
  } catch (error) {
    return {}
  }
}

async function storeExtraImage(app, userId, key, type, tempFilePath) {
  if (!isOwner(app, userId) || !key || !isExtraPhotoType(type) || !tempFilePath) return ''
  const fs = wx.getFileSystemManager()
  let localPath = ''
  try {
    const result = await call(options => fs.saveFile(options), { tempFilePath })
    localPath = result && result.savedFilePath || ''
  } catch (error) {
    localPath = ''
  }
  if (!localPath) {
    throw imageError('本机未能保存照片，请重试')
  }
  if (!isOwner(app, userId)) {
    forgetFile(fs, localPath)
    return ''
  }
  let previous = ''
  try {
    const saved = readSavedExtras(userId)
    const current = saved[key] && typeof saved[key] === 'object' ? { ...saved[key] } : {}
    previous = localFile(current[type])
    current[type] = localPath
    wx.setStorageSync(extraStorageKey(userId), { ...saved, [key]: current })
  } catch (error) {
    forgetFile(fs, localPath)
    throw imageError('本机照片关联未保存，请重试')
  }
  if (previous && previous !== localPath) forgetFile(fs, previous)
  return localPath
}

async function addExtraImage(app, userId, key, type, { sourceType = ['album', 'camera'] } = {}) {
  if (!isOwner(app, userId) || !key || !isExtraPhotoType(type)) return false
  const updateKey = extraStorageKey(userId) + ':' + key + ':' + type
  if (activeUpdates.has(updateKey)) return false
  activeUpdates.add(updateKey)
  try {
    const path = await chooseImage(app, userId, sourceType)
    if (!path || !isOwner(app, userId)) return false
    const savedPath = await storeExtraImage(app, userId, key, type, path)
    return Boolean(savedPath)
  } finally {
    activeUpdates.delete(updateKey)
  }
}

function removeExtraImage(app, userId, key, type) {
  if (!isOwner(app, userId) || !key || !isExtraPhotoType(type)) return
  const saved = { ...readSavedExtras(userId) }
  const entry = saved[key]
  if (!entry || typeof entry !== 'object') return
  const previous = localFile(entry[type])
  const nextEntry = { ...entry }
  delete nextEntry[type]
  if (Object.keys(nextEntry).length > 0) saved[key] = nextEntry
  else delete saved[key]
  wx.setStorageSync(extraStorageKey(userId), saved)
  if (previous) forgetFile(wx.getFileSystemManager(), previous)
}

function removeAllExtraImages(app, userId, key) {
  if (!isOwner(app, userId) || !key) return
  EXTRA_PHOTO_TYPES.forEach(type => removeExtraImage(app, userId, key, type))
}

function reportImageError(error, fallback) {
  const message = error && error.errMsg || ''
  if (Number(error && error.errno) === 112 || /scope.*not declared|not declared.*privacy/i.test(message)) {
    wx.showToast({ title: '小程序尚未开通相册权限', icon: 'none' })
  } else if (/privacy/i.test(message)) {
    wx.showToast({ title: '请先同意隐私指引', icon: 'none' })
  } else if (/auth.*den|permission/i.test(message)) {
    wx.showToast({ title: '请在设置中开启相册权限', icon: 'none' })
  } else if (!/cancel/i.test(message)) {
    wx.showToast({ title: error && error.userMessage || fallback, icon: 'none' })
  }
}

module.exports = {
  currentUserId, isOwner, getImages, pendingImage, chooseImage, uploadImage, storeImage,
  addImage, removeImage, previewImage, saveToAlbum, reportImageSaved, reportImageError,
  isExtraPhotoType, getExtraImages, storeExtraImage, addExtraImage, removeExtraImage, removeAllExtraImages
}
