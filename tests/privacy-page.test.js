const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { createRequire } = require("node:module");

const rootDir = path.resolve(__dirname, "..");

function loadPrivacyPage(stackLength) {
  const filename = path.join(rootDir, "pages/privacy/privacy.js");
  const localRequire = createRequire(filename);
  const calls = { navigateBack: [], switchTab: [] };
  let definition;

  vm.runInNewContext(fs.readFileSync(filename, "utf8"), {
    require: localRequire,
    setTimeout,
    clearTimeout,
    getCurrentPages: () => Array.from({ length: stackLength }, () => ({})),
    wx: {
      navigateBack: (opts) => calls.navigateBack.push(opts),
      switchTab: (opts) => calls.switchTab.push(opts)
    },
    Page: (def) => { definition = def; }
  }, { filename });

  assert.ok(definition, "pages/privacy/privacy.js registers Page");
  const instance = Object.assign({}, definition);
  instance.data = JSON.parse(JSON.stringify(definition.data));
  instance.setData = (patch) => Object.assign(instance.data, patch);
  return { instance, calls };
}

test("app.json 已注册 pages/privacy/privacy 且页面配置完整", () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, "app.json"), "utf8"));
  assert.ok(appJson.pages.includes("pages/privacy/privacy"), "pages/privacy/privacy registered in app.json");

  const pageJson = JSON.parse(fs.readFileSync(path.join(rootDir, "pages/privacy/privacy.json"), "utf8"));
  assert.equal(pageJson.navigationStyle, "custom");
  assert.equal(pageJson.navigationBarTitleText, "微网跑团 WRC 隐私协议");
  assert.equal(pageJson.usingComponents["site-header"], "/components/site-header/site-header");
});

test("我的页面底部位于参与记录之后、安全区之前挂载隐私协议入口", () => {
  const wxml = fs.readFileSync(path.join(rootDir, "pages/mydata/mydata.wxml"), "utf8");
  const activityPos = wxml.indexOf("</all-activity>");
  const privacyPos = wxml.indexOf("《微网跑团 WRC 隐私协议》");
  const bindPos = wxml.indexOf('bindtap="toPrivacy"');
  const bottomPos = wxml.indexOf('<view class="profile-bottom-space">');

  assert.ok(activityPos > 0, "mydata.wxml contains all-activity");
  assert.ok(privacyPos > activityPos, "privacy link is after all-activity");
  assert.ok(bindPos > activityPos && bindPos < bottomPos, "bindtap=toPrivacy is between all-activity and bottom space");
  assert.ok(privacyPos < bottomPos, "privacy link is before bottom space");
});

test("隐私协议页面 WXML 包含全部核心条款与确认操作", () => {
  const wxml = fs.readFileSync(path.join(rootDir, "pages/privacy/privacy.wxml"), "utf8");
  assert.ok(wxml.includes('<site-header show-back="{{true}}" back-url="/pages/mydata/mydata"></site-header>'));
  assert.ok(wxml.includes("微网跑团 WRC 隐私协议"));
  assert.ok(wxml.includes("管理人员数据清理权限"));
  assert.ok(wxml.includes("有权限对所有登录"));
  assert.ok(wxml.includes("活动奖励"));
  assert.ok(wxml.includes("最终解释权"));
  assert.ok(wxml.includes("登录、打卡即代表"));
  assert.ok(wxml.includes('bindtap="goBack"'));
});

test("隐私协议页面 onShow 触发入场动效，goBack 根据页面栈正确返回", () => {
  const fromStack = loadPrivacyPage(2);
  fromStack.instance.data.pageMotion = true;
  fromStack.instance.onShow();
  assert.equal(fromStack.instance.data.pageMotion, false);
  assert.ok(fromStack.instance._pageMotionStartTimer, "schedules pageMotion start timer");
  if (fromStack.instance._pageMotionStartTimer) clearTimeout(fromStack.instance._pageMotionStartTimer);
  if (fromStack.instance._pageMotionTimer) clearTimeout(fromStack.instance._pageMotionTimer);

  fromStack.instance.goBack();
  assert.deepEqual(JSON.parse(JSON.stringify(fromStack.calls.navigateBack)), [{ delta: 1 }]);
  assert.deepEqual(JSON.parse(JSON.stringify(fromStack.calls.switchTab)), []);

  const standalone = loadPrivacyPage(1);
  standalone.instance.goBack();
  assert.deepEqual(JSON.parse(JSON.stringify(standalone.calls.navigateBack)), []);
  assert.deepEqual(JSON.parse(JSON.stringify(standalone.calls.switchTab)), [{ url: "/pages/mydata/mydata" }]);
});
