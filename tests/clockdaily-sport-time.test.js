const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const rootDir = path.resolve(__dirname, '..')
const utilPath = path.join(rootDir, 'utils/clock-sport-time.js')
const pageJsPath = path.join(rootDir, 'pages/clockdaily/clockdaily.js')
const pageJsonPath = path.join(rootDir, 'pages/clockdaily/clockdaily.json')
const pageWxmlPath = path.join(rootDir, 'pages/clockdaily/clockdaily.wxml')
const pageWxssPath = path.join(rootDir, 'pages/clockdaily/clockdaily.wxss')

const clockSportTime = require(utilPath)
const pageSource = fs.readFileSync(pageJsPath, 'utf8')
const pageJsonSource = JSON.parse(fs.readFileSync(pageJsonPath, 'utf8'))
const wxmlSource = fs.readFileSync(pageWxmlPath, 'utf8')
const wxssSource = fs.readFileSync(pageWxssPath, 'utf8')

function createClockDailyHarness(fixedMs) {
  const requests = []
  let chooseImageOpts = null
  let uploadFileOpts = null
  let config
  const app = { globalData: { userId: 42, openId: 'openid-42' } }

  class FakeDate extends Date {
    constructor(...args) {
      if (args.length === 0) {
        super(fixedMs)
      } else {
        super(...args)
      }
    }
    static now() {
      return fixedMs
    }
  }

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
      if (name === '../../utils/clock-sport-time.js') {
        return clockSportTime
      }
      return require(path.resolve(path.dirname(pageJsPath), name))
    },
    wx: {
      canIUse: () => false,
      hideShareMenu: () => {},
      showToast: () => {},
      showModal: () => {},
      redirectTo: () => {},
      switchTab: () => {},
      requestSubscribeMessage: () => {},
      chooseImage: opts => {
        chooseImageOpts = opts
      },
      uploadFile: opts => {
        uploadFileOpts = opts
      }
    },
    Date: FakeDate,
    setTimeout,
    clearTimeout,
    console,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON
  }

  vm.runInNewContext(pageSource, sandbox, { filename: pageJsPath })
  const page = Object.assign({}, config, {
    data: JSON.parse(JSON.stringify(config.data)),
    setData(patch, cb) {
      Object.assign(this.data, patch)
      if (typeof cb === 'function') cb()
    }
  })

  return {
    page,
    requests,
    getChooseImageOpts: () => chooseImageOpts,
    getUploadFileOpts: () => uploadFileOpts
  }
}

test('clock-sport-time: 未识别时默认返回当前日期与时间，已识别格式准确解析', () => {
  const fixedNow = new Date(2026, 10, 14, 7, 5) // 2026-11-14 07:05

  assert.deepEqual(clockSportTime.formatCurrentSportTime(fixedNow), {
    sportDate: '2026-11-14',
    sportTimePart: '07:05',
    date: '2026-11-14 07:05',
    recognized: false
  })

  for (const emptyVal of [undefined, null, '', '   ', 'null', 'undefined', '未识别', '2026-02-30 07:30']) {
    const resolved = clockSportTime.resolveSportTimeState(emptyVal, fixedNow)
    assert.deepEqual(resolved, {
      sportDate: '2026-11-14',
      sportTimePart: '07:05',
      date: '2026-11-14 07:05',
      recognized: false
    })
  }

  assert.deepEqual(clockSportTime.resolveSportTimeState('2026-09-30 07:30', fixedNow), {
    sportDate: '2026-09-30',
    sportTimePart: '07:30',
    date: '2026-09-30 07:30',
    recognized: true
  })

  assert.deepEqual(clockSportTime.resolveSportTimeState('2026/9/5 8:05:19', fixedNow), {
    sportDate: '2026-09-05',
    sportTimePart: '08:05',
    date: '2026-09-05 08:05',
    recognized: true
  })

  assert.deepEqual(clockSportTime.resolveSportTimeState('2026年10月3日', fixedNow), {
    sportDate: '2026-10-03',
    sportTimePart: '07:05',
    date: '2026-10-03 07:05',
    recognized: true
  })

  assert.deepEqual(clockSportTime.resolveSportTimeState('09-30 06:45', fixedNow), {
    sportDate: '2026-09-30',
    sportTimePart: '06:45',
    date: '2026-09-30 06:45',
    recognized: true
  })

  assert.deepEqual(clockSportTime.resolveSportTimeState('06:18', fixedNow), {
    sportDate: '2026-11-14',
    sportTimePart: '06:18',
    date: '2026-11-14 06:18',
    recognized: true
  })

  assert.deepEqual(clockSportTime.resolveSportTimeState('2026/11/16 周一 17:30', fixedNow), {
    sportDate: '2026-11-16',
    sportTimePart: '17:30',
    date: '2026-11-16 17:30',
    recognized: true
  })

  assert.deepEqual(clockSportTime.resolveSportTimeState('11月16日 下午 5:30', fixedNow), {
    sportDate: '2026-11-16',
    sportTimePart: '17:30',
    date: '2026-11-16 17:30',
    recognized: true
  })

  assert.deepEqual(clockSportTime.resolveSportTimeState('运动时间：2026-11-16 07:30', fixedNow), {
    sportDate: '2026-11-16',
    sportTimePart: '07:30',
    date: '2026-11-16 07:30',
    recognized: true
  })

  assert.deepEqual(clockSportTime.mergePickedSportDate('2026-10-08', '07:05', fixedNow), {
    sportDate: '2026-10-08',
    sportTimePart: '07:05',
    date: '2026-10-08 07:05'
  })

  assert.deepEqual(clockSportTime.mergePickedSportTime('2026-10-08', '18:20', fixedNow), {
    sportDate: '2026-10-08',
    sportTimePart: '18:20',
    date: '2026-10-08 18:20'
  })
})

test('clockdaily WXML/WXSS: 运动时间改为日期与时间选择器样式，且自定义配速组件不覆盖原生 picker', () => {
  assert.equal(pageJsonSource.usingComponents.picker, undefined)
  assert.equal(pageJsonSource.usingComponents['speed-picker'], '/components/picker/picker')
  assert.match(wxmlSource, /<speed-picker[\s\S]*isShowPicker="\{\{isShow_03\}\}"/)
  assert.match(wxmlSource, /<picker[^>]*mode="date"[^>]*value="\{\{sportDate\}\}"[^>]*bindchange="onSportDateChange"/)
  assert.match(wxmlSource, /<picker[^>]*mode="time"[^>]*value="\{\{sportTimePart\}\}"[^>]*bindchange="onSportTimeChange"/)
  assert.match(wxmlSource, /record-cal-icon/)
  assert.equal(/<input[^>]*name="date"/.test(wxmlSource), false)

  assert.match(wxssSource, /\.record-picker-chip\s*\{/)
  assert.match(wxssSource, /\.record-cal-icon\s*\{/)
  assert.match(wxssSource, /\.record-datetime-group\s*\{/)
  assert.match(wxssSource, /\.record-submit\s*\{[^}]*position:\s*fixed[^}]*bottom:\s*calc\(24rpx \+ env\(safe-area-inset-bottom\)\)/)
  assert.match(wxssSource, /\.record-submit\s+\.record-action[\s\S]*width:\s*100%/)
  assert.match(wxssSource, /\.record-submit\s+\.record-action[\s\S]*border-radius:\s*50rpx/)
  assert.match(wxssSource, /\.record-submit\s+\.record-action[\s\S]*box-shadow:\s*0 12rpx 36rpx rgba\(11, 80, 59, 0\.16\)/)
})

test('clockdaily page: onLoad 默认填充当前日期时间，未识别回落当前值，手动选择可保存提交', () => {
  const fixedMs = new Date(2026, 10, 14, 9, 8).getTime() // 2026-11-14 09:08
  const { page, requests, getChooseImageOpts, getUploadFileOpts } = createClockDailyHarness(fixedMs)

  page.onLoad({})
  assert.equal(page.data.sportDate, '2026-11-14')
  assert.equal(page.data.sportTimePart, '09:08')
  assert.equal(page.data.date, '2026-11-14 09:08')

  // 上传截图但 OCR 未识别出 date（空字符串）
  page.uploadAction()
  getChooseImageOpts().success({ tempFilePaths: ['/tmp/1.jpg'] })
  getUploadFileOpts().success({
    data: JSON.stringify({
      data: {
        img: 'https://cdn.test/1.jpg',
        speed: "05'30\"",
        distance: '5.2',
        time: '00:28:36',
        energy: '320',
        date: ''
      }
    })
  })
  assert.equal(page.data.speed, '5′30″')
  assert.equal(page.data.sportDate, '2026-11-14')
  assert.equal(page.data.sportTimePart, '09:08')
  assert.equal(page.data.date, '2026-11-14 09:08')

  // 上传截图但 OCR 无 speed 也无 date：其它字段可回填，运动时间仍保持默认当前值
  page.uploadAction()
  getChooseImageOpts().success({ tempFilePaths: ['/tmp/2.jpg'] })
  getUploadFileOpts().success({
    data: JSON.stringify({
      data: {
        img: 'https://cdn.test/2.jpg',
        distance: '8.0'
      }
    })
  })
  assert.equal(page.data.distance, '8.0')
  assert.equal(page.data.sportDate, '2026-11-14')
  assert.equal(page.data.sportTimePart, '09:08')

  // 上传截图且 OCR 识别出有效日期时间：自动填入识别值
  page.uploadAction()
  getChooseImageOpts().success({ tempFilePaths: ['/tmp/3.jpg'] })
  getUploadFileOpts().success({
    data: JSON.stringify({
      data: {
        img: 'https://cdn.test/3.jpg',
        speed: "06'00\"",
        distance: '10.0',
        date: '2026-10-01 06:15'
      }
    })
  })
  assert.equal(page.data.sportDate, '2026-10-01')
  assert.equal(page.data.sportTimePart, '06:15')
  assert.equal(page.data.date, '2026-10-01 06:15')

  // 用户手动通过选择器修改日期和时间
  page.onSportDateChange({ detail: { value: '2026-11-12' } })
  page.onSportTimeChange({ detail: { value: '19:45' } })
  assert.equal(page.data.sportDate, '2026-11-12')
  assert.equal(page.data.sportTimePart, '19:45')
  assert.equal(page.data.date, '2026-11-12 19:45')

  // 若重新上传了一张未能识别日期的图，不应覆盖用户手动选中的日期时间
  page.uploadAction()
  getChooseImageOpts().success({ tempFilePaths: ['/tmp/4.jpg'] })
  getUploadFileOpts().success({
    data: JSON.stringify({
      data: {
        img: 'https://cdn.test/4.jpg',
        date: null
      }
    })
  })
  assert.equal(page.data.date, '2026-11-12 19:45')

  // 提交表单时 sportTime 带上组合后的完整日期时间
  page.submit({
    detail: {
      value: {
        distance: '10.0',
        time: '01:00:00',
        energy: '620'
      }
    }
  })
  const submitReq = requests.find(r => r.url === 'user/uploadsport')
  assert.ok(submitReq)
  assert.equal(submitReq.data.sportTime, '2026-11-12 19:45')
})
