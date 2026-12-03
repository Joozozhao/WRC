// pages/mydata/mydata.js
const util = require("../../utils/util.js");
const heatmap = require("../../utils/recent-run-heatmap.js");
const participation = require("../../utils/participation-timeline.js");
const archive = require("../../utils/marathon-records.js");
const proof = require("../../utils/marathon-proof.js");
const { toDisplayMemberLevel } = require('../../utils/member-level.js');
const { getRegionLabel } = require('../../utils/profile-badges.js');
const app = getApp();
const playPageMotion = require('../../utils/page-motion.js')

function buildWeekSparkBars(days) {
  var list = Array.isArray(days) ? days.slice(0, 7) : [];
  var totals = [];
  var maxVal = 0;
  for (var i = 0; i < 7; i += 1) {
    var item = list[i];
    var val = item ? Number(item.sport_total) || 0 : 0;
    if (val < 0 || !Number.isFinite(val)) val = 0;
    totals.push(val);
    if (val > maxVal) maxVal = val;
  }
  return totals.map(function(val) {
    if (val > 0) {
      return {
        active: true,
        height: maxVal > 0 ? Math.round(18 + (val / maxVal) * 28) : 24
      };
    }
    return { active: false, height: 10 };
  });
}

Page({
  /**
   * 页面的初始数据
   */
  data: {
    tabbar: {},
    userId: 0,
    headerImg: "../../images/default.png",
    userName: "",
    nickName: "",
    sex: "",
    level: "",
    levelLabel: "",
    regionLabel: "",
    score: 0,
    energy: 0,
    totalDistance: 0,
    monthDistance: 0,
    weekDistance: "0.0",
    weekRunDays: 0,
    weekSparkBars: buildWeekSparkBars([]),
    weekLoaded: false,
    yearDistance: "0.0",
    yearLoaded: false,
    currentMonthLabel: (new Date().getMonth() + 1) + "月",
    statsLoaded: false,
    duty: "",
    heroShowcase: { mode: "", items: [] },
    totalChallenge: 0,
    totalActy: 0,
    activityList: [],
    activityList2: [],
    challengeStatus: "loading",
    runStatus: "loading",
    challengeHasMore: false,
    runHasMore: false,
    challengeCountKnown: false,
    runCountKnown: false,
    page: 1,
    page2: 1,
    recentHeatmap: null,
    heatmapStatus: "loading",
    heatmapRangeLabels: ["最近1个月", "最近3个月", "最近6个月", "最近12个月"],
    heatmapRangeIndex: 2,
    heatmapRangeValue: heatmap.DEFAULT_RANGE_MONTHS,
    heatmapCheckinDays: 0,
    heatmapDaysText: "—",
    heatmapCellSize: heatmap.HEATMAP_MIN_CELL,
    heatmapColumnGap: heatmap.HEATMAP_GAP,
    heatmapColumnStride: heatmap.HEATMAP_MIN_CELL + heatmap.HEATMAP_GAP,
    heatmapCanvasWidth: heatmap.HEATMAP_VIEWPORT_RPX,
    heatmapMonthAxisHeight: heatmap.HEATMAP_MONTH_AXIS_HEIGHT,
    heatmapScrollLeft: 0,
    heatmapTooltipVisible: false,
    heatmapSelectedDate: "",
    heatmapTooltipDate: "",
    heatmapTooltipDistance: "",
    heatmapTooltipLeft: 0,
    heatmapTooltipTop: 0,
    // 行 0/2/4 对应周一/周三/周五，与左侧星期轴逐行对齐。
    heatmapWeekdayRows: ["周一", "", "周三", "", "周五", "", ""]
  },

  openLogin: function() {
    var that = this;
    util.performLogin({
      app: app,
      onSuccess: function(auth) {
        that.myLogin(auth.userId);
      }
    });
  },

  openProfile: function() {
    var userId = this.data.userId;
    if (userId > 0) {
      wx.navigateTo({ url: "../userinfor/userinfor" });
    } else {
      this.openLogin();
    }
  },

  goActivity: function() {
    wx.switchTab({ url: "../activity/activity" });
  },

  goChallenge: function() {
    wx.switchTab({ url: "../challenge/challenge" });
  },

  initInfor: function(id) {
    var that = this;
    if (!id || id <= 0) return;
    var data = { userId: id };
    util.request("user/getsportinfo", "POST", data, "", function(res) {
      if (res && res.data && res.data.success) {
        var myData = res.data.data || {};
        that.setData({
          headerImg: myData.headerImg || "../../images/default.png",
          userName: myData.userName || "",
          nickName: myData.nickName || "",
          sex: myData.sex || "",
          level: myData.level || "",
          levelLabel: toDisplayMemberLevel(myData.level),
          regionLabel: getRegionLabel(myData),
          score: myData.score || 0,
          energy: myData.energy || 0,
          monthDistance: myData.monthDistance || 0,
          totalDistance: myData.totalDistance || 0,
          statsLoaded: true
        });
      }
    });
  },

  checkPoint: function() {
    wx.navigateTo({ url: "../checkpoint/checkpoint" });
  },

  checkEnergy: function() {
    wx.navigateTo({ url: "../energy/energy" });
  },

  editInfor: function() {
    var openId = app.globalData.openId;
    if (!openId) {
      wx.showToast({ title: "请先登录小程序！", icon: "none" });
      return;
    }
    wx.navigateTo({ url: "../userinfor/userinfor" });
  },

  toRecord: function() {
    wx.navigateTo({ url: "../record/record" });
  },

  toMonthlyPoster: function() {
    wx.navigateTo({ url: "../monthlyposter/monthlyposter" });
  },

  toHistory: function() {
    wx.navigateTo({ url: "../history/history" });
  },

  toPrize: function() {
    wx.navigateTo({ url: "../prize/prize" });
  },

  toManage: function() {
    wx.navigateTo({ url: "../manage/manage" });
  },

  toPrivacy: function() {
    wx.navigateTo({ url: "../privacy/privacy" });
  },

  toMarathon: function() {
    wx.navigateTo({ url: "../marathon/marathon" });
  },

  getWeekRuns: function(userId) {
    var that = this;
    if (!userId || userId <= 0) return;
    util.request("user/getWeekRuleList", "POST", { user_id: userId }, "", function(res) {
      if (res && res.data && res.data.success && res.data.data) {
        var days = res.data.data || [];
        var runCount = days.filter(function(day) {
          return Number(day.sport_total) > 0;
        }).length;
        var total = 0;
        days.forEach(function(day) {
          var val = Number(day.sport_total) || 0;
          if (val > 0) total += val;
        });
        that.setData({
          weekDistance: (Math.round(total * 10) / 10).toFixed(1),
          weekRunDays: runCount,
          weekSparkBars: buildWeekSparkBars(days),
          weekLoaded: true
        });
      } else {
        that.setData({
          weekDistance: "0.0",
          weekRunDays: 0,
          weekSparkBars: buildWeekSparkBars([]),
          weekLoaded: true
        });
      }
    }, function() {
      that.setData({
        weekDistance: "0.0",
        weekRunDays: 0,
        weekSparkBars: buildWeekSparkBars([]),
        weekLoaded: true
      });
    });
  },

  getYearDistance: function(userId) {
    var that = this;
    if (!userId || userId <= 0) return;
    var openId = wx.getStorageSync("openId") || app.globalData.openId || "";
    var postData = {
      nickName: "",
      mobile: "",
      openId: openId,
      sort: 4,
      levelId: "",
      page: 1,
      size: 100
    };
    util.request("user/getuserlist", "POST", postData, "", function(res) {
      if (res && res.data && res.data.success && Array.isArray(res.data.data)) {
        var list = res.data.data;
        var me = list.find(function(item) {
          return String(item.id) === String(userId) || (openId && item.open_id === openId);
        });
        if (me && me.year_count !== undefined && me.year_count !== null) {
          var yr = Number(me.year_count) || 0;
          that.setData({
            yearDistance: (Math.round(yr * 10) / 10).toFixed(1),
            yearLoaded: true
          });
          return;
        }
      }
      that.setData({
        yearDistance: "0.0",
        yearLoaded: true
      });
    }, function() {
      that.setData({
        yearDistance: "0.0",
        yearLoaded: true
      });
    });
  },

  initDuty: function(userId) {
    var that = this;
    if (!userId || userId <= 0) {
      this.setData({ duty: "" });
      return;
    }
    util.request("user/get", "POST", { id: userId }, "", function(res) {
      if (res && res.data && res.data.success && res.data.data) {
        var d = res.data.data.duty;
        if (d == "团长,管理员" || d == "管理员,团长") {
          that.setData({ duty: "管理员/团长" });
        } else {
          that.setData({ duty: d || "" });
        }
      }
    });
  },

  initMarathon: async function(userId) {
    if (!(userId > 0)) return;
    const version = (this._marathonRequestVersion || 0) + 1;
    this._marathonRequestVersion = version;
    const isCurrent = () => version === this._marathonRequestVersion && Number(userId) === Number(this.data.userId);
    const showProfileShowcase = records => {
      const merged = archive.mergeArchiveWithLocal(records, archive.getLocalRecords(userId));
      const images = proof.getImages(app, userId);
      this.setData({ heroShowcase: archive.buildProfileHeroShowcase(merged, images) });
    };
    const cached = this._marathonArchive && this._marathonArchive.userId === Number(userId) ? this._marathonArchive.records : [];
    showProfileShowcase(cached);

    try {
      let records = [];
      for (let page = 1; ; page += 1) {
        const entries = await archive.loadArchivePage(util.request, userId, page);
        if (!isCurrent()) return;
        const next = archive.mergeRecords(records, entries);
        if (entries.length >= archive.ARCHIVE_PAGE_SIZE && next.length === records.length) {
          throw new Error("赛事分页重复");
        }
        records = next;
        if (entries.length < archive.ARCHIVE_PAGE_SIZE) break;
      }
      this._marathonArchive = { userId: Number(userId), records };
      showProfileShowcase(records);
    } catch (error) {
      // 成绩暂不可用时保留缓存。「我的证书」可单独加载完整记录。
    }
  },

  openCertificateViewer: function(urls, current, context) {
    const validUrls = (Array.isArray(urls) ? urls : [urls]).filter(item => !!item);
    if (!validUrls.length) return;
    const target = current && validUrls.includes(current) ? current : validUrls[0];
    const viewer = typeof this.selectComponent === 'function' ? this.selectComponent('#imageViewer') : null;
    if (viewer && typeof viewer.open === 'function') {
      viewer.open(validUrls, target, {
        mode: 'card',
        title: '成绩证书',
        subtitle: 'RACE CERTIFICATE',
        heightScale: 0.8,
        tip: '长按保存成绩证书到相册',
        actions: [
          { key: 'remove', label: '移除证书', variant: 'danger' },
          { key: 'update', label: '更新证书', variant: 'primary' }
        ],
        context: context || {}
      });
      return;
    }
    if (validUrls.length > 1 && typeof wx.previewImage === 'function') {
      wx.previewImage({ current: target, urls: validUrls, showmenu: true });
      return;
    }
    proof.previewImage(target);
  },

  openHeroShowcaseItem: function(event) {
    const { userId, heroShowcase } = this.data;
    const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.proofKey;
    const items = (heroShowcase && Array.isArray(heroShowcase.items)) ? heroShowcase.items : [];
    const tapped = items.find(item => item && item.proofKey === key);
    if (!key || !tapped || !proof.isOwner(app, userId)) return;
    const tappedImage = tapped.proofImage;
    if (!tappedImage) {
      this.navigateWithParams(event);
      return;
    }
    const withImage = items
      .map(item => ({
        proofKey: item.proofKey,
        image: item.proofImage
      }))
      .filter(entry => !!entry.image);
    const urls = withImage.map(entry => entry.image);
    const proofKeys = withImage.map(entry => entry.proofKey);
    this.openCertificateViewer(urls, tappedImage, {
      proofKey: key,
      proofKeys
    });
  },

  refreshHeroShowcase: function() {
    const userId = this.data.userId;
    if (!(userId > 0)) return;
    const images = proof.getImages(app, userId);
    if (this._marathonArchive && this._marathonArchive.userId === Number(userId)) {
      const records = archive.mergeArchiveWithLocal(this._marathonArchive.records, archive.getLocalRecords(userId));
      this.setData({ heroShowcase: archive.buildProfileHeroShowcase(records, images) });
      return;
    }
    const prevShowcase = this.data.heroShowcase || { mode: "", items: [] };
    let nextShowcase = prevShowcase;
    if (prevShowcase.mode === 'pb') {
      nextShowcase = {
        mode: 'pb',
        items: (prevShowcase.items || []).map(item => {
          const nextImage = images[item.proofKey] || '';
          return Object.assign({}, item, { proofImage: nextImage, hasProof: !!nextImage });
        })
      };
    } else if (prevShowcase.mode === 'certificates') {
      const remaining = (prevShowcase.items || [])
        .map(item => {
          const nextImage = images[item.proofKey] || '';
          return nextImage ? Object.assign({}, item, { proofImage: nextImage }) : null;
        })
        .filter(item => !!item);
      if (remaining.length === 0) {
        nextShowcase = { mode: '', items: [] };
      } else if (remaining.length === 1) {
        nextShowcase = {
          mode: 'certificates',
          items: [Object.assign({}, remaining[0], { slot: 'solo' })]
        };
      } else {
        nextShowcase = {
          mode: 'certificates',
          items: [
            Object.assign({}, remaining[0], { slot: 'back' }),
            Object.assign({}, remaining[1], { slot: 'front' })
          ]
        };
      }
    }
    this.setData({ heroShowcase: nextShowcase });
  },

  onViewerAction: async function(event) {
    const detail = (event && event.detail) || {};
    const ctx = detail.context || {};
    const key = (Array.isArray(ctx.proofKeys) && ctx.proofKeys[detail.currentIndex]) || ctx.proofKey;
    const userId = this.data.userId;
    if (!key || !proof.isOwner(app, userId) || this._certificateBusy) return;

    if (detail.key === 'remove') {
      if (!proof.getImages(app, userId)[key]) return;
      wx.showModal({
        title: '从本机移除截图',
        content: '移除这张截图的本机缓存？',
        confirmText: '移除',
        success: result => {
          if (!result.confirm || this._disposed || this._certificateBusy || !proof.isOwner(app, userId)) return;
          try {
            proof.removeImage(app, userId, key);
            this.refreshHeroShowcase();
            const viewer = typeof this.selectComponent === 'function' ? this.selectComponent('#imageViewer') : null;
            if (viewer && typeof viewer.close === 'function') viewer.close();
          } catch (error) {
            proof.reportImageError(error, '移除失败，请重试');
          }
        }
      });
      return;
    }

    if (detail.key === 'update') {
      const inShowcase = this.data.heroShowcase.items.some(item => item.proofKey === key);
      if (!inShowcase) return;
      this._certificateBusy = key;
      try {
        const updated = await proof.addImage(app, userId, key, { request: util.request });
        if (updated && !this._disposed && Number(userId) === Number(this.data.userId)) {
          if (this._marathonArchive && this._marathonArchive.userId === Number(userId)) {
            const image = proof.getImages(app, userId)[key];
            this._marathonArchive.records = archive.replaceArchiveCertificate(this._marathonArchive.records, key, image);
          }
          this.refreshHeroShowcase();
          proof.reportImageSaved(app, userId, key);
          this.openHeroShowcaseItem({ currentTarget: { dataset: { proofKey: key } } });
        }
      } catch (error) {
        if (!this._disposed) proof.reportImageError(error, '截图上传失败，请重试');
      } finally {
        this._certificateBusy = '';
      }
    }
  },

  navigateWithParams: function(event) {
    const userId = this.data.userId;
    if (!userId || userId <= 0) return;
    const key = event && event.currentTarget && event.currentTarget.dataset && event.currentTarget.dataset.proofKey;
    const record = key ? "&record=" + encodeURIComponent(key) : "";
    wx.navigateTo({ url: "../results/results?id=" + userId + record });
  },

  // 参与记录的两个来源独立分页，切换账号或重新进入页面会作废旧回调。
  getParticipationController: function() {
    var that = this;
    if (!this._participationController) {
      this._participationController = participation.createParticipationController({
        isCurrentUser: function(requestUserId) {
          return String(that.data.userId) === String(requestUserId);
        },
        fetchPage: function(requestUserId, type, page, onSuccess, onFail) {
          util.request("acty/getacty", "POST", { userId: requestUserId, type: type, page: page }, "", onSuccess, onFail);
        },
        onState: function(patch) { that.setData(patch); }
      });
    }
    return this._participationController;
  },

  initParticipationData: function(userId) {
    this.getParticipationController().load(userId);
  },

  loadMore: function() {
    this.getParticipationController().loadMore("challenge");
  },

  loadMore2: function() {
    this.getParticipationController().loadMore("run");
  },

  toDet: function(e) {
    var id = e.detail.id;
    var type = e.detail.type;
    if (type == "挑战") {
      wx.navigateTo({
        url: "../challengedetail/challengedetail?id=" + id + "&userid=" + this.data.userId
      });
    } else {
      wx.navigateTo({
        url: "../activitydetail/activitydetail?id=" + id + "&userid=" + this.data.userId
      });
    }
  },

  /** 跑步热力图的编排器（分页全量拉取、用户守卫、竞态防护、月份切换本地重算都在 util 内）。 */
  getHeatmapController: function() {
    var that = this;
    if (!this._heatmapController) {
      this._heatmapController = heatmap.createHeatmapController({
        now: function() {
          return new Date();
        },
        monthsBack: heatmap.DEFAULT_RANGE_MONTHS,
        isCurrentUser: function(requestUserId) {
          return String(that.data.userId) === String(requestUserId);
        },
        fetchRecords: function(requestUserId, page, onSuccess, onFail) {
          var params = { userId: requestUserId, type: -1, page: page };
          util.request("user/getsportlist", "POST", params, "", onSuccess, onFail);
        }
      });
    }
    return this._heatmapController;
  },

  initHeatmapData: function(userId) {
    var that = this;
    this.getHeatmapController().load(userId, {
      onState: function(state) {
        that.applyHeatmapState(state);
      }
    });
  },

  /**
   * 落一次编排器状态：标题天数、下拉选中项、方格几何与滚动位置都在这里同步。
   * ready 才写真实打卡天数，guest/loading/error 一律显示「—天」。
   */
  applyHeatmapState: function(state) {
    var months = heatmap.normalizeMonths(state && state.monthsBack, heatmap.DEFAULT_RANGE_MONTHS);
    var index = heatmap.RANGE_OPTIONS.indexOf(months);
    if (index < 0) index = heatmap.RANGE_OPTIONS.indexOf(heatmap.DEFAULT_RANGE_MONTHS);
    var ready = !!state && state.status === "ready" && !!state.recentHeatmap;
    var patch = {
      heatmapStatus: state ? state.status : "error",
      recentHeatmap: ready ? state.recentHeatmap : null,
      heatmapRangeIndex: index,
      heatmapRangeValue: months,
      heatmapCheckinDays: ready ? (state.checkinDays || 0) : 0,
      heatmapDaysText: ready ? String(state.checkinDays || 0) : "—"
    };
    patch.heatmapTooltipVisible = false;
    if (ready) {
      var layout = heatmap.computeHeatmapLayout(state.recentHeatmap.weeks.length);
      patch.heatmapCellSize = layout.cell;
      patch.heatmapColumnGap = layout.gap;
      patch.heatmapColumnStride = layout.stride;
      patch.heatmapCanvasWidth = layout.canvasWidth;
      patch.heatmapMonthAxisHeight = layout.axisHeight;
      // 默认滚到最新端：切范围时数值变化会驱动 scroll-view 重新定位到末尾。
      patch.heatmapScrollLeft = Math.round(layout.scrollRpx * this.getPxPerRpx());
    }
    this.setData(patch);
    // 加载失败时把具体原因打到控制台，便于定位是哪个字段/结构不符合预期。
    if (state && state.status === "error") {
      console.warn("[mydata] 热力图加载失败：", state.reason || "unknown");
    }
  },

  /** 点击热力格显示日期与当日跑量；定位时限制在热力卡片内部，避免横向滚动区裁切。 */
  onHeatmapDayTap: function(e) {
    var dataset = e && e.currentTarget && e.currentTarget.dataset || {};
    if (dataset.isPadding === true || dataset.isPadding === "true" || !dataset.date) return;
    if (this.data.heatmapSelectedDate === dataset.date && this.data.heatmapTooltipVisible) {
      this.setData({ heatmapTooltipVisible: false, heatmapSelectedDate: "" });
      return;
    }

    var parts = String(dataset.date).split("-");
    var km = Number(dataset.distance);
    if (!Number.isFinite(km)) km = 0;
    var that = this;
    this.setData({
      heatmapTooltipVisible: true,
      heatmapSelectedDate: dataset.date,
      heatmapTooltipDate: parts.length === 3 ? Number(parts[0]) + "年" + Number(parts[1]) + "月" + Number(parts[2]) + "日" : dataset.date,
      heatmapTooltipDistance: km.toFixed(2)
    }, function() {
      var query = wx.createSelectorQuery();
      query.select("#heatmap-section").boundingClientRect();
      query.select("#heatmap-day-" + dataset.date).boundingClientRect();
      query.select("#heatmap-tooltip").boundingClientRect();
      query.exec(function(rects) {
        var section = rects && rects[0];
        var cell = rects && rects[1];
        var tooltip = rects && rects[2];
        if (!section || !cell || !tooltip) return;

        var pxPerRpx = that.getPxPerRpx();
        var inset = 12 * pxPerRpx;
        var maxLeft = Math.max(inset, section.width - tooltip.width - inset);
        var left = cell.left + cell.width / 2 - section.left - tooltip.width / 2;
        left = Math.max(inset, Math.min(left, maxLeft));
        var top = cell.top - section.top - tooltip.height - 10 * pxPerRpx;
        if (top < inset) top = cell.bottom - section.top + 10 * pxPerRpx;
        // 接近卡片底部时改放到日期上方，避免压住图例。
        if (top + tooltip.height > section.height - inset) {
          top = cell.top - section.top - tooltip.height - 10 * pxPerRpx;
        }
        that.setData({ heatmapTooltipLeft: left, heatmapTooltipTop: Math.max(inset, top) });
      });
    });
  },

  /** rpx -> px 的换算比例（scroll-left 只认 px）。 */
  getPxPerRpx: function() {
    if (!this._pxPerRpx) {
      var width = 375;
      try {
        if (typeof wx.getWindowInfo === "function") {
          var win = wx.getWindowInfo();
          if (win && win.windowWidth) width = win.windowWidth;
        } else if (typeof wx.getSystemInfoSync === "function") {
          var info = wx.getSystemInfoSync();
          if (info && info.windowWidth) width = info.windowWidth;
        }
      } catch (err) {
        width = 375;
      }
      this._pxPerRpx = width / 750;
    }
    return this._pxPerRpx;
  },

  /** 右上角下拉：切换 1/3/6/12 个月，直接用已加载数据本地重算，不重复拉取分页。 */
  onHeatmapRangeChange: function(e) {
    var raw = e && e.detail ? e.detail.value : undefined;
    var index = Number(raw);
    if (!(index >= 0 && index < heatmap.RANGE_OPTIONS.length)) {
      index = this.data.heatmapRangeIndex;
    }
    var months = heatmap.RANGE_OPTIONS[index];
    this.setData({ heatmapRangeIndex: index, heatmapRangeValue: months, heatmapTooltipVisible: false, heatmapSelectedDate: "" });
    this.getHeatmapController().setMonths(months);
  },

  /** 加载失败时由页面重试：以当前用户重新发起请求。 */
  retryHeatmap: function() {
    var userId = this.data.userId || wx.getStorageSync("userId") || app.globalData.userId || 0;
    if (userId !== this.data.userId) {
      this.setData({ userId: userId });
    }
    this.initHeatmapData(userId);
  },

  onLoad: function(options) {
    app.editTabbar();
  },

  onShow: function() {
    this._disposed = false;
    playPageMotion(this)
    wx.hideTabBar();
    app.editTabbar();
    var userId = wx.getStorageSync("userId") || app.globalData.userId || 0;
    if (userId !== this.data.userId) {
      this._marathonArchive = null;
      this.setData({
        headerImg: "../../images/default.png",
        userName: "",
        nickName: "",
        score: 0,
        energy: 0,
        monthDistance: 0,
        totalDistance: 0,
        weekRunDays: 0,
        weekSparkBars: buildWeekSparkBars([]),
        duty: "",
        heroShowcase: { mode: "", items: [] },
        activityList: [],
        activityList2: [],
        totalChallenge: 0,
        totalActy: 0
      });
    }
    this.setData({ userId: userId, currentMonthLabel: (new Date().getMonth() + 1) + "月", statsLoaded: false, weekLoaded: false, yearLoaded: false });
    this.initHeatmapData(userId);
    this.initParticipationData(userId);
    if (userId > 0) {
      this.initInfor(userId);
      this.getWeekRuns(userId);
      this.getYearDistance(userId);
      this.initDuty(userId);
      this.initMarathon(userId);
    }
  },

  onHide: function() {},

  onUnload: function() {
    this._disposed = true;
    if (this._participationController) this._participationController.dispose();
    this._marathonRequestVersion = (this._marathonRequestVersion || 0) + 1;
  },

  myLogin: function(userId) {
    this.setData({ userId: userId, statsLoaded: false, weekLoaded: false, yearLoaded: false });
    this.initInfor(userId);
    this.getWeekRuns(userId);
    this.getYearDistance(userId);
    this.initDuty(userId);
    this.initMarathon(userId);
    this.initHeatmapData(userId);
    this.initParticipationData(userId);
  }
});
