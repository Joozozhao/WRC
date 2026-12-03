function resolveSlideMeta(slides, idx, base) {
  const slide = Array.isArray(slides) && slides[idx] && typeof slides[idx] === 'object' ? slides[idx] : null
  return {
    title: slide && typeof slide.title === 'string' ? slide.title : base.title,
    subtitle: slide && typeof slide.subtitle === 'string' && slide.subtitle ? slide.subtitle : base.subtitle,
    tipText: slide && typeof slide.tip === 'string' ? slide.tip : base.tipText,
    actions: slide && Array.isArray(slide.actions) ? slide.actions : base.actions
  }
}

Component({
  data: {
    visible: false,
    urls: [],
    slides: [],
    currentIndex: 0,
    statusBarHeight: 20,
    topbarHeight: 84,
    mode: 'fullscreen',
    title: '',
    subtitle: 'TRACK PROOF',
    tipText: '',
    actions: [],
    actionContext: null,
    bodyMaxPx: 0,
    bodyScale: 1,
    bodyHeightPx: 0,
    bodyHeightStyle: '',
    maxBodyHeightPx: 0,
    imageHeights: {},
    bodyScroll: false
  },
  lifetimes: {
    attached: function () {
      const system = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
      const statusBarHeight = system.statusBarHeight || 20
      const windowHeight = system.windowHeight || 800
      const windowWidth = system.windowWidth || 375
      // 72vh 且不超过 1040rpx
      const maxByVh = windowHeight * 0.72
      const maxByRpx = (1040 * windowWidth) / 750
      const maxBodyHeightPx = Math.round(Math.min(maxByVh, maxByRpx))
      this.setData({
        statusBarHeight: statusBarHeight,
        topbarHeight: statusBarHeight + 54,
        maxBodyHeightPx: maxBodyHeightPx
      })
    }
  },
  methods: {
    open: function (urls, current, options) {
      const list = (Array.isArray(urls) ? urls : [urls]).filter(url => typeof url === 'string' && url)
      if (!list.length) return
      let index = list.indexOf(current)
      if (index < 0) index = 0
      const opts = options || {}
      const baseMax = this.data.maxBodyHeightPx || 0
      const scale = typeof opts.heightScale === 'number' && opts.heightScale > 0 && opts.heightScale < 1 ? opts.heightScale : 1
      const bodyMaxPx = baseMax ? Math.round(baseMax * scale) : 0
      const slides = Array.isArray(opts.slides) ? opts.slides.slice(0, list.length) : []
      const baseMeta = {
        title: typeof opts.title === 'string' ? opts.title : '',
        subtitle: typeof opts.subtitle === 'string' && opts.subtitle ? opts.subtitle : 'TRACK PROOF',
        tipText: typeof opts.tip === 'string' ? opts.tip : '',
        actions: Array.isArray(opts.actions) ? opts.actions : []
      }
      this._baseMeta = baseMeta
      const activeMeta = resolveSlideMeta(slides, index, baseMeta)
      this.setData({
        visible: true,
        urls: list,
        slides: slides,
        currentIndex: index,
        mode: opts.mode === 'card' ? 'card' : 'fullscreen',
        title: activeMeta.title,
        subtitle: activeMeta.subtitle,
        tipText: activeMeta.tipText,
        actions: activeMeta.actions,
        actionContext: opts.context !== undefined ? opts.context : null,
        bodyMaxPx: bodyMaxPx,
        bodyScale: scale,
        bodyHeightPx: bodyMaxPx,
        bodyHeightStyle: scale < 1 && bodyMaxPx ? 'height: ' + bodyMaxPx + 'px;' : '',
        imageHeights: {},
        bodyScroll: scale < 1
      })
    },
    close: function () {
      this.setData({ visible: false })
    },
    syncSlideMeta: function (idx) {
      if (!Array.isArray(this.data.slides) || !this.data.slides.length) return
      const base = this._baseMeta || { title: '', subtitle: 'TRACK PROOF', tipText: '', actions: [] }
      this.setData(resolveSlideMeta(this.data.slides, idx, base))
    },
    onActionTap: function (e) {
      const key = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.actionKey
      if (!key) return
      const urls = this.data.urls || []
      const idx = this.data.currentIndex || 0
      this.triggerEvent('action', {
        key: key,
        context: this.data.actionContext,
        currentIndex: idx,
        currentUrl: urls[idx] || ''
      })
    },
    onTabTap: function (e) {
      const idx = Number(e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.index)
      const count = (this.data.urls || []).length
      if (!Number.isInteger(idx) || idx < 0 || idx >= count || idx === this.data.currentIndex) return
      this.setData({ currentIndex: idx })
      this.syncSlideMeta(idx)
      this.updateBodyHeight(idx)
    },
    onSwiperChange: function (event) {
      const idx = event.detail.current
      this.setData({ currentIndex: idx })
      this.syncSlideMeta(idx)
      this.updateBodyHeight(idx)
    },
    onImageLoad: function (e) {
      if (this.data.mode !== 'card') return
      const idx = e.currentTarget.dataset.index !== undefined ? Number(e.currentTarget.dataset.index) : this.data.currentIndex
      const origW = e.detail.width || 1
      const origH = e.detail.height || 1
      // 卡片宽度为 632rpx - 60rpx padding = 572rpx
      const system = wx.getSystemInfoSync ? wx.getSystemInfoSync() : {}
      const windowWidth = system.windowWidth || 375
      const containerWidthPx = (572 * windowWidth) / 750
      const scaledHeightPx = Math.ceil((origH / origW) * containerWidthPx)
      const heights = Object.assign({}, this.data.imageHeights, { [idx]: scaledHeightPx })
      this.setData({ imageHeights: heights })
      if (idx === this.data.currentIndex) {
        this.updateBodyHeight(idx)
      }
    },
    updateBodyHeight: function (index) {
      const idx = index !== undefined ? index : this.data.currentIndex
      const scaledH = this.data.imageHeights[idx]
      const maxH = this.data.bodyMaxPx || this.data.maxBodyHeightPx || 480
      if (scaledH && scaledH <= maxH) {
        // 图片完整高度不超过最大高度限制时，按图片实际高度 100% 完整展示
        this.setData({
          bodyHeightPx: scaledH,
          bodyHeightStyle: 'height: ' + scaledH + 'px;'
        })
      } else if (this.data.bodyScroll) {
        // 超出最大高度限制时，限制在最大高度内并允许上下滚动查看
        this.setData({
          bodyHeightPx: maxH,
          bodyHeightStyle: 'height: ' + maxH + 'px;'
        })
      } else {
        this.setData({
          bodyHeightPx: maxH,
          bodyHeightStyle: ''
        })
      }
    },
    preventTouchMove: function () {}
  }
})
