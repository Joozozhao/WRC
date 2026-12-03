// tabBarComponent/tabBar.js
const app = getApp();
let lastTabbarIndex = null;

function getSharedLastIndex() {
  if (app && app.globalData && typeof app.globalData._lastTabbarIndex === 'number') {
    return app.globalData._lastTabbarIndex;
  }
  return lastTabbarIndex;
}

function setSharedLastIndex(index) {
  lastTabbarIndex = index;
  if (app && app.globalData) {
    app.globalData._lastTabbarIndex = index;
  }
}

function normalizeRoute(route) {
  if (!route) return '';
  return route.charAt(0) === '/' ? route : '/' + route;
}

Component({
  /**
   * 组件的属性列表
   */
  properties: {
    dark: { type: Boolean, value: false },
    tabbar: {
      type: Object,
      value: {
        "backgroundColor": "#fbfcf9",
        "color": "#87928c",
        "selectedColor": "#0b503b",
        "list": [{
          "pagePath": "/pages/index/index",
          "text": "首页",
          "iconPath": "/images/redesign/home.svg"
        }, {
          "pagePath": "/pages/activity/activity",
          "text": "团跑",
          "iconPath": "/images/redesign/groups.svg"
        }, {
          "pagePath": "/pages/challenge/challenge",
          "text": "挑战",
          "iconPath": "/images/redesign/flag.svg",
          "selectedIconPath": "/images/redesign/flag-active.svg"
        }, {
          "pagePath": "/pages/memberdata/memberdata",
          "text": "榜单",
          "iconPath": "/images/redesign/leaderboard.svg",
          "selectedIconPath": "/images/redesign/leaderboard-active.svg"
        }, {
          "pagePath": "/pages/mydata/mydata",
          "text": "我的",
          "iconPath": "/images/redesign/person.svg"
        }]
      }
    }
  },

  /**
   * 组件的初始数据
   */
  data: {
    isIphoneX: /iPhone (X|1[1-9])/.test((app && app.globalData && app.globalData.systemInfo && app.globalData.systemInfo.model) || ''),
    pillIndex: 0,
    pillInstant: true,
    pillAnimating: false
  },

  observers: {
    'tabbar': function(tabbar) {
      this.syncPillWithTabbar(tabbar);
    }
  },

  lifetimes: {
    attached: function() {
      this.syncPillFromRoute();
    },
    detached: function() {
      this.clearPillTimers();
    }
  },

  pageLifetimes: {
    show: function() {
      this.syncPillFromRoute();
    }
  },

  /**
   * 组件的方法列表
   */
  methods: {
    clearPillTimers: function() {
      if (this._pillStartTimer) {
        clearTimeout(this._pillStartTimer);
        this._pillStartTimer = null;
      }
      if (this._pillEndTimer) {
        clearTimeout(this._pillEndTimer);
        this._pillEndTimer = null;
      }
    },

    resolveCurrentIndex: function(tabbar) {
      const list = (tabbar && Array.isArray(tabbar.list) && tabbar.list.length)
        ? tabbar.list
        : (this.properties.tabbar && this.properties.tabbar.list) || [];
      if (!list.length) return 0;

      const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : [];
      const currentRoute = pages && pages.length ? normalizeRoute(pages[pages.length - 1].route) : '';
      if (currentRoute) {
        const routeIdx = list.findIndex(item => normalizeRoute(item.pagePath) === currentRoute);
        if (routeIdx >= 0) return routeIdx;
      }

      const selectedIdx = list.findIndex(item => !!item.selected);
      return selectedIdx >= 0 ? selectedIdx : 0;
    },

    syncPillFromRoute: function() {
      const targetIndex = this.resolveCurrentIndex(this.data.tabbar);
      this.animatePillTo(targetIndex);
    },

    syncPillWithTabbar: function(tabbar) {
      if (!tabbar || !Array.isArray(tabbar.list) || !tabbar.list.length) return;
      const targetIndex = this.resolveCurrentIndex(tabbar);
      this.animatePillTo(targetIndex);
    },

    animatePillTo: function(targetIndex) {
      if (typeof targetIndex !== 'number' || targetIndex < 0) return;
      // Avoid interrupting an already running transition to the same destination tab.
      if (this._animatingToIndex === targetIndex) return;

      const prevIndex = getSharedLastIndex();
      setSharedLastIndex(targetIndex);

      this.clearPillTimers();

      if (prevIndex !== null && prevIndex !== undefined && prevIndex !== targetIndex) {
        this._animatingToIndex = targetIndex;
        this.setData({
          pillIndex: prevIndex,
          pillInstant: true,
          pillAnimating: false
        });
        this._pillStartTimer = setTimeout(() => {
          this._pillStartTimer = null;
          this.setData({
            pillIndex: targetIndex,
            pillInstant: false,
            pillAnimating: true
          });
          this._pillEndTimer = setTimeout(() => {
            this._pillEndTimer = null;
            this._animatingToIndex = null;
            this.setData({ pillAnimating: false });
          }, 480);
        }, 30);
      } else {
        this._animatingToIndex = null;
        this.setData({
          pillIndex: targetIndex,
          pillInstant: true,
          pillAnimating: false
        });
      }
    },

    handleTabTap: function(e) {
      const idx = Number(e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.index);
      const currentIdx = this.resolveCurrentIndex(this.data.tabbar);
      if (typeof currentIdx === 'number' && currentIdx >= 0) {
        setSharedLastIndex(currentIdx);
      }
      if (idx === currentIdx) return;
    }
  }
})
