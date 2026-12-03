const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const rootDir = path.resolve(__dirname, '..')
const archivePath = path.join(rootDir, 'utils/marathon-records.js')
const pageJsPath = path.join(rootDir, 'pages/results/results.js')
const pageWxmlPath = path.join(rootDir, 'pages/results/results.wxml')
const pageWxssPath = path.join(rootDir, 'pages/results/results.wxss')

const archive = require(archivePath)
const pageSource = fs.readFileSync(pageJsPath, 'utf8')
const wxmlSource = fs.readFileSync(pageWxmlPath, 'utf8')
const wxssSource = fs.readFileSync(pageWxssPath, 'utf8')

function createResultsHarness(userId = 7, proofImages = {}, withViewer = true) {
  const requests = []
  const scrolls = []
  const viewerCalls = []
  const fallbackPreviews = []
  const navigations = []
  let config
  const app = { globalData: { userId } }

  const sandbox = {
    Page: cfg => {
      config = cfg
    },
    getApp: () => app,
    require: name => {
      if (name === '../../utils/util.js') {
        return {
          request: (url, method, data, message, success, fail) => {
            requests.push({ url, method, data, message, success, fail })
          }
        }
      }
      if (name === '../../utils/marathon-records.js') {
        return archive
      }
      if (name === '../../utils/marathon-proof.js') {
        return {
          isOwner: (_app, uid) => Number(uid) > 0 && Number(uid) === Number(app.globalData.userId),
          getImages: () => proofImages,
          pendingImage: () => '',
          previewImage: path => fallbackPreviews.push(path),
          reportImageError: () => {}
        }
      }
      return require(path.resolve(path.dirname(pageJsPath), name))
    },
    wx: {
      getStorageSync: () => userId,
      getMenuButtonBoundingClientRect: () => ({ bottom: 88 }),
      pageScrollTo: opts => scrolls.push(opts),
      navigateTo: opts => navigations.push(opts),
      stopPullDownRefresh: () => {},
      showToast: () => {},
      showActionSheet: () => {},
      showModal: () => {}
    },
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Boolean,
    Promise
  }

  vm.runInNewContext(pageSource, sandbox, { filename: pageJsPath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    selectComponent: selector => {
      if (withViewer && selector === '#imageViewer') {
        return { open: (urls, current, options) => viewerCalls.push({ urls, current, options }) }
      }
      return null
    },
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  return { page, requests, scrolls, viewerCalls, fallbackPreviews, navigations }
}

test('marathon-records: 赛事分类、日期格式、平均配速与卡片视图组装准确', () => {
  assert.equal(archive.classifyRaceType('全程马拉松'), 'full')
  assert.equal(archive.classifyRaceType('全马'), 'full')
  assert.equal(archive.classifyRaceType('42.195km'), 'full')
  assert.equal(archive.classifyRaceType('半程马拉松'), 'half')
  assert.equal(archive.classifyRaceType('21.0975公里'), 'half')
  assert.equal(archive.classifyRaceType('10公里健康跑'), 'other')
  assert.equal(archive.classifyRaceType(''), 'other')

  assert.equal(archive.formatRaceDate('2025-11-02 07:30:00'), '2025.11.02')
  assert.equal(archive.formatRaceDate('2025年4月13日'), '2025.04.13')
  assert.equal(archive.formatRaceDate('2025/03/09'), '2025.03.09')
  assert.equal(archive.formatRaceDate('待公布'), '待公布')

  assert.equal(archive.formatAveragePace('03:12:45', 'full'), '4\'34"/km')
  assert.equal(archive.formatAveragePace('01:35:20', 'half'), '4\'31"/km')
  assert.equal(archive.formatAveragePace('00:45:00', 'other'), '')
  assert.equal(archive.formatAveragePace('00:05:00', 'full'), '')
  assert.equal(archive.formatAveragePace('—', 'full'), '')

  const fullPb = archive.decorateArchiveRecord({
    id: 101,
    marathon_name: '2025 杭州马拉松',
    project_type: '全程马拉松',
    events_type: 'A1类',
    playing_time: '2025-11-02',
    accurate_score: '03:12:45',
    gunshot_score: '03:13:10',
    is_pb: 1,
    detail_km: [{ name: ['5K', '10K', '半程', '终点'], dis: ['00:22:30', '00:45:10', '01:35:40', '03:12:45'] }]
  }, 'wxfile://store/hz.jpg')

  assert.equal(fullPb.proofKey, 'id:101')
  assert.equal(fullPb.proofImage, 'wxfile://store/hz.jpg')
  assert.equal(fullPb.raceCategory, 'full')
  assert.equal(fullPb.isPb, true)
  assert.equal(fullPb.raceDateDisplay, '2025.11.02')
  assert.equal(fullPb.primaryScore, '03:12:45')
  assert.equal(fullPb.primaryScoreLabel, '净计时')
  assert.equal(fullPb.secondaryScore, '03:13:10')
  assert.equal(fullPb.avgPace, '4\'34"/km')
  assert.equal(fullPb.splitCount, 4)
  assert.equal(fullPb.hasScore, true)

  // 仅枪声成绩时自动升级为主显示，不出现占位破折号
  const gunOnly = archive.decorateArchiveRecord({
    id: 102,
    marathon_name: '2025 苏州半程马拉松',
    project_type: '半程马拉松',
    playing_time: '2025-03-16',
    accurate_score: '',
    gunshot_score: '01:35:20',
    is_pb: 0
  })
  assert.equal(gunOnly.raceCategory, 'half')
  assert.equal(gunOnly.primaryScore, '01:35:20')
  assert.equal(gunOnly.primaryScoreLabel, '枪声计时')
  assert.equal(gunOnly.secondaryScore, '')
  assert.equal(gunOnly.avgPace, '4\'31"/km')
  assert.equal(gunOnly.splitCount, 0)
  assert.equal(gunOnly.hasScore, true)

  // 无成绩记录
  const noScore = archive.decorateArchiveRecord({
    id: 103,
    marathon_name: '2024 城市欢乐跑',
    project_type: '健康跑',
    playing_time: '2024-05-01'
  })
  assert.equal(noScore.primaryScore, '—')
  assert.equal(noScore.primaryScoreLabel, '完赛成绩')
  assert.equal(noScore.hasScore, false)
  assert.equal(noScore.avgPace, '')
})

test('results WXML/WXSS: 对齐一级菜单头部版式、深松绿汇总卡、赛事卡片结构及徽标居中', () => {
  // 一级菜单同款头部 Hero 与入场动效（扣除 site-header 返回态自带 20px 占位，与一级页面 60rpx 顶部位置对齐）
  assert.match(wxmlSource, /<view class="results-page page-enter-motion">/)
  assert.match(wxmlSource, /class="results-hero"/)
  assert.match(wxmlSource, /class="results-title"[\s\S]*class="results-title-break"/)
  assert.match(wxmlSource, /class="results-title-line"/)
  assert.match(wxssSource, /\.results-page\s*\{[^}]*padding:\s*0 40rpx/)
  assert.match(wxssSource, /\.results-hero\s*\{[^}]*padding:\s*calc\(60rpx - 20px\) 4rpx 42rpx/)
  assert.match(wxssSource, /\.results-title\s*\{[^}]*font-size:\s*79rpx/)
  assert.match(wxssSource, /\.results-title-line\s*\{[^}]*background:\s*#d9ff3f[^}]*rotate\(-2deg\)/)

  // 深松绿汇总仪表卡（分栏计数 + 比例条 + 证书识别引导）与分区标题
  assert.match(wxmlSource, /class="archive-summary"/)
  assert.match(wxmlSource, /class="archive-summary-body"/)
  assert.match(wxmlSource, /class="archive-summary-ratio"/)
  assert.match(wxmlSource, /class="archive-cert-banner is-interactive"[^>]*bindtap="openAddCertificate"/)
  assert.match(wxmlSource, /class="archive-cert-tag"/)
  assert.match(wxmlSource, /\/images\/redesign\/cert-scan\.svg/)
  assert.equal(fs.existsSync(path.join(rootDir, 'images/redesign/cert-scan.svg')), true)
  assert.match(wxmlSource, /上传首张成绩证书/)
  assert.equal(wxmlSource.includes('成绩同步截止至'), false)
  assert.equal(wxmlSource.includes('跑友群反馈'), false)
  assert.equal(wxmlSource.includes('archive-sync-row'), false)
  assert.equal(wxssSource.includes('.archive-sync-row'), false)
  assert.match(wxmlSource, /class="archive-section-head"/)
  assert.match(wxssSource, /\.archive-summary\s*\{[^}]*background:\s*#072f27/)
  assert.match(wxssSource, /\.archive-summary-number\s*\{[^}]*font-size:\s*82rpx/)
  assert.match(wxssSource, /\.archive-summary-accent\s*\{[^}]*background:\s*#d9ff3f/)

  // 升级后的赛事卡片：顶部分类色带、标题行右侧详情指示、成绩主面板、均配芯片、微叠相册堆，无底部操作行
  assert.match(wxmlSource, /class="race-card-accent"/)
  assert.match(wxmlSource, /class="race-title-row"[\s\S]*class="race-detail-trigger/)
  assert.match(wxmlSource, /class="score-board/)
  assert.match(wxmlSource, /class="score-pace-chip"/)
  assert.match(wxmlSource, /class="race-proof-deck count-\{\{item\.mediaCount\}\} \{\{item\.hasPortrait \? 'has-portrait' : ''\}\} \{\{ownArchive && item\.mediaCount === 1 \? 'has-add-ghost' : ''\}\}"/)
  assert.match(wxmlSource, /is-portrait-breakout/)
  assert.match(wxmlSource, /class="race-proof-portrait-badge">美照</)
  assert.match(wxmlSource, /is-add-ghost"[\s\S]*catchtap="addMissingPhoto"/)
  assert.match(wxmlSource, /class="race-proof-count-badge"/)
  assert.match(wxmlSource, /<view wx:if="\{\{media\.slot === 'front'\}\}" class="race-proof-caption">\{\{media\.label\}\}<\/view>/)
  assert.match(wxmlSource, /class="race-proof-slot race-proof-add/)
  assert.equal(wxmlSource.includes('>原图<'), false)
  assert.equal(wxmlSource.includes('race-card-foot'), false)
  assert.equal(wxmlSource.includes('管理截图'), false)
  assert.equal(wxmlSource.includes('📅'), false)
  assert.equal(wxmlSource.includes('🏅'), false)

  // 徽标文字严格居中且上下左右内边距一致
  assert.match(wxssSource, /\.race-tag-project\s*\{[^}]*padding:\s*8rpx;[^}]*line-height:\s*1;/)
  assert.match(wxssSource, /\.race-tag\s*\{[^}]*padding:\s*8rpx;[^}]*line-height:\s*1;/)
  assert.match(wxssSource, /\.pb-badge\s*\{[^}]*padding:\s*8rpx;[^}]*line-height:\s*1;/)
  assert.match(wxssSource, /\.score-pace-chip\s*\{[^}]*padding:\s*8rpx;[^}]*line-height:\s*1;/)
  assert.match(wxssSource, /\.archive-cert-tag\s*\{[^}]*padding:\s*8rpx;[^}]*line-height:\s*1;/)
})

test('results page: 加载完赛统计与赛事卡片视图数据、分段展开及定位滚动正常', async () => {
  const { page, requests, scrolls } = createResultsHarness(7, { 'id:201': 'wxfile://store/sh.jpg' })
  page.onLoad({ id: '7', record: 'id:201' })

  const totalReq = requests.find(r => r.url === 'user/marathonsnum')
  const listReq = requests.find(r => r.url === 'user/marathons')
  assert.ok(totalReq)
  assert.ok(listReq)

  totalReq.success({
    data: {
      success: true,
      data: { total: 6, wholeTotal: 3, halfTotal: 2, syncDate: '2026-11-20 12:00:00' }
    }
  })

  assert.equal(page.data.dataTotal, 6)
  assert.equal(page.data.wholeTotal, 3)
  assert.equal(page.data.halfTotal, 2)
  assert.equal(page.data.otherTotal, 1)
  assert.equal(page.data.syncDate, '2026-11-20')

  listReq.success({
    data: {
      success: true,
      data: [
        {
          id: 201,
          marathon_name: '2026 上海马拉松',
          project_type: '全程马拉松',
          events_type: '白金标',
          playing_time: '2026-11-15',
          accurate_score: '03:05:10',
          gunshot_score: '03:05:42',
          is_pb: 1,
          detail_km: [{ name: ['5K', '10K'], dis: ['00:21:50', '00:43:40'] }]
        },
        {
          id: 202,
          marathon_name: '2026 扬州鉴真半程马拉松',
          project_type: '半程马拉松',
          playing_time: '2026-03-29',
          accurate_score: '01:29:45',
          gunshot_score: '',
          is_pb: 0
        }
      ]
    }
  })

  // 等待 loadMore 内部 async Promise 结算
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(page.data.loaded, true)
  assert.equal(page.data.marathons.length, 2)
  assert.equal(page.data.marathons[0].raceCategory, 'full')
  assert.equal(page.data.marathons[0].proofImage, 'wxfile://store/sh.jpg')
  assert.equal(page.data.marathons[0].avgPace, '4\'23"/km')
  assert.equal(page.data.marathons[0].splitCount, 2)
  assert.equal(page.data.marathons[1].raceCategory, 'half')
  assert.equal(page.data.marathons[1].secondaryScore, '')
  assert.equal(page.data.focusedRecord, 'id:201')
  assert.equal(scrolls.length, 1)
  assert.equal(scrolls[0].selector, '#race-result-0')

  // 展开/收起分段计时
  page.toggleSplits({ currentTarget: { dataset: { recordKey: 'id:201' } } })
  assert.equal(page.data.expandedSplits['id:201'], true)
  page.toggleSplits({ currentTarget: { dataset: { recordKey: 'id:201' } } })
  assert.equal(page.data.expandedSplits['id:201'], false)
})

test('mydata WXML/WXSS: 常用服务保留「我的证书」磁贴，移除下方的马拉松成绩卡', () => {
  const mydataWxml = fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.wxml'), 'utf8')
  const mydataWxss = fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.wxss'), 'utf8')

  // 常用服务采用四列统一色块入口，放大图标并与文字一体化包裹。
  assert.equal(mydataWxml.includes('profile-service-desc'), false)
  assert.equal(mydataWxml.includes('记录 · 兑换 · 管理'), false)
  assert.equal(mydataWxml.includes('profile-section-link'), false)
  assert.equal(mydataWxml.includes('我的马历'), false)
  assert.match(mydataWxml, /class="profile-services-grid"[\s\S]*bindtap="navigateWithParams"[\s\S]*>我的证书</)
  assert.match(mydataWxml, /class="profile-service-tile is-admin"[\s\S]*>跑团管理</)
  assert.doesNotMatch(mydataWxml, /profile-service-chevron/)
  assert.match(mydataWxss, /\.profile-services-grid\s*\{[^}]*grid-template-columns:\s*repeat\(4/)
  assert.match(mydataWxss, /\.profile-service-tile\s*\{[^}]*border-radius:[^}]*background:/)
  assert.match(mydataWxss, /\.profile-service-tile\.is-admin\s*\{[^}]*background:\s*#072f27/)
  assert.match(mydataWxss, /\.profile-service-tile\.is-admin\s+\.profile-service-name\s*\{[^}]*color:\s*#ffffff/)
  assert.match(mydataWxss, /\.profile-service-icon\s*\{[^}]*width:\s*64rpx;[^}]*height:\s*64rpx/)

  for (const icon of [
    'images/redesign/service-record.svg',
    'images/redesign/service-poster.svg',
    'images/redesign/service-marathon.svg',
    'images/redesign/service-certificate.svg',
    'images/redesign/service-history.svg',
    'images/redesign/service-prize.svg',
    'images/redesign/service-manage.svg'
  ]) {
    assert.equal(fs.existsSync(path.join(rootDir, icon)), true, icon + ' 存在')
    assert.ok(mydataWxml.includes('/' + icon), 'mydata.wxml 引用 ' + icon)
  }

  assert.doesNotMatch(mydataWxml, /参与记录|participation-result/)
  assert.doesNotMatch(mydataWxss, /\.participation-result/)
  assert.match(mydataWxml, /<all-activity\b/)
})

test('results & mydata 成绩证书预览窗口与首页轨迹凭证卡片视图保持一致', () => {
  const resultsJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'pages/results/results.json'), 'utf8'))
  const mydataWxml = fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.wxml'), 'utf8')
  const mydataJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.json'), 'utf8'))
  const viewerJs = fs.readFileSync(path.join(rootDir, 'components/image-viewer/image-viewer.js'), 'utf8')
  const viewerWxml = fs.readFileSync(path.join(rootDir, 'components/image-viewer/image-viewer.wxml'), 'utf8')

  // 组件注册与挂载一致
  assert.equal(resultsJson.usingComponents['image-viewer'], '/components/image-viewer/image-viewer')
  assert.equal(mydataJson.usingComponents['image-viewer'], '/components/image-viewer/image-viewer')
  assert.match(wxmlSource, /<image-viewer id="imageViewer" bindaction="onViewerAction" \/>/)
  assert.match(mydataWxml, /<image-viewer id="imageViewer" bindaction="onViewerAction" \/>/)

  // image-viewer 支持自定义英文副标题、底部操作按钮及自定义提示文案，且默认保持 TRACK PROOF
  assert.match(viewerWxml, /\{\{subtitle \|\| 'TRACK PROOF'\}\}/)
  assert.match(viewerWxml, /class="viewer-card-actions"/)
  assert.match(viewerWxml, /\{\{tipText \|\|/)
  assert.match(viewerJs, /subtitle:\s*'TRACK PROOF'/)

  // 成绩接口已有证书时，列表、大图与原生预览都使用服务端地址。
  const serverRecord = { id: 201, marathon_name: '2026 上海马拉松', proof_url: '/uploads/sh.jpg' }
  const serverImage = 'https://applet.51welink.com/uploads/sh.jpg'
  const withViewer = createResultsHarness(7, { 'id:201': 'wxfile://store/sh.jpg' }, true)
  withViewer.page.setData({ targetUserId: 7, ownArchive: true })
  withViewer.page._records = [serverRecord]
  withViewer.page.refreshProofs()
  withViewer.page.openProof({ currentTarget: { dataset: { proofKey: 'id:201' } } })
  assert.deepEqual(JSON.parse(JSON.stringify(withViewer.viewerCalls)), [{
    urls: [serverImage],
    current: serverImage,
    options: {
      mode: 'card',
      title: '成绩证书',
      subtitle: 'RACE CERTIFICATE',
      heightScale: 0.8,
      tip: '长按保存成绩证书到相册',
      slides: [{
        type: 'certificate',
        label: '成绩证书',
        title: '成绩证书',
        subtitle: 'RACE CERTIFICATE',
        tip: '长按保存成绩证书到相册',
        actions: [
          { key: 'remove', label: '移除证书', variant: 'danger' },
          { key: 'update', label: '更新证书', variant: 'primary' },
          { key: 'addExtra', label: '＋ 打卡/美照' }
        ]
      }],
      actions: [
        { key: 'remove', label: '移除证书', variant: 'danger' },
        { key: 'update', label: '更新证书', variant: 'primary' },
        { key: 'addExtra', label: '＋ 打卡/美照' }
      ],
      context: { proofKey: 'id:201', mediaTypes: ['certificate'], fromRecordDeck: true }
    }
  }])
  assert.deepEqual(withViewer.fallbackPreviews, [])

  const withoutViewer = createResultsHarness(7, {}, false)
  withoutViewer.page.setData({ targetUserId: 7 })
  withoutViewer.page._records = [serverRecord]
  withoutViewer.page.refreshProofs()
  withoutViewer.page.openProof({ currentTarget: { dataset: { proofKey: 'id:201' } } })
  assert.deepEqual(withoutViewer.fallbackPreviews, [serverImage])
})

test('image-viewer: 图片高度小于最大高度限制时 100% 完整展示，超出时按最大高度截断并支持滚动', () => {
  const viewerPath = path.join(rootDir, 'components/image-viewer/image-viewer.js')
  const viewerSource = fs.readFileSync(viewerPath, 'utf8')
  let compDef
  const sandbox = {
    Component: cfg => { compDef = cfg },
    wx: {
      getSystemInfoSync: () => ({ statusBarHeight: 20, windowHeight: 800, windowWidth: 375 })
    },
    Math,
    Number,
    String,
    Array,
    Object
  }
  vm.runInNewContext(viewerSource, sandbox, { filename: viewerPath })

  const comp = Object.assign({}, compDef.methods, {
    data: JSON.parse(JSON.stringify(compDef.data)),
    setData(patch) { Object.assign(this.data, patch) }
  })
  compDef.lifetimes.attached.call(comp)

  // maxBodyHeightPx = min(800*0.72=576, 1040*375/750=520) = 520; heightScale=0.8 => bodyMaxPx = 416
  comp.open(['https://img/square.jpg', 'https://img/tall.jpg'], 'https://img/square.jpg', {
    mode: 'card',
    title: '成绩证书',
    subtitle: 'RACE CERTIFICATE',
    heightScale: 0.8
  })
  assert.equal(comp.data.bodyMaxPx, 416)

  // 第 0 张正方形图：containerWidthPx = 572*375/750 = 286 => scaledH = 286 <= 416，应按 286px 100% 显示
  comp.onImageLoad({ currentTarget: { dataset: { index: 0 } }, detail: { width: 1000, height: 1000 } })
  assert.equal(comp.data.bodyHeightPx, 286)
  assert.equal(comp.data.bodyHeightStyle, 'height: 286px;')

  // 第 1 张长图：scaledH = 572 > 416，切换过去后高度应限制在最大高度 416px
  comp.onImageLoad({ currentTarget: { dataset: { index: 1 } }, detail: { width: 1000, height: 2000 } })
  comp.onSwiperChange({ detail: { current: 1 } })
  assert.equal(comp.data.bodyHeightPx, 416)
  assert.equal(comp.data.bodyHeightStyle, 'height: 416px;')
})

test('marathon-records buildHeroAlbum: 筛选最多 3 张证书（2 个 PB + 1 个最近其他）并生成扇形槽位', () => {
  const mk = (id, name, projectType, playingTime, isPb, proofImage) =>
    archive.decorateArchiveRecord({
      id,
      marathon_name: name,
      project_type: projectType,
      playing_time: playingTime,
      accurate_score: '03:10:00',
      is_pb: isPb ? 1 : 0
    }, proofImage)

  // 无证书时返回空数组
  assert.deepEqual(archive.buildHeroAlbum([mk(1, '无图全马', '全程马拉松', '2026-01-01', true, '')]), [])

  // 仅 1 张 PB 时为 solo
  const solo = archive.buildHeroAlbum([mk(2, '独苗全马', '全程马拉松', '2026-02-01', true, 'img://2')])
  assert.equal(solo.length, 1)
  assert.equal(solo[0].slot, 'solo')
  assert.equal(solo[0].marathonName, '独苗全马')

  // 2 张（1 PB + 1 其他）为 back + front
  const pair = archive.buildHeroAlbum([
    mk(3, '日照马拉松', '全程马拉松', '2026-10-01', false, 'img://other'),
    mk(4, '海淀马拉松', '半程马拉松', '2025-05-01', true, 'img://halfpb')
  ])
  assert.deepEqual(pair.map(item => ({ key: item.proofKey, slot: item.slot, name: item.marathonName })), [
    { key: 'id:3', slot: 'back', name: '日照马拉松' },
    { key: 'id:4', slot: 'front', name: '海淀马拉松' }
  ])

  // 多条记录（2 PB + 2 其他 + 无图赛事）：主推全马 PB 居 C 位，半马 PB 在左，最新其他成绩在右
  const trio = archive.buildHeroAlbum([
    mk(5, '无图PB', '全程马拉松', '2026-11-01', true, ''),
    mk(6, '较旧其他', '全程马拉松', '2025-03-01', false, 'img://old-other'),
    mk(7, '最新其他', '全程马拉松', '2026-11-15', false, 'img://recent-other'),
    mk(8, '半马PB', '半程马拉松', '2026-04-01', true, 'img://half-pb'),
    mk(9, '全马PB', '全程马拉松', '2025-11-02', true, 'img://full-pb')
  ])
  assert.deepEqual(trio.map(item => ({ key: item.proofKey, slot: item.slot, name: item.marathonName })), [
    { key: 'id:8', slot: 'left', name: '半马PB' },
    { key: 'id:9', slot: 'center', name: '全马PB' },
    { key: 'id:7', slot: 'right', name: '最新其他' }
  ])
})

test('results 顶部扇形相册：渲染结构完整、自动生成相册并支持点击切换查看多张证书', async () => {
  // WXML & WXSS 结构断言
  assert.match(wxmlSource, /class="results-hero-main"/)
  assert.match(wxmlSource, /class="hero-fan-album/)
  assert.match(wxmlSource, /class="hero-fan-label">\{\{item\.marathonName\}\}/)
  assert.match(wxmlSource, /bindtap="openHeroAlbum"/)
  assert.match(wxssSource, /\.results-hero-main\s*\{/)
  assert.match(wxssSource, /\.hero-fan-album\s*\{/)
  assert.match(wxssSource, /\.hero-fan-card\.is-left\s*\{[^}]*rotate\(-16deg\)/)
  assert.match(wxssSource, /\.hero-fan-card\.is-center\s*\{[^}]*rotate\(0deg\)/)
  assert.match(wxssSource, /\.hero-fan-card\.is-right\s*\{[^}]*rotate\(16deg\)/)

  // 运行时集成：加载列表后自动计算 heroAlbum，点击任意相册卡片用全部相册大图打开 #imageViewer
  const h = createResultsHarness(7, {
    'id:301': 'wxfile://store/full-pb.jpg',
    'id:302': 'wxfile://store/half-pb.jpg',
    'id:303': 'wxfile://store/recent.jpg'
  }, true)
  h.page.onLoad({ id: '7' })
  const listReq = h.requests.find(r => r.url === 'user/marathons')
  listReq.success({
    data: {
      success: true,
      data: [
        { id: 303, marathon_name: '近期赛事', project_type: '全程马拉松', playing_time: '2026-11-10', accurate_score: '03:20:00', is_pb: 0 },
        { id: 302, marathon_name: '半马PB', project_type: '半程马拉松', playing_time: '2026-04-12', accurate_score: '01:28:10', is_pb: 1 },
        { id: 301, marathon_name: '全马PB', project_type: '全程马拉松', playing_time: '2025-11-02', accurate_score: '03:02:15', is_pb: 1 }
      ]
    }
  })
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(h.page.data.heroAlbum.length, 3)
  assert.equal(h.page.data.heroAlbum[1].proofKey, 'id:301')
  assert.equal(h.page.data.heroAlbum[1].slot, 'center')

  h.page.openHeroAlbum({ currentTarget: { dataset: { proofKey: 'id:303' } } })
  assert.deepEqual(JSON.parse(JSON.stringify(h.viewerCalls)), [{
    urls: [
      'wxfile://store/half-pb.jpg',
      'wxfile://store/full-pb.jpg',
      'wxfile://store/recent.jpg'
    ],
    current: 'wxfile://store/recent.jpg',
    options: {
      mode: 'card',
      title: '成绩证书',
      subtitle: 'RACE CERTIFICATE',
      heightScale: 0.8,
      tip: '长按保存成绩证书到相册',
      actions: [
        { key: 'remove', label: '移除证书', variant: 'danger' },
        { key: 'update', label: '更新证书', variant: 'primary' }
      ],
      context: {
        proofKeys: ['id:302', 'id:301', 'id:303'],
        fromHeroAlbum: true
      }
    }
  }])
})

test('image-viewer: 支持底部自定义操作按钮与提示文案，点击按钮触发 action 事件', () => {
  const viewerPath = path.join(rootDir, 'components/image-viewer/image-viewer.js')
  const viewerSource = fs.readFileSync(viewerPath, 'utf8')
  const triggered = []
  let compDef
  const sandbox = {
    Component: cfg => { compDef = cfg },
    wx: {
      getSystemInfoSync: () => ({ statusBarHeight: 20, windowHeight: 800, windowWidth: 375 })
    },
    Math,
    Number,
    String,
    Array,
    Object
  }
  vm.runInNewContext(viewerSource, sandbox, { filename: viewerPath })

  const comp = Object.assign({}, compDef.methods, {
    data: JSON.parse(JSON.stringify(compDef.data)),
    setData(patch) { Object.assign(this.data, patch) },
    triggerEvent(name, detail) { triggered.push({ name, detail }) }
  })
  compDef.lifetimes.attached.call(comp)

  comp.open(['wxfile://a.jpg', 'wxfile://b.jpg'], 'wxfile://b.jpg', {
    mode: 'card',
    title: '成绩证书',
    subtitle: 'RACE CERTIFICATE',
    heightScale: 0.8,
    tip: '长按保存成绩证书到相册',
    actions: [
      { key: 'remove', label: '移除证书', variant: 'danger' },
      { key: 'update', label: '更新证书', variant: 'primary' }
    ],
    context: { proofKeys: ['id:1', 'id:2'] }
  })

  assert.equal(comp.data.tipText, '长按保存成绩证书到相册')
  assert.equal(comp.data.actions.length, 2)

  comp.onActionTap({ currentTarget: { dataset: { actionKey: 'remove' } } })
  comp.onActionTap({ currentTarget: { dataset: { actionKey: 'update' } } })
  assert.deepEqual(JSON.parse(JSON.stringify(triggered)), [
    { name: 'action', detail: { key: 'remove', context: { proofKeys: ['id:1', 'id:2'] }, currentIndex: 1, currentUrl: 'wxfile://b.jpg' } },
    { name: 'action', detail: { key: 'update', context: { proofKeys: ['id:1', 'id:2'] }, currentIndex: 1, currentUrl: 'wxfile://b.jpg' } }
  ])
})

test('results onViewerAction: 支持从成绩证书弹窗移除证书与更新证书', async () => {
  const proofImages = { 'id:201': 'wxfile://store/old.jpg' }
  const newServerImage = 'https://applet.51welink.com/uploads/updated-sh.jpg'
  let uploadedImage = newServerImage
  const viewerCalls = []
  let closeCount = 0
  let modalArgs = null
  const removedKeys = []
  const addedKeys = []
  let config
  const app = { globalData: { userId: 7 } }

  const sandbox = {
    Page: cfg => { config = cfg },
    getApp: () => app,
    require: name => {
      if (name === '../../utils/util.js') {
        return { request: () => {} }
      }
      if (name === '../../utils/marathon-records.js') return archive
      if (name === '../../utils/marathon-proof.js') {
        return {
          isOwner: (_app, uid) => Number(uid) === 7,
          getImages: () => proofImages,
          pendingImage: () => '',
          addImage: async (_app, _uid, key) => {
            addedKeys.push(key)
            proofImages[key] = uploadedImage
            return true
          },
          removeImage: (_app, _uid, key) => {
            removedKeys.push(key)
            delete proofImages[key]
          },
          previewImage: () => {},
          reportImageSaved: () => {},
          reportImageError: () => {}
        }
      }
      return require(path.resolve(path.dirname(pageJsPath), name))
    },
    wx: {
      getStorageSync: () => 7,
      showToast: () => {},
      showModal: opts => { modalArgs = opts }
    },
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Boolean,
    Promise
  }

  vm.runInNewContext(pageSource, sandbox, { filename: pageJsPath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    selectComponent: selector => selector === '#imageViewer'
      ? {
          open: (urls, current, options) => viewerCalls.push({ urls, current, options }),
          close: () => { closeCount += 1 }
        }
      : null,
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  page._records = [{ id: 201, marathon_name: '2026 上海马拉松', project_type: '全程马拉松', accurate_score: '03:05:10', proof_url: '/uploads/old-sh.jpg' }]
  page.setData({ targetUserId: 7, ownArchive: true })
  page.refreshProofs()

  // 更新证书：上传新图后重新打开弹窗展示新图
  await page.onViewerAction({ detail: { key: 'update', context: { proofKey: 'id:201' }, currentIndex: 0 } })
  assert.deepEqual(addedKeys, ['id:201'])
  assert.equal(viewerCalls.length, 1)
  assert.equal(viewerCalls[0].current, newServerImage)
  assert.equal(page.data.heroAlbum[0].proofImage, newServerImage)

  // 移除证书：确认后移除图片并关闭弹窗
  await page.onViewerAction({ detail: { key: 'remove', context: { proofKey: 'id:201' }, currentIndex: 0 } })
  assert.ok(modalArgs)
  modalArgs.success({ confirm: true })
  assert.deepEqual(removedKeys, ['id:201'])
  assert.equal(closeCount, 1)
  assert.equal(page.data.marathons[0].proofImage, newServerImage)

  // 上传成功但回包和成绩列表都缺少地址时，旧的服务端图片不能遮住本机新图。
  uploadedImage = 'wxfile://store/latest.jpg'
  await page.onViewerAction({ detail: { key: 'update', context: { proofKey: 'id:201' }, currentIndex: 0 } })
  assert.equal(page.data.marathons[0].proofImage, uploadedImage)
  assert.equal(page.data.heroAlbum[0].proofImage, uploadedImage)
  assert.equal(viewerCalls[1].current, uploadedImage)
})

test('mydata 顶部 PB 证书支持长按保存提示、更新和移除', async () => {
  const mydataJsPath = path.join(rootDir, 'pages/mydata/mydata.js')
  const mydataSource = fs.readFileSync(mydataJsPath, 'utf8')
  const proofImages = { 'id:301': 'wxfile://store/medal-old.jpg' }
  const viewerCalls = []
  let closeCount = 0
  let modalArgs = null
  const removedKeys = []
  const addedKeys = []
  let config
  const app = { globalData: { userId: 7 }, editTabbar: () => {} }

  const sandbox = {
    Page: cfg => { config = cfg },
    getApp: () => app,
    require: name => {
      if (name === '../../utils/util.js') return { request: () => {} }
      if (name === '../../utils/marathon-proof.js') {
        return {
          isOwner: (_app, uid) => Number(uid) === 7,
          getImages: () => proofImages,
          addImage: async (_app, _uid, key) => {
            addedKeys.push(key)
            proofImages[key] = 'wxfile://store/medal-new.jpg'
            return true
          },
          removeImage: (_app, _uid, key) => {
            removedKeys.push(key)
            delete proofImages[key]
          },
          previewImage: () => {},
          reportImageSaved: () => {},
          reportImageError: () => {}
        }
      }
      return require(path.resolve(path.dirname(mydataJsPath), name))
    },
    wx: {
      getStorageSync: () => 7,
      showToast: () => {},
      showModal: opts => { modalArgs = opts }
    },
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Promise
  }

  vm.runInNewContext(mydataSource, sandbox, { filename: mydataJsPath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    selectComponent: selector => selector === '#imageViewer'
      ? {
          open: (urls, current, options) => viewerCalls.push({ urls, current, options }),
          close: () => { closeCount += 1 }
        }
      : null,
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  page.setData({
    userId: 7,
    heroShowcase: {
      mode: 'pb',
      items: [{ proofKey: 'id:301', proofImage: 'wxfile://store/medal-old.jpg', hasProof: true }]
    }
  })

  page.openHeroShowcaseItem({ currentTarget: { dataset: { proofKey: 'id:301' } } })
  assert.equal(viewerCalls.length, 1)
  assert.equal(viewerCalls[0].options.tip, '长按保存成绩证书到相册')
  assert.deepEqual(JSON.parse(JSON.stringify(viewerCalls[0].options.actions)), [
    { key: 'remove', label: '移除证书', variant: 'danger' },
    { key: 'update', label: '更新证书', variant: 'primary' }
  ])

  await page.onViewerAction({ detail: { key: 'update', context: { proofKey: 'id:301' } } })
  assert.deepEqual(addedKeys, ['id:301'])
  assert.equal(viewerCalls.length, 2)
  assert.equal(viewerCalls[1].current, 'wxfile://store/medal-new.jpg')
  assert.equal(page.data.heroShowcase.items[0].proofImage, 'wxfile://store/medal-new.jpg')

  await page.onViewerAction({ detail: { key: 'remove', context: { proofKey: 'id:301' } } })
  assert.ok(modalArgs)
  modalArgs.success({ confirm: true })
  assert.deepEqual(removedKeys, ['id:301'])
  assert.equal(closeCount, 1)
  assert.equal(page.data.heroShowcase.items[0].proofImage, '')
  assert.equal(page.data.heroShowcase.items[0].hasProof, false)
})

test('marathon-records OCR解析、完赛时间校验与本机证书合并汇总', t => {
  const storage = {}
  const prevWx = global.wx
  global.wx = {
    getStorageSync: key => storage[key],
    setStorageSync: (key, val) => { storage[key] = val }
  }
  t.after(() => { global.wx = prevWx })

  assert.equal(archive.normalizeFinishTime('3:45:12'), '03:45:12')
  assert.equal(archive.normalizeFinishTime('03：45：12'), '03:45:12')
  assert.equal(archive.normalizeFinishTime('00:00:00'), '')
  assert.equal(archive.normalizeFinishTime('invalid'), '')

  // 解析 OCR 返回：自动归一化字段并明确忽略分段成绩 detail_km
  const ocr = archive.parseCertificateOcr(JSON.stringify({
    success: true,
    data: {
      img: '/uploads/cert-rz.jpg',
      marathonName: '2025日照马拉松',
      projectType: '全马',
      eventsType: '中国田协B类赛事',
      playingTime: '2025-10-26 07:30:00',
      accurateScore: '4:06:13',
      gunshotScore: '04:09:07',
      isPb: 1,
      detail_km: [{ name: ['5K', '10K'], dis: ['00:25:00', '00:50:00'] }]
    }
  }))
  assert.equal(ocr.img, 'https://applet.51welink.com/uploads/cert-rz.jpg')
  assert.equal(ocr.marathon_name, '2025日照马拉松')
  assert.equal(ocr.project_type, '全程马拉松')
  assert.equal(ocr.events_type, '中国田协B类赛事')
  assert.equal(ocr.playing_time, '2025-10-26')
  assert.equal(ocr.accurate_score, '04:06:13')
  assert.equal(ocr.gunshot_score, '04:09:07')
  assert.equal(ocr.is_pb, 1)
  assert.equal(ocr.detail_km, undefined)

  const imageOnly = archive.parseCertificateOcr({ data: '/uploads/image-only.png', success: true })
  assert.equal(imageOnly.img, 'https://applet.51welink.com/uploads/image-only.png')
  assert.equal(imageOnly.marathon_name, '')
  assert.equal(imageOnly.accurate_score, '')
  assert.equal(imageOnly.is_pb, undefined)
  assert.equal(archive.parseCertificateOcr({ data: { is_pb: 0 }, success: true }).is_pb, 0)

  // 保存本地证书：不含分段成绩，并与服务端数据合并计数
  const saved = archive.saveLocalRecord(7, {
    marathon_name: '2026无锡马拉松',
    project_type: '全程马拉松',
    events_type: 'A1类赛事',
    playing_time: '2026-03-22',
    accurate_score: '03:08:11',
    gunshot_score: '03:09:02',
    is_pb: 1,
    proof_url: 'https://applet.51welink.com/uploads/wx.jpg',
    local_proof_path: 'wxfile://store/wx.jpg'
  })
  assert.deepEqual(saved.detail_km, [])
  assert.equal(archive.getLocalRecords(7).length, 1)

  const serverRecords = [
    { id: 10, marathon_name: '2025北京马拉松', project_type: '全程马拉松', playing_time: '2025-11-02', accurate_score: '03:18:00' }
  ]
  const merged = archive.mergeArchiveWithLocal(serverRecords, archive.getLocalRecords(7))
  assert.equal(merged.length, 2)
  assert.equal(merged[0].marathon_name, '2026无锡马拉松')

  const decorated = archive.decorateArchiveRecord(merged[0], '')
  assert.equal(decorated.splitCount, 0)
  assert.equal(decorated.proofImage, 'https://applet.51welink.com/uploads/wx.jpg')

  const summary = archive.summarizeWithLocal({ total: 14, wholeTotal: 10, halfTotal: 4 }, archive.getLocalRecords(7), serverRecords)
  assert.deepEqual(summary, { dataTotal: 15, wholeTotal: 11, halfTotal: 4, otherTotal: 0 })
})

test('addcertificate 页面：复刻打卡表单样式、OCR 识别回填（忽略分段）、保存证书并返回马历列表', async t => {
  const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8'))
  assert.equal(appJson.pages.includes('pages/addcertificate/addcertificate'), true)

  const addWxml = fs.readFileSync(path.join(rootDir, 'pages/addcertificate/addcertificate.wxml'), 'utf8')
  const addWxss = fs.readFileSync(path.join(rootDir, 'pages/addcertificate/addcertificate.wxss'), 'utf8')
  const addJsPath = path.join(rootDir, 'pages/addcertificate/addcertificate.js')
  const addJs = fs.readFileSync(addJsPath, 'utf8')

  assert.match(addWxml, /class="record-hero"/)
  assert.match(addWxml, /class="record-upload"/)
  assert.match(addWxml, /class="record-fields"/)
  assert.match(addWxml, /class="record-picker-chip"/)
  assert.match(addWxml, /class="record-cal-icon"/)
  assert.match(addWxml, /class="record-clock-icon"/)
  assert.match(addWxml, /class="record-chip-clear"/)
  assert.match(addWxml, /mode="multiSelector"\s+range="\{\{scorePickerRange\}\}"[^>]*bindchange="onAccurateScoreChange"/)
  assert.match(addWxml, /mode="multiSelector"\s+range="\{\{scorePickerRange\}\}"[^>]*bindchange="onGunshotScoreChange"/)
  assert.doesNotMatch(addWxml, /<input[^>]*(?:accurate|gunshot)/)
  assert.equal(addWxml.includes('name="accurate_score"'), false)
  assert.equal(addWxml.includes('name="gunshot_score"'), false)
  assert.match(addWxml, /class="record-submit"/)
  assert.match(addWxml, /保存成绩证书/)
  assert.equal(addWxml.includes('detail_km'), false)
  assert.match(addWxss, /\.record-submit\s*\{[^}]*position:\s*fixed[^}]*bottom:\s*calc\(24rpx \+ env\(safe-area-inset-bottom\)\)/)
  assert.match(addWxss, /\.record-submit\s+\.record-action[\s\S]*width:\s*100%/)

  // results 页入口与无分段不显示详情按钮断言
  assert.match(wxmlSource, /class="archive-add-btn"[^>]*bindtap="openAddCertificate"/)
  assert.match(wxmlSource, /wx:if="\{\{item\.splitCount > 0\}\}"[\s\S]*class="race-detail-trigger/)
  assert.match(wxssSource, /\.archive-add-btn\s*\{[^}]*background:\s*#d9ff3f/)

  const storage = { userId: 7 }
  const toasts = []
  const files = new Set()
  let saveCount = 0
  let diskFull = false
  let chooseOpts = null
  let uploadOpts = null
  let navigatedBack = 0
  const prevWx = global.wx
  const prevGetCurrentPages = global.getCurrentPages
  global.wx = {
    getStorageSync: key => storage[key],
    setStorageSync: (key, val) => { storage[key] = val },
    getFileSystemManager: () => ({
      saveFile: ({ tempFilePath, success, fail }) => {
        if (diskFull || !files.delete(tempFilePath)) {
          fail({ errMsg: 'saveFile:fail' })
          return
        }
        const dest = 'wxfile://store/cert-' + saveCount++ + '.jpg'
        files.add(dest)
        success({ savedFilePath: dest })
      },
      accessSync: filePath => { assert.ok(files.has(filePath)) },
      removeSavedFile: ({ filePath }) => files.delete(filePath)
    }),
    chooseImage: opts => { chooseOpts = opts },
    uploadFile: opts => { uploadOpts = opts },
    showLoading: () => {},
    hideLoading: () => {},
    showToast: opts => toasts.push(opts),
    navigateBack: () => { navigatedBack += 1 }
  }
  t.after(() => {
    global.wx = prevWx
    global.getCurrentPages = prevGetCurrentPages
  })

  let addConfig = null
  const app = { globalData: { userId: 7, openId: 'o-7' } }
  const realProof = require('../utils/marathon-proof.js')
  const addSandbox = {
    Page: cfg => { addConfig = cfg },
    getApp: () => app,
    getCurrentPages: () => [{ route: 'pages/results/results' }, { route: 'pages/addcertificate/addcertificate' }],
    require: name => {
      if (name === '../../utils/util.js') return { request: () => {}, performLogin: () => {} }
      if (name === '../../utils/marathon-records.js') return archive
      if (name === '../../utils/marathon-proof.js') return realProof
      return require(path.resolve(path.dirname(addJsPath), name))
    },
    wx: global.wx,
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Boolean,
    Promise
  }
  vm.runInNewContext(addJs, addSandbox, { filename: addJsPath })
  const newPage = () => Object.assign({}, addConfig, {
    data: JSON.parse(JSON.stringify(addConfig.data)),
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  async function startUpload(page, filePath) {
    uploadOpts = null
    chooseOpts = null
    const done = page.uploadAction()
    await new Promise(resolve => setImmediate(resolve))
    assert.ok(chooseOpts)
    assert.deepEqual(Array.from(chooseOpts.sourceType), ['album', 'camera'])
    files.add(filePath)
    chooseOpts.success({ tempFilePaths: [filePath] })
    await new Promise(resolve => setImmediate(resolve))
    assert.ok(uploadOpts)
    assert.equal(page.data.uploading, true)
    assert.equal(page.data.localFilePath, filePath)
    assert.equal(page.data.imagePreview, filePath)
    assert.equal(uploadOpts.url, 'https://applet.51welink.com/sport/user/uploadmarathon')
    assert.deepEqual(uploadOpts.formData, { userId: 7, fileId: 'file' })
    return { done }
  }

  const addPage = newPage()
  addPage.onLoad({ id: '7' })
  assert.equal(addPage.data.userId, 7)
  const { done } = await startUpload(addPage, 'wxfile://tmp/cert.jpg')

  uploadOpts.success({
    statusCode: 200,
    data: JSON.stringify({
      success: true,
      data: {
        img: '/uploads/new-cert.jpg',
        marathon_name: '2026北京半程马拉松',
        project_type: '半程',
        events_type: '中国田协A1类赛事',
        playing_time: '2026-04-19',
        accurate_score: '1:32:08',
        gunshot_score: '1:33:15',
        is_pb: 1,
        detail_km: [{ name: ['5K'], dis: ['00:21:30'] }]
      }
    })
  })
  await done

  assert.equal(addPage.data.uploading, false)
  assert.equal(addPage.data.uploadHint, '')
  assert.equal(addPage.data.marathonName, '2026北京半程马拉松')
  assert.equal(addPage.data.projectType, '半程马拉松')
  assert.equal(addPage.data.playingTime, '2026-04-19')
  assert.equal(addPage.data.accurateScore, '01:32:08')
  assert.equal(addPage.data.gunshotScore, '01:33:15')
  assert.deepEqual(Array.from(addPage.data.accurateScorePickerValue), [1, 32, 8])
  assert.deepEqual(Array.from(addPage.data.gunshotScorePickerValue), [1, 33, 15])
  assert.equal(addPage.data.scorePickerRange.length, 3)
  assert.equal(addPage.data.scorePickerRange[0].length, 7)
  assert.equal(addPage.data.scorePickerRange[0][0], '00时')
  assert.equal(addPage.data.scorePickerRange[0][6], '06时')
  assert.equal(addPage.data.scorePickerRange[1].length, 60)
  assert.equal(addPage.data.scorePickerRange[1][0], '00分')
  assert.equal(addPage.data.scorePickerRange[1][59], '59分')
  assert.equal(addPage.data.scorePickerRange[2].length, 60)
  assert.equal(addPage.data.scorePickerRange[2][0], '00秒')
  assert.equal(addPage.data.scorePickerRange[2][59], '59秒')
  assert.equal(addPage.data.isPb, true)
  assert.equal(addPage.data.imagePreview, 'https://applet.51welink.com/uploads/new-cert.jpg')

  await addPage.submit({ detail: { value: {} } })
  assert.equal(navigatedBack, 1)
  assert.equal(archive.getLocalRecords(7).length, 1)
  const ocrRecord = archive.getLocalRecords(7)[0]
  assert.deepEqual(ocrRecord.detail_km, [])
  assert.equal(realProof.getImages(app, 7)[archive.recordKey(ocrRecord)], 'https://applet.51welink.com/uploads/new-cert.jpg')

  // 在 results 页验证：点击添加证书跳转，刷新后展示该记录且 splitCount === 0（不显示详情按钮），同步更新汇总
  const resultsHarness = createResultsHarness(7, realProof.getImages(app, 7), true)
  resultsHarness.page.onLoad({ id: '7' })
  resultsHarness.page.openAddCertificate()
  assert.deepEqual(JSON.parse(JSON.stringify(resultsHarness.navigations)), [
    { url: '../addcertificate/addcertificate?id=7' }
  ])

  const numReq = resultsHarness.requests.find(r => r.url === 'user/marathonsnum')
  const listReq = resultsHarness.requests.find(r => r.url === 'user/marathons')
  numReq.success({ data: { success: true, data: { total: 2, wholeTotal: 1, halfTotal: 1 } } })
  listReq.success({ data: { success: true, data: [] } })
  await new Promise(resolve => setImmediate(resolve))

  assert.equal(resultsHarness.page.data.marathons.length, 1)
  assert.equal(resultsHarness.page.data.marathons[0].marathon_name, '2026北京半程马拉松')
  assert.equal(resultsHarness.page.data.marathons[0].splitCount, 0)
  assert.equal(resultsHarness.page.data.dataTotal, 3)
  assert.equal(resultsHarness.page.data.halfTotal, 2)
  assert.equal(resultsHarness.page.data.heroAlbum.length, 1)

  const manualPage = newPage()
  manualPage.onLoad({ id: '7' })
  const manualUpload = await startUpload(manualPage, 'wxfile://tmp/manual.jpg')
  uploadOpts.success({ statusCode: 302, data: '' })
  await manualUpload.done
  assert.match(manualPage.data.uploadHint, /暂时无法上传证书/)
  assert.equal(manualPage.data.localFilePath, 'wxfile://tmp/manual.jpg')
  assert.equal(manualPage.data.marathonName, '')
  const manualForm = { detail: { value: { marathon_name: '手动录入赛事', accurate_score: '02:13:15' } } }

  diskFull = true
  await manualPage.submit(manualForm)
  assert.match(toasts.at(-1).title, /本机未能保存/)
  assert.equal(navigatedBack, 1)
  assert.equal(archive.getLocalRecords(7).length, 1)

  diskFull = false
  await manualPage.submit(manualForm)
  assert.equal(navigatedBack, 2)
  assert.equal(toasts.at(-1).title, '已保存到本机')
  assert.equal(archive.getLocalRecords(7).length, 2)
  const manualRecord = archive.getLocalRecords(7)[0]
  assert.equal(manualRecord.marathon_name, '手动录入赛事')
  assert.equal(manualRecord.accurate_score, '02:13:15')
  assert.equal(realProof.getImages(app, 7)[archive.recordKey(manualRecord)], 'wxfile://store/cert-1.jpg')
  assert.equal(realProof.pendingImage(app, 7, archive.recordKey(manualRecord)), '')
  assert.ok(!files.has('wxfile://tmp/manual.jpg'))

  const imageOnlyPage = newPage()
  imageOnlyPage.onLoad({ id: '7' })
  const imageOnlyUpload = await startUpload(imageOnlyPage, 'wxfile://tmp/image-only.png')
  uploadOpts.success({
    statusCode: 200,
    data: JSON.stringify({ data: 'http://applet.51welink.com/uploads/image-only.png', success: true })
  })
  await imageOnlyUpload.done
  assert.match(imageOnlyPage.data.uploadHint, /证书已上传.*请手动填写/)
  assert.equal(imageOnlyPage.data.marathonName, '')
  assert.equal(imageOnlyPage.data.accurateScore, '')
  const imageOnlyUrl = 'https://applet.51welink.com/uploads/image-only.png'
  assert.equal(imageOnlyPage.data.imagePreview, imageOnlyUrl)
  imageOnlyPage.onPreviewError({ currentTarget: { dataset: { source: imageOnlyUrl } } })
  assert.equal(imageOnlyPage.data.imagePreview, 'wxfile://tmp/image-only.png')

  await imageOnlyPage.submit({ detail: { value: { marathon_name: '仅返回图片地址的赛事', accurate_score: '02:15:00' } } })
  assert.equal(navigatedBack, 3)
  const imageOnlyKey = archive.recordKey(archive.getLocalRecords(7)[0])
  assert.equal(realProof.getImages(app, 7)[imageOnlyKey], imageOnlyUrl)
  files.delete('wxfile://store/cert-2.jpg')
  assert.equal(realProof.getImages(app, 7)[imageOnlyKey], imageOnlyUrl)

  const pickerPage = newPage()
  pickerPage.onLoad({ id: '7' })
  const pickerUpload = await startUpload(pickerPage, 'wxfile://tmp/picker-only.jpg')
  uploadOpts.success({ statusCode: 302, data: '' })
  await pickerUpload.done

  pickerPage.onAccurateScoreChange({ detail: { value: [3, 45, 12] } })
  assert.equal(pickerPage.data.accurateScore, '03:45:12')
  assert.deepEqual(Array.from(pickerPage.data.accurateScorePickerValue), [3, 45, 12])
  assert.deepEqual(Array.from(pickerPage.data.gunshotScorePickerValue), [3, 45, 12])
  assert.equal(pickerPage.data.gunshotScore, '')

  pickerPage.onGunshotScoreChange({ detail: { value: [6, 59, 59] } })
  assert.equal(pickerPage.data.gunshotScore, '06:59:59')
  assert.deepEqual(Array.from(pickerPage.data.gunshotScorePickerValue), [6, 59, 59])

  pickerPage.clearGunshotScore()
  assert.equal(pickerPage.data.gunshotScore, '')
  assert.deepEqual(Array.from(pickerPage.data.gunshotScorePickerValue), [3, 45, 12])

  pickerPage.onAccurateScoreChange({ detail: { value: [0, 0, 0] } })
  assert.match(toasts.at(-1).title, /00:00:00/)
  assert.equal(pickerPage.data.accurateScore, '03:45:12')

  pickerPage.clearAccurateScore()
  assert.equal(pickerPage.data.accurateScore, '')
  assert.deepEqual(Array.from(pickerPage.data.accurateScorePickerValue), [0, 0, 0])
  assert.deepEqual(Array.from(pickerPage.data.gunshotScorePickerValue), [0, 0, 0])

  pickerPage.onAccurateScoreChange({ detail: { value: [3, 45, 12] } })
  pickerPage.onGunshotScoreChange({ detail: { value: [3, 46, 5] } })
  await pickerPage.submit({ detail: { value: { marathon_name: '选择器录入赛事' } } })
  assert.equal(navigatedBack, 4)
  const pickerRecord = archive.getLocalRecords(7)[0]
  assert.equal(pickerRecord.marathon_name, '选择器录入赛事')
  assert.equal(pickerRecord.accurate_score, '03:45:12')
  assert.equal(pickerRecord.gunshot_score, '03:46:05')
})

test('marathon-records buildProfileHeroShowcase: 有 PB 显示 PB 成绩，无 PB 回退至最近两场成绩证书', () => {
  // 空记录返回空态
  assert.deepEqual(archive.buildProfileHeroShowcase([], {}), { mode: '', items: [] })

  // 有全马 PB 与半马 PB（即使未上传证书也展示 PB 成绩），且同项目多条 PB 取最快成绩
  const pbShowcase = archive.buildProfileHeroShowcase([
    { id: 1, marathon_name: '2024 北马', project_type: '全程马拉松', playing_time: '2024-11-03', accurate_score: '03:18:20', is_pb: 1 },
    { id: 2, marathon_name: '2025 上马', project_type: '全程马拉松', playing_time: '2025-11-30', accurate_score: '03:02:10', is_pb: 1 },
    { id: 3, marathon_name: '2026 扬半马', project_type: '半程马拉松', playing_time: '2026-03-29', accurate_score: '01:28:40', is_pb: 1 },
    { id: 4, marathon_name: '2026 无锡马', project_type: '全程马拉松', playing_time: '2026-03-22', accurate_score: '03:15:00', is_pb: 0 }
  ], { 'id:3': 'wxfile://store/yz.jpg', 'id:4': 'wxfile://store/wx.jpg' })

  assert.equal(pbShowcase.mode, 'pb')
  assert.deepEqual(pbShowcase.items.map(item => ({
    key: item.proofKey,
    pbLabel: item.pbLabel,
    score: item.score,
    hasProof: item.hasProof
  })), [
    { key: 'id:2', pbLabel: '全马 PB', score: '03:02:10', hasProof: false },
    { key: 'id:3', pbLabel: '半马 PB', score: '01:28:40', hasProof: true }
  ])

  // 无有效成绩的 PB 不进入 PB 展示，自动回退到最近两场成绩证书
  const fallbackTwo = archive.buildProfileHeroShowcase([
    { id: 10, marathon_name: '无成绩PB', project_type: '全程马拉松', playing_time: '2026-11-20', accurate_score: '', is_pb: 1 },
    { id: 11, marathon_name: '早期有证', project_type: '全程马拉松', playing_time: '2024-10-20', accurate_score: '03:40:00', is_pb: 0 },
    { id: 12, marathon_name: '较近有证', project_type: '半程马拉松', playing_time: '2025-10-12', accurate_score: '01:45:00', is_pb: 0 },
    { id: 13, marathon_name: '最新无证', project_type: '全程马拉松', playing_time: '2026-11-18', accurate_score: '03:35:00', is_pb: 0 },
    { id: 14, marathon_name: '最新有证', project_type: '全程马拉松', playing_time: '2026-11-01', accurate_score: '03:22:00', is_pb: 0 }
  ], {
    'id:11': 'wxfile://store/old.jpg',
    'id:12': 'wxfile://store/mid.jpg',
    'id:14': 'wxfile://store/new.jpg'
  })

  assert.equal(fallbackTwo.mode, 'certificates')
  assert.deepEqual(fallbackTwo.items.map(item => ({
    key: item.proofKey,
    slot: item.slot,
    name: item.marathonName,
    image: item.proofImage
  })), [
    { key: 'id:12', slot: 'back', name: '较近有证', image: 'wxfile://store/mid.jpg' },
    { key: 'id:14', slot: 'front', name: '最新有证', image: 'wxfile://store/new.jpg' }
  ])

  // 仅有 1 张近期证书时为 solo
  const fallbackOne = archive.buildProfileHeroShowcase([
    { id: 21, marathon_name: '唯一证书', project_type: '半程马拉松', playing_time: '2026-05-01', accurate_score: '01:50:00', is_pb: 0 }
  ], { 'id:21': 'wxfile://store/only.jpg' })
  assert.equal(fallbackOne.mode, 'certificates')
  assert.equal(fallbackOne.items.length, 1)
  assert.equal(fallbackOne.items[0].slot, 'solo')

  // 无 PB 且无任何证书时保持空白
  const emptyCerts = archive.buildProfileHeroShowcase([
    { id: 31, marathon_name: '无证赛事', project_type: '全程马拉松', playing_time: '2026-05-01', accurate_score: '03:50:00', is_pb: 0 }
  ], {})
  assert.deepEqual(emptyCerts, { mode: '', items: [] })
})

test('mydata 顶部右上角 Hero 展示区：PB 成绩卡与无 PB 时最近两张证书扇形相册及交互闭环', async () => {
  const mydataWxml = fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.wxml'), 'utf8')
  const mydataWxss = fs.readFileSync(path.join(rootDir, 'pages/mydata/mydata.wxss'), 'utf8')
  const mydataJsPath = path.join(rootDir, 'pages/mydata/mydata.js')
  const mydataSource = fs.readFileSync(mydataJsPath, 'utf8')

  // 静态结构与视觉规范断言（保持不在 mydata.wxml 引入“我的马历”字样）
  assert.match(mydataWxml, /class="profile-hero-main"/)
  assert.match(mydataWxml, /class="profile-hero-pb/)
  assert.match(mydataWxml, /class="profile-hero-album/)
  assert.match(mydataWxml, /bindtap="openHeroShowcaseItem"/)
  assert.equal(mydataWxml.includes('我的马历'), false)
  assert.match(mydataWxss, /\.profile-hero-main\s*\{/)
  assert.match(mydataWxss, /\.hero-pb-badge\s*\{[^}]*padding:\s*4rpx 6rpx;[^}]*line-height:\s*1;/)
  assert.match(mydataWxss, /\.hero-pb-card\.is-full \.hero-pb-badge\s*\{[^}]*background:\s*#5443a4;/)
  assert.match(mydataWxss, /\.profile-fan-card\.is-back\s*\{/)
  assert.match(mydataWxss, /\.profile-fan-card\.is-front\s*\{/)
  assert.match(mydataWxss, /\.profile-fan-card\.is-solo\s*\{/)

  function createMydataHarness(initialUserId, initialImages) {
    let storage = initialUserId > 0 ? { userId: initialUserId } : {}
    let proofImages = Object.assign({}, initialImages)
    let marathonRecords = []
    const viewerCalls = []
    const navigations = []
    let closeCount = 0
    let modalArgs = null
    let config
    const app = { globalData: { userId: initialUserId }, editTabbar: () => {} }

    const sandbox = {
      Page: cfg => { config = cfg },
      getApp: () => app,
      require: name => {
        if (name === '../../utils/util.js') {
          return {
            request: (url, _method, _data, _msg, success) => {
              if (url === 'user/marathons') {
                success({ data: { success: true, data: marathonRecords } })
              } else if (typeof success === 'function') {
                success({ data: { success: true, data: [] } })
              }
            }
          }
        }
        if (name === '../../utils/marathon-records.js') return archive
        if (name === '../../utils/marathon-proof.js') {
          return {
            isOwner: (_app, uid) => Number(uid) > 0 && Number(uid) === Number(storage.userId || app.globalData.userId),
            getImages: () => proofImages,
            addImage: async (_app, _uid, key) => {
              proofImages[key] = 'wxfile://store/updated-' + key + '.jpg'
              return true
            },
            removeImage: (_app, _uid, key) => {
              delete proofImages[key]
            },
            previewImage: () => {},
            reportImageSaved: () => {},
            reportImageError: () => {}
          }
        }
        return require(path.resolve(path.dirname(mydataJsPath), name))
      },
      wx: {
        hideTabBar: () => {},
        getWindowInfo: () => ({ windowWidth: 375 }),
        getStorageSync: key => storage[key],
        navigateTo: opts => navigations.push(opts.url),
        showToast: () => {},
        showModal: opts => { modalArgs = opts }
      },
      console,
      encodeURIComponent,
      setTimeout,
      clearTimeout,
      Date,
      Math,
      Number,
      String,
      Array,
      Object,
      JSON,
      Promise
    }

    vm.runInNewContext(mydataSource, sandbox, { filename: mydataJsPath })
    const page = Object.assign({}, config, {
      data: JSON.parse(JSON.stringify(config.data)),
      selectComponent: selector => selector === '#imageViewer'
        ? {
            open: (urls, current, options) => viewerCalls.push({ urls, current, options }),
            close: () => { closeCount += 1 }
          }
        : null,
      setData(patch, cb) {
        Object.assign(this.data, patch)
        if (typeof cb === 'function') cb()
      }
    })
    return {
      page,
      viewerCalls,
      navigations,
      setRecords: list => { marathonRecords = list },
      setUser: uid => {
        storage = uid > 0 ? { userId: uid } : {}
        app.globalData.userId = uid
      },
      getModalArgs: () => modalArgs,
      getCloseCount: () => closeCount
    }
  }

  // 场景 1：有 PB（1 条无证书 + 1 条有证书），无证书 PB 跳转详情，有证书 PB 弹窗预览
  const pbHarness = createMydataHarness(7, { 'id:2': 'wxfile://store/pb2.jpg' })
  pbHarness.setRecords([
    { id: 1, marathon_name: '2025 上马', project_type: '全程马拉松', playing_time: '2025-11-30', accurate_score: '02:58:12', is_pb: 1 },
    { id: 2, marathon_name: '2026 扬半马', project_type: '半程马拉松', playing_time: '2026-03-29', accurate_score: '01:26:05', is_pb: 1, proof_url: '/uploads/pb2.jpg' }
  ])
  pbHarness.page.data.userId = 7
  await pbHarness.page.initMarathon(7)
  assert.equal(pbHarness.page.data.heroShowcase.mode, 'pb')
  assert.equal(pbHarness.page.data.heroShowcase.items.length, 2)

  pbHarness.page.openHeroShowcaseItem({ currentTarget: { dataset: { proofKey: 'id:1' } } })
  assert.deepEqual(pbHarness.navigations, ['../results/results?id=7&record=id%3A1'])
  pbHarness.page.openHeroShowcaseItem({ currentTarget: { dataset: { proofKey: 'id:2' } } })
  assert.equal(pbHarness.viewerCalls.length, 1)
  assert.equal(pbHarness.viewerCalls[0].current, 'https://applet.51welink.com/uploads/pb2.jpg')
  assert.equal(pbHarness.viewerCalls[0].options.tip, '长按保存成绩证书到相册')

  // 场景 2：无 PB 且有 3 张证书，右上角仅显示最近 2 张，并支持从弹窗更新或移除后同步补位
  const certHarness = createMydataHarness(7, {
    'id:11': 'wxfile://store/oldest.jpg',
    'id:12': 'wxfile://store/second.jpg',
    'id:13': 'wxfile://store/newest.jpg'
  })
  certHarness.setRecords([
    { id: 11, marathon_name: '早年全马', project_type: '全程马拉松', playing_time: '2024-04-01', accurate_score: '03:50:00', is_pb: 0 },
    { id: 12, marathon_name: '上次半马', project_type: '半程马拉松', playing_time: '2025-10-18', accurate_score: '01:48:00', is_pb: 0 },
    { id: 13, marathon_name: '最近全马', project_type: '全程马拉松', playing_time: '2026-11-01', accurate_score: '03:30:10', is_pb: 0 }
  ])
  certHarness.page.data.userId = 7
  await certHarness.page.initMarathon(7)
  assert.equal(certHarness.page.data.heroShowcase.mode, 'certificates')
  assert.deepEqual(certHarness.page.data.heroShowcase.items.map(i => i.proofKey), ['id:12', 'id:13'])

  certHarness.page.openHeroShowcaseItem({ currentTarget: { dataset: { proofKey: 'id:13' } } })
  assert.equal(certHarness.viewerCalls.length, 1)
  assert.deepEqual(Array.from(certHarness.viewerCalls[0].urls), ['wxfile://store/second.jpg', 'wxfile://store/newest.jpg'])
  assert.equal(certHarness.viewerCalls[0].current, 'wxfile://store/newest.jpg')

  // 更新第 2 张证书（currentIndex: 1 -> id:13）后应重新打开展示新图
  await certHarness.page.onViewerAction({
    detail: { key: 'update', currentIndex: 1, context: certHarness.viewerCalls[0].options.context }
  })
  assert.equal(certHarness.viewerCalls.length, 2)
  assert.equal(certHarness.viewerCalls[1].current, 'wxfile://store/updated-id:13.jpg')

  // 移除最新证书（id:13）后，从完整档案补位为剩余的两张证书 [id:11, id:12]。
  await certHarness.page.onViewerAction({
    detail: { key: 'remove', currentIndex: 1, context: certHarness.viewerCalls[1].options.context }
  })
  certHarness.getModalArgs().success({ confirm: true })
  assert.equal(certHarness.getCloseCount(), 1)
  assert.equal(certHarness.page.data.heroShowcase.mode, 'certificates')
  assert.deepEqual(certHarness.page.data.heroShowcase.items.map(i => i.proofKey), ['id:11', 'id:12'])

  // 退出登录切换到游客态时清空右上角展示
  certHarness.setUser(0)
  certHarness.page.onShow()
  assert.deepEqual(JSON.parse(JSON.stringify(certHarness.page.data.heroShowcase)), { mode: '', items: [] })
})

test('marathon-records decorateArchiveRecord: 支持 0~3 图堆叠优先级与槽位映射', () => {
  const base = {
    id: 501,
    marathon_name: '2026 日照马拉松',
    project_type: '全程马拉松',
    playing_time: '2026-10-25',
    accurate_score: '03:18:00'
  }

  // 0 图
  const zero = archive.decorateArchiveRecord(base)
  assert.equal(zero.mediaCount, 0)
  assert.equal(zero.hasPortrait, false)
  assert.deepEqual(zero.mediaItems, [])
  assert.equal(zero.mediaFrontLabel, '成绩证书')

  // 2 图：成绩证书 + 跑步打卡截图
  const two = archive.decorateArchiveRecord(base, 'wxfile://cert.jpg', { checkin: 'wxfile://checkin.jpg' })
  assert.equal(two.mediaCount, 2)
  assert.equal(two.hasPortrait, false)
  assert.deepEqual(two.mediaItems.map(m => ({ type: m.type, slot: m.slot, label: m.label })), [
    { type: 'certificate', slot: 'front', label: '成绩证书' },
    { type: 'checkin', slot: 'mid', label: '打卡截图' }
  ])

  // 3 图：成绩证书 + 跑步打卡截图 + 赛场美照
  const three = archive.decorateArchiveRecord(base, 'wxfile://cert.jpg', {
    checkin: 'wxfile://checkin.jpg',
    portrait: 'wxfile://portrait.jpg'
  })
  assert.equal(three.mediaCount, 3)
  assert.equal(three.hasPortrait, true)
  assert.deepEqual(three.mediaItems.map(m => ({ type: m.type, slot: m.slot, url: m.url })), [
    { type: 'certificate', slot: 'front', url: 'wxfile://cert.jpg' },
    { type: 'checkin', slot: 'mid', url: 'wxfile://checkin.jpg' },
    { type: 'portrait', slot: 'back', url: 'wxfile://portrait.jpg' }
  ])

  // 无成绩证书但有打卡截图+美照时，打卡截图自动顶到 front 首位
  const noCert = archive.decorateArchiveRecord(base, '', {
    checkin: 'wxfile://checkin.jpg',
    portrait: 'wxfile://portrait.jpg'
  })
  assert.equal(noCert.mediaCount, 2)
  assert.equal(noCert.mediaFrontLabel, '打卡截图')
  assert.equal(noCert.mediaFrontImage, 'wxfile://checkin.jpg')
  assert.deepEqual(noCert.mediaItems.map(m => ({ type: m.type, slot: m.slot })), [
    { type: 'checkin', slot: 'front' },
    { type: 'portrait', slot: 'mid' }
  ])
})

test('image-viewer: 多图标签点击与滑动切换时同步更新标题、动作栏与高度', () => {
  const viewerPath = path.join(rootDir, 'components/image-viewer/image-viewer.js')
  const viewerWxml = fs.readFileSync(path.join(rootDir, 'components/image-viewer/image-viewer.wxml'), 'utf8')
  const viewerWxss = fs.readFileSync(path.join(rootDir, 'components/image-viewer/image-viewer.wxss'), 'utf8')
  const viewerSource = fs.readFileSync(viewerPath, 'utf8')

  assert.match(viewerWxml, /class="viewer-card-tabs"/)
  assert.match(viewerWxml, /bindtap="onTabTap"/)
  assert.match(viewerWxml, /is-compact-actions/)
  assert.match(viewerWxss, /\.viewer-card-tabs\s*\{/)
  assert.match(viewerWxss, /\.viewer-card-tab\.is-active\s*\{/)

  let compDef
  const sandbox = {
    Component: cfg => { compDef = cfg },
    wx: { getSystemInfoSync: () => ({ statusBarHeight: 20, windowHeight: 800, windowWidth: 375 }) },
    Math,
    Number,
    String,
    Array,
    Object
  }
  vm.runInNewContext(viewerSource, sandbox, { filename: viewerPath })

  const comp = Object.assign({}, compDef.methods, {
    data: JSON.parse(JSON.stringify(compDef.data)),
    setData(patch) { Object.assign(this.data, patch) }
  })
  compDef.lifetimes.attached.call(comp)

  comp.open(['wxfile://cert.jpg', 'wxfile://checkin.jpg', 'wxfile://portrait.jpg'], 'wxfile://cert.jpg', {
    mode: 'card',
    heightScale: 0.8,
    slides: [
      { type: 'certificate', label: '成绩证书', title: '成绩证书', subtitle: 'RACE CERTIFICATE', tip: 'tip-cert', actions: [{ key: 'update', label: '更新证书' }] },
      { type: 'checkin', label: '打卡截图', title: '跑步打卡截图', subtitle: 'RUN CHECK-IN', tip: 'tip-checkin', actions: [{ key: 'update', label: '更换打卡' }] },
      { type: 'portrait', label: '赛场美照', title: '赛场美照', subtitle: 'RACE MOMENT', tip: 'tip-portrait', actions: [{ key: 'update', label: '更换美照' }] }
    ]
  })

  comp.onImageLoad({ currentTarget: { dataset: { index: 0 } }, detail: { width: 1000, height: 1000 } })
  comp.onImageLoad({ currentTarget: { dataset: { index: 2 } }, detail: { width: 1000, height: 800 } })
  assert.equal(comp.data.title, '成绩证书')
  assert.equal(comp.data.bodyHeightPx, 286)

  // 点击第 3 个标签切换到赛场美照
  comp.onTabTap({ currentTarget: { dataset: { index: 2 } } })
  assert.equal(comp.data.currentIndex, 2)
  assert.equal(comp.data.title, '赛场美照')
  assert.equal(comp.data.subtitle, 'RACE MOMENT')
  assert.equal(comp.data.tipText, 'tip-portrait')
  assert.equal(comp.data.actions[0].label, '更换美照')
  assert.equal(comp.data.bodyHeightPx, 229)

  // 滑动切换到第 2 张打卡截图
  comp.onSwiperChange({ detail: { current: 1 } })
  assert.equal(comp.data.title, '跑步打卡截图')
  assert.equal(comp.data.subtitle, 'RUN CHECK-IN')
  assert.equal(comp.data.actions[0].label, '更换打卡')
})

test('results 页面：方案1微叠相册堆样式、1图补图露出卡、3图预览与长按管理闭环', async () => {
  assert.match(wxssSource, /\.score-board\s*\{[^}]*overflow:\s*visible/)
  assert.match(wxssSource, /\.race-card\.has-portrait\s+\.score-board\s*\{[^}]*margin-top:\s*38rpx/)
  assert.match(wxssSource, /\.race-proof-deck\.count-1\s*\{[^}]*width:\s*126rpx/)
  assert.match(wxssSource, /\.race-proof-deck\.count-1\.has-add-ghost\s*\{[^}]*width:\s*168rpx/)
  assert.match(wxssSource, /\.race-proof-deck\.count-2\s*\{[^}]*width:\s*168rpx/)
  assert.match(wxssSource, /\.race-proof-deck\.count-3\s*\{[^}]*width:\s*202rpx/)
  assert.match(wxssSource, /\.race-proof-deck\.has-portrait\.count-2\s*\{[^}]*width:\s*196rpx/)
  assert.match(wxssSource, /\.race-proof-deck\.has-portrait\.count-3\s*\{[^}]*width:\s*212rpx/)
  assert.match(wxssSource, /\.race-proof-deck\s+\.race-proof-card\.is-front\s*\{/)
  assert.match(wxssSource, /\.race-proof-deck\s+\.race-proof-card\.is-mid\s*\{/)
  assert.match(wxssSource, /\.race-proof-deck\s+\.race-proof-card\.is-back\s*\{/)
  assert.match(wxssSource, /\.race-proof-deck\s+\.race-proof-card\.is-portrait-breakout\s*\{/)
  assert.match(wxssSource, /\.race-proof-deck\s+\.race-proof-card\.is-back\.is-portrait-breakout\s*\{[^}]*top:\s*-42rpx/)
  assert.match(wxssSource, /\.race-proof-portrait-badge\s*\{/)
  assert.match(wxssSource, /\.race-proof-deck\s+\.race-proof-card\.is-add-ghost\s*\{/)
  assert.match(wxssSource, /\.race-proof-ghost-edge\s*\{/)

  const proofImages = { 'id:701': 'wxfile://store/cert-701.jpg' }
  const extraImages = { 'id:701': { checkin: 'wxfile://store/checkin-701.jpg' } }
  const viewerCalls = []
  const actionSheets = []
  let closeCount = 0
  let modalArgs = null
  let config
  const app = { globalData: { userId: 7 } }

  const sandbox = {
    Page: cfg => { config = cfg },
    getApp: () => app,
    require: name => {
      if (name === '../../utils/util.js') return { request: () => {} }
      if (name === '../../utils/marathon-records.js') return archive
      if (name === '../../utils/marathon-proof.js') {
        return {
          isOwner: (_app, uid) => Number(uid) === 7,
          getImages: () => proofImages,
          getExtraImages: () => extraImages,
          pendingImage: () => 'wxfile://store/pending-701.jpg',
          addImage: async (_app, _uid, key) => {
            proofImages[key] = 'wxfile://store/cert-updated.jpg'
            return true
          },
          addExtraImage: async (_app, _uid, key, type) => {
            extraImages[key] = Object.assign({}, extraImages[key], { [type]: 'wxfile://store/' + type + '-added.jpg' })
            return true
          },
          removeImage: (_app, _uid, key) => { delete proofImages[key] },
          removeExtraImage: (_app, _uid, key, type) => {
            if (extraImages[key]) delete extraImages[key][type]
          },
          previewImage: () => {},
          saveToAlbum: async () => true,
          reportImageSaved: () => {},
          reportImageError: () => {}
        }
      }
      return require(path.resolve(path.dirname(pageJsPath), name))
    },
    wx: {
      getStorageSync: () => 7,
      showToast: () => {},
      showActionSheet: opts => actionSheets.push(opts),
      showModal: opts => { modalArgs = opts }
    },
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Boolean,
    Promise
  }

  vm.runInNewContext(pageSource, sandbox, { filename: pageJsPath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    selectComponent: selector => selector === '#imageViewer'
      ? {
          open: (urls, current, options) => viewerCalls.push({ urls, current, options }),
          close: () => { closeCount += 1 }
        }
      : null,
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  page._records = [{ id: 702, marathon_name: '2026 测试半马', project_type: '半程马拉松', accurate_score: '01:36:00' }]
  proofImages['id:702'] = 'wxfile://store/cert-702.jpg'
  page.setData({ targetUserId: 7, ownArchive: true })
  page.refreshProofs()

  // 1图记录点击露出「＋ 补图」角时直接弹出「添加跑步打卡截图 / 添加赛场美照」，添完升级为 2 图并预览新图
  assert.equal(page.data.marathons[0].mediaCount, 1)
  page.addMissingPhoto({ currentTarget: { dataset: { proofKey: 'id:702' } } })
  assert.equal(actionSheets.length, 1)
  assert.deepEqual(Array.from(actionSheets[0].itemList), ['添加跑步打卡截图', '添加赛场美照'])
  await actionSheets[0].success({ tapIndex: 0 })
  assert.equal(page.data.marathons[0].mediaCount, 2)
  assert.equal(viewerCalls.length, 1)
  assert.equal(viewerCalls[0].current, 'wxfile://store/checkin-added.jpg')
  assert.equal(viewerCalls[0].options.title, '跑步打卡截图')
  viewerCalls.length = 0
  actionSheets.length = 0

  page._records = [{ id: 701, marathon_name: '2026 日照马拉松', project_type: '全程马拉松', accurate_score: '03:20:00' }]
  page.setData({ targetUserId: 7, ownArchive: true })
  page.refreshProofs()

  // 当前 2 图：成绩证书 + 打卡截图，弹窗应提供「＋ 赛场美照」按钮
  assert.equal(page.data.marathons[0].mediaCount, 2)
  page.openProof({ currentTarget: { dataset: { proofKey: 'id:701' } } })
  assert.equal(viewerCalls.length, 1)
  assert.equal(viewerCalls[0].options.slides.length, 2)
  assert.equal(viewerCalls[0].options.actions[2].key, 'addPortrait')

  // 点击「＋ 赛场美照」后自动升级为 3 图并定位到新添加的美照滑块
  await page.onViewerAction({
    detail: { key: 'addPortrait', currentIndex: 0, context: viewerCalls[0].options.context }
  })
  assert.equal(page.data.marathons[0].mediaCount, 3)
  assert.equal(page.data.marathons[0].hasPortrait, true)
  assert.equal(viewerCalls.length, 2)
  assert.equal(viewerCalls[1].current, 'wxfile://store/portrait-added.jpg')
  assert.equal(viewerCalls[1].options.title, '赛场美照')
  assert.equal(viewerCalls[1].options.slides.length, 3)
  assert.equal(viewerCalls[1].options.actions.length, 2)

  // 从列表中直接点击溢出显示的美照卡片时，弹窗应直接定位到第 3 张「赛场美照」
  page.openProof({ currentTarget: { dataset: { proofKey: 'id:701', mediaType: 'portrait' } } })
  assert.equal(viewerCalls.length, 3)
  assert.equal(viewerCalls[2].current, 'wxfile://store/portrait-added.jpg')
  assert.equal(viewerCalls[2].options.title, '赛场美照')

  // 长按菜单包含 pending 上传+全部操作，但严格不超过微信 6 项上限，移除收敛为一个入口后再展开二级列表
  page.manageProof({ currentTarget: { dataset: { proofKey: 'id:701' } } })
  assert.equal(actionSheets.length, 1)
  assert.ok(actionSheets[0].itemList.length <= 6)
  assert.equal(actionSheets[0].itemList.at(-1), '移除本机照片')
  actionSheets[0].success({ tapIndex: actionSheets[0].itemList.length - 1 })
  assert.equal(actionSheets.length, 2)
  assert.deepEqual(Array.from(actionSheets[1].itemList), ['移除成绩证书', '移除打卡截图', '移除赛场美照'])

  // 弹窗内移除当前「赛场美照」（第 2 项 index = 2）
  await page.onViewerAction({
    detail: { key: 'remove', currentIndex: 2, context: viewerCalls[1].options.context }
  })
  assert.ok(modalArgs)
  modalArgs.success({ confirm: true })
  assert.equal(closeCount, 1)
  assert.equal(page.data.marathons[0].mediaCount, 2)
  assert.equal(page.data.marathons[0].portraitImage, '')
})

test('addcertificate 页面：支持同时上传证书 + 打卡截图 + 选填赛场美照及异常回滚', async t => {
  const addWxml = fs.readFileSync(path.join(rootDir, 'pages/addcertificate/addcertificate.wxml'), 'utf8')
  const addWxss = fs.readFileSync(path.join(rootDir, 'pages/addcertificate/addcertificate.wxss'), 'utf8')
  const addJsPath = path.join(rootDir, 'pages/addcertificate/addcertificate.js')
  const addJs = fs.readFileSync(addJsPath, 'utf8')

  assert.match(addWxml, /class="cert-extra-grid"/)
  assert.match(addWxml, /data-type="checkin"/)
  assert.match(addWxml, /data-type="portrait"/)
  assert.match(addWxss, /\.cert-extra-grid\s*\{/)

  const storage = { userId: 7 }
  const files = new Set()
  let saveIdx = 0
  let failAtSave = -1
  let chooseQueue = []
  let uploadOpts = null
  const prevWx = global.wx
  const prevGetCurrentPages = global.getCurrentPages
  global.wx = {
    getStorageSync: key => storage[key],
    setStorageSync: (key, val) => { storage[key] = val },
    getFileSystemManager: () => ({
      saveFile: ({ tempFilePath, success, fail }) => {
        if (saveIdx === failAtSave || !files.delete(tempFilePath)) {
          fail({ errMsg: 'saveFile:fail' })
          return
        }
        const dest = 'wxfile://store/saved-' + saveIdx++ + '.jpg'
        files.add(dest)
        success({ savedFilePath: dest })
      },
      accessSync: filePath => { assert.ok(files.has(filePath)) },
      removeSavedFile: ({ filePath }) => files.delete(filePath)
    }),
    chooseImage: ({ success }) => {
      const next = chooseQueue.shift()
      files.add(next)
      success({ tempFilePaths: [next] })
    },
    uploadFile: opts => { uploadOpts = opts },
    showLoading: () => {},
    hideLoading: () => {},
    showToast: () => {},
    navigateBack: () => {}
  }
  t.after(() => {
    global.wx = prevWx
    global.getCurrentPages = prevGetCurrentPages
  })

  let addConfig = null
  const app = { globalData: { userId: 7 } }
  const realProof = require('../utils/marathon-proof.js')
  const sandbox = {
    Page: cfg => { addConfig = cfg },
    getApp: () => app,
    getCurrentPages: () => [{ route: 'pages/results/results' }, { route: 'pages/addcertificate/addcertificate' }],
    require: name => {
      if (name === '../../utils/util.js') return { request: () => {}, performLogin: () => {} }
      if (name === '../../utils/marathon-records.js') return archive
      if (name === '../../utils/marathon-proof.js') return realProof
      return require(path.resolve(path.dirname(addJsPath), name))
    },
    wx: global.wx,
    console,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Boolean,
    Promise
  }
  vm.runInNewContext(addJs, sandbox, { filename: addJsPath })
  const makePage = () => Object.assign({}, addConfig, {
    data: JSON.parse(JSON.stringify(addConfig.data)),
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  // 成功保存 3 张照片，并在 results 页组装为 count-3 叠放数据
  const p = makePage()
  p.onLoad({ id: '7' })
  chooseQueue.push('wxfile://tmp/cert.jpg', 'wxfile://tmp/checkin.jpg', 'wxfile://tmp/portrait.jpg')
  const uploadPromise = p.uploadAction()
  await new Promise(resolve => setImmediate(resolve))
  uploadOpts.success({
    statusCode: 200,
    data: JSON.stringify({
      success: true,
      data: {
        img: '/uploads/rz-cert.jpg',
        marathon_name: '2026日照三图马',
        project_type: '全程马拉松',
        playing_time: '2026-10-25',
        accurate_score: '03:28:10'
      }
    })
  })
  await uploadPromise

  await p.chooseExtraPhoto({ currentTarget: { dataset: { type: 'checkin' } } })
  await p.chooseExtraPhoto({ currentTarget: { dataset: { type: 'portrait' } } })
  assert.equal(p.data.checkinLocalPath, 'wxfile://tmp/checkin.jpg')
  assert.equal(p.data.portraitLocalPath, 'wxfile://tmp/portrait.jpg')

  await p.submit({ detail: { value: {} } })
  const savedRecord = archive.getLocalRecords(7)[0]
  const key = archive.recordKey(savedRecord)
  const imgs = realProof.getImages(app, 7)
  const extras = realProof.getExtraImages(app, 7)
  assert.equal(imgs[key], 'https://applet.51welink.com/uploads/rz-cert.jpg')
  assert.equal(Boolean(extras[key].checkin), true)
  assert.equal(Boolean(extras[key].portrait), true)

  const decorated = archive.decorateArchiveRecord(savedRecord, imgs[key], extras[key])
  assert.equal(decorated.mediaCount, 3)

  // 中途保存美照失败时回滚已保存的证书与打卡截图
  const pRollback = makePage()
  pRollback.onLoad({ id: '7' })
  chooseQueue.push('wxfile://tmp/rb-cert.jpg', 'wxfile://tmp/rb-checkin.jpg', 'wxfile://tmp/rb-portrait.jpg')
  const rbUpload = pRollback.uploadAction()
  await new Promise(resolve => setImmediate(resolve))
  uploadOpts.success({ statusCode: 302, data: '' })
  await rbUpload
  await pRollback.chooseExtraPhoto({ currentTarget: { dataset: { type: 'checkin' } } })
  await pRollback.chooseExtraPhoto({ currentTarget: { dataset: { type: 'portrait' } } })

  // 第 0 次 saveFile 存证书成功，第 1 次 saveFile 存打卡成功，第 2 次 saveFile（第 5 次全局 saveIdx）失败
  failAtSave = saveIdx + 2
  const beforeCount = archive.getLocalRecords(7).length
  await pRollback.submit({
    detail: { value: { marathon_name: '应回滚赛事', accurate_score: '04:00:00' } }
  })
  assert.equal(archive.getLocalRecords(7).length, beforeCount)
  assert.equal(Object.keys(realProof.getImages(app, 7)).length, 1)
  assert.equal(Object.keys(realProof.getExtraImages(app, 7)).length, 1)
})
