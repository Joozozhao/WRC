const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");

const rootDir = path.resolve(__dirname, "..");
const marathonEvents = require(path.join(rootDir, "utils/marathon-events.js"));

function eventSourceFor(events) {
  return {
    ...marathonEvents,
    getMarathonEvents: (filter) => marathonEvents.getMarathonEvents(filter, events),
    getMarathonSummary: () => marathonEvents.getMarathonSummary(events),
    getMarathonById: (id, list = events) => marathonEvents.getMarathonById(id, list)
  };
}

function loadMarathonPage({ page = 'marathon', stackLength = 2, hasImageViewer = true, eventsModule = marathonEvents, userId = 0, duty = '', storage = new Map() } = {}) {
  const filename = path.join(rootDir, "pages", page, page + ".js");
  const localRequire = createRequire(filename);
  const calls = {
    navigateTo: [],
    redirectTo: [],
    showShareMenu: [],
    previewImage: [],
    setClipboardData: [],
    showToast: [],
    viewerOpen: []
  };
  let definition = null;

  const viewerStub = hasImageViewer
    ? {
        open: (urls, current, opts) => {
          calls.viewerOpen.push({ urls, current, opts });
        }
      }
    : null;

  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    require: (name) => {
      if (name === "../../utils/marathon-events.js") return eventsModule;
      if (name === "../../utils/util.js") return {
        request: (endpoint, method, body, msg, success) => {
          assert.equal(endpoint, 'user/get');
          success({ statusCode: 200, data: { success: true, data: { duty } } });
        }
      };
      return localRequire(name);
    },
    getApp: () => ({ globalData: { userId } }),
    setTimeout,
    clearTimeout,
    console,
    encodeURIComponent,
    getCurrentPages: () => Array.from({ length: stackLength }, () => ({})),
    wx: {
      getStorageSync: key => storage.get(key),
      setStorageSync: (key, value) => storage.set(key, value),
      showShareMenu: (opts) => calls.showShareMenu.push(opts),
      navigateTo: (opts) => calls.navigateTo.push(opts.url),
      redirectTo: (opts) => calls.redirectTo.push(opts.url),
      previewImage: (opts) => calls.previewImage.push(opts),
      setClipboardData: (opts) => {
        calls.setClipboardData.push(opts);
        if (opts && typeof opts.success === "function") opts.success();
      },
      showToast: (opts) => calls.showToast.push(opts)
    },
    Page: (def) => {
      definition = def;
    }
  }, { filename });

  assert.ok(definition, page + " registers Page");
  const instance = Object.assign({}, definition);
  instance.data = JSON.parse(JSON.stringify(definition.data));
  instance.setData = (patch, cb) => {
    Object.assign(instance.data, patch);
    if (typeof cb === "function") cb();
  };
  instance.selectComponent = (selector) => (selector === "#imageViewer" ? viewerStub : null);
  return { instance, calls };
}

function loadHomePage(eventsModule = marathonEvents, clock = {}) {
  const filename = path.join(rootDir, "pages/index/index.js");
  const localRequire = createRequire(filename);
  const navigations = [];
  let definition;
  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    Page: (cfg) => { definition = cfg; },
    getApp: () => ({ globalData: { userId: 0, openId: "" } }),
    require: (name) => {
      if (name === "../../utils/util.js") return { request: () => {}, showLogin: () => {} };
      if (name === "../../utils/marathon-events.js") return eventsModule;
      return localRequire(name);
    },
    wx: { navigateTo: (opts) => navigations.push(opts.url) },
    console,
    Date: clock.Date || Date,
    setTimeout: clock.setTimeout || setTimeout,
    clearTimeout: clock.clearTimeout || clearTimeout,
    encodeURIComponent
  }, { filename });
  assert.ok(definition, "home registers Page");
  return { definition, navigations };
}

test("赛事列表和独立详情页均已注册，页面组件配置完整", () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, "app.json"), "utf8"));
  assert.ok(appJson.pages.includes("pages/marathon/marathon"), "pages/marathon/marathon registered in app.json");

  const pageJson = JSON.parse(fs.readFileSync(path.join(rootDir, "pages/marathon/marathon.json"), "utf8"));
  assert.equal(pageJson.navigationStyle, "custom");
  assert.equal(pageJson.navigationBarTitleText, "马拉松预告与报名");
  assert.equal(pageJson.usingComponents["site-header"], "/components/site-header/site-header");
  assert.ok(appJson.pages.includes("pages/marathondetail/marathondetail"));
  const detailJson = JSON.parse(fs.readFileSync(path.join(rootDir, "pages/marathondetail/marathondetail.json"), "utf8"));
  assert.equal(detailJson.navigationStyle, "custom");
  assert.equal(detailJson.usingComponents["image-viewer"], "/components/image-viewer/image-viewer");

});

test("赛事数据允许待核实通道和二维码，已提供的 PNG 资源与筛选统计准确", () => {
  assert.ok(Array.isArray(marathonEvents.MARATHON_EVENTS));
  assert.ok(Array.isArray(marathonEvents.COMMON_MATERIALS) && marathonEvents.COMMON_MATERIALS.length >= 3);

  const seenQrPaths = new Set();
  marathonEvents.MARATHON_EVENTS.forEach((item) => {
    assert.ok(item.id && item.name && item.shortName, "event has id/name/shortName");
    assert.ok(["open", "upcoming", "closed"].includes(item.status), "event has a supported registration status");
    assert.ok(item.highlights && Array.isArray(item.introDetails) && item.introDetails.length > 0, "event has intro");
    assert.ok(Array.isArray(item.materials) && item.materials.length > 0, "event has materials");
    assert.equal(typeof item.officialChannel, "string");
    assert.equal(typeof item.officialSite, "string");
    assert.equal(typeof item.qrCode, "string");
    assert.ok(!String(item.qrCaption || "").includes("占位码"), "qrCaption has no placeholder wording");
    if (!item.qrCode) return;
    assert.ok(item.qrCode.endsWith(".png"), `qrCode uses PNG bitmap for WeChat longpress scan: ${item.qrCode}`);
    assert.ok(!seenQrPaths.has(item.qrCode), `each event has its own QR image: ${item.qrCode}`);
    seenQrPaths.add(item.qrCode);

    const relQr = item.qrCode.replace(/^\//, "");
    const absQr = path.join(rootDir, relQr);
    assert.ok(fs.existsSync(absQr), `qrCode asset exists: ${relQr}`);
    const header = fs.readFileSync(absQr).subarray(0, 8);
    assert.deepEqual(header, Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), `valid PNG header: ${relQr}`);
  });

  const summary = marathonEvents.getMarathonSummary();
  assert.equal(summary.totalCount, marathonEvents.MARATHON_EVENTS.length);
  assert.ok(summary.openCount >= 0);
  assert.ok(summary.upcomingCount >= 0);
  const closedCount = marathonEvents.MARATHON_EVENTS.filter(item => item.status === "closed").length;
  assert.equal(summary.openCount + summary.upcomingCount + closedCount, summary.totalCount);

  assert.equal(marathonEvents.getMarathonEvents("open").length, summary.openCount);
  assert.equal(marathonEvents.getMarathonEvents("upcoming").length, summary.upcomingCount);
  assert.equal(marathonEvents.getMarathonEvents("full").length, summary.fullCount);
  assert.equal(marathonEvents.getMarathonEvents("half").length, summary.halfCount);
  assert.equal(marathonEvents.getMarathonEvents("all").length, summary.totalCount);

  const mixedEvents = [
    { status: "open", hasFull: true, hasHalf: false },
    { status: "upcoming", hasFull: false, hasHalf: true }
  ];
  assert.deepEqual(marathonEvents.getMarathonSummary(mixedEvents), {
    totalCount: 2, openCount: 1, upcomingCount: 1, fullCount: 1, halfCount: 1
  });
  assert.deepEqual(marathonEvents.getMarathonEvents("open", mixedEvents), [mixedEvents[0]]);
  assert.deepEqual(marathonEvents.getMarathonEvents("upcoming", mixedEvents), [mixedEvents[1]]);

  const wuxi = marathonEvents.getMarathonById("wx-2027");
  assert.equal(wuxi.shortName, "无锡马拉松");
  const zhoushan = marathonEvents.getMarathonById("zs-2026");
  assert.equal(zhoushan.status, "closed");
  assert.ok(marathonEvents.getMarathonEvents("full").includes(zhoushan));
  assert.ok(marathonEvents.getMarathonEvents("half").includes(zhoushan));
  assert.ok(!marathonEvents.getMarathonEvents("open").includes(zhoushan));
  assert.ok(!marathonEvents.getMarathonEvents("upcoming").includes(zhoushan));
  assert.equal(marathonEvents.getMarathonById("xm-2027"), null);
  assert.equal(marathonEvents.getMarathonById("cq-2027"), null);
  assert.equal(marathonEvents.getMarathonById("not-exist"), null);
  assert.equal(marathonEvents.getMarathonById(""), null);
});

test("列表保留筛选和摘要，规程、材料和报名操作在详情页展示", () => {
  const wxml = fs.readFileSync(path.join(rootDir, "pages/marathon/marathon.wxml"), "utf8");
  assert.ok(wxml.includes('<site-header show-back="{{true}}" back-url="/pages/index/index"></site-header>'));
  assert.ok(wxml.includes("马拉松预告与报名"));
  assert.ok(wxml.includes('bindtap="switchFilter"'));
  assert.ok(wxml.includes('bindtap="openDetail"'));
  assert.ok(!/expandedMap|introDetails|\.materials|\.qrCode|\.officialChannel/.test(wxml));
  const detail = fs.readFileSync(path.join(rootDir, "pages/marathondetail/marathondetail.wxml"), "utf8");
  for (const content of ['event.introDetails', 'event.materials', 'bindtap="previewQrCode"', 'bindtap="copyChannel"', 'show-menu-by-longpress', 'open-type="share"']) {
    assert.ok(detail.includes(content), content);
  }
});

test("列表卡片进入独立详情、支持旧分享链接、返回后保留筛选", () => {
  const { instance, calls } = loadMarathonPage();
  instance.onLoad({});
  assert.equal(instance.data.events.length, marathonEvents.MARATHON_EVENTS.length);
  assert.equal(instance.onShareAppMessage().path, "/pages/marathon/marathon");
  assert.deepEqual(calls.redirectTo, []);

  instance.switchFilter({ currentTarget: { dataset: { key: "open" } } });
  assert.equal(instance.data.activeFilter, "open");
  assert.ok(instance.data.events.every((e) => e.status === "open"));

  instance.switchFilter({ currentTarget: { dataset: { key: "half" } } });
  assert.equal(instance.data.activeFilter, "half");
  assert.ok(instance.data.events.every((e) => e.hasHalf));

  const selectedId = instance.data.events[0].id;
  instance.openDetail({ currentTarget: { dataset: { id: selectedId } } });
  instance.openDetail({ currentTarget: { dataset: { id: "not-exist" } } });
  assert.deepEqual(calls.navigateTo, ["/pages/marathondetail/marathondetail?id=" + selectedId]);
  instance.onShow();
  assert.equal(instance.data.activeFilter, "half");
  assert.ok(instance._pageMotionStartTimer);
  instance.onUnload();

  instance.switchFilter({ currentTarget: { dataset: { key: "invalid" } } });
  assert.equal(instance.data.activeFilter, "all");

  const legacy = loadMarathonPage();
  legacy.instance.onLoad({ id: "wx-2027" });
  assert.deepEqual(legacy.calls.redirectTo, ["/pages/marathondetail/marathondetail?id=wx-2027"]);
  const unknown = loadMarathonPage();
  unknown.instance.onLoad({ id: "cq-2027" });
  assert.deepEqual(unknown.calls.redirectTo, []);
});

test("详情页只加载所选赛事，支持二维码放大、复制通道和单场赛事分享", () => {
  // 二维码作为隔离的测试数据注入，不要求生产赛事配置提供未核实图片。
  const qrFixtures = ["wx-2027", "sz-2026"].map(id => ({
    ...marathonEvents.getMarathonById(id),
    qrCode: "/images/redesign/qr-" + id + ".png"
  }));
  const eventsModule = eventSourceFor(qrFixtures);
  const withViewer = loadMarathonPage({ page: 'marathondetail', eventsModule });
  withViewer.instance.onLoad({ id: "wx-2027" });
  assert.equal(withViewer.instance.data.event.id, "wx-2027");
  assert.equal(withViewer.instance.data.standalone, false);
  const eventShare = withViewer.instance.onShareAppMessage();
  assert.equal(eventShare.path, "/pages/marathondetail/marathondetail?id=wx-2027");

  withViewer.instance.previewQrCode();
  assert.equal(withViewer.calls.viewerOpen.length, 1);
  assert.equal(withViewer.calls.viewerOpen[0].current, "/images/redesign/qr-wx-2027.png");
  assert.equal(withViewer.calls.viewerOpen[0].opts.mode, "fullscreen");
  assert.equal(withViewer.calls.previewImage.length, 0);

  // 复制官方通道
  withViewer.instance.copyChannel();
  assert.equal(withViewer.calls.setClipboardData.length, 1);
  assert.ok(withViewer.calls.setClipboardData[0].data.includes("无锡马拉松"));
  assert.equal(withViewer.calls.showToast.length, 1);

  // 通过分享直接进入详情时，仍可前往列表。
  const withoutViewer = loadMarathonPage({ page: 'marathondetail', stackLength: 1, hasImageViewer: false, eventsModule });
  withoutViewer.instance.onLoad({ id: "sz-2026" });
  assert.equal(withoutViewer.instance.data.standalone, true);
  withoutViewer.instance.previewQrCode();
  assert.equal(withoutViewer.calls.previewImage.length, 1);
  assert.equal(withoutViewer.calls.previewImage[0].current, "/images/redesign/qr-sz-2026.png");

  withoutViewer.instance.onLoad({ id: "not-exist" });
  assert.equal(withoutViewer.instance.data.event, null);
  assert.equal(withoutViewer.instance.onShareAppMessage().path, "/pages/marathon/marathon");
});

test("未核实的二维码与通道不触发预览或复制，报名截止的赛事可复制赛讯渠道", () => {
  const event = marathonEvents.getMarathonById("sz-2026");
  const { instance, calls } = loadMarathonPage({ page: 'marathondetail', eventsModule: eventSourceFor([event]) });
  instance.onLoad({ id: event.id });
  instance.previewQrCode();
  instance.copyChannel();
  assert.equal(instance.data.event.id, event.id);
  assert.equal(calls.viewerOpen.length, 0);
  assert.equal(calls.previewImage.length, 0);
  assert.equal(calls.setClipboardData.length, 0);
  assert.equal(calls.showToast.length, 0);

  const closed = loadMarathonPage({ page: 'marathondetail' });
  closed.instance.onLoad({ id: "zs-2026" });
  closed.instance.previewQrCode();
  closed.instance.copyChannel();
  assert.equal(closed.instance.data.event.qrCode, '');
  assert.equal(closed.calls.viewerOpen.length, 0);
  assert.equal(closed.calls.previewImage.length, 0);
  assert.equal(closed.calls.setClipboardData[0].data, "舟山群岛马拉松");
  assert.equal(closed.instance.onShareAppMessage().title, "2026 舟山群岛马拉松 · 赛事详情");
});

test("首页与「我的」页面均已挂载马拉松预告与报名入口并可正确跳转", () => {
  const indexWxml = fs.readFileSync(path.join(rootDir, "pages/index/index.wxml"), "utf8");
  assert.ok(indexWxml.includes('class="home-marathon-carousel"'));
  assert.doesNotMatch(indexWxml, /全部赛事 →|本机推荐预览/);
  assert.ok(indexWxml.includes('bindtap="toMarathon"'));
  assert.ok(indexWxml.includes('catchtap="toMarathon"'));

  const { definition: indexDef, navigations: indexNavs } = loadHomePage(marathonEvents, {
    Date: class extends Date { static now() { return Date.parse('2026-11-26T10:00:00+08:00'); } }
  });
  assert.deepEqual(Array.from(indexDef.data.marathonPosters, event => event.id), ['zs-2026', 'wx-2027']);
  const zhoushan = indexDef.data.marathonPosters[0];
  assert.equal(zhoushan.posterStatusLabel, '报名截止');
  assert.equal(zhoushan.raceStartLabel, '12月6日 07:00');
  assert.equal(zhoushan.daysToStart, 10);
  for (const event of indexDef.data.marathonPosters) {
    const poster = fs.readFileSync(path.join(rootDir, event.posterUrl));
    assert.deepEqual(poster.subarray(0, 2), Buffer.from([0xff, 0xd8]), '推荐海报是存在的 JPEG 文件');
  }
  indexDef.toMarathon({});
  indexDef.toMarathon({ currentTarget: { dataset: { id: zhoushan.id } } });
  assert.deepEqual(indexNavs, ["/pages/marathon/marathon", "/pages/marathondetail/marathondetail?id=zs-2026"]);

  const mydataWxml = fs.readFileSync(path.join(rootDir, "pages/mydata/mydata.wxml"), "utf8");
  assert.ok(mydataWxml.includes("马拉松报名预告"));
  assert.ok(mydataWxml.includes('bindtap="toMarathon"'));

  const mydataJs = fs.readFileSync(path.join(rootDir, "pages/mydata/mydata.js"), "utf8");
  const mydataNavs = [];
  let mydataDef = null;
  vm.runInNewContext(mydataJs, {
    Page: (cfg) => { mydataDef = cfg; },
    getApp: () => ({ globalData: { userId: 0, openId: "" }, editTabbar: () => {} }),
    require: (name) => {
      if (name === "../../utils/util.js") return { request: () => {} };
      return require(path.resolve(rootDir, "pages/mydata", name));
    },
    wx: {
      navigateTo: (opts) => mydataNavs.push(opts.url)
    },
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON
  }, { filename: path.join(rootDir, "pages/mydata/mydata.js") });

  mydataDef.toMarathon();
  assert.deepEqual(mydataNavs, ["../marathon/marathon"]);
});

test("首页只轮播推荐赛事，未配置与空列表不冒用其他赛事海报", () => {
  const wuxi = marathonEvents.getMarathonById('wx-2027');
  const other = { id: 'other', shortName: '其他赛事', status: 'open' };
  const { definition } = loadHomePage(eventSourceFor([other, wuxi]));
  assert.deepEqual(Array.from(definition.data.marathonPosters, event => event.id), ['wx-2027']);
  const empty = loadHomePage(eventSourceFor([])).definition.data;
  assert.equal(empty.marathonPosters.length, 0);

  const instance = Object.assign({}, definition, { data: JSON.parse(JSON.stringify(definition.data)) });
  instance.setData = patch => Object.assign(instance.data, patch);
  instance.onMarathonSlideChange({ detail: { current: 99 } });
  assert.equal(instance.data.marathonSlideIndex, 0);
  instance.onMarathonPosterError({ currentTarget: { dataset: { id: 'wx-2027' } } });
  assert.equal(instance.data.marathonPosters[0].imageFailed, true);
});

const posterSchedule = {
  startDate: '2027-01-10',
  startTime: '07:00',
  registrationOpensAt: '2026-09-23T10:00:00+08:00',
  registrationClosesAt: '2026-10-14T18:00:00+08:00',
  drawPublishedAt: '2026-10-22T10:00:00+08:00'
};

test("海报按报名节点切换状态，开跑后停止倒计时", () => {
  const view = time => marathonEvents.getMarathonPosterInfo({ schedule: posterSchedule }, Date.parse(time));
  assert.equal(view('2026-09-23T09:59:59+08:00').posterStatusLabel, '待报名');
  assert.equal(view('2026-09-23T10:00:00+08:00').posterStatusLabel, '报名中');
  assert.equal(view('2026-10-14T18:00:00+08:00').posterStatusLabel, '报名截止');
  assert.equal(view('2026-10-22T10:00:00+08:00').posterStatusLabel, '已出签');
  assert.equal(view('2027-01-10T06:59:59+08:00').daysToStart, 0);
  assert.deepEqual(view('2027-01-10T07:00:00+08:00'), {
    posterStatus: 'started',
    posterStatusLabel: '已开跑',
    raceStartLabel: '1月10日 07:00',
    daysToStart: null
  });
});

test("首页海报读取赛事时间，北京时间跨日刷新并在离开首页时取消计时", async () => {
  let now = Date.parse('2026-11-18T23:59:45+08:00');
  let timerId = 0;
  const timers = new Map();
  const event = { ...marathonEvents.getMarathonById('wx-2027'), schedule: posterSchedule };
  const { definition } = loadHomePage(eventSourceFor([event]), {
    Date: class extends Date { static now() { return now; } },
    setTimeout(fn, delay) { timers.set(++timerId, { fn, delay }); return timerId; },
    clearTimeout(id) { timers.delete(id); }
  });
  const instance = Object.assign({}, definition, { data: JSON.parse(JSON.stringify(definition.data)) });
  instance.setData = patch => Object.assign(instance.data, patch);
  await instance.loadMarathonRecommendations();
  assert.deepEqual(instance.data.marathonPosters.map(item => [
    item.id, item.posterStatusLabel, item.raceStartLabel, item.daysToStart
  ]), [
    ['wx-2027', '已出签', '1月10日 07:00', 53]
  ]);
  instance.refreshMarathonClock();
  const timer = timers.get(instance._marathonClockTimer);
  assert.equal(timer.delay, 15000);
  now += timer.delay;
  timer.fn();
  assert.equal(instance.data.marathonPosters[0].daysToStart, 52);
  assert.equal(timers.size, 1);
  instance.onHide();
  assert.equal(timers.size, 0);
});

test("管理员可在列表取消和恢复推荐，普通跑友与团长不能操作", async () => {
  const storage = new Map([['wrc-marathon-recommend-preview-v1:42', {
    schema: 1, ids: ['xm-2027', 'wx-2027', 'cq-2027'], revision: 4
  }]]);
  const { instance, calls } = loadMarathonPage({ userId: 42, duty: '管理员/团长', storage });
  instance.onLoad({});
  instance.refreshManagePermission();
  await instance.refreshRecommendationState();
  assert.equal(instance.data.canManageRecommendations, true);
  assert.equal(instance.data.recommendationCount, 1);
  assert.equal(instance._recommendationState.revision, 4);
  await instance.toggleRecommendation({ currentTarget: { dataset: { id: 'wx-2027' } } });
  assert.equal(instance.data.recommendationCount, 0);
  assert.equal(instance.data.events.find(event => event.id === 'wx-2027').isRecommended, false);
  assert.equal(calls.showToast.at(-1).title, '已更新本机预览');
  await instance.toggleRecommendation({ currentTarget: { dataset: { id: 'wx-2027' } } });
  assert.equal(instance.data.recommendationCount, 1);
  instance.switchFilter({ currentTarget: { dataset: { key: 'full' } } });
  assert.equal(instance.data.events.find(event => event.id === 'wx-2027').isRecommended, true);
  assert.equal(instance.data.recommendationPendingId, '');

  for (const duty of ['团长', '跑友']) {
    const regular = loadMarathonPage({ userId: 43, duty });
    regular.instance.onLoad({});
    regular.instance.refreshManagePermission();
    assert.equal(regular.instance.data.canManageRecommendations, false);
    await regular.instance.toggleRecommendation({ currentTarget: { dataset: { id: 'wx-2027' } } });
    assert.equal(regular.instance.data.recommendationCount, 2);
    assert.equal(regular.calls.showToast.at(-1).title, '仅管理员可设置首页推荐');
  }
});
