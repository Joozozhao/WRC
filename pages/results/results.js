const util = require("../../utils/util.js")
const archive = require("../../utils/marathon-records.js")
const proof = require("../../utils/marathon-proof.js")
const app = getApp()

const MEDIA_SLIDE_CONFIG = {
  certificate: {
    title: '成绩证书',
    subtitle: 'RACE CERTIFICATE',
    label: '成绩证书',
    tip: '长按保存成绩证书到相册',
    removeLabel: '移除证书',
    updateLabel: '更新证书'
  },
  checkin: {
    title: '跑步打卡截图',
    subtitle: 'RUN CHECK-IN',
    label: '打卡截图',
    tip: '长按保存打卡截图到相册',
    removeLabel: '移除打卡',
    updateLabel: '更换打卡'
  },
  portrait: {
    title: '赛场美照',
    subtitle: 'RACE MOMENT',
    label: '赛场美照',
    tip: '长按保存赛场美照到相册',
    removeLabel: '移除美照',
    updateLabel: '更换美照'
  }
}

function buildMissingPhotoAction(record) {
  const missing = []
  if (!record.proofImage) missing.push('certificate')
  if (!record.checkinImage) missing.push('checkin')
  if (!record.portraitImage) missing.push('portrait')
  if (!missing.length) return null
  if (missing.length === 1) {
    const only = missing[0]
    if (only === 'portrait') return { key: 'addPortrait', label: '＋ 赛场美照' }
    if (only === 'checkin') return { key: 'addCheckin', label: '＋ 打卡截图' }
    return { key: 'addCertificate', label: '＋ 成绩证书' }
  }
  return { key: 'addExtra', label: record.proofImage ? '＋ 打卡/美照' : '＋ 补充照片' }
}

Page({
  data: {
    page: 1,
    marathons: [],
    heroAlbum: [],
    syncDate: "",
    dataTotal: 0,
    wholeTotal: 0,
    halfTotal: 0,
    otherTotal: 0,
    loading: false,
    loaded: false,
    loadError: false,
    hasMore: true,
    targetUserId: 0,
    ownArchive: false,
    focusedRecord: '',
    expandedSplits: {},
    busyRecord: ''
  },

  onLoad(options = {}) {
    const userId = Number(options.id || wx.getStorageSync('userId') || app.globalData.userId) || 0
    this._records = []
    this._serverTotals = { total: 0, wholeTotal: 0, halfTotal: 0 }
    this._focusKey = options.record || ''
    if (!/^(?:id|race):/.test(this._focusKey)) {
      try { this._focusKey = decodeURIComponent(this._focusKey) } catch (error) { this._focusKey = '' }
    }
    this.setData({ targetUserId: userId, ownArchive: proof.isOwner(app, userId) })
    this.fetchData(true)
  },

  onShow() {
    const userId = this.data.targetUserId
    const ownerChanged = proof.isOwner(app, userId) !== this.data.ownArchive
    if (ownerChanged || this.data.loaded || (Array.isArray(this._records) && this._records.length > 0) || archive.getLocalRecords(userId).length > 0) {
      this.refreshProofs()
    }
  },

  onUnload() {
    this._disposed = true
  },

  onPullDownRefresh() {
    this.fetchData(true, () => wx.stopPullDownRefresh())
  },

  fetchData(reset, cb) {
    const userId = this.data.targetUserId
    if (reset && userId > 0) this.getMarathonsTotal(userId)
    this.loadMore(reset, cb)
  },

  getMarathonsTotal(userId) {
    util.request("user/marathonsnum", "POST", { userId: userId }, "", (res) => {
      if (!this._disposed && res && res.data && res.data.data) {
        const raw = res.data.data.syncDate || ""
        const syncDate = raw.length >= 10 ? raw.substring(0, 10) : raw
        this._serverTotals = {
          total: Number(res.data.data.total) || 0,
          wholeTotal: Number(res.data.data.wholeTotal) || 0,
          halfTotal: Number(res.data.data.halfTotal) || 0
        }
        const ownArchive = proof.isOwner(app, userId)
        const localRecords = ownArchive ? archive.getLocalRecords(userId) : []
        const summary = archive.summarizeWithLocal(this._serverTotals, localRecords, this._records || [])
        this.setData({
          syncDate: syncDate,
          ...summary
        })
      }
    })
  },

  onReachBottom() {
    if (this.data.hasMore && !this.data.loading && !this.data.loadError) {
      this.loadMore(false)
    }
  },

  retryRecords() {
    this.fetchData(this._retryFromStart)
  },

  async loadMore(reset, cb) {
    if (this.data.loading && !reset) return
    const userId = this.data.targetUserId
    if (!(userId > 0)) {
      this.setData({ loaded: true, hasMore: false })
      if (cb) cb()
      return
    }
    const page = reset ? 1 : this.data.page
    const version = (this._archiveVersion || 0) + 1
    this._archiveVersion = version
    const isCurrent = () => !this._disposed && version === this._archiveVersion
    this.setData({ loading: true, loadError: false })

    try {
      const entries = await archive.loadArchivePage(util.request, userId, page)
      if (!isCurrent()) return
      const previous = reset ? [] : this._records
      this._records = archive.mergeRecords(previous, entries)
      const hasMore = entries.length >= archive.ARCHIVE_PAGE_SIZE && this._records.length > previous.length
      const index = this._focusKey ? this._records.findIndex(record => archive.recordKey(record) === this._focusKey) : -1
      const focusedRecord = index >= 0 ? this._focusKey : this.data.focusedRecord
      if (index >= 0 || !hasMore) this._focusKey = ''

      this.refreshProofs({ page: page + 1, hasMore, focusedRecord, loaded: true, loading: false }, () => {
        if (!isCurrent()) return
        if (index >= 0) {
          const menu = wx.getMenuButtonBoundingClientRect && wx.getMenuButtonBoundingClientRect()
          const headerSpace = menu && menu.bottom > 0 ? menu.bottom + 20 : 92
          wx.pageScrollTo({ selector: '#race-result-' + index, offsetTop: -headerSpace, duration: 260 })
        } else if (this._focusKey && hasMore) this.loadMore(false)
      })
    } catch (error) {
      if (isCurrent()) {
        this._retryFromStart = reset
        this.setData({ loading: false, loaded: true, loadError: true })
      }
    } finally {
      if (cb && isCurrent()) cb()
    }
  },

  refreshProofs(patch = {}, cb) {
    const userId = this.data.targetUserId
    const ownArchive = proof.isOwner(app, userId)
    const serverRecords = Array.isArray(this._records) ? this._records : []
    const localRecords = ownArchive ? archive.getLocalRecords(userId) : []
    const combined = archive.mergeArchiveWithLocal(serverRecords, localRecords)
    const images = proof.getImages(app, userId)
    const extras = typeof proof.getExtraImages === 'function' ? proof.getExtraImages(app, userId) : {}
    const marathons = combined.map(record => {
      const key = archive.recordKey(record)
      return archive.decorateArchiveRecord(record, images[key] || '', extras[key] || null)
    })
    const heroAlbum = archive.buildHeroAlbum(marathons)
    const summary = archive.summarizeWithLocal(this._serverTotals, localRecords, serverRecords)
    this.setData({ ...patch, ...summary, marathons, heroAlbum, ownArchive }, cb)
  },

  openAddCertificate() {
    const userId = this.data.targetUserId || Number(app.globalData && app.globalData.userId) || 0
    if (!(userId > 0)) return
    wx.navigateTo({ url: '../addcertificate/addcertificate?id=' + userId })
  },

  toggleSplits(event) {
    const key = event.currentTarget.dataset.recordKey
    const expanded = this.data.expandedSplits
    this.setData({ expandedSplits: { ...expanded, [key]: !expanded[key] } })
  },

  async addProof(event, useSaved = false) {
    const key = event.currentTarget.dataset.proofKey
    const userId = this.data.targetUserId
    const record = this.data.marathons.find(item => item.proofKey === key)
    if (!proof.isOwner(app, userId) || this.data.busyRecord || !record || !(record.accurate_score || record.gunshot_score || record.proofImage || record.mediaCount > 0)) return false
    this.setData({ busyRecord: key })
    try {
      const saved = await proof.addImage(app, userId, key, { useSaved, allowLocal: !record.proofImage, request: util.request })
      if (saved && !this._disposed) {
        this._records = archive.replaceArchiveCertificate(this._records, key, proof.getImages(app, userId)[key])
        this.refreshProofs()
        proof.reportImageSaved(app, userId, key)
        return true
      }
      return false
    } catch (error) {
      if (!this._disposed) proof.reportImageError(error, '截图上传失败，请重试')
      return false
    } finally {
      if (!this._disposed) this.setData({ busyRecord: '' })
    }
  },

  async addExtraProof(key, type) {
    const userId = this.data.targetUserId
    if (!proof.isOwner(app, userId) || this.data.busyRecord || typeof proof.addExtraImage !== 'function') return false
    this.setData({ busyRecord: key })
    try {
      const saved = await proof.addExtraImage(app, userId, key, type, { sourceType: ['album', 'camera'] })
      if (saved && !this._disposed) {
        this.refreshProofs()
        const label = (MEDIA_SLIDE_CONFIG[type] && MEDIA_SLIDE_CONFIG[type].label) || '照片'
        wx.showToast({ title: label + '已保存', icon: 'success' })
        return true
      }
      return false
    } catch (error) {
      if (!this._disposed) proof.reportImageError(error, '照片保存失败，请重试')
      return false
    } finally {
      if (!this._disposed) this.setData({ busyRecord: '' })
    }
  },

  addMissingPhoto(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.proofKey
    if (!key) return
    this.chooseMissingPhotoAction(key)
  },

  chooseMissingPhotoAction(key) {
    const record = this.data.marathons.find(item => item.proofKey === key)
    const userId = this.data.targetUserId
    if (!record || !proof.isOwner(app, userId) || this.data.busyRecord) return
    const missing = []
    if (!record.proofImage) missing.push({ type: 'certificate', label: '添加成绩证书' })
    if (!record.checkinImage) missing.push({ type: 'checkin', label: '添加跑步打卡截图' })
    if (!record.portraitImage) missing.push({ type: 'portrait', label: '添加赛场美照' })
    if (!missing.length) return
    const runMissing = async targetType => {
      const syntheticEvent = { currentTarget: { dataset: { proofKey: key } } }
      const ok = targetType === 'certificate'
        ? await this.addProof(syntheticEvent)
        : await this.addExtraProof(key, targetType)
      if (ok && !this._disposed) {
        this.openProof(syntheticEvent, targetType)
      }
    }
    if (missing.length === 1) {
      runMissing(missing[0].type)
      return
    }
    wx.showActionSheet({
      itemList: missing.map(item => item.label),
      success: ({ tapIndex }) => (!this._disposed && missing[tapIndex]) ? runMissing(missing[tapIndex].type) : undefined
    })
  },

  openCertificateViewer(urls, current, context) {
    const validUrls = (Array.isArray(urls) ? urls : [urls]).filter(Boolean)
    if (!validUrls.length) return
    const target = current && validUrls.includes(current) ? current : validUrls[0]
    const viewer = typeof this.selectComponent === 'function' ? this.selectComponent('#imageViewer') : null
    if (viewer && typeof viewer.open === 'function') {
      const options = {
        mode: 'card',
        title: '成绩证书',
        subtitle: 'RACE CERTIFICATE',
        heightScale: 0.8,
        tip: '长按保存成绩证书到相册'
      }
      if (this.data.ownArchive || proof.isOwner(app, this.data.targetUserId)) {
        options.actions = [
          { key: 'remove', label: '移除证书', variant: 'danger' },
          { key: 'update', label: '更新证书', variant: 'primary' }
        ]
        if (context) options.context = context
      }
      viewer.open(validUrls, target, options)
      return
    }
    if (validUrls.length > 1 && typeof wx.previewImage === 'function') {
      wx.previewImage({ current: target, urls: validUrls, showmenu: true })
      return
    }
    proof.previewImage(target)
  },

  openProof(event, initialType = '') {
    const dataset = (event && event.currentTarget && event.currentTarget.dataset) || {}
    const key = dataset.proofKey
    const targetType = initialType || dataset.mediaType || ''
    const record = this.data.marathons.find(item => item.proofKey === key)
    if (!record) {
      this.refreshProofs()
      return
    }
    const mediaItems = Array.isArray(record.mediaItems) && record.mediaItems.length
      ? record.mediaItems
      : (record.proofImage ? [{ ...MEDIA_SLIDE_CONFIG.certificate, type: 'certificate', url: record.proofImage }] : [])
    if (!mediaItems.length) {
      this.refreshProofs()
      return
    }
    const own = Boolean(this.data.ownArchive || proof.isOwner(app, this.data.targetUserId))
    const addAction = own ? buildMissingPhotoAction(record) : null
    const slides = mediaItems.map(item => {
      const cfg = MEDIA_SLIDE_CONFIG[item.type] || MEDIA_SLIDE_CONFIG.certificate
      const actions = own ? [
        { key: 'remove', label: cfg.removeLabel, variant: 'danger' },
        { key: 'update', label: cfg.updateLabel, variant: 'primary' }
      ].concat(addAction ? [addAction] : []) : []
      return {
        type: item.type,
        label: cfg.label,
        title: cfg.title,
        subtitle: cfg.subtitle,
        tip: cfg.tip,
        actions
      }
    })
    const urls = mediaItems.map(item => item.url)
    let startIdx = targetType ? mediaItems.findIndex(item => item.type === targetType) : 0
    if (startIdx < 0) startIdx = 0
    const startSlide = slides[startIdx]
    const viewer = typeof this.selectComponent === 'function' ? this.selectComponent('#imageViewer') : null
    if (viewer && typeof viewer.open === 'function') {
      const options = {
        mode: 'card',
        title: startSlide.title,
        subtitle: startSlide.subtitle,
        heightScale: 0.8,
        tip: startSlide.tip,
        slides,
        actions: startSlide.actions,
        context: {
          proofKey: key,
          mediaTypes: mediaItems.map(item => item.type),
          fromRecordDeck: true
        }
      }
      viewer.open(urls, urls[startIdx], options)
      return
    }
    if (urls.length > 1 && typeof wx.previewImage === 'function') {
      wx.previewImage({ current: urls[startIdx], urls, showmenu: true })
      return
    }
    proof.previewImage(urls[startIdx])
  },

  openHeroAlbum(event) {
    const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.proofKey
    const album = (Array.isArray(this.data.heroAlbum) ? this.data.heroAlbum : []).filter(item => item && item.proofImage)
    const urls = album.map(item => item.proofImage)
    if (!urls.length) return
    const picked = album.find(item => item.proofKey === key)
    const current = (picked && picked.proofImage) || urls[0]
    this.openCertificateViewer(urls, current, {
      proofKeys: album.map(item => item.proofKey),
      fromHeroAlbum: true
    })
  },

  async onViewerAction(event) {
    const detail = (event && event.detail) || {}
    const ctx = detail.context || {}
    const key = (Array.isArray(ctx.proofKeys) && ctx.proofKeys[detail.currentIndex]) || ctx.proofKey
    if (!key) return
    const photoType = (Array.isArray(ctx.mediaTypes) && ctx.mediaTypes[detail.currentIndex]) || 'certificate'
    const syntheticEvent = { currentTarget: { dataset: { proofKey: key } } }
    const viewer = typeof this.selectComponent === 'function' ? this.selectComponent('#imageViewer') : null
    if (detail.key === 'remove') {
      const onRemoved = () => {
        if (viewer && typeof viewer.close === 'function') viewer.close()
      }
      if (photoType === 'certificate') {
        this.removeProof(syntheticEvent, onRemoved)
      } else {
        this.removeExtraProof(key, photoType, onRemoved)
      }
      return
    }
    if (detail.key === 'update') {
      const ok = photoType === 'certificate'
        ? await this.addProof(syntheticEvent)
        : await this.addExtraProof(key, photoType)
      if (ok && !this._disposed) {
        if (ctx.fromHeroAlbum) {
          this.openHeroAlbum({ currentTarget: { dataset: { proofKey: key } } })
        } else {
          this.openProof(syntheticEvent, photoType)
        }
      }
      return
    }
    if (detail.key === 'addCertificate' || detail.key === 'addCheckin' || detail.key === 'addPortrait') {
      const targetType = detail.key === 'addCertificate' ? 'certificate' : (detail.key === 'addCheckin' ? 'checkin' : 'portrait')
      const ok = targetType === 'certificate'
        ? await this.addProof(syntheticEvent)
        : await this.addExtraProof(key, targetType)
      if (ok && !this._disposed) {
        this.openProof(syntheticEvent, targetType)
      }
      return
    }
    if (detail.key === 'addExtra') {
      this.chooseMissingPhotoAction(key)
    }
  },

  manageProof(event) {
    const key = event.currentTarget.dataset.proofKey
    const userId = this.data.targetUserId
    const record = this.data.marathons.find(item => item.proofKey === key)
    if (!proof.isOwner(app, userId) || this.data.busyRecord || !record) return
    const hasFront = Boolean(record.mediaFrontImage || record.proofImage)
    const actions = []
    if (proof.pendingImage(app, userId, key)) {
      actions.push({ label: '上传这张证书', run: () => this.addProof(event, true) })
    }
    if (hasFront) {
      actions.push({ label: '保存到相册', run: () => this.saveProof(event) })
    }
    actions.push({ label: record.proofImage ? '更换成绩证书' : '添加成绩证书', run: () => this.addProof(event) })
    actions.push({ label: record.checkinImage ? '更换打卡截图' : '添加打卡截图', run: () => this.addExtraProof(key, 'checkin') })
    actions.push({ label: record.portraitImage ? '更换赛场美照' : '添加赛场美照', run: () => this.addExtraProof(key, 'portrait') })

    const hasLocalCert = Boolean(proof.getImages(app, userId)[key])
    const extras = typeof proof.getExtraImages === 'function' ? (proof.getExtraImages(app, userId)[key] || {}) : {}
    const removable = []
    if (hasLocalCert) removable.push({ label: '移除成绩证书', run: () => this.removeProof(event) })
    if (extras.checkin) removable.push({ label: '移除打卡截图', run: () => this.removeExtraProof(key, 'checkin') })
    if (extras.portrait) removable.push({ label: '移除赛场美照', run: () => this.removeExtraProof(key, 'portrait') })
    if (removable.length === 1) {
      actions.push({ label: '移除本机照片', run: removable[0].run })
    } else if (removable.length > 1) {
      actions.push({
        label: '移除本机照片',
        run: () => {
          wx.showActionSheet({
            itemList: removable.map(item => item.label),
            success: ({ tapIndex }) => {
              if (!this._disposed && removable[tapIndex]) removable[tapIndex].run()
            }
          })
        }
      })
    }

    wx.showActionSheet({
      itemList: actions.map(action => action.label),
      success: ({ tapIndex }) => {
        if (!this._disposed && actions[tapIndex]) actions[tapIndex].run()
      }
    })
  },

  async saveProof(event) {
    const key = event.currentTarget.dataset.proofKey
    const userId = this.data.targetUserId
    const record = this.data.marathons.find(item => item.proofKey === key)
    const path = record && (record.mediaFrontImage || record.proofImage)
    if (!path || this.data.busyRecord) return
    this.setData({ busyRecord: key })
    try {
      if (await proof.saveToAlbum(app, userId, path) && !this._disposed) {
        wx.showToast({ title: '已保存到相册', icon: 'success' })
      }
    } catch (error) {
      if (!this._disposed) proof.reportImageError(error, '保存失败，请重试')
    } finally {
      if (!this._disposed) this.setData({ busyRecord: '' })
    }
  },

  removeExtraProof(key, type, onRemoved) {
    const userId = this.data.targetUserId
    const label = (MEDIA_SLIDE_CONFIG[type] && MEDIA_SLIDE_CONFIG[type].label) || '照片'
    const extras = typeof proof.getExtraImages === 'function' ? proof.getExtraImages(app, userId) : {}
    if (this.data.busyRecord || !extras[key] || !extras[key][type] || typeof proof.removeExtraImage !== 'function') return
    wx.showModal({
      title: '移除' + label,
      content: '从本机移除这张' + label + '？',
      confirmText: '移除',
      success: result => {
        if (!result.confirm || this._disposed || this.data.busyRecord || !proof.isOwner(app, userId)) return
        try {
          proof.removeExtraImage(app, userId, key, type)
          this.refreshProofs()
          if (typeof onRemoved === 'function') onRemoved()
        } catch (error) {
          proof.reportImageError(error, '移除失败，请重试')
        }
      }
    })
  },

  removeProof(event, onRemoved) {
    const userId = this.data.targetUserId
    const key = event.currentTarget.dataset.proofKey
    if (this.data.busyRecord || !proof.getImages(app, userId)[key]) return
    wx.showModal({
      title: '从本机移除截图', content: '移除这张截图的本机缓存？',
      confirmText: '移除', success: result => {
        if (!result.confirm || this._disposed || this.data.busyRecord || !proof.isOwner(app, userId)) return
        try {
          proof.removeImage(app, userId, key)
          this.refreshProofs()
          if (typeof onRemoved === 'function') onRemoved()
        } catch (error) {
          proof.reportImageError(error, '移除失败，请重试')
        }
      }
    })
  }
})
