const test = require('node:test')
const assert = require('node:assert/strict')
const proof = require('../utils/marathon-proof')
const { ARCHIVE_PAGE_SIZE } = require('../utils/marathon-records')

const key = 'id:42'
const updateUrl = 'https://applet.51welink.com/sport/user/updatemarathon'
const legacyPath = 'wxfile://store/legacy.jpg'
const selectedPath = 'wxfile://tmp/selected.jpg'
const cachedPath = 'wxfile://store/selected.jpg'
const remoteUrl = 'https://applet.51welink.com/uploads/result.jpg'

function setup(t) {
  const app = { globalData: { userId: 7 } }
  const images = { [key]: legacyPath }
  const storageKey = 'wrc-marathon-proof-v1:7'
  const storage = { userId: 7, [storageKey]: images }
  const files = new Set([legacyPath])
  const fs = {
    accessSync(path) { assert.ok(files.has(path)) },
    saveFile({ success }) { files.add(cachedPath); success({ savedFilePath: cachedPath }) },
    removeSavedFile({ filePath }) { files.delete(filePath) }
  }
  const previousWx = global.wx
  global.wx = {
    getFileSystemManager: () => fs,
    getStorageSync: name => storage[name],
    setStorageSync(name, value) { storage[name] = value },
    chooseMedia({ success }) { success({ tempFiles: [{ tempFilePath: selectedPath }] }) }
  }
  t.after(() => { global.wx = previousWx })
  return { app, files, fs, storage, storageKey }
}

test('更新使用成绩记录 ID，服务端确认后默认使用上传回包的图片地址', async t => {
  const { app, files } = setup(t)
  const request = new Promise(resolve => { wx.uploadFile = resolve })
  const uploaded = proof.addImage(app, 7, key)
  const { url, name, filePath, formData, success } = await request
  assert.equal(url, updateUrl)
  assert.equal(name, 'file')
  assert.equal(filePath, selectedPath)
  assert.deepEqual(formData, { id: 42, fileId: 'file' })
  assert.equal(proof.getImages(app, 7)[key], legacyPath)
  assert.equal(await proof.addImage(app, 7, key, { useSaved: true }), false)
  success({ statusCode: 200, data: JSON.stringify({ success: true, data: { img: '/uploads/result.jpg' } }) })
  assert.equal(await uploaded, true)
  assert.ok(files.has(cachedPath))
  assert.equal(proof.getImages(app, 7)[key], remoteUrl)
  assert.ok(!files.has(legacyPath))
  files.delete(cachedPath)
  assert.equal(proof.getImages(app, 7)[key], remoteUrl)
})

test('更新回包未带图片地址时按成绩记录从服务端回读证书', async t => {
  const { app } = setup(t)
  const pages = []
  wx.uploadFile = ({ success }) => success({ statusCode: 200, data: { success: true } })
  const request = (path, method, fields, _message, success) => {
    assert.equal(path, 'user/marathons')
    assert.equal(method, 'POST')
    const page = pages.length + 1
    assert.deepEqual(fields, { userId: 7, page })
    pages.push(page)
    const records = page === 1
      ? Array.from({ length: ARCHIVE_PAGE_SIZE }, (_, i) => ({ id: i + 1, marathon_name: '其他赛事', proof_url: '/uploads/other.jpg' }))
      : [{ id: 42, marathon_name: '当前赛事', proofUrl: '/uploads/result.jpg' }]
    success({ data: { success: true, data: records } })
  }
  assert.equal(await proof.addImage(app, 7, key, { request }), true)
  assert.deepEqual(pages, [1, 2])
  assert.equal(proof.getImages(app, 7)[key], remoteUrl)
  assert.equal(proof.pendingImage(app, 7, key), '')
})

test('更新成功但服务端未提供图片地址时保留本机的新图', async t => {
  const { app, files, storage, storageKey } = setup(t)
  storage[storageKey][key] = { localPath: legacyPath, remoteUrl, updatedRecordId: 42 }
  wx.uploadFile = ({ success }) => success({ statusCode: 200, data: { success: true } })
  const request = (_path, _method, _fields, _message, success) => {
    success({ data: { success: true, data: [{ id: 42, marathon_name: '当前赛事' }] } })
  }
  assert.equal(await proof.addImage(app, 7, key, { request }), true)
  assert.equal(proof.getImages(app, 7)[key], cachedPath)
  assert.equal(proof.pendingImage(app, 7, key), '')
  assert.ok(!files.has(legacyPath))
})

test('网络失败、HTTP 错误、业务拒绝或无效回包都保留旧截图', async t => {
  const { app } = setup(t)
  for (const response of [
    { statusCode: 503, data: { success: true } },
    { statusCode: 200, data: { success: false, data: { img: remoteUrl } } },
    { statusCode: 200, data: '<html>error</html>' }
  ]) {
    wx.uploadFile = ({ success }) => success(response)
    await assert.rejects(proof.addImage(app, 7, key))
    assert.equal(proof.getImages(app, 7)[key], legacyPath)
  }
  wx.uploadFile = ({ fail }) => fail(new Error('offline'))
  await assert.rejects(proof.addImage(app, 7, key))
  assert.equal(proof.getImages(app, 7)[key], legacyPath)
})

test('旧版缓存路径和识别回包都可直接补传到对应成绩', async t => {
  const { app, storage, storageKey } = setup(t)
  app.globalData.userId = 0
  wx.chooseMedia = () => assert.fail('补传不需要重新选图')
  wx.uploadFile = ({ url, filePath, name, formData, success }) => {
    assert.equal(url, updateUrl)
    assert.equal(filePath, legacyPath)
    assert.equal(name, 'file')
    assert.deepEqual(formData, { id: 42, fileId: 'file' })
    success({ statusCode: 200, data: { success: true } })
  }
  for (const entry of [legacyPath, { localPath: legacyPath, remoteUrl }]) {
    storage[storageKey] = { [key]: entry }
    assert.equal(proof.pendingImage(app, 7, key), legacyPath)
    assert.equal(await proof.addImage(app, 7, key, { useSaved: true }), true)
    assert.equal(proof.pendingImage(app, 7, key), '')
    assert.equal(proof.getImages(app, 7)[key], legacyPath)
  }
})

test('首次添加截图遇到登录跳转时可保存本机并补传，替换失败仍保留原图', async t => {
  const { app, files } = setup(t)
  const newKey = 'id:43'
  wx.uploadFile = ({ success }) => success({ statusCode: 302, data: '' })
  await assert.rejects(proof.addImage(app, 7, key, { allowLocal: true }))
  assert.equal(proof.getImages(app, 7)[key], legacyPath)

  assert.equal(await proof.addImage(app, 7, newKey, { allowLocal: true }), true)
  assert.ok(files.has(cachedPath))
  assert.equal(proof.getImages(app, 7)[newKey], cachedPath)
  assert.equal(proof.pendingImage(app, 7, newKey), cachedPath)
  const titles = []
  wx.showToast = ({ title }) => titles.push(title)
  proof.reportImageSaved(app, 7, newKey)

  wx.uploadFile = ({ url, filePath, formData, success }) => {
    assert.equal(url, updateUrl)
    assert.equal(filePath, cachedPath)
    assert.deepEqual(formData, { id: 43, fileId: 'file' })
    success({ statusCode: 200, data: { success: true } })
  }
  assert.equal(await proof.addImage(app, 7, newKey, { useSaved: true }), true)
  assert.equal(proof.pendingImage(app, 7, newKey), '')
  proof.reportImageSaved(app, 7, newKey)
  assert.deepEqual(titles, ['上传未完成，截图已保存到本机', '成绩截图已上传'])
})

test('本机新增成绩的截图可在本机更换', async t => {
  const { app, storage, storageKey } = setup(t)
  const localKey = 'id:local-12345'
  storage[storageKey] = { [localKey]: legacyPath }
  wx.uploadFile = () => assert.fail('本机记录没有可供更新的成绩 ID')
  assert.equal(await proof.addImage(app, 7, localKey), true)
  assert.equal(proof.getImages(app, 7)[localKey], cachedPath)
  assert.equal(proof.pendingImage(app, 7, localKey), '')
  wx.showToast = ({ title }) => assert.equal(title, '已保存到本机')
  proof.reportImageSaved(app, 7, localKey)
})

test('上传遇到跳转或跟随跳转后的登录页时，显示服务端返回原因', async t => {
  const { app } = setup(t)
  const replies = [
    [{ statusCode: 302, data: '' }, '上传接口跳转（302）'],
    [{ statusCode: 200, data: '<html><title>sport login</title></html>' }, '上传接口返回登录页']
  ]
  for (const [response, title] of replies) {
    wx.uploadFile = ({ success }) => success(response)
    wx.showToast = toast => assert.equal(toast.title, title)
    await assert.rejects(proof.addImage(app, 7, key), error => {
      assert.equal(error.userMessage, title)
      proof.reportImageError(error, '截图上传失败，请重试')
      return true
    })
    assert.equal(proof.getImages(app, 7)[key], legacyPath)
  }
})

test('本机没有缓存空间时使用服务端图片，保存到相册会先获取本机文件', async t => {
  const { app, fs } = setup(t)
  wx.uploadFile = ({ success }) => success({ statusCode: 200, data: { success: true, data: { img: remoteUrl } } })
  fs.saveFile = ({ fail }) => fail(new Error('quota'))
  await proof.addImage(app, 7, key)
  assert.equal(proof.getImages(app, 7)[key], remoteUrl)
  wx.getImageInfo = ({ src, success }) => {
    assert.equal(src, remoteUrl)
    success({ path: selectedPath })
  }
  wx.saveImageToPhotosAlbum = ({ filePath, success }) => {
    assert.equal(filePath, selectedPath)
    success({})
  }
  assert.equal(await proof.saveToAlbum(app, 7, remoteUrl), true)
})

test('不能给其他账号上传，上传期间切换账号也不会改写原图', async t => {
  const { app } = setup(t)
  wx.uploadFile = () => assert.fail('不能发送其他账号的数据')
  assert.equal(await proof.addImage(app, 8, key), false)
  const chooseMedia = wx.chooseMedia
  wx.chooseMedia = options => {
    app.globalData.userId = 8
    chooseMedia(options)
  }
  assert.equal(await proof.addImage(app, 7, key), false)
  wx.chooseMedia = chooseMedia
  app.globalData.userId = 7
  wx.uploadFile = ({ success }) => {
    app.globalData.userId = 8
    success({ statusCode: 200, data: { success: true } })
  }
  assert.equal(await proof.addImage(app, 7, key), false)
  assert.deepEqual(proof.getImages(app, 8), {})
  app.globalData.userId = 7
  assert.equal(proof.getImages(app, 7)[key], legacyPath)
})

test('打卡截图与赛场美照独立存储、替换、单项清除与整条回滚互不干扰', async t => {
  const { app, files, fs, storage } = setup(t)
  const extraKey = 'wrc-marathon-extras-v1:7'
  let seq = 0
  fs.saveFile = ({ tempFilePath, success }) => {
    const dest = 'wxfile://store/extra-' + seq++ + '-' + tempFilePath.split('/').pop()
    files.add(dest)
    success({ savedFilePath: dest })
  }

  assert.equal(proof.isExtraPhotoType('checkin'), true)
  assert.equal(proof.isExtraPhotoType('portrait'), true)
  assert.equal(proof.isExtraPhotoType('certificate'), false)
  assert.equal(proof.isExtraPhotoType('other'), false)

  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'wxfile://tmp/checkin-1.jpg' }] })
  assert.equal(await proof.addExtraImage(app, 7, key, 'checkin'), true)

  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'wxfile://tmp/portrait-1.jpg' }] })
  assert.equal(await proof.addExtraImage(app, 7, key, 'portrait'), true)

  assert.deepEqual(proof.getExtraImages(app, 7), {
    [key]: {
      checkin: 'wxfile://store/extra-0-checkin-1.jpg',
      portrait: 'wxfile://store/extra-1-portrait-1.jpg'
    }
  })
  // 原成绩证书存储保持完好
  assert.equal(proof.getImages(app, 7)[key], legacyPath)

  // 替换打卡截图时删除旧打卡文件，但保留赛场美照
  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'wxfile://tmp/checkin-2.jpg' }] })
  assert.equal(await proof.addExtraImage(app, 7, key, 'checkin'), true)
  assert.equal(files.has('wxfile://store/extra-0-checkin-1.jpg'), false)
  assert.equal(files.has('wxfile://store/extra-2-checkin-2.jpg'), true)
  assert.equal(files.has('wxfile://store/extra-1-portrait-1.jpg'), true)

  // 单项移除打卡截图，只清理对应槽位与文件
  proof.removeExtraImage(app, 7, key, 'checkin')
  assert.equal(files.has('wxfile://store/extra-2-checkin-2.jpg'), false)
  assert.deepEqual(proof.getExtraImages(app, 7), {
    [key]: { portrait: 'wxfile://store/extra-1-portrait-1.jpg' }
  })

  // 重新存一张后调用 removeAllExtraImages，彻底清空整条附带图片记录
  await proof.storeExtraImage(app, 7, key, 'checkin', 'wxfile://tmp/checkin-3.jpg')
  proof.removeAllExtraImages(app, 7, key)
  assert.equal(files.has('wxfile://store/extra-1-portrait-1.jpg'), false)
  assert.equal(files.has('wxfile://store/extra-3-checkin-3.jpg'), false)
  assert.deepEqual(proof.getExtraImages(app, 7), {})
  assert.deepEqual(storage[extraKey], {})
})

test('附加照片具备账号隔离与保存失败清理保护', async t => {
  const { app, files, fs, storage } = setup(t)
  // 非本人无法读写附加图片
  assert.deepEqual(proof.getExtraImages(app, 8), {})
  assert.equal(await proof.storeExtraImage(app, 8, key, 'checkin', selectedPath), '')
  assert.equal(await proof.addExtraImage(app, 8, key, 'portrait'), false)

  // 选图过程中切换账号不入库
  wx.chooseMedia = ({ success }) => {
    app.globalData.userId = 8
    success({ tempFiles: [{ tempFilePath: 'wxfile://tmp/late.jpg' }] })
  }
  assert.equal(await proof.addExtraImage(app, 7, key, 'checkin'), false)
  assert.deepEqual(proof.getExtraImages(app, 8), {})

  // saveFile 过程中切换账号会清理新缓存并中止关联
  app.globalData.userId = 7
  fs.saveFile = ({ success }) => {
    app.globalData.userId = 8
    files.add('wxfile://store/aborted.jpg')
    success({ savedFilePath: 'wxfile://store/aborted.jpg' })
  }
  assert.equal(await proof.storeExtraImage(app, 7, key, 'portrait', selectedPath), '')
  assert.equal(files.has('wxfile://store/aborted.jpg'), false)

  // setStorageSync 异常时回滚缓存文件
  app.globalData.userId = 7
  fs.saveFile = ({ success }) => {
    files.add('wxfile://store/rolled-back.jpg')
    success({ savedFilePath: 'wxfile://store/rolled-back.jpg' })
  }
  wx.setStorageSync = name => {
    if (name === 'wrc-marathon-extras-v1:7') throw new Error('quota exceeded')
    storage[name] = {}
  }
  await assert.rejects(proof.storeExtraImage(app, 7, key, 'checkin', selectedPath), err => /关联未保存/.test(err.userMessage))
  assert.equal(files.has('wxfile://store/rolled-back.jpg'), false)
})
