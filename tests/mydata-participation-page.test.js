const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const requests = [];
const navigations = [];
let storage = {};
let config;
const app = { globalData: { userId: 0 }, editTabbar: () => {} };
global.getApp = () => app;
global.Page = value => { config = value; };
global.wx = {
  hideTabBar: () => {}, getWindowInfo: () => ({ windowWidth: 375 }),
  getStorageSync: key => storage[key], navigateTo: value => navigations.push(value.url)
};
const utilPath = path.resolve(__dirname, "../utils/util.js");
require.cache[utilPath] = { id: utilPath, filename: utilPath, loaded: true, exports: {
  request: (url, method, data, msg, success, fail) => {
    if (url === "acty/getacty") requests.push({ data, success, fail });
    else if (success) success({ data: { success: true, data: [], total: 0, page_total: 0, page_size: 15 } });
  }
} };
require("../pages/mydata/mydata.js");

function page(userId) {
  storage = userId > 0 ? { userId } : {};
  app.globalData.userId = 0;
  requests.length = 0;
  navigations.length = 0;
  const instance = Object.assign({}, config);
  instance.data = JSON.parse(JSON.stringify(config.data));
  instance.setData = patch => Object.assign(instance.data, patch);
  instance.onLoad({});
  return instance;
}
function respond(request, items, total) {
  request.success({ data: { success: true, data: items, total } });
}

test("父页加载正确用户和类型，并将列表与分页状态一起更新", () => {
  const p = page(7);
  p.onShow();
  assert.deepEqual(requests.map(req => req.data), [{ userId: 7, type: "挑战", page: 1 }, { userId: 7, type: "团跑", page: 1 }]);
  respond(requests[0], [{ id: 5, start_timestr: "2026-10-01 00:00:00" }], 2);
  respond(requests[1], [], 0);
  assert.equal(p.data.totalChallenge, 2);
  assert.equal(p.data.challengeStatus, "ready");
  assert.equal(p.data.challengeCountKnown, true);
  assert.equal(p.data.activityList[0].start_timestr, "2026-10-01 00:00:00");
  p.loadMore();
  p.loadMore();
  assert.equal(requests.length, 3);
  assert.equal(requests[2].data.page, 2);
  requests[2].fail();
  p.loadMore({ detail: { retry: true } });
  assert.equal(requests[3].data.page, 2);
});

test("登出清空记录并作废旧回调；再次登录从第一页加载", () => {
  const p = page(7);
  p.onShow();
  storage = {};
  p.onShow();
  respond(requests[0], [{ id: 5 }], 1);
  assert.equal(p.data.userId, 0);
  assert.equal(p.data.activityList.length, 0);
  assert.equal(p.data.challengeHasMore, false);
  p.myLogin(9);
  assert.deepEqual(requests[2].data, { userId: 9, type: "挑战", page: 1 });
  assert.deepEqual(requests[3].data, { userId: 9, type: "团跑", page: 1 });
});

test("页面销毁后不再回写参与列表", () => {
  const p = page(7);
  p.onShow();
  p.onUnload();
  respond(requests[0], [{ id: 5 }], 1);
  assert.equal(p.data.activityList.length, 0);
});

test("两类记录详情携带当前用户，走各自既有详情页", () => {
  const p = page(7);
  p.data.userId = 7;
  p.toDet({ detail: { id: 5, type: "挑战" } });
  p.toDet({ detail: { id: 6, type: "团跑" } });
  assert.deepEqual(navigations, ["../challengedetail/challengedetail?id=5&userid=7", "../activitydetail/activitydetail?id=6&userid=7"]);
});

test("点击底部隐私协议入口跳转至隐私协议页面", () => {
  const guest = page(0);
  guest.toPrivacy();
  assert.deepEqual(navigations, ["../privacy/privacy"]);
  const member = page(7);
  member.toPrivacy();
  assert.deepEqual(navigations, ["../privacy/privacy"]);
});

test("点击「我的证书」磁贴跳转至马拉松成绩与证书档案页", () => {
  const guest = page(0);
  guest.navigateWithParams({});
  assert.deepEqual(navigations, []);

  const member = page(7);
  member.data.userId = 7;
  member.navigateWithParams({});
  assert.deepEqual(navigations, ["../results/results?id=7"]);
});

test("mydata 跑量汇总卡 WXML/WXSS：采用氛围渐变底、7日脉冲条及三格均分统计磁贴", () => {
  const wxml = fs.readFileSync(path.resolve(__dirname, "../pages/mydata/mydata.wxml"), "utf8");
  const wxss = fs.readFileSync(path.resolve(__dirname, "../pages/mydata/mydata.wxss"), "utf8");

  assert.match(wxml, /class="profile-summary-glow"/);
  assert.match(wxml, /class="profile-spark-bars"/);
  assert.match(wxml, /number\.formatDecimal2\(monthDistance\)/);
  assert.match(wxml, /number\.formatDecimal1\(weekDistance\)/);
  assert.match(wxml, /number\.formatDecimal1\(yearDistance\)/);
  assert.match(wxml, /number\.formatInt\(totalDistance\)/);
  assert.equal(wxml.includes("profile-summary-accent"), false);
  assert.equal(wxml.includes("/ 公里"), false);
  assert.equal(wxml.includes("我的马历"), false);

  assert.match(wxss, /\.profile-summary\s*\{[^}]*linear-gradient\(155deg,\s*#0b3e33/);
  assert.match(wxss, /\.profile-summary-glow\s*\{/);
  assert.match(wxss, /\.profile-spark-bars\s*\{/);
  assert.match(wxss, /\.profile-summary-stats\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(wxss, /\.profile-summary-stat\.is-total\s*\{/);
});

test("mydata getWeekRuns 计算本周打卡天数与 7 日柱状图高度，切换游客后重置", () => {
  const weekDays = [
    { sport_total: "0" },
    { sport_total: "10.2" },
    { sport_total: 0 },
    { sport_total: "20.4" },
    { sport_total: "4.8" },
    { sport_total: 0 },
    { sport_total: 0 }
  ];
  const origRequest = require.cache[utilPath].exports.request;
  require.cache[utilPath].exports.request = (url, method, data, msg, success, fail) => {
    if (url === "user/getWeekRuleList") {
      success({ data: { success: true, data: weekDays } });
      return;
    }
    origRequest(url, method, data, msg, success, fail);
  };

  try {
    const p = page(7);
    p.onShow();
    assert.equal(p.data.weekLoaded, true);
    assert.equal(p.data.weekDistance, "35.4");
    assert.equal(p.data.weekRunDays, 3);
    assert.equal(p.data.weekSparkBars.length, 7);
    assert.equal(p.data.weekSparkBars[0].active, false);
    assert.equal(p.data.weekSparkBars[0].height, 10);
    assert.equal(p.data.weekSparkBars[1].active, true);
    assert.equal(p.data.weekSparkBars[3].active, true);
    assert.equal(p.data.weekSparkBars[3].height, 46);
    assert.ok(p.data.weekSparkBars[1].height > p.data.weekSparkBars[4].height);

    // 切换游客时重置本周脉冲数据
    storage = {};
    p.onShow();
    assert.equal(p.data.userId, 0);
    assert.equal(p.data.weekRunDays, 0);
    assert.equal(p.data.weekSparkBars.length, 7);
    assert.ok(p.data.weekSparkBars.every(bar => !bar.active && bar.height === 10));
  } finally {
    require.cache[utilPath].exports.request = origRequest;
  }
});

test("utils/toDecimal2.wxs 千分位格式化（ES5 兼容且正确处理大小数值与异常输入）", () => {
  const wxsPath = path.resolve(__dirname, "../utils/toDecimal2.wxs");
  const wxsCode = fs.readFileSync(wxsPath, "utf8");
  assert.doesNotMatch(wxsCode, /\b(?:const|let)\b|=>/, "WXS 必须保持 ES5 语法");

  const mod = { exports: {} };
  vm.runInNewContext(wxsCode, {
    module: mod,
    exports: mod.exports,
    Math,
    parseFloat,
    parseInt,
    isNaN
  }, { filename: wxsPath });

  const wxs = mod.exports;
  assert.equal(wxs.formatDecimal2(130.44), "130.44");
  assert.equal(wxs.formatDecimal2(1230.4), "1,230.40");
  assert.equal(wxs.formatDecimal2("invalid"), "0.00");
  assert.equal(wxs.formatDecimal1("35.4"), "35.4");
  assert.equal(wxs.formatDecimal1("1002.5"), "1,002.5");
  assert.equal(wxs.formatDecimal1(undefined), "0.0");
  assert.equal(wxs.formatInt(10781), "10,781");
  assert.equal(wxs.formatInt(999), "999");
  assert.equal(wxs.formatInt(null), "0");
});
