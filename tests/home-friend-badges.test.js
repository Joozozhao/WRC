const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const rootDir = path.resolve(__dirname, '..')
const badgesPath = path.join(rootDir, 'utils/profile-badges.js')
const indexPagePath = path.join(rootDir, 'pages/index/index.js')
const indexWxmlPath = path.join(rootDir, 'pages/index/index.wxml')
const indexWxssPath = path.join(rootDir, 'pages/index/index.wxss')

const badges = require(badgesPath)
const indexSource = fs.readFileSync(indexPagePath, 'utf8')
const indexWxmlSource = fs.readFileSync(indexWxmlPath, 'utf8')
const indexWxssSource = fs.readFileSync(indexWxssPath, 'utf8')

function createIndexPageHarness() {
  const requests = []
  let config
  const app = { globalData: { userId: 10, openId: '' } }
  const sandbox = {
    Page: cfg => { config = cfg },
    getApp: () => app,
    require: name => {
      if (name === '../../utils/util.js') {
        return {
          request: (url, method, data, message, success, fail) => {
            requests.push({ url, method, data, message, success, fail })
          },
          showLogin: () => {}
        }
      }
      return require(path.resolve(path.dirname(indexPagePath), name))
    },
    wx: {
      getSystemInfoSync: () => ({ statusBarHeight: 44 }),
      getMenuButtonBoundingClientRect: () => ({ top: 50 }),
      showShareMenu: () => {},
      showToast: () => {},
      navigateTo: () => {}
    },
    console,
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
  vm.runInNewContext(indexSource, sandbox, { filename: indexPagePath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })
  return { page, requests }
}

test('profile-badges: 性别与跑步类型标签解析准确且兼容旧字段', () => {
  assert.equal(badges.getGenderLabel(1), '男')
  assert.equal(badges.getGenderLabel('2'), '女')
  assert.equal(badges.getGenderLabel('男'), '男')
  assert.equal(badges.getGenderLabel(0), '')
  assert.equal(badges.getGenderType('1'), 'male')
  assert.equal(badges.getGenderType('2'), 'female')
  assert.equal(badges.getGenderType(''), '')

  assert.deepEqual(badges.getRunTypeBadge({ acty_id: 0 }), { label: '日常跑', type: 'daily' })
  assert.deepEqual(badges.getRunTypeBadge({ acty_id: '0' }), { label: '日常跑', type: 'daily' })
  assert.deepEqual(badges.getRunTypeBadge({ acty_id: 25 }), { label: '团跑', type: 'group' })
  assert.deepEqual(badges.getRunTypeBadge({ acty_type: '团跑' }), { label: '团跑', type: 'group' })
  assert.deepEqual(badges.getRunTypeBadge({ acty_type: '日常跑' }), { label: '日常跑', type: 'daily' })
  assert.deepEqual(badges.getRunTypeBadge({}), { label: '', type: '' })

  const enriched = badges.addProfileBadges({ id: 1, sex: 2, region: '北京' })
  assert.equal(enriched.genderLabel, '女')
  assert.equal(enriched.regionLabel, '北京')
})

test('index initRecord: 名字后准确补充 男/女 与 团跑/日常跑 标签（含榜单批量回填与 getsportinfo 兜底）', () => {
  const { page, requests } = createIndexPageHarness()
  const now = new Date()
  const curYm = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0')

  page.initRecord()
  const sportsReq = requests.find(r => r.url === 'acty/getsports')
  assert.ok(sportsReq)

  sportsReq.success({
    data: {
      success: true,
      data: [
        // 本月 + 团跑 + 接口直接带 sex
        {
          id: 1, user_id: 101, name: '陈风', distance: 10.5, speed: "05'10\"",
          sport_date: `${curYm}-03 07:00:00`, acty_id: 18, sex: 1, sport_img: 'https://cdn/1.jpg'
        },
        // 本月 + 日常跑 + 靠 user/getuserlist 补女
        {
          id: 2, user_id: 102, nick_name: '林鹿', distance: 5.2, speed: "05'50\"",
          sport_date: `${curYm}-02 18:30:00`, acty_id: 0, sport_img: 'https://cdn/2.jpg'
        },
        // 本月 + 团跑 + 不在榜单靠 getsportinfo 兜底补女
        {
          id: 3, user_id: 103, name: '苏菲', distance: 8.0, speed: "05'30\"",
          sport_date: `${curYm}-01 06:40:00`, acty_id: 9
        },
        // 往月 + 日常跑 + 靠 getsportinfo 补年跑量与男
        {
          id: 4, user_id: 104, name: '赵雷', distance: 6.0, speed: "05'00\"",
          sport_date: '2025-09-10 08:00:00', acty_id: 0
        }
      ]
    }
  })

  // 首屏即刻已带出 团跑/日常跑 与直接提供的性别
  assert.equal(page.data.recordList.length, 4)
  assert.equal(page.data.recordList[0].genderLabel, '男')
  assert.equal(page.data.recordList[0].genderType, 'male')
  assert.equal(page.data.recordList[0].runTypeLabel, '团跑')
  assert.equal(page.data.recordList[0].runTypeClass, 'group')

  assert.equal(page.data.recordList[1].genderLabel, '')
  assert.equal(page.data.recordList[1].runTypeLabel, '日常跑')
  assert.equal(page.data.recordList[1].runTypeClass, 'daily')

  // 排行榜返回 102 为女
  const userListReq = requests.find(r => r.url === 'user/getuserlist')
  userListReq.success({
    data: {
      success: true,
      data: [{ id: 102, sex: 2, year_count: 300 }]
    }
  })
  assert.equal(page.data.recordList[1].genderLabel, '女')
  assert.equal(page.data.recordList[1].genderType, 'female')

  // 103 与 104 不在榜单，走 getsportinfo 兜底补全性别（且 104 同时更新年跑量文案）
  const info103 = requests.find(r => r.url === 'user/getsportinfo' && r.data.userId === 103)
  const info104 = requests.find(r => r.url === 'user/getsportinfo' && r.data.userId === 104)
  assert.ok(info103)
  assert.ok(info104)
  info103.success({ data: { success: true, data: { sex: '2' } } })
  info104.success({ data: { success: true, data: { sex: '1', year_count: 456 } } })

  assert.equal(page.data.recordList[2].genderLabel, '女')
  assert.equal(page.data.recordList[2].genderType, 'female')
  assert.equal(page.data.recordList[3].genderLabel, '男')
  assert.equal(page.data.recordList[3].genderType, 'male')
  assert.equal(page.data.recordList[3].yearBadgeText, '他，今年跑了 456 km')

  // user/getuserlist 若失败，仍能兜底触发 getsportinfo 且旧序号响应会被丢弃
  page.initRecord()
  const secondSportsReq = requests.filter(r => r.url === 'acty/getsports').at(-1)
  // 旧请求再回来时被忽略
  sportsReq.success({ data: { success: true, data: [{ id: 99, user_id: 999, name: '旧数据', distance: 3, acty_id: 0 }] } })
  assert.equal(page.data.recordLoading, true)

  secondSportsReq.success({
    data: {
      success: true,
      data: [{ id: 5, user_id: 105, name: '周九', distance: 5, sport_date: `${curYm}-04`, acty_id: 0 }]
    }
  })
  const secondUserList = requests.filter(r => r.url === 'user/getuserlist').at(-1)
  secondUserList.fail(new Error('timeout'))
  const info105 = requests.filter(r => r.url === 'user/getsportinfo' && r.data.userId === 105).at(-1)
  assert.ok(info105)
  info105.success({ data: { success: true, data: { sex: 1 } } })
  assert.equal(page.data.recordList[0].genderLabel, '男')
  assert.equal(page.data.recordList[0].runTypeLabel, '日常跑')
})

test('index WXML 与 WXSS: 4:3 缩略图一致边距与名字徽标样式存在', () => {
  assert.ok(indexWxmlSource.includes('class="home-friend-tags"'))
  assert.ok(indexWxmlSource.includes('item.genderLabel'))
  assert.ok(indexWxmlSource.includes('item.runTypeLabel'))

  assert.ok(indexWxssSource.includes('width: 240rpx;'))
  assert.ok(indexWxssSource.includes('height: 180rpx;'))
  assert.ok(indexWxssSource.includes('.home-friend-tag.is-male'))
  assert.ok(indexWxssSource.includes('.home-friend-tag.is-female'))
  assert.ok(indexWxssSource.includes('.home-friend-tag.is-group'))
  assert.ok(indexWxssSource.includes('.home-friend-tag.is-daily'))
  assert.match(indexWxssSource, /\.home-friend-tag\s*\{[^}]*padding:\s*8rpx;/)
  assert.match(indexWxssSource, /\.home-friend-tag\s*\{[^}]*justify-content:\s*center;/)
  assert.match(indexWxssSource, /\.home-friend-badge\s*\{[^}]*padding:\s*8rpx;/)
  assert.match(indexWxssSource, /\.home-friend-badge\s*\{[^}]*justify-content:\s*center;/)
})
