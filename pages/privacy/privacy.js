// pages/privacy/privacy.js
const playPageMotion = require('../../utils/page-motion.js')

Page({
  data: {
    pageMotion: false
  },

  onShow: function() {
    playPageMotion(this)
  },

  goBack: function() {
    const pages = getCurrentPages()
    if (pages && pages.length > 1) {
      wx.navigateBack({ delta: 1 })
    } else {
      wx.switchTab({ url: '/pages/mydata/mydata' })
    }
  }
})
