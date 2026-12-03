// pages/marathon/marathon.js
const playPageMotion = require('../../utils/page-motion.js');
const marathonEvents = require('../../utils/marathon-events.js');
const recommendationModule = require('../../utils/marathon-recommendations.js');
const app = typeof getApp === 'function' ? getApp() : { globalData: {} };
const recommendations = recommendationModule.createService({
  events: marathonEvents.getMarathonEvents('all'),
  wxApi: typeof wx !== 'undefined' ? wx : null
});

const FILTER_OPTIONS = [
  { key: 'all', label: '全部赛事' },
  { key: 'open', label: '正在报名' },
  { key: 'upcoming', label: '即将开启' },
  { key: 'full', label: '全马赛事' },
  { key: 'half', label: '半马赛事' }
];

function detailUrl(id) {
  return '/pages/marathondetail/marathondetail?id=' + encodeURIComponent(id);
}

Page({
  data: {
    pageMotion: false,
    filterOptions: FILTER_OPTIONS,
    activeFilter: 'all',
    events: recommendations.decorate(marathonEvents.getMarathonEvents('all')),
    canManageRecommendations: false,
    recommendationDuty: '',
    recommendationCount: recommendations.defaultState().items.length,
    recommendationLocalOnly: recommendations.localOnly,
    recommendationLoading: false,
    recommendationLoadError: false,
    recommendationPendingId: ''
  },

  onLoad: function (options) {
    this._destroyed = false;
    this._recommendationState = recommendations.defaultState();
    if (typeof wx !== 'undefined' && typeof wx.showShareMenu === 'function') {
      wx.showShareMenu({ withShareTicket: true });
    }
    this.setData({
      events: recommendations.decorate(marathonEvents.getMarathonEvents('all'), this._recommendationState)
    });

    // 已分享过的赛事链接仍会打开对应详情。
    const targetEvent = marathonEvents.getMarathonById(options && options.id);
    if (targetEvent) {
      wx.redirectTo({
        url: detailUrl(targetEvent.id),
        fail: () => wx.showToast({ title: '暂时无法打开赛事详情', icon: 'none' })
      });
    }
  },

  onShow: function () {
    playPageMotion(this);
    this.refreshRecommendationState();
    this.refreshManagePermission();
  },

  onUnload: function () {
    this._destroyed = true;
    this._recommendationLoadVersion = (this._recommendationLoadVersion || 0) + 1;
    this._permissionVersion = (this._permissionVersion || 0) + 1;
    clearTimeout(this._pageMotionStartTimer);
    clearTimeout(this._pageMotionTimer);
  },

  refreshRecommendationState: function () {
    const userId = app.globalData.userId || 0;
    const version = (this._recommendationLoadVersion || 0) + 1;
    this._recommendationLoadVersion = version;
    this.setData({ recommendationLoading: true, recommendationLoadError: false });
    return recommendations.load(userId).then(state => {
      if (this._destroyed || version !== this._recommendationLoadVersion || String(app.globalData.userId || 0) !== String(userId)) return;
      this._recommendationState = state;
      this.setData({
        events: recommendations.decorate(marathonEvents.getMarathonEvents(this.data.activeFilter), state),
        recommendationCount: state.items.length,
        recommendationLocalOnly: state.localOnly,
        recommendationLoading: false
      });
    }).catch(() => {
      if (this._destroyed || version !== this._recommendationLoadVersion) return;
      this._recommendationState = null;
      this.setData({ recommendationLoading: false, recommendationLoadError: true });
    });
  },

  refreshManagePermission: function () {
    const userId = app.globalData.userId || 0;
    const version = (this._permissionVersion || 0) + 1;
    this._permissionVersion = version;
    this.setData({ canManageRecommendations: false, recommendationDuty: '' });
    if (!(Number(userId) > 0)) return;
    require('../../utils/util.js').request('user/get', 'POST', { id: userId }, '', res => {
      if (this._destroyed || version !== this._permissionVersion || String(app.globalData.userId || 0) !== String(userId)) return;
      const body = res && res.data;
      const duty = body && body.success && body.data ? body.data.duty : '';
      const canManage = recommendationModule.hasAdminDuty(duty);
      this.setData({ canManageRecommendations: canManage, recommendationDuty: canManage ? duty : '' });
    });
  },

  toggleRecommendation: async function (e) {
    const userId = app.globalData.userId || 0;
    if (!this.data.canManageRecommendations || !recommendationModule.hasAdminDuty(this.data.recommendationDuty)) {
      wx.showToast({ title: '仅管理员可设置首页推荐', icon: 'none' });
      return;
    }
    if (this.data.recommendationLoading || this.data.recommendationPendingId) return;
    const id = e && e.currentTarget && e.currentTarget.dataset.id;
    if (!id || !this._recommendationState || this.data.recommendationLoadError) {
      wx.showToast({ title: '请刷新推荐配置后重试', icon: 'none' });
      return;
    }
    const wasRecommended = this._recommendationState.ids.includes(id);
    this.setData({ recommendationPendingId: id });
    try {
      const state = await recommendations.setRecommended(id, !wasRecommended, {
        userId, duty: this.data.recommendationDuty, state: this._recommendationState
      });
      if (this._destroyed || String(app.globalData.userId || 0) !== String(userId)) return;
      this._recommendationState = state;
      this.setData({
        events: recommendations.decorate(marathonEvents.getMarathonEvents(this.data.activeFilter), state),
        recommendationCount: state.items.length
      });
      wx.showToast({ title: state.localOnly ? '已更新本机预览' : (wasRecommended ? '已取消推荐' : '已推荐到首页'), icon: 'none' });
    } catch (error) {
      if (this._destroyed || String(app.globalData.userId || 0) !== String(userId)) return;
      if (error.code === 'FORBIDDEN') this.setData({ canManageRecommendations: false, recommendationDuty: '' });
      if (error.code === 'REVISION_CONFLICT') this.refreshRecommendationState();
      wx.showToast({ title: error.message || '推荐保存失败，请重试', icon: 'none' });
    } finally {
      if (!this._destroyed && String(app.globalData.userId || 0) === String(userId)) this.setData({ recommendationPendingId: '' });
    }
  },

  switchFilter: function (e) {
    const key = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.key;
    const nextFilter = FILTER_OPTIONS.some((item) => item.key === key) ? key : 'all';
    this.setData({
      activeFilter: nextFilter,
      events: recommendations.decorate(marathonEvents.getMarathonEvents(nextFilter), this._recommendationState)
    });
  },

  openDetail: function (e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    const event = marathonEvents.getMarathonById(id, this.data.events);
    if (!event) return;
    wx.navigateTo({
      url: detailUrl(event.id),
      fail: () => wx.showToast({ title: '暂时无法打开赛事详情', icon: 'none' })
    });
  },

  onShareAppMessage: function () {
    return {
      title: 'WRC 马拉松预告与报名',
      path: '/pages/marathon/marathon'
    };
  }
});
