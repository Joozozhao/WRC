const util = require('../../utils/util.js')
const archive = require('../../utils/marathon-records.js')
const proof = require('../../utils/marathon-proof.js')
const app = getApp()

const PROJECT_OPTIONS = [
  { label: '全程', value: '全程马拉松' },
  { label: '半程', value: '半程马拉松' },
  { label: '其他', value: '其他项目' }
]
const MAX_SCORE_HOURS = 6
const MAX_SCORE_MINUTES = 59
const MAX_SCORE_SECONDS = 59

function pad2(num) {
  return num < 10 ? '0' + num : String(num)
}

function buildScoreColumn(max, suffix) {
  const items = []
  for (let i = 0; i <= max; i += 1) {
    items.push(pad2(i) + suffix)
  }
  return items
}

function buildScorePickerRange() {
  return [
    buildScoreColumn(MAX_SCORE_HOURS, '时'),
    buildScoreColumn(MAX_SCORE_MINUTES, '分'),
    buildScoreColumn(MAX_SCORE_SECONDS, '秒')
  ]
}

function clampScoreUnit(value, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Math.min(max, Math.max(0, Math.floor(n)))
}

function normalizePickerValue(value) {
  const arr = Array.isArray(value) ? value : []
  return [
    clampScoreUnit(arr[0], MAX_SCORE_HOURS),
    clampScoreUnit(arr[1], MAX_SCORE_MINUTES),
    clampScoreUnit(arr[2], MAX_SCORE_SECONDS)
  ]
}

function pickerValueToScore(pickerValue) {
  const [hours, mins, secs] = normalizePickerValue(pickerValue)
  if (hours === 0 && mins === 0 && secs === 0) return ''
  return pad2(hours) + ':' + pad2(mins) + ':' + pad2(secs)
}

function scoreToPickerValue(score) {
  const normalized = archive.normalizeFinishTime(score)
  if (!normalized) return [0, 0, 0]
  return normalizePickerValue(normalized.split(':'))
}

function parsePickedScoreEvent(e) {
  const pickerValue = normalizePickerValue(e && e.detail ? e.detail.value : null)
  const score = pickerValueToScore(pickerValue)
  if (!score) {
    wx.showToast({ title: '完赛成绩不能为 00:00:00', icon: 'none' })
    return null
  }
  return { score, pickerValue }
}

function todayDateString(now = new Date()) {
  const y = now.getFullYear()
  const m = now.getMonth() + 1
  const d = now.getDate()
  return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d)
}

Page({
  data: {
    userId: 0,
    localFilePath: '',
    imagePreview: '',
    checkinLocalPath: '',
    portraitLocalPath: '',
    uploadHint: '',
    uploading: false,
    marathonName: '',
    projectType: '全程马拉松',
    customProject: '',
    projectOptions: PROJECT_OPTIONS,
    eventsType: '',
    playingTime: '',
    scorePickerRange: buildScorePickerRange(),
    accurateScore: '',
    accurateScorePickerValue: [0, 0, 0],
    gunshotScore: '',
    gunshotScorePickerValue: [0, 0, 0],
    isPb: false,
    saving: false
  },

  onLoad(options = {}) {
    const userId = Number(options.id || proof.currentUserId(app))
    this.setData({
      userId: proof.isOwner(app, userId) ? userId : 0,
      playingTime: todayDateString()
    })
  },

  onUnload() {
    this._disposed = true
    if (this._recognizing) wx.hideLoading()
  },

  goLogin() {
    util.performLogin({
      app,
      onSuccess: auth => {
        if (!this._disposed) this.setData({ userId: Number(auth && auth.userId) || 0 })
      }
    })
  },

  async uploadAction() {
    const { userId, uploading, saving } = this.data
    if (uploading || saving) return
    if (!proof.isOwner(app, userId)) {
      wx.showToast({ title: '请先登录小程序', icon: 'none' })
      return
    }

    this.setData({ uploading: true })
    try {
      const localFilePath = await proof.chooseImage(app, userId, ['album', 'camera'])
      if (!localFilePath || this._disposed || !proof.isOwner(app, userId)) return
      this._certificate = null
      this.setData({ localFilePath, imagePreview: localFilePath, uploadHint: '' })
      wx.showLoading({ title: '正在上传证书…', mask: true })
      this._recognizing = true
      const certificate = await proof.uploadImage(app, userId, localFilePath).catch(() => null)
      if (this._disposed || !proof.isOwner(app, userId)) return
      this._certificate = certificate
      if (!certificate) {
        this.setData({ uploadHint: '暂时无法上传证书。手动填写成绩后，可将证书和成绩保存到本机。' })
        return
      }

      const patch = {}
      if (certificate.marathon_name) patch.marathonName = certificate.marathon_name
      if (certificate.project_type) {
        const standardProject = certificate.project_type === '全程马拉松' || certificate.project_type === '半程马拉松'
        patch.projectType = standardProject ? certificate.project_type : '其他项目'
        patch.customProject = standardProject ? '' : certificate.project_type
      }
      if (certificate.events_type) patch.eventsType = certificate.events_type
      if (certificate.playing_time) patch.playingTime = certificate.playing_time
      if (certificate.accurate_score) {
        patch.accurateScore = certificate.accurate_score
        patch.accurateScorePickerValue = scoreToPickerValue(certificate.accurate_score)
      }
      if (certificate.gunshot_score) {
        patch.gunshotScore = certificate.gunshot_score
        patch.gunshotScorePickerValue = scoreToPickerValue(certificate.gunshot_score)
      } else if (patch.accurateScorePickerValue && !this.data.gunshotScore) {
        patch.gunshotScorePickerValue = patch.accurateScorePickerValue.slice()
      }
      if (certificate.is_pb !== undefined) patch.isPb = certificate.is_pb === 1
      if (!Object.keys(patch).length) {
        patch.uploadHint = '证书已上传，未返回识别结果。请手动填写赛事信息和完赛成绩。'
      } else if (!certificate.marathon_name || !(certificate.accurate_score || certificate.gunshot_score)) {
        patch.uploadHint = '请补全未识别的赛事信息和成绩。'
      }
      this.setData({ ...patch, imagePreview: certificate.img || localFilePath })
    } catch (error) {
      if (!this._disposed) proof.reportImageError(error, '无法选择证书图片，请重试')
    } finally {
      if (!this._disposed) {
        if (this._recognizing) wx.hideLoading()
        this._recognizing = false
        this.setData({ uploading: false })
      }
    }
  },

  deleteImage() {
    if (this.data.uploading || this.data.saving) return
    this._certificate = null
    this.setData({ localFilePath: '', imagePreview: '', uploadHint: '' })
  },

  async chooseExtraPhoto(e) {
    const type = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.type
    if (!proof.isExtraPhotoType || !proof.isExtraPhotoType(type) || this.data.uploading || this.data.saving) return
    const { userId } = this.data
    if (!proof.isOwner(app, userId)) {
      wx.showToast({ title: '请先登录小程序', icon: 'none' })
      return
    }
    try {
      const filePath = await proof.chooseImage(app, userId, ['album', 'camera'])
      if (!filePath || this._disposed || !proof.isOwner(app, userId)) return
      const field = type === 'checkin' ? 'checkinLocalPath' : 'portraitLocalPath'
      this.setData({ [field]: filePath })
    } catch (error) {
      if (!this._disposed) proof.reportImageError(error, '无法选择照片，请重试')
    }
  },

  removeExtraPhoto(e) {
    if (this.data.uploading || this.data.saving) return
    const type = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.type
    if (type === 'checkin') this.setData({ checkinLocalPath: '' })
    else if (type === 'portrait') this.setData({ portraitLocalPath: '' })
  },

  previewExtraPhoto(e) {
    const type = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.type
    const path = type === 'checkin' ? this.data.checkinLocalPath : this.data.portraitLocalPath
    if (path) proof.previewImage(path)
  },

  onPreviewError(event) {
    const { imagePreview, localFilePath } = this.data
    if (localFilePath && imagePreview !== localFilePath && event.currentTarget.dataset.source === imagePreview) {
      this.setData({ imagePreview: localFilePath })
    }
  },

  onFieldInput(e) {
    const field = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.field
    if (!field) return
    const val = e && e.detail ? e.detail.value : ''
    this.setData({ [field]: val })
  },

  selectProject(e) {
    const value = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.value
    if (!value) return
    this.setData({ projectType: value })
  },

  onPlayingTimeChange(e) {
    const value = e && e.detail ? e.detail.value : ''
    if (!value) return
    this.setData({ playingTime: value })
  },

  onAccurateScoreChange(e) {
    const picked = parsePickedScoreEvent(e)
    if (!picked) return
    const patch = {
      accurateScore: picked.score,
      accurateScorePickerValue: picked.pickerValue
    }
    if (!this.data.gunshotScore) {
      patch.gunshotScorePickerValue = picked.pickerValue.slice()
    }
    this.setData(patch)
  },

  onGunshotScoreChange(e) {
    const picked = parsePickedScoreEvent(e)
    if (!picked) return
    this.setData({
      gunshotScore: picked.score,
      gunshotScorePickerValue: picked.pickerValue
    })
  },

  clearAccurateScore() {
    const patch = {
      accurateScore: '',
      accurateScorePickerValue: [0, 0, 0]
    }
    if (!this.data.gunshotScore) {
      patch.gunshotScorePickerValue = [0, 0, 0]
    }
    this.setData(patch)
  },

  clearGunshotScore() {
    this.setData({
      gunshotScore: '',
      gunshotScorePickerValue: this.data.accurateScore ? this.data.accurateScorePickerValue.slice() : [0, 0, 0]
    })
  },

  togglePb(e) {
    const raw = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.pb
    this.setData({ isPb: raw === '1' || raw === 1 || raw === true })
  },

  async submit(e) {
    const { userId, saving, uploading, localFilePath, checkinLocalPath, portraitLocalPath } = this.data
    if (saving || uploading) return
    if (!proof.isOwner(app, userId)) {
      wx.showToast({ title: '请先登录小程序', icon: 'none' })
      return
    }
    const form = (e && e.detail && e.detail.value) || {}
    if (!localFilePath) {
      wx.showToast({ title: '请先选择成绩证书', icon: 'none' })
      return
    }

    const marathonName = String(form.marathon_name !== undefined ? form.marathon_name : this.data.marathonName).trim()
    if (!marathonName) {
      wx.showToast({ title: '请填写赛事名称', icon: 'none' })
      return
    }

    const rawCustomProject = form.custom_project !== undefined ? form.custom_project : this.data.customProject
    const projectType = this.data.projectType === '其他项目'
      ? (String(rawCustomProject || '').trim() || '其他项目')
      : this.data.projectType

    const playingTime = String(this.data.playingTime || '').trim()
    if (!playingTime) {
      wx.showToast({ title: '请选择比赛日期', icon: 'none' })
      return
    }

    const rawAccurate = String(form.accurate_score !== undefined ? form.accurate_score : this.data.accurateScore).trim()
    const rawGunshot = String(form.gunshot_score !== undefined ? form.gunshot_score : this.data.gunshotScore).trim()
    const accurateScore = archive.normalizeFinishTime(rawAccurate)
    const gunshotScore = archive.normalizeFinishTime(rawGunshot)

    if (rawAccurate && !accurateScore) {
      wx.showToast({ title: '净计时格式应为 HH:MM:SS', icon: 'none' })
      return
    }
    if (rawGunshot && !gunshotScore) {
      wx.showToast({ title: '枪声计时格式应为 HH:MM:SS', icon: 'none' })
      return
    }
    if (!accurateScore && !gunshotScore) {
      wx.showToast({ title: '请至少选择净计时或枪声计时', icon: 'none' })
      return
    }

    const eventsType = String(form.events_type !== undefined ? form.events_type : this.data.eventsType).trim()
    const isPb = this.data.isPb ? 1 : 0
    const id = archive.createLocalRecordId()
    const key = archive.recordKey({ id })
    this.setData({ saving: true })
    try {
      const stored = await proof.storeImage(app, userId, key, localFilePath, this._certificate)
      if (!stored) {
        if (!this._disposed) wx.showToast({ title: '请重新登录后保存', icon: 'none' })
        return
      }
      try {
        if (checkinLocalPath && typeof proof.storeExtraImage === 'function') {
          await proof.storeExtraImage(app, userId, key, 'checkin', checkinLocalPath)
        }
        if (portraitLocalPath && typeof proof.storeExtraImage === 'function') {
          await proof.storeExtraImage(app, userId, key, 'portrait', portraitLocalPath)
        }
        archive.saveLocalRecord(userId, {
          id,
          marathon_name: marathonName,
          project_type: projectType,
          events_type: eventsType,
          playing_time: playingTime,
          accurate_score: accurateScore,
          gunshot_score: gunshotScore,
          is_pb: isPb
        })
      } catch (error) {
        proof.removeImage(app, userId, key)
        if (typeof proof.removeAllExtraImages === 'function') proof.removeAllExtraImages(app, userId, key)
        throw error
      }
      if (this._disposed) return
      wx.showToast({ title: '已保存到本机', icon: 'success' })
      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
      if (pages.length > 1 && typeof wx.navigateBack === 'function') {
        wx.navigateBack({ delta: 1 })
      } else if (typeof wx.redirectTo === 'function') {
        wx.redirectTo({ url: '../results/results?id=' + userId })
      }
    } catch (error) {
      if (!this._disposed) {
        try {
          wx.getFileSystemManager().accessSync(localFilePath)
        } catch (fileError) {
          this._certificate = null
          this.setData({ localFilePath: '', imagePreview: '', uploadHint: '' })
        }
        proof.reportImageError(error, '保存失败，请重试')
      }
    } finally {
      if (!this._disposed) this.setData({ saving: false })
    }
  }
})
