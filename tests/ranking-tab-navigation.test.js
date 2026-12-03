const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { createRequire } = require('node:module')

const rootDir = path.resolve(__dirname, '..')
const rankingUrl = '/pages/memberdata/memberdata'
const expectedMenu = [
  { pagePath: 'pages/index/index', text: '首页' },
  { pagePath: 'pages/activity/activity', text: '团跑' },
  { pagePath: 'pages/challenge/challenge', text: '挑战' },
  { pagePath: 'pages/memberdata/memberdata', text: '榜单' },
  { pagePath: 'pages/mydata/mydata', text: '我的' }
]

function loadDefinition(relativePath, registration, globals = {}) {
  const filename = path.join(rootDir, relativePath)
  let definition
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), {
    require: createRequire(filename),
    ...globals,
    [registration]: value => { definition = value }
  }, { filename })
  assert.ok(definition, `${relativePath} registers its definition`)
  return definition
}

function menuEntries(list) {
  return Array.from(list, item => ({
    pagePath: item.pagePath.replace(/^\//, ''),
    text: item.text
  }))
}

function createHeader(route, properties = {}) {
  const requests = []
  const definition = loadDefinition('components/site-header/site-header.js', 'Component', {
    getApp: () => ({ globalData: { userId: 7, openId: 'openid-7' } }),
    getCurrentPages: () => [{ route }],
    wx: {
      getSystemInfoSync: () => ({ statusBarHeight: 44 }),
      getMenuButtonBoundingClientRect: () => ({ top: 50, height: 32 }),
      getStorageSync: () => 0
    },
    require: name => {
      assert.equal(name, '../../utils/util.js')
      return {
        request(url, method, data, message, success) {
          requests.push({ url, method, data })
          success({ data: { success: true, data: { header_url: '/avatar-7.png' } } })
        }
      }
    }
  })
  const data = { ...definition.data }
  for (const [name, property] of Object.entries(definition.properties)) {
    data[name] = property.value
  }
  Object.assign(data, properties)
  const header = {
    ...definition.methods,
    data,
    setData(patch) { Object.assign(this.data, patch) }
  }
  definition.lifetimes.attached.call(header)
  return { header, requests }
}

function createHome({ consumeEntry = false } = {}) {
  const app = { globalData: { rankingEntryType: 'year' } }
  const navigations = []
  const filename = path.join(rootDir, 'pages/index/index.js')
  const localRequire = createRequire(filename)
  const page = loadDefinition('pages/index/index.js', 'Page', {
    getApp: () => app,
    require: name => name === '../../utils/util.js' ? {} : localRequire(name),
    wx: {
      navigateTo() { assert.fail('榜单必须使用 switchTab') },
      switchTab(options) {
        navigations.push({ url: options.url, type: app.globalData.rankingEntryType })
        if (consumeEntry) delete app.globalData.rankingEntryType
      }
    }
  })
  return { app, page, navigations }
}

test('app.json 注册五个普通 Tab，榜单位于第四项且路径已注册', () => {
  const config = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8'))
  assert.notEqual(config.tabBar.custom, true)
  assert.deepEqual(menuEntries(config.tabBar.list), expectedMenu)
  for (const item of config.tabBar.list) {
    assert.ok(config.pages.includes(item.pagePath), `${item.pagePath} is a registered page`)
  }
})

test('全局菜单与组件默认菜单均按五项顺序提供榜单及本地图标', () => {
  const app = loadDefinition('app.js', 'App')
  const component = loadDefinition('components/tabbarComponent/tabbar.js', 'Component', {
    getApp: () => app
  })
  for (const menu of [app.globalData.tabBar, component.properties.tabbar.value]) {
    assert.deepEqual(menuEntries(menu.list), expectedMenu)
    const challenge = menu.list[2]
    assert.equal(challenge.iconPath, '/images/redesign/flag.svg')
    assert.equal(challenge.selectedIconPath, '/images/redesign/flag-active.svg')
    const ranking = menu.list[3]
    assert.equal(ranking.pagePath, rankingUrl)
    assert.equal(ranking.iconPath, '/images/redesign/leaderboard.svg')
    assert.equal(ranking.selectedIconPath, '/images/redesign/leaderboard-active.svg')
    for (const item of menu.list) {
      for (const icon of [item.iconPath, item.selectedIconPath].filter(Boolean)) {
        assert.ok(fs.existsSync(path.join(rootDir, icon)), `${icon} exists locally`)
      }
    }
  }
  assert.equal(component.properties.dark.value, false)
})

test('editTabbar 在五个主页之间切换时只选中当前项并清除旧选择', () => {
  let route = 'pages/index/index'
  const page = { setData(patch) { Object.assign(this, patch) } }
  const app = loadDefinition('app.js', 'App', {
    getCurrentPages: () => [{ route: 'pages/othersdata/othersdata' }, Object.assign(page, { route })]
  })
  for (const item of [...expectedMenu, expectedMenu[0], expectedMenu[3]]) {
    for (const prefix of ['', '/']) {
      route = prefix + item.pagePath
      app.editTabbar()
      assert.equal(page.tabbar, app.globalData.tabBar)
      assert.equal(page.tabbar.list.length, 5)
      assert.deepEqual(
        Array.from(page.tabbar.list).filter(tab => tab.selected).map(tab => tab.pagePath),
        ['/' + item.pagePath]
      )
    }
  }
})

test('五个主页的 site-header 均使用 logo/头像模式，团跑继续支持深色属性', () => {
  for (const item of expectedMenu) {
    const dark = item.pagePath === 'pages/activity/activity'
    const { header, requests } = createHeader(item.pagePath, { dark })
    assert.equal(header.data.backMode, false, item.pagePath)
    assert.equal(header.data.showSpacer, false, item.pagePath)
    assert.equal(header.data.avatar, '/avatar-7.png', item.pagePath)
    assert.equal(header.data.dark, dark)
    assert.equal(requests.length, 1)
    assert.equal(requests[0].url, '/user/getuserinfo')
    assert.equal(requests[0].data.id, 7)
  }
})

test('榜单头像由页面传入时不重复请求用户资料', () => {
  const { header, requests } = createHeader('pages/memberdata/memberdata', { avatar: '/provided.png' })
  assert.equal(header.data.backMode, false)
  assert.equal(header.data.avatar, '/provided.png')
  assert.equal(requests.length, 0)
})

test('次级页面和显式 showBack 仍保留返回模式', () => {
  for (const [route, properties] of [
    ['pages/othersdata/othersdata', {}],
    ['pages/memberdata/memberdata', { showBack: true }]
  ]) {
    const { header, requests } = createHeader(route, properties)
    assert.equal(header.data.backMode, true)
    assert.equal(header.data.showSpacer, true)
    assert.equal(requests.length, 0)
  }
})

test('首页 toList 在跨 Tab 前写入 month，覆盖上一次的榜单类型', () => {
  const { app, page, navigations } = createHome()
  page.toList()
  assert.equal(app.globalData.rankingEntryType, 'month')
  assert.deepEqual(navigations, [{ url: rankingUrl, type: 'month' }])
})

for (const type of ['month', 'year', 'total']) {
  test(`首页 ${type} 入口在 switchTab 调用前携带类型，URL 不带参数`, () => {
    const { app, page, navigations } = createHome()
    page.toRankingByType({ currentTarget: { dataset: { type } } })
    assert.equal(app.globalData.rankingEntryType, type)
    assert.deepEqual(navigations, [{ url: rankingUrl, type }])
  })
}

test('首页缺失或非法榜单类型均回退 month', () => {
  const events = [undefined, null, {}, { currentTarget: {} }, { currentTarget: { dataset: {} } }]
  for (const type of [undefined, null, '', 'week', 'MONTH', 0, false, {}, ['year']]) {
    events.push({ currentTarget: { dataset: { type } } })
  }
  for (const event of events) {
    const { app, page, navigations } = createHome()
    page.toRankingByType(event)
    assert.equal(app.globalData.rankingEntryType, 'month')
    assert.deepEqual(navigations, [{ url: rankingUrl, type: 'month' }])
  }
})

test('连续跨 Tab 入口逐次写入，供目标 onShow 立即消费一次性值', () => {
  const { app, page, navigations } = createHome({ consumeEntry: true })
  for (const type of ['year', 'total', 'month']) {
    page.toRankingByType({ currentTarget: { dataset: { type } } })
    assert.equal(app.globalData.rankingEntryType, undefined)
  }
  page.toList()
  assert.equal(app.globalData.rankingEntryType, undefined)
  assert.deepEqual(navigations, ['year', 'total', 'month', 'month'].map(type => ({ url: rankingUrl, type })))
})

test('底部导航采用 iOS 27 应用商店透明毛玻璃与液态透镜放大回弹样式', () => {
  const wxml = fs.readFileSync(path.join(rootDir, 'components/tabbarComponent/tabbar.wxml'), 'utf8')
  const wxss = fs.readFileSync(path.join(rootDir, 'components/tabbarComponent/tabbar.wxss'), 'utf8')

  assert.equal(/style="background-color:/.test(wxml), false)
  assert.match(wxml, /<view class="tabbar_scrim/)
  assert.match(wxml, /<view class="tabbar_pill/)
  assert.match(wxml, /bindtap="handleTabTap"/)
  assert.match(wxss, /\.tabbar_scrim\s*\{[\s\S]*pointer-events:\s*none;/)
  assert.match(wxss, /\.tabbar_box\s*\{[\s\S]*bottom:\s*max\(28rpx,\s*calc\(env\(safe-area-inset-bottom\)\s*-\s*16rpx\)\);[\s\S]*border-radius:\s*999rpx;[\s\S]*background:\s*rgba\(251,\s*252,\s*249,\s*0\.45\)/)
  assert.match(wxss, /backdrop-filter:\s*blur\(32px\)\s*saturate\(200%\)/)
  assert.match(wxss, /\.tabbar_pill\s*\{[\s\S]*transition:\s*transform/)
  assert.match(wxss, /\.tabbar_pill_inner\s*\{[\s\S]*background:\s*rgba\(11,\s*80,\s*59,\s*0\.12\)/)
  assert.match(wxss, /\.tabbar_box\.is-dark\s*\{[\s\S]*background:\s*rgba\(28,\s*32,\s*37,\s*0\.48\)/)
  assert.match(wxss, /@keyframes pillMagnifySettle[\s\S]*scale3d\(1\.16,\s*0\.92,\s*1\)/)
  assert.match(wxss, /@keyframes navLensMagnify/)
})

test('挑战页与我的页 onShow 均同步调用 app.editTabbar 保持底部导航状态一致', () => {
  const challengeJs = fs.readFileSync(path.join(rootDir, 'pages/challenge/challenge.js'), 'utf8')
  const mydataJs = fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.js'), 'utf8')

  assert.match(challengeJs, /onShow:\s*function\s*\(\)\s*\{[\s\S]*app\.editTabbar\(\)/)
  assert.match(mydataJs, /onShow:\s*function\s*\(\)\s*\{[\s\S]*app\.editTabbar\(\)/)
})

test('tabbar 气泡从标签 A 平滑划到标签 B，到达后放大再回弹恢复原大小', () => {
  const timers = []
  let currentRoute = 'pages/index/index'
  const app = loadDefinition('app.js', 'App')
  const compDef = loadDefinition('components/tabbarComponent/tabbar.js', 'Component', {
    getApp: () => app,
    getCurrentPages: () => [{ route: currentRoute }],
    setTimeout: (fn, ms) => {
      const entry = { fn, ms, cleared: false }
      timers.push(entry)
      return entry
    },
    clearTimeout: (entry) => {
      if (entry) entry.cleared = true
    }
  })

  function mountInstance(route) {
    currentRoute = route
    const data = JSON.parse(JSON.stringify(compDef.data))
    data.tabbar = JSON.parse(JSON.stringify(compDef.properties.tabbar.value))
    const inst = {
      ...compDef.methods,
      properties: { tabbar: compDef.properties.tabbar.value },
      data,
      setData(patch) { Object.assign(this.data, patch) }
    }
    compDef.lifetimes.attached.call(inst)
    return inst
  }

  // 初次进入首页（标签 0）：直接定位在 0，不触发滑入放大
  const tabA = mountInstance('pages/index/index')
  assert.equal(tabA.data.pillIndex, 0)
  assert.equal(tabA.data.pillInstant, true)
  assert.equal(tabA.data.pillAnimating, false)
  assert.equal(timers.length, 0)

  // 从首页（0）切换到榜单（3）：先无动画停在 0，下一帧划向 3 并触发放大回弹，期间重复回调不打断
  const tabB = mountInstance('pages/memberdata/memberdata')
  assert.equal(tabB.data.pillIndex, 0)
  assert.equal(tabB.data.pillInstant, true)
  assert.equal(tabB.data.pillAnimating, false)
  assert.equal(timers.length, 1)

  // 模拟 pageLifetimes.show / observer 紧接着再次同步同一目标：不应中断滑动
  compDef.pageLifetimes.show.call(tabB)
  compDef.observers.tabbar.call(tabB, app.globalData.tabBar)
  assert.equal(tabB.data.pillIndex, 0)
  assert.equal(timers[0].cleared, false)

  // 触发第一帧定时器 -> 滑向目标标签 3 并开始到达放大动画
  timers[0].fn()
  assert.equal(tabB.data.pillIndex, 3)
  assert.equal(tabB.data.pillInstant, false)
  assert.equal(tabB.data.pillAnimating, true)
  assert.equal(timers.length, 2)

  // 动画结束后收尾，恢复正常静止大小
  timers[1].fn()
  assert.equal(tabB.data.pillAnimating, false)
  assert.equal(app.globalData._lastTabbarIndex, 3)
})
