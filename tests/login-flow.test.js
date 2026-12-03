const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')

const rootDir = path.resolve(__dirname, '..')

function createUtilHarness({ getUserProfileImpl, wxLoginImpl, requestHandler } = {}) {
  const filename = path.join(rootDir, 'utils/util.js')
  const toasts = []
  const loadings = []
  const storage = {}
  const requests = []
  const app = { globalData: { userId: 0, openId: '' } }

  const wxMock = {
    getRealtimeLogManager: null,
    getUserProfile: getUserProfileImpl,
    login: wxLoginImpl || ((opts) => opts.success({ code: 'wx-code-001' })),
    showToast: (opts) => toasts.push(opts),
    showLoading: (opts) => loadings.push({ action: 'show', opts }),
    hideLoading: () => loadings.push({ action: 'hide' }),
    setStorageSync: (k, v) => { storage[k] = v },
    getStorageSync: (k) => storage[k],
    request: (opts) => {
      requests.push(opts)
      if (requestHandler) requestHandler(opts)
    }
  }

  const sandbox = {
    module: { exports: {} },
    exports: {},
    require: (id) => {
      if (id === '../log.js') {
        return { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} }
      }
      return createRequire(filename)(id)
    },
    getApp: () => app,
    wx: wxMock,
    console,
    JSON,
    Number,
    String,
    Object,
    Array,
    RegExp
  }
  sandbox.exports = sandbox.module.exports
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename })

  return {
    util: sandbox.module.exports,
    app,
    wxMock,
    toasts,
    loadings,
    storage,
    requests
  }
}

function loadPageWithUtil(relativePath, utilHarness, extraRequires = {}) {
  const filename = path.join(rootDir, relativePath)
  const localRequire = createRequire(filename)
  let definition = null
  const navigations = []

  const wxMock = Object.assign({}, utilHarness.wxMock, {
    hideTabBar: () => {},
    showShareMenu: () => {},
    hideShareMenu: () => {},
    canIUse: () => false,
    getMenuButtonBoundingClientRect: () => ({ top: 44, height: 32 }),
    getSystemInfoSync: () => ({ statusBarHeight: 20, windowWidth: 375 }),
    getSystemInfo: () => {},
    getWindowInfo: () => ({ windowWidth: 375 }),
    navigateTo: (opts) => navigations.push({ type: 'navigateTo', url: opts.url }),
    navigateBack: (opts) => navigations.push({ type: 'navigateBack', delta: opts && opts.delta }),
    switchTab: (opts) => navigations.push({ type: 'switchTab', url: opts.url })
  })

  const sandbox = {
    Page: (def) => { definition = def },
    getApp: () => Object.assign(utilHarness.app, { editTabbar: () => {} }),
    wx: wxMock,
    require: (id) => {
      if (id === '../../utils/util.js') return utilHarness.util
      if (Object.prototype.hasOwnProperty.call(extraRequires, id)) return extraRequires[id]
      return localRequire(id)
    },
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    RegExp,
    setTimeout,
    clearTimeout
  }

  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), sandbox, { filename })
  assert.ok(definition, `${relativePath} registers Page`)

  const instance = Object.assign({}, definition, {
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  return { instance, navigations }
}

test('mydata openLogin: wxlogin 仅返回 openid 时继续调用 wxregister 并完成登录', () => {
  const h = createUtilHarness({
    getUserProfileImpl: (opts) => opts.success({
      userInfo: { nickName: '跑者小明', avatarUrl: 'https://avatar.test/1.png', gender: 1 }
    }),
    requestHandler: (opts) => {
      if (opts.url.endsWith('user/wxlogin')) {
        opts.success({ data: { success: true, data: { openid: 'o123', unionid: 'u123' } } })
      } else if (opts.url.endsWith('user/wxregister')) {
        opts.success({ data: { UserId: 88 } })
      } else {
        opts.success({ data: { success: true, data: [], total: 0, page_total: 0, page_size: 15 } })
      }
    }
  })

  const { instance } = loadPageWithUtil('pages/mydata/mydata.js', h)
  const myLoginCalls = []
  instance.myLogin = (uid) => {
    myLoginCalls.push(uid)
    instance.setData({ userId: uid })
  }

  instance.openLogin()

  const wxloginReq = h.requests.find(r => r.url.endsWith('user/wxlogin'))
  const wxregReq = h.requests.find(r => r.url.endsWith('user/wxregister'))
  assert.ok(wxloginReq, 'calls user/wxlogin')
  assert.equal(wxloginReq.data.code, 'wx-code-001')
  assert.ok(wxregReq, 'calls user/wxregister after receiving openid without id')
  assert.deepEqual(JSON.parse(JSON.stringify(wxregReq.data)), {
    openId: 'o123',
    imgUrl: 'https://avatar.test/1.png',
    nickName: '跑者小明',
    sex: 1,
    unionid: 'u123'
  })
  assert.equal(h.app.globalData.userId, 88)
  assert.equal(h.app.globalData.openId, 'o123')
  assert.equal(h.storage.userId, 88)
  assert.equal(h.storage.openId, 'o123')
  assert.deepEqual(myLoginCalls, [88])
  assert.equal(instance.data.userId, 88)
  assert.equal(h.loadings.some(l => l.action === 'hide'), true)
  assert.equal(h.toasts[h.toasts.length - 1].title, '登录成功')
})

test('安卓环境下 getUserProfile 触发隐私/作用域报错 (errno 112) 时自动降级 wx.login 完成登录', () => {
  const h = createUtilHarness({
    getUserProfileImpl: (opts) => opts.fail({
      errno: 112,
      errMsg: 'getUserProfile:fail api scope is not declared in the privacy agreement'
    }),
    requestHandler: (opts) => {
      if (opts.url.endsWith('user/wxlogin')) {
        opts.success({ data: { success: true, data: { openid: 'o-android', unionid: '' } } })
      } else if (opts.url.endsWith('user/wxregister')) {
        opts.success({ data: { UserId: 105 } })
      } else {
        opts.success({ data: { success: true, data: [] } })
      }
    }
  })

  const { instance } = loadPageWithUtil('pages/mydata/mydata.js', h)
  instance.myLogin = (uid) => instance.setData({ userId: uid })
  instance.openLogin()

  assert.equal(h.app.globalData.userId, 105)
  assert.equal(h.app.globalData.openId, 'o-android')
  assert.equal(instance.data.userId, 105)
  assert.equal(h.toasts[h.toasts.length - 1].title, '登录成功')
})

test('showLogin 在用户主动拒绝授权时给出取消提示，接口缺省 getUserProfile 时直接走 wx.login', () => {
  const deniedHarness = createUtilHarness({
    getUserProfileImpl: (opts) => opts.fail({ errMsg: 'getUserProfile:fail auth deny' })
  })
  let failCalled = false
  deniedHarness.util.showLogin(
    () => assert.fail('explicit deny should not proceed to login'),
    () => { failCalled = true }
  )
  assert.equal(failCalled, true)
  assert.equal(deniedHarness.toasts[0].title, '已取消登录')

  const legacyHarness = createUtilHarness({ getUserProfileImpl: undefined })
  let legacyResult = null
  legacyHarness.util.showLogin((res) => { legacyResult = res })
  assert.equal(legacyResult.code, 'wx-code-001')
  assert.equal(legacyResult.userInfo.nickName, '微信跑友')
})

test('首页 openLogin / 访客挑战卡片点击与打卡页 goLogin 均可直接完成登录闭环', () => {
  const homeHarness = createUtilHarness({
    getUserProfileImpl: (opts) => opts.success({
      userInfo: { nickName: '首页跑友', avatarUrl: '', gender: 2 }
    }),
    requestHandler: (opts) => {
      if (opts.url.endsWith('user/wxlogin')) {
        opts.success({ data: { success: true, data: { openid: 'o-home', unionid: 'u-home' } } })
      } else if (opts.url.endsWith('user/wxregister')) {
        opts.success({ data: { UserId: 99 } })
      } else {
        opts.success({ data: { success: true, data: [] } })
      }
    }
  })

  const { instance: home } = loadPageWithUtil('pages/index/index.js', homeHarness)
  let homeShowCalls = 0
  home.onShow = () => { homeShowCalls += 1 }
  home.data.userId = 0
  home.data.challengeItem = null
  home.toChallengeCard()

  assert.equal(homeHarness.app.globalData.userId, 99)
  assert.equal(home.data.userId, 99)
  assert.equal(homeShowCalls, 1)

  const clockHarness = createUtilHarness({
    getUserProfileImpl: (opts) => opts.success({
      userInfo: { nickName: '打卡跑友', avatarUrl: '', gender: 1 }
    }),
    requestHandler: (opts) => {
      if (opts.url.endsWith('user/wxlogin')) {
        opts.success({ data: { success: true, data: { openid: 'o-clock', unionid: '' } } })
      } else if (opts.url.endsWith('user/wxregister')) {
        opts.success({ data: { UserId: 77 } })
      } else {
        opts.success({ data: { success: true, data: { clockTimes: 3 } } })
      }
    }
  })

  const { instance: clock } = loadPageWithUtil('pages/clockdaily/clockdaily.js', clockHarness)
  clock.goLogin()

  assert.equal(clockHarness.app.globalData.userId, 77)
  assert.equal(clockHarness.app.globalData.openId, 'o-clock')
  assert.equal(clock.data.userId, 77)
  assert.equal(clock.data.clockTimes, 3)

  const indexWxml = fs.readFileSync(path.join(rootDir, 'pages/index/index.wxml'), 'utf8')
  const mydataWxml = fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.wxml'), 'utf8')
  assert.match(indexWxml, /bindtap="\{\{userId <= 0 \? 'openLogin' :/)
  assert.match(mydataWxml, /bindtap="\{\{heatmapStatus == 'guest' \? 'openLogin' : ''\}\}"/)
})

test('edituser 支持仅修改昵称不重新上传头像，也支持选本地新头像上传保存', () => {
  const uploads = []
  const h = createUtilHarness({
    requestHandler: (opts) => {
      if (opts.url.endsWith('user/updatewxuser')) {
        opts.success({ data: { success: true } })
      }
    }
  })
  h.app.globalData.userId = 55
  h.wxMock.uploadFile = (opts) => {
    uploads.push(opts)
    opts.success({ data: JSON.stringify({ data: { img: 'https://cdn.test/new-avatar.jpg' } }) })
  }

  const { instance, navigations } = loadPageWithUtil('pages/edituser/edituser.js', h)
  const realSetTimeout = global.setTimeout
  h.wxMock.navigateBack = (opts) => navigations.push({ type: 'navigateBack', delta: opts && opts.delta })
  instance.onLoad({
    avatarurl: encodeURIComponent('https://cdn.test/old.jpg'),
    nickname: encodeURIComponent('旧昵称')
  })
  assert.equal(instance.data.avatarUrl, 'https://cdn.test/old.jpg')
  assert.equal(instance.data.nickName, '旧昵称')

  // 仅修改昵称：不应调用 wx.uploadFile，直接提交 updatewxuser
  instance.formSubmit({ detail: { value: { nickname: '新昵称' } } })
  assert.equal(uploads.length, 0)
  const updateReq1 = h.requests.find(r => r.url.endsWith('user/updatewxuser'))
  assert.ok(updateReq1)
  assert.equal(updateReq1.data.header, 'https://cdn.test/old.jpg')
  assert.equal(updateReq1.data.name, '新昵称')

  // 更换本地新头像后提交：先 uploadFile 再 updatewxuser
  instance.onChooseAvatar({ detail: { avatarUrl: 'wxfile://tmp_123.jpg' } })
  instance.formSubmit({ detail: { value: { nickname: '换头像跑友' } } })
  assert.equal(uploads.length, 1)
  assert.equal(uploads[0].filePath, 'wxfile://tmp_123.jpg')
  const updateReqs = h.requests.filter(r => r.url.endsWith('user/updatewxuser'))
  assert.equal(updateReqs.length, 2)
  assert.equal(updateReqs[1].data.header, 'https://cdn.test/new-avatar.jpg')
  assert.equal(updateReqs[1].data.name, '换头像跑友')

  // 等待 navigateBack 定时器完成后断言返回
  return new Promise((resolve) => {
    realSetTimeout(() => {
      assert.equal(navigations.filter(n => n.type === 'navigateBack').length, 2)
      resolve()
    }, 850)
  })
})

test('userinfor 校验前置、Picker 索引同步、含退出登录按钮且可正确清理登录态', () => {
  const relaunches = []
  const h = createUtilHarness({
    requestHandler: (opts) => {
      if (opts.url.endsWith('user/get')) {
        opts.success({
          data: {
            success: true,
            data: {
              id: 55,
              nick_name: '张三',
              name: '张三',
              mobile: '13800138000',
              sex: 1,
              birthday: '',
              address: '日照',
              jacket: 'L',
              trousers: 'M',
              head_size: '56cm',
              hand_size: '18cm',
              shoe_size: '42',
              header_url: 'https://cdn.test/a.jpg'
            }
          }
        })
      } else {
        opts.success({ data: { success: true } })
      }
    }
  })
  h.app.globalData.userId = 55
  h.app.globalData.openId = 'o-55'
  h.wxMock.getAccountInfoSync = () => ({ miniProgram: { version: '1.0.0' } })
  h.wxMock.showModal = (opts) => opts.success({ confirm: true })
  h.wxMock.reLaunch = (opts) => relaunches.push(opts.url)

  const { instance } = loadPageWithUtil('pages/userinfor/userinfor.js', h)
  instance.initInfor()
  assert.equal(instance.data.addressIndex, 1)
  assert.equal(instance.data.jacketIndex, 2)
  assert.equal(instance.data.shoesIndex, 7)

  // 姓名为空时在前端直接拦截，不发送 updateuser 请求
  const validBefore = h.requests.filter(r => r.url.endsWith('user/updateuser')).length
  const res = instance.onSubmit({ detail: { value: { name: '   ' } } })
  assert.equal(res, false)
  assert.equal(h.requests.filter(r => r.url.endsWith('user/updateuser')).length, validBefore)
  assert.equal(h.toasts[h.toasts.length - 1].title, '姓名不能为空!')

  // 退出登录清理 userId/openId 并 reLaunch 回首页
  instance.loginout()
  assert.equal(h.app.globalData.userId, 0)
  assert.equal(h.app.globalData.openId, '')
  assert.equal(h.storage.userId, '')
  assert.deepEqual(relaunches, ['/pages/index/index'])

  const userinforWxml = fs.readFileSync(path.join(rootDir, 'pages/userinfor/userinfor.wxml'), 'utf8')
  assert.match(userinforWxml, /value="\{\{addressIndex\}\}"/)
  assert.match(userinforWxml, /bindtap="loginout"[\s\S]*退出当前账号/)
})

test('二级页面 record / checkpoint / energy / history / prize 支持就地一键登录并自动刷新', () => {
  const cases = [
    'pages/record/record.js',
    'pages/checkpoint/checkpoint.js',
    'pages/energy/energy.js',
    'pages/history/history.js',
    'pages/prize/prize.js'
  ]
  for (const pagePath of cases) {
    const h = createUtilHarness({
      getUserProfileImpl: (opts) => opts.success({
        userInfo: { nickName: '二级页跑友', avatarUrl: '', gender: 1 }
      }),
      requestHandler: (opts) => {
        if (opts.url.endsWith('user/wxlogin')) {
          opts.success({ data: { success: true, data: { openid: 'o-sub', unionid: '' } } })
        } else if (opts.url.endsWith('user/wxregister')) {
          opts.success({ data: { UserId: 88 } })
        } else {
          opts.success({ data: { success: true, data: [], page_total: 1, total: 0 } })
        }
      }
    })
    const { instance } = loadPageWithUtil(pagePath, h)
    instance.goLogin()
    assert.equal(h.app.globalData.userId, 88, `${pagePath} sets app.globalData.userId`)
    assert.equal(instance.data.userId, 88, `${pagePath} updates data.userId`)
  }
})
