const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const rootDir = path.resolve(__dirname, '..')
const orderHelperPath = path.join(rootDir, 'utils/group-photo-order.js')
const coverHelperPath = path.join(rootDir, 'utils/group-run-cover.js')
const editPagePath = path.join(rootDir, 'pages/editactivity/editactivity.js')
const detailPagePath = path.join(rootDir, 'pages/activitydetail/activitydetail.js')
const editWxmlPath = path.join(rootDir, 'pages/editactivity/editactivity.wxml')
const dragWxsPath = path.join(rootDir, 'pages/editactivity/photo-drag.wxs')

const orderHelperSource = fs.readFileSync(orderHelperPath, 'utf8')
const coverHelperSource = fs.readFileSync(coverHelperPath, 'utf8')
const editPageSource = fs.readFileSync(editPagePath, 'utf8')
const detailPageSource = fs.readFileSync(detailPagePath, 'utf8')
const editWxmlSource = fs.readFileSync(editWxmlPath, 'utf8')
const dragWxsSource = fs.readFileSync(dragWxsPath, 'utf8')

const plain = value => JSON.parse(JSON.stringify(value))
const silentConsole = { log: () => {}, warn: () => {}, error: () => {} }

function createSandboxModule(filePath, source, wxMock, customRequire) {
  const mod = { exports: {} }
  const sandbox = {
    module: mod,
    exports: mod.exports,
    require: customRequire || (name => require(path.resolve(path.dirname(filePath), name))),
    wx: wxMock,
    console: silentConsole,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON
  }
  vm.runInNewContext(source, sandbox, { filename: filePath })
  return mod.exports
}

function createHarness(options = {}) {
  const storage = options.initialStorage ? Object.assign({}, options.initialStorage) : {}
  const requests = []
  const uploads = []
  const toasts = []
  const loadings = []
  const vibrates = []
  const chooseCalls = []
  const slotRects = options.slotRects || [
    { left: 16, top: 200, right: 116, bottom: 300, width: 100, height: 100 },
    { left: 128, top: 200, right: 228, bottom: 300, width: 100, height: 100 },
    { left: 240, top: 200, right: 340, bottom: 300, width: 100, height: 100 },
    { left: 16, top: 312, right: 116, bottom: 412, width: 100, height: 100 }
  ]
  const deleteRect = options.deleteRect || { left: 0, top: 700, right: 375, bottom: 812, width: 375, height: 112 }

  const wxMock = Object.assign({
    getStorageSync: key => (Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : ''),
    setStorageSync: (key, val) => {
      storage[key] = plain(val)
    },
    showLoading: opts => loadings.push({ type: 'show', title: opts && opts.title }),
    hideLoading: () => loadings.push({ type: 'hide' }),
    showToast: opts => toasts.push({ title: opts && opts.title, icon: opts && opts.icon }),
    vibrateShort: opts => vibrates.push(opts),
    previewImage: opts => toasts.push({ preview: opts }),
    chooseMedia: options.disableChooseMedia
      ? undefined
      : opts => {
          chooseCalls.push({ api: 'chooseMedia', opts })
          if (typeof options.onChooseMedia === 'function') options.onChooseMedia(opts)
        },
    chooseImage: opts => {
      chooseCalls.push({ api: 'chooseImage', opts })
      if (typeof options.onChooseImage === 'function') options.onChooseImage(opts)
    },
    uploadFile: opts => {
      uploads.push(opts)
      if (typeof options.onUploadFile === 'function') options.onUploadFile(opts)
    },
    createSelectorQuery: () => {
      const selectors = []
      const query = {
        selectAll(sel) {
          selectors.push(sel)
          return query
        },
        select(sel) {
          selectors.push(sel)
          return query
        },
        boundingClientRect() {
          return query
        },
        exec(cb) {
          const result = selectors.map(sel => {
            if (sel.indexOf('.photo-item') !== -1) return slotRects
            if (sel.indexOf('#photoDeleteZone') !== -1) return deleteRect
            return null
          })
          if (typeof options.execSelectorQuery === 'function') {
            options.execSelectorQuery(cb, result)
          } else {
            cb(result)
          }
        }
      }
      return query
    }
  }, options.wxOverrides || {})

  const orderHelper = createSandboxModule(orderHelperPath, orderHelperSource, wxMock)
  const coverHelper = createSandboxModule(coverHelperPath, coverHelperSource, wxMock, name => {
    if (name === './group-photo-order.js' || name === '../utils/group-photo-order.js') return orderHelper
    return require(path.resolve(path.dirname(coverHelperPath), name))
  })

  const app = { globalData: { userId: options.userId || 9 } }

  function loadPage(pagePath, source) {
    let config
    const sandbox = {
      Page: cfg => { config = cfg },
      getApp: () => app,
      require: name => {
        if (name === '../../utils/util.js') {
          return {
            request: (url, method, data, message, success, fail) => {
              requests.push({ url, method, data, message, success, fail })
            },
            dislodgeZero: v => v,
            showLogin: () => {}
          }
        }
        if (name === '../../utils/group-photo-order.js') return orderHelper
        if (name === '../../utils/group-run-cover.js') return coverHelper
        return require(path.resolve(path.dirname(pagePath), name))
      },
      wx: wxMock,
      console: silentConsole,
      setTimeout,
      clearTimeout,
      Date,
      Math,
      Number,
      String,
      Array,
      Object,
      JSON
    }
    vm.runInNewContext(source, sandbox, { filename: pagePath })
    const instance = Object.assign({}, config, {
      data: JSON.parse(JSON.stringify(config.data)),
      setData(patch, cb) {
        Object.assign(this.data, patch)
        if (typeof cb === 'function') cb()
      },
      selectComponent: options.selectComponent || (() => null)
    })
    return instance
  }

  return {
    storage,
    requests,
    uploads,
    toasts,
    loadings,
    vibrates,
    chooseCalls,
    wxMock,
    orderHelper,
    coverHelper,
    editPage: loadPage(editPagePath, editPageSource),
    loadDetailPage: () => loadPage(detailPagePath, detailPageSource)
  }
}

test('group-photo-order: 排序保存/恢复、增量追加与坐标命中计算正确', () => {
  const h = createHarness()
  const o = h.orderHelper

  const serverPhotos = [
    { id: 1, img_url: 'https://cdn/1.jpg' },
    { id: 2, img_url: 'https://cdn/2.jpg' },
    { id: 3, img_url: 'https://cdn/3.jpg' }
  ]

  const reordered = o.reorderList(serverPhotos, 2, 0)
  assert.deepEqual(plain(reordered.map(x => x.id)), [3, 1, 2])

  o.saveGroupPhotoOrder(77, reordered)
  const serverWithNew = serverPhotos.concat([{ id: 4, img_url: 'https://cdn/4.jpg' }])
  const applied = o.applyGroupPhotoOrder(77, serverWithNew)
  assert.deepEqual(plain(applied.map(x => x.id)), [3, 1, 2, 4])

  const transforms = o.computeDragTransforms(
    [
      { left: 0, top: 0 },
      { left: 100, top: 0 },
      { left: 200, top: 0 }
    ],
    0,
    2
  )
  assert.deepEqual(plain(transforms), [
    'translate3d(200px, 0px, 0)',
    'translate3d(-100px, 0px, 0)',
    'translate3d(-100px, 0px, 0)'
  ])

  const rects = [
    { left: 10, top: 100, right: 110, bottom: 200 },
    { left: 120, top: 100, right: 220, bottom: 200 },
    { left: 10, top: 210, right: 110, bottom: 310 }
  ]
  assert.equal(o.hitTestPhotoSlot(50, 150, rects), 0)
  assert.equal(o.hitTestPhotoSlot(115, 150, rects), 0) // gap 命中最近中心
  assert.equal(o.hitTestPhotoSlot(180, 260, rects), 2) // 末行右侧空白对齐最后一张
  assert.equal(o.hitTestPhotoSlot(50, 20, rects), -1)

  const delRect = { left: 0, top: 700, right: 375, bottom: 812 }
  assert.equal(o.hitTestDeleteZone(180, 694, delRect), true)
  assert.equal(o.hitTestDeleteZone(180, 680, delRect), false)

  assert.ok(o.parseGroupPhotoUploadResponse({ statusCode: 200, data: '{"success":true}' }))
  assert.ok(o.parseGroupPhotoUploadResponse({ data: { data: { img: 'a.jpg' } } }))
  assert.equal(o.parseGroupPhotoUploadResponse({ statusCode: 500, data: '{"success":true}' }), null)
  assert.equal(o.parseGroupPhotoUploadResponse({ data: '{bad-json' }), null)
})

test('editactivity 支持多张一同上传且不限制 9 张上限，顺序上传并在 fallback/异常下正确反馈', () => {
  const initialServer = Array.from({ length: 11 }, (_, i) => ({
    id: i + 1,
    img_url: `https://cdn/p${i + 1}.jpg`
  }))
  const uploadResults = [
    { statusCode: 200, data: JSON.stringify({ success: true, data: { img: 'p12.jpg' } }) },
    { statusCode: 200, data: JSON.stringify({ data: { img_url: 'https://cdn/p13.jpg' } }) },
    { statusCode: 200, data: JSON.stringify({ success: true, data: { img: 'p14.jpg' } }) }
  ]
  let uploadStep = 0
  let serverPhotos = initialServer.slice()

  const h = createHarness({
    onChooseMedia: opts => {
      opts.success({
        tempFiles: [
          { tempFilePath: '/tmp/a.jpg' },
          { tempFilePath: '/tmp/b.jpg' },
          { tempFilePath: '/tmp/c.jpg' }
        ]
      })
    },
    onUploadFile: opts => {
      // 断言顺序上传：前一次已返回才发起下一次
      const idx = uploadStep++
      assert.equal(opts.formData.actyId, 88)
      const nextId = 12 + idx
      serverPhotos.push({ id: nextId, img_url: `https://cdn/p${nextId}.jpg` })
      opts.success(uploadResults[idx])
    }
  })

  const page = h.editPage
  page.onLoad({ id: 88 })
  const initialGet = h.requests.find(r => r.url === 'acty/getactyimgs')
  initialGet.success({ data: { success: true, data: serverPhotos.slice() } })
  assert.equal(page.data.detailPics.length, 11)

  page.uploadGroupPhoto()
  assert.equal(h.chooseCalls[0].api, 'chooseMedia')
  assert.equal(h.chooseCalls[0].opts.count, 20)
  assert.deepEqual(h.uploads.map(u => u.filePath), ['/tmp/a.jpg', '/tmp/b.jpg', '/tmp/c.jpg'])
  assert.deepEqual(
    h.loadings.filter(x => x.type === 'show').map(x => x.title),
    ['正在上传 1/3', '正在上传 2/3', '正在上传 3/3']
  )

  const reloadReq = h.requests.filter(r => r.url === 'acty/getactyimgs').at(-1)
  reloadReq.success({ data: { success: true, data: serverPhotos.slice() } })
  assert.equal(page.data.detailPics.length, 14)
  assert.equal(page.data.isUploadingPhotos, false)
  assert.equal(h.toasts.at(-1).title, '成功上传 3 张照片')

  // 无 chooseMedia 时自动降级 chooseImage 并提示部分失败
  const hFallback = createHarness({
    disableChooseMedia: true,
    onChooseImage: opts => {
      opts.success({ tempFilePaths: ['/tmp/x.jpg', '/tmp/y.jpg', '/tmp/z.jpg'] })
    },
    onUploadFile: opts => {
      if (opts.filePath === '/tmp/x.jpg') {
        opts.success({ statusCode: 200, data: '{"success":true}' })
      } else if (opts.filePath === '/tmp/y.jpg') {
        opts.success({ statusCode: 500, data: '{"success":false}' })
      } else {
        opts.fail(new Error('network'))
      }
    }
  })
  hFallback.editPage.onLoad({ id: 99 })
  hFallback.requests[0].success({ data: { success: true, data: initialServer.slice(0, 10) } })
  hFallback.editPage.uploadGroupPhoto()
  assert.equal(hFallback.chooseCalls[0].api, 'chooseImage')
  assert.equal(hFallback.chooseCalls[0].opts.count, 9)
  hFallback.requests.filter(r => r.url === 'acty/getactyimgs').at(-1).success({
    data: { success: true, data: initialServer.slice(0, 11) }
  })
  assert.equal(hFallback.toasts.at(-1).title, '成功 1 张，失败 2 张')
})

test('长按拖动可调整照片顺序并持久化至活动详情页与封面展示', async () => {
  const photos = [
    { id: 101, img_url: 'https://cdn/101.jpg' },
    { id: 102, img_url: 'https://cdn/102.jpg' },
    { id: 103, img_url: 'https://cdn/103.jpg' },
    { id: 104, img_url: 'https://cdn/104.jpg' }
  ]
  const openedViewers = []
  const h = createHarness({
    selectComponent: id => (id === '#imageViewer' ? { open: (...args) => openedViewers.push(args) } : null)
  })
  const page = h.editPage
  page.onLoad({ id: 66 })
  h.requests.find(r => r.url === 'acty/getactyimgs').success({ data: { success: true, data: photos } })

  // 长按第 1 张（index 0）并拖到第 3 张位置（index 2）
  page.startPhotoDrag({ index: 0, clientX: 66, clientY: 250 })
  assert.equal(page.data.isDragging, true)
  assert.equal(page.data.dragGhostReady, true)
  assert.equal(page.data.dragGhost.img_url, 'https://cdn/101.jpg')
  assert.equal(h.vibrates.length, 1)

  page.movePhotoDrag({ clientX: 280, clientY: 250 })
  assert.equal(page.data.dragTargetIndex, 2)
  assert.equal(page.data.isOverDelete, false)
  // 拖拽过程中保持 detailPics 原 DOM 顺序不重排，通过 transform 平移
  assert.deepEqual(page.data.detailPics.map(x => x.id), [101, 102, 103, 104])
  assert.ok(page.data.dragTransforms[1].includes('translate3d('))

  page.endPhotoDrag({ clientX: 280, clientY: 250, cancelled: false })
  assert.equal(page.data.isDragging, false)
  assert.deepEqual(page.data.detailPics.map(x => x.id), [102, 103, 101, 104])

  // 刚松手时短时屏蔽误触预览；计时结束后恢复点击预览
  page.previewGroupPhoto({ currentTarget: { dataset: { url: 'https://cdn/102.jpg' } } })
  assert.equal(openedViewers.length, 0)
  await new Promise(resolve => setTimeout(resolve, 140))
  page.previewGroupPhoto({ currentTarget: { dataset: { url: 'https://cdn/102.jpg' } } })
  assert.equal(openedViewers.length, 1)

  // 同设备上的 group-run-cover 与 activitydetail 也按新顺序展示
  const coverOrdered = h.coverHelper.normalizeGroupPhotos(photos, 66)
  assert.deepEqual(plain(coverOrdered.map(x => x.id)), [102, 103, 101, 104])

  const detailPage = h.loadDetailPage()
  detailPage.onLoad({ id: 66 })
  const detailImgReq = h.requests.filter(r => r.url === 'acty/getactyimgs').at(-1)
  detailImgReq.success({ data: { success: true, data: photos } })
  assert.deepEqual(plain(detailPage.data.actyImg.map(x => x.id)), [102, 103, 101, 104])
})

test('长按拖入底部删除区域可删除照片；取消或接口失败时不误删', () => {
  const photos = [
    { id: 201, img_url: 'https://cdn/201.jpg' },
    { id: 202, img_url: 'https://cdn/202.jpg' },
    { id: 203, img_url: 'https://cdn/203.jpg' }
  ]
  const h = createHarness()
  const page = h.editPage
  page.onLoad({ id: 55 })
  h.requests.find(r => r.url === 'acty/getactyimgs').success({ data: { success: true, data: photos } })

  // 拖到底部区域后若 touchcancel 则不删除
  page.startPhotoDrag({ index: 1, clientX: 160, clientY: 250 })
  page.movePhotoDrag({ clientX: 160, clientY: 740 })
  assert.equal(page.data.isOverDelete, true)
  page.endPhotoDrag({ clientX: 160, clientY: 740, cancelled: true })
  assert.equal(h.requests.filter(r => r.url === 'acty/delactyimgs').length, 0)
  assert.deepEqual(page.data.detailPics.map(x => x.id), [201, 202, 203])

  // 快速甩到底部删除区直接松手，依靠 endPhotoDrag 终点命中触发删除
  page.startPhotoDrag({ index: 1, clientX: 160, clientY: 250 })
  page.endPhotoDrag({ clientX: 180, clientY: 730, cancelled: false })
  const delReq = h.requests.filter(r => r.url === 'acty/delactyimgs').at(-1)
  assert.ok(delReq)
  assert.deepEqual(plain(delReq.data), { id: 202 })

  delReq.success({ data: { success: true } })
  assert.deepEqual(page.data.detailPics.map(x => x.id), [201, 203])
  assert.equal(h.toasts.at(-1).title, '已删除')

  // 服务端拒绝删除时保留原列表
  page.startPhotoDrag({ index: 0, clientX: 50, clientY: 250 })
  page.endPhotoDrag({ clientX: 180, clientY: 730, cancelled: false })
  const failDelReq = h.requests.filter(r => r.url === 'acty/delactyimgs').at(-1)
  failDelReq.success({ data: { success: false, error: '无权限删除' } })
  assert.deepEqual(page.data.detailPics.map(x => x.id), [201, 203])
  assert.equal(h.toasts.at(-1).title, '无权限删除')
})

test('WXML 绑定与 WXS 触摸逻辑完整性检查', () => {
  assert.equal(editWxmlSource.includes('detailPics.length < 9'), false)
  assert.ok(editWxmlSource.includes('id="photoGrid"'))
  assert.ok(editWxmlSource.includes('id="photoDeleteZone"'))
  assert.ok(editWxmlSource.includes('photoDrag.onLongPress'))
  assert.ok(editWxmlSource.includes('photoDrag.onTouchMove'))
  assert.ok(editWxmlSource.includes('photoDrag.onTouchEnd'))
  assert.ok(editWxmlSource.includes('photoDrag.onTouchCancel'))

  const styleCalls = []
  const methodCalls = []
  let nowMs = 1000
  const mod = { exports: {} }
  vm.runInNewContext(dragWxsSource, {
    module: mod,
    exports: mod.exports,
    parseInt,
    isNaN,
    Math,
    getDate: () => ({ getTime: () => nowMs })
  }, { filename: dragWxsPath })

  const wxs = mod.exports
  const ownerInstance = {
    selectComponent: sel => {
      if (sel !== '.photo-drag-ghost') return null
      return { setStyle: style => styleCalls.push(plain(style)) }
    },
    callMethod: (name, args) => methodCalls.push(plain({ name, args }))
  }

  assert.equal(wxs.onTouchMove({ touches: [{ clientX: 10, clientY: 10 }] }, ownerInstance), true)
  wxs.onTouchStart({ currentTarget: { dataset: { index: '2' } }, touches: [{ clientX: 40, clientY: 60 }] }, ownerInstance)
  wxs.onLongPress({ currentTarget: { dataset: { index: '2' } }, touches: [{ clientX: 40, clientY: 60 }] }, ownerInstance)
  assert.deepEqual(methodCalls[0], { name: 'startPhotoDrag', args: { index: 2, clientX: 40, clientY: 60 } })
  assert.equal(styleCalls[0].transform, 'translate3d(0px, 0px, 0) scale(1.06)')

  nowMs = 1030
  const moveRet = wxs.onTouchMove({ touches: [{ clientX: 70, clientY: 110 }] }, ownerInstance)
  assert.equal(moveRet, false)
  assert.equal(styleCalls.at(-1).transform, 'translate3d(30px, 50px, 0) scale(1.06)')
  assert.deepEqual(methodCalls.at(-1), { name: 'movePhotoDrag', args: { clientX: 70, clientY: 110 } })

  wxs.onTouchEnd({ changedTouches: [{ clientX: 70, clientY: 110 }] }, ownerInstance)
  assert.deepEqual(methodCalls.at(-1), {
    name: 'endPhotoDrag',
    args: { clientX: 70, clientY: 110, cancelled: false }
  })
})
