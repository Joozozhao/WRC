const { getMarathonById } = require('../../utils/marathon-events.js');

Page({
  data: {
    event: null,
    standalone: false
  },

  onLoad: function (options) {
    const event = getMarathonById(options && options.id);
    this.setData({ event, standalone: getCurrentPages().length === 1 });
    if (event) wx.showShareMenu();
  },

  previewQrCode: function () {
    const event = this.data.event;
    if (!event || !event.qrCode) return;

    const viewer = this.selectComponent('#imageViewer');
    if (viewer && typeof viewer.open === 'function') {
      viewer.open([event.qrCode], event.qrCode, {
        mode: 'fullscreen',
        title: event.shortName + ' · 官方二维码'
      });
      return;
    }
    wx.previewImage({ current: event.qrCode, urls: [event.qrCode] });
  },

  copyChannel: function () {
    const event = this.data.event;
    if (!event || !event.officialChannel || !event.officialSite) return;
    wx.setClipboardData({
      data: event.officialChannel,
      success: () => wx.showToast({ title: '已复制报名通道', icon: 'none' })
    });
  },

  onShareAppMessage: function () {
    const event = this.data.event;
    if (!event) {
      return { title: 'WRC 马拉松预告与报名', path: '/pages/marathon/marathon' };
    }
    return {
      title: event.name + ' · 赛事详情与报名',
      path: '/pages/marathondetail/marathondetail?id=' + encodeURIComponent(event.id)
    };
  }
});
