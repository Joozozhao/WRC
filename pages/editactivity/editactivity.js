const util = require("../../utils/util.js")
const {
  saveGroupPhotoOrder,
  applyGroupPhotoOrder,
  reorderList,
  computeDragTransforms,
  hitTestDeleteZone,
  hitTestPhotoSlot,
  parseGroupPhotoUploadResponse
} = require("../../utils/group-photo-order.js")
const app = getApp()
const DEFAULT_GROUP_COVER = '/images/redesign/group-run-default-cover.jpg'
const EMPTY_DRAG_GHOST = { img_url: '', left: -9999, top: -9999, width: 0, height: 0 }

Page({
  data: {
    actyId: 0,
    actyName: "",
    actyType: "团跑",
    startTime: "",
    endTime: "",
    address: "",
    distance: "",
    region: "",
    regionOptions: ["北京", "日照", "其他地区"],
    tempFilePaths: "",
    hasMobile: 0,
    hasPart: 0,
    runCon: false,
    actyMember: [],
    detailPics: [],
    isUploadingPhotos: false,
    isDragging: false,
    dragSourceIndex: -1,
    dragTargetIndex: -1,
    dragTransforms: [],
    isOverDelete: false,
    dragGhostReady: false,
    dragGhost: { img_url: '', left: -9999, top: -9999, width: 0, height: 0 },
    avastars: [],
    runModal: false,
    totalMan: 0,
    selectedUserIds: [],
    isPickerShow: false,
    isPickerRender: false,
    pickerConfig: {
      endDate: true,
      column: "second",
      dateLimit: false,
      initStartTime: "",
      initEndTime: ""
    }
  },

  onLoad(options) {
    const id = options && options.id ? options.id : 0
    this._unloaded = false
    this._dragSession = 0
    this._photoReqSeq = 0
    this._suppressNextTap = false
    this._suppressTapTimer = null
    this.setData({ actyId: id })
    this.initActivity(id)
    this.initActyIn(id)
    this.loadGroupPhotos(id)
  },

  onUnload() {
    this._unloaded = true
    this._dragSession = (this._dragSession || 0) + 1
    this._dragRects = null
    this._dragDeleteRect = null
    this._suppressNextTap = false
    if (this._suppressTapTimer) {
      clearTimeout(this._suppressTapTimer)
      this._suppressTapTimer = null
    }
    if (this.data.isDragging) {
      this._resetDragState()
    }
  },

  initActivity(actyId) {
    util.request("acty/getdetail", "POST", { actyId: actyId }, "加载中...", (res) => {
      if (res && res.data && res.data.success && res.data.data) {
        const d = res.data.data
        const hasMobile = Number(d.has_mobile) === 1 ? 1 : 0
        const hasPart = Number(d.level) === 1 ? 1 : 0
        this.setData({
          region: d.region || "北京",
          actyType: d.acty_type || "团跑",
          actyName: d.acty_name || "",
          startTime: d.start_timestr || "",
          endTime: d.end_timestr || "",
          address: d.address || "",
          distance: d.distance !== undefined ? d.distance : "",
          tempFilePaths: d.acty_img || "",
          hasMobile: hasMobile,
          hasPart: hasPart,
          runCon: hasPart === 1,
          "pickerConfig.initStartTime": d.start_timestr || "",
          "pickerConfig.initEndTime": d.end_timestr || ""
        })
      } else {
        wx.showToast({ title: (res && res.data && res.data.error) || "获取活动失败", icon: "none" })
      }
    })
  },

  selectRegion(e) {
    const r = e.currentTarget.dataset.region
    this.setData({ region: r })
  },

  pickerShow() {
    this.setData({
      isPickerShow: true,
      isPickerRender: true
    })
  },

  pickerHide() {
    this.setData({ isPickerShow: false })
  },

  setPickerTime(e) {
    const data = e.detail
    const startTime = util.dislodgeZero(data.startTime)
    const endTime = util.dislodgeZero(data.endTime)
    this.setData({
      startTime: startTime,
      endTime: endTime
    })
  },

  uploadAction() {
    const that = this
    const chooseFn = wx.chooseMedia || wx.chooseImage
    const isMedia = Boolean(wx.chooseMedia)
    chooseFn({
      count: 1,
      mediaType: ['image'],
      sizeType: ["original", "compressed"],
      sourceType: ["album", "camera"],
      success: (res) => {
        let path = ''
        if (isMedia && res.tempFiles && res.tempFiles[0]) {
          path = res.tempFiles[0].tempFilePath
        } else if (res.tempFilePaths && res.tempFilePaths[0]) {
          path = res.tempFilePaths[0]
        }
        if (!path) return

        wx.showActionSheet({
          itemList: ['裁剪后上传（建议横版）', '直接原图上传'],
          success: (tapRes) => {
            if (tapRes.tapIndex === 0) {
              wx.navigateTo({
                url: "../cropper/cropper?src=" + encodeURIComponent(path)
              })
            } else {
              that.directUploadCover(path)
            }
          },
          fail: (err) => {
            if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) return
            wx.navigateTo({
              url: "../cropper/cropper?src=" + encodeURIComponent(path)
            })
          }
        })
      }
    })
  },

  directUploadCover(filePath) {
    const userId = app.globalData.userId || wx.getStorageSync('userId') || 0
    wx.showLoading({ title: "正在上传封面...", mask: true })
    wx.uploadFile({
      url: "https://applet.51welink.com/sport/acty/uploadimg",
      filePath: filePath,
      name: "file",
      formData: { userId: userId, fileId: "file" },
      success: (ret) => {
        wx.hideLoading()
        try {
          const obj = typeof ret.data === "string" ? JSON.parse(ret.data) : ret.data
          if (obj && obj.success && obj.data && obj.data.img) {
            this.setData({ tempFilePaths: obj.data.img })
            wx.showToast({ title: "封面上传成功", icon: "success" })
            return
          }
        } catch (e) {
          console.error("Direct upload cover parse error", e)
        }
        wx.showToast({ title: "上传失败，请重试", icon: "none" })
      },
      fail: (err) => {
        wx.hideLoading()
        console.error("Direct upload cover failed", err)
        wx.showToast({ title: "网络错误，请重试", icon: "none" })
      }
    })
  },

  deleteCover() {
    this.setData({ tempFilePaths: "" })
  },

  toggleMobile(e) {
    const checked = e.detail.value
    this.setData({ hasMobile: checked ? 1 : 0 })
  },

  toggleGroupRun(e) {
    const checked = e.detail.value
    this.setData({
      hasPart: checked ? 1 : 0,
      runCon: checked
    })
  },

  openMemberModal() {
    util.request("acty/getactyuser", "POST", {
      actyId: this.data.actyId,
      userId: app.globalData.userId || 0,
      level: "",
      distance: 1,
      userName: "",
      mobile: ""
    }, "读取成员中...", (res) => {
      if (res && res.data && res.data.success && Array.isArray(res.data.data)) {
        const raw = res.data.data
        const selected = this.data.actyMember.map(m => String(m.id))
        const list = raw.map(item => {
          return Object.assign({}, item, {
            checked: selected.includes(String(item.id))
          })
        })
        this.setData({
          avastars: list,
          runModal: true,
          totalMan: selected.length,
          selectedUserIds: selected
        })
      } else {
        wx.showToast({ title: "暂无报名成员", icon: "none" })
      }
    })
  },

  closeMemberModal() {
    this.setData({ runModal: false })
  },

  checkboxChangeMember(e) {
    const values = e.detail.value
    this.setData({
      selectedUserIds: values,
      totalMan: values.length
    })
  },

  confirmMembers() {
    const userIdsStr = this.data.selectedUserIds.join(",")
    util.request("acty/updatejoinstate", "POST", {
      userIds: userIdsStr,
      actyId: this.data.actyId
    }, "保存中...", () => {
      this.initActyIn(this.data.actyId)
      this.setData({ runModal: false })
      wx.showToast({ title: "已更新聚跑成员", icon: "none" })
    })
  },

  initActyIn(actyId) {
    util.request("acty/getclickuser", "POST", { actyId: actyId }, "", (res) => {
      if (res && res.data && res.data.success && Array.isArray(res.data.data)) {
        this.setData({
          actyMember: res.data.data,
          totalMan: res.data.data.length
        })
      }
    })
  },

  loadGroupPhotos(actyId, cb) {
    const reqSeq = (this._photoReqSeq || 0) + 1
    this._photoReqSeq = reqSeq
    util.request("acty/getactyimgs", "POST", { actyId: actyId }, "", (res) => {
      if (this._unloaded || reqSeq !== this._photoReqSeq) return
      if (res && res.data && res.data.success) {
        const raw = Array.isArray(res.data.data) ? res.data.data : []
        const clean = raw.filter(item => item && item.img_url)
        const ordered = applyGroupPhotoOrder(actyId, clean)
        saveGroupPhotoOrder(actyId, ordered)
        this.setData({ detailPics: ordered }, () => {
          if (typeof cb === 'function') cb(true, ordered)
        })
        return
      }
      if (typeof cb === 'function') cb(false, this.data.detailPics)
    }, () => {
      if (this._unloaded || reqSeq !== this._photoReqSeq) return
      if (typeof cb === 'function') cb(false, this.data.detailPics)
    })
  },

  uploadGroupPhoto() {
    if (this.data.isUploadingPhotos || this.data.isDragging) return
    const actyId = this.data.actyId
    const chooseFn = wx.chooseMedia || wx.chooseImage
    if (typeof chooseFn !== 'function') {
      wx.showToast({ title: "当前微信版本暂不支持选择照片", icon: "none" })
      return
    }
    const isMedia = Boolean(wx.chooseMedia)
    chooseFn({
      count: isMedia ? 20 : 9,
      mediaType: ['image'],
      sizeType: ["original", "compressed"],
      sourceType: ["album", "camera"],
      success: (res) => {
        let filePaths = []
        if (isMedia && Array.isArray(res.tempFiles)) {
          filePaths = res.tempFiles
            .map(item => item && item.tempFilePath)
            .filter(Boolean)
        } else if (Array.isArray(res.tempFilePaths)) {
          filePaths = res.tempFilePaths.filter(Boolean)
        }
        if (!filePaths.length) return
        this.uploadGroupPhotosBatch(actyId, filePaths)
      }
    })
  },

  /**
   * 顺序上传选中的多张照片，保证写入服务端与展示顺序一致且不触发并发上限
   */
  uploadGroupPhotosBatch(actyId, filePaths) {
    const queue = Array.isArray(filePaths) ? filePaths.filter(Boolean) : []
    const total = queue.length
    if (!total) return

    let successCount = 0
    let failCount = 0
    this.setData({ isUploadingPhotos: true })

    const finishBatch = () => {
      wx.hideLoading()
      if (this._unloaded) return
      this.setData({ isUploadingPhotos: false })
      if (successCount > 0) {
        this.loadGroupPhotos(actyId, () => {
          if (this._unloaded) return
          if (failCount === 0) {
            wx.showToast({
              title: total > 1 ? "成功上传 " + successCount + " 张照片" : "上传成功",
              icon: "success"
            })
          } else {
            wx.showToast({
              title: "成功 " + successCount + " 张，失败 " + failCount + " 张",
              icon: "none",
              duration: 2500
            })
          }
        })
      } else {
        wx.showToast({ title: "上传失败，请重试", icon: "none" })
      }
    }

    const uploadNext = (idx) => {
      if (this._unloaded) {
        wx.hideLoading()
        return
      }
      if (idx >= total) {
        finishBatch()
        return
      }
      wx.showLoading({
        title: total > 1 ? "正在上传 " + (idx + 1) + "/" + total : "正在上传照片...",
        mask: true
      })
      wx.uploadFile({
        url: "https://applet.51welink.com/sport/acty/uploadactyimg",
        filePath: queue[idx],
        name: "file",
        formData: { actyId: actyId, fileId: "file" },
        success: (uploadRes) => {
          const parsed = parseGroupPhotoUploadResponse(uploadRes)
          if (parsed) {
            successCount += 1
          } else {
            failCount += 1
          }
          uploadNext(idx + 1)
        },
        fail: (err) => {
          console.error("Upload photo failed", err)
          failCount += 1
          uploadNext(idx + 1)
        }
      })
    }

    uploadNext(0)
  },

  previewGroupPhoto(e) {
    if (this.data.isDragging || this._suppressNextTap) return
    const currentUrl = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.url
    const urls = (this.data.detailPics || []).map(item => item && item.img_url).filter(Boolean)
    if (!urls.length) return
    const viewer = typeof this.selectComponent === 'function' ? this.selectComponent('#imageViewer') : null
    if (viewer && typeof viewer.open === 'function') {
      viewer.open(urls, currentUrl || urls[0], { mode: 'card', title: '活动合影' })
      return
    }
    if (typeof wx.previewImage === 'function') {
      wx.previewImage({ current: currentUrl || urls[0], urls: urls })
    }
  },

  startPhotoDrag(payload) {
    const list = this.data.detailPics || []
    const index = payload && Number.isInteger(Number(payload.index)) ? Number(payload.index) : -1
    if (this.data.isUploadingPhotos || index < 0 || index >= list.length) {
      return
    }

    this._dragSession = (this._dragSession || 0) + 1
    const session = this._dragSession
    if (this._suppressTapTimer) {
      clearTimeout(this._suppressTapTimer)
      this._suppressTapTimer = null
    }
    // 拖拽结束后短时屏蔽 tap，防止松手触发图片预览
    this._suppressNextTap = true
    this._dragRects = null
    this._dragDeleteRect = null
    this._latestDragPoint = {
      clientX: Number(payload.clientX),
      clientY: Number(payload.clientY)
    }

    if (typeof wx.vibrateShort === 'function') {
      wx.vibrateShort({ type: 'medium', fail: () => {} })
    }

    this.setData({
      isDragging: true,
      dragSourceIndex: index,
      dragTargetIndex: index,
      dragTransforms: new Array(list.length).fill(''),
      isOverDelete: false,
      dragGhostReady: false,
      dragGhost: Object.assign({}, EMPTY_DRAG_GHOST, {
        img_url: (list[index] && list[index].img_url) || ''
      })
    })

    if (typeof wx.createSelectorQuery !== 'function') return
    const query = wx.createSelectorQuery()
    query.selectAll('#photoGrid .photo-item').boundingClientRect()
    query.select('#photoDeleteZone').boundingClientRect()
    query.exec((res) => {
      if (this._unloaded || session !== this._dragSession || !this.data.isDragging) return
      const rects = Array.isArray(res && res[0]) ? res[0] : []
      const deleteRect = res && res[1] ? res[1] : null
      this._dragDeleteRect = deleteRect

      const sourceRect = rects[index]
      if (!sourceRect || rects.length !== (this.data.detailPics || []).length) {
        return
      }
      this._dragRects = rects
      this.setData({
        dragGhostReady: true,
        dragGhost: {
          img_url: (this.data.detailPics[index] && this.data.detailPics[index].img_url) || '',
          left: sourceRect.left,
          top: sourceRect.top,
          width: sourceRect.width,
          height: sourceRect.height
        }
      })

      if (this._latestDragPoint && Number.isFinite(this._latestDragPoint.clientX) && Number.isFinite(this._latestDragPoint.clientY)) {
        this._updateDragPosition(this._latestDragPoint.clientX, this._latestDragPoint.clientY)
      }
    })
  },

  movePhotoDrag(payload) {
    if (!this.data.isDragging || !payload) return
    const clientX = Number(payload.clientX)
    const clientY = Number(payload.clientY)
    if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return
    this._latestDragPoint = { clientX, clientY }
    this._updateDragPosition(clientX, clientY)
  },

  _updateDragPosition(clientX, clientY) {
    if (!this.data.isDragging) return
    const sourceIndex = this.data.dragSourceIndex
    const prevTarget = this.data.dragTargetIndex
    const prevOverDelete = this.data.isOverDelete
    const overDelete = hitTestDeleteZone(clientX, clientY, this._dragDeleteRect)

    if (overDelete) {
      if (!prevOverDelete || prevTarget !== sourceIndex) {
        const len = (this.data.detailPics || []).length
        this.setData({
          isOverDelete: true,
          dragTargetIndex: sourceIndex,
          dragTransforms: new Array(len).fill('')
        })
      }
      return
    }

    let nextTarget = prevTarget
    if (this._dragRects && this._dragRects.length) {
      const hitIdx = hitTestPhotoSlot(clientX, clientY, this._dragRects)
      if (hitIdx >= 0) {
        nextTarget = hitIdx
      }
    }

    if (prevOverDelete || nextTarget !== prevTarget) {
      const transforms = this._dragRects
        ? computeDragTransforms(this._dragRects, sourceIndex, nextTarget)
        : []
      this.setData({
        isOverDelete: false,
        dragTargetIndex: nextTarget,
        dragTransforms: transforms
      })
    }
  },

  endPhotoDrag(payload) {
    if (!this.data.isDragging) return
    this._dragSession = (this._dragSession || 0) + 1

    const cancelled = Boolean(payload && payload.cancelled)
    const sourceIndex = this.data.dragSourceIndex
    let targetIndex = this.data.dragTargetIndex
    let overDelete = this.data.isOverDelete

    if (!cancelled && payload) {
      const cx = Number(payload.clientX)
      const cy = Number(payload.clientY)
      if (Number.isFinite(cx) && Number.isFinite(cy)) {
        if (this._dragDeleteRect) {
          overDelete = hitTestDeleteZone(cx, cy, this._dragDeleteRect)
        }
        if (!overDelete && this._dragRects) {
          const hitIdx = hitTestPhotoSlot(cx, cy, this._dragRects)
          if (hitIdx >= 0) targetIndex = hitIdx
        }
      }
    }

    const list = (this.data.detailPics || []).slice()
    const actyId = this.data.actyId
    this._resetDragState()

    this._suppressNextTap = true
    if (this._suppressTapTimer) clearTimeout(this._suppressTapTimer)
    this._suppressTapTimer = setTimeout(() => {
      this._suppressNextTap = false
      this._suppressTapTimer = null
    }, 120)

    if (cancelled) return

    if (overDelete && sourceIndex >= 0 && sourceIndex < list.length) {
      this.deletePhotoAtIndex(sourceIndex)
      return
    }

    if (
      sourceIndex >= 0 &&
      targetIndex >= 0 &&
      sourceIndex !== targetIndex &&
      sourceIndex < list.length &&
      targetIndex < list.length
    ) {
      const nextList = reorderList(list, sourceIndex, targetIndex)
      saveGroupPhotoOrder(actyId, nextList)
      this.setData({ detailPics: nextList })
    }
  },

  _resetDragState() {
    this._dragRects = null
    this._dragDeleteRect = null
    this._latestDragPoint = null
    this.setData({
      isDragging: false,
      dragSourceIndex: -1,
      dragTargetIndex: -1,
      dragTransforms: [],
      isOverDelete: false,
      dragGhostReady: false,
      dragGhost: Object.assign({}, EMPTY_DRAG_GHOST)
    })
  },

  deletePhotoAtIndex(index) {
    const list = (this.data.detailPics || []).slice()
    if (index < 0 || index >= list.length) return
    const target = list[index]
    const deleID = target && target.id
    const actyId = this.data.actyId
    if (deleID === undefined || deleID === null || deleID === '') {
      wx.showToast({ title: "无法删除该照片", icon: "none" })
      return
    }

    wx.showLoading({ title: "删除中...", mask: true })
    util.request("acty/delactyimgs", "POST", { id: deleID }, "", (res) => {
      wx.hideLoading()
      if (this._unloaded) return
      if (res && res.data && res.data.success === false) {
        wx.showToast({ title: (res.data && res.data.error) || "删除失败，请重试", icon: "none" })
        return
      }
      const nextList = list.filter((_, i) => i !== index)
      saveGroupPhotoOrder(actyId, nextList)
      this.setData({ detailPics: nextList })
      wx.showToast({ title: "已删除", icon: "none" })
      this.loadGroupPhotos(actyId)
    }, () => {
      wx.hideLoading()
      if (this._unloaded) return
      wx.showToast({ title: "网络错误，请稍后再试", icon: "none" })
    })
  },

  submit(e) {
    const f = e.detail.value
    const userId = app.globalData.userId || 0

    if (!this.data.region) {
      wx.showToast({ title: "请选择活动地区", icon: "none" })
      return
    }
    if (!f.actyName || !f.actyName.trim()) {
      wx.showToast({ title: "活动名称不能为空", icon: "none" })
      return
    }
    if (!this.data.startTime || !this.data.endTime) {
      wx.showToast({ title: "请设置开始与结束时间", icon: "none" })
      return
    }
    if (!f.address || !f.address.trim()) {
      wx.showToast({ title: "活动地点不能为空", icon: "none" })
      return
    }
    if (!f.distance || isNaN(Number(f.distance))) {
      wx.showToast({ title: "请填写正确的活动距离", icon: "none" })
      return
    }
    const postData = {
      userId: userId,
      actyId: this.data.actyId,
      actyName: f.actyName.trim(),
      actyType: this.data.actyType,
      startTime: this.data.startTime,
      endTime: this.data.endTime,
      address: f.address.trim(),
      region: this.data.region,
      remark: "",
      distance: f.distance,
      actyImg: this.data.tempFilePaths || DEFAULT_GROUP_COVER,
      hasMobile: this.data.hasMobile,
      hasName: 1,
      stype: 0,
      level: this.data.hasPart,
      score: 0
    }

    util.request("acty/save", "POST", postData, "正在保存...", (res) => {
      if (res && res.data && res.data.success) {
        wx.showToast({ title: "修改成功", icon: "success", duration: 1500 })
        setTimeout(() => {
          wx.switchTab({ url: "../activity/activity" })
        }, 1200)
      } else {
        wx.showToast({ title: (res && res.data && res.data.error) || "保存失败", icon: "none" })
      }
    })
  }
})
