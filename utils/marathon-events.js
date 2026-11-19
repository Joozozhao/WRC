/**
 * WRC 马拉松预告及报名数据配置与筛选工具
 * 赛事信息仅展示可核实内容；二维码未由组委会确认前不展示。
 */

const DEFAULT_QR_CODE = '';

const COMMON_MATERIALS = [
  {
    name: '有效身份证件',
    desc: '二代身份证、护照或港澳台通行证原件信息（报名与领物均须本人核验）',
    required: true
  },
  {
    name: '完赛成绩证明',
    desc: '近期中国田协认证赛事全马/半马完赛证书，用于直通达标或分区站位核验',
    required: false
  },
  {
    name: '体检与心电图报告',
    desc: '赛前 12 个月内二甲以上医院血压、常规心电图或心脏彩超体检报告',
    required: true
  },
  {
    name: '跑团群接龙报备',
    desc: '中签或成功报名后在 WRC 跑团群内登记组别、目标配速与行程，方便统一约车与合影',
    required: false
  }
];

const MARATHON_EVENTS = [
  {
    id: 'xm-2027',
    name: '2027 建发厦门马拉松赛',
    shortName: '厦门马拉松',
    status: 'upcoming',
    statusText: '已出签 · 候补以官网通知为准',
    certifications: [],
    projectTypes: ['全程马拉松 (42.195km)'],
    hasFull: true,
    hasHalf: false,
    raceDate: '2027年1月10日 07:00（官方规程）',
    // 厦门马拉松官网：2027 届竞赛规程及报名须知。
    schedule: {
      startDate: '2027-01-10',
      startTime: '07:00',
      registrationOpensAt: '2026-09-23T10:00:00+08:00',
      registrationClosesAt: '2026-10-14T18:00:00+08:00',
      drawPublishedAt: '2026-10-22T10:00:00+08:00'
    },
    location: '厦门国际会展中心（起终点）',
    regPeriod: '2026年9月23日—10月14日 18:00（已结束）',
    regDeadline: '大众抽签结果已公布；候补安排以官网为准',
    scale: '35,000 人（官方规程）',
    fee: '¥200 / 人（官方报名须知）',
    highlights: '比赛日期、规模及报名窗口已由赛事官网公布；当前预报名已结束。',
    introDetails: [
      '官方竞赛规程及报名须知请查看赛事官网。',
      '报名通道：厦门马拉松赛官方微信公众号进入赛事报名页面。',
      '二维码未核实，不提供图片扫码。'
    ],
    materials: [
      {
        name: '本人有效身份证件信息',
        desc: '二代身份证/护照/港澳台通行证，须与领物人脸识别信息一致',
        required: true
      },
      {
        name: '2025—2026 年田协认证完赛证书',
        desc: '全马或半马完赛证书用于审核成绩直通及科学分区（S/A/B/C/D 区）',
        required: false
      },
      {
        name: '《健康安全责任承诺书》与体检报告',
        desc: '线上报名须签署参赛声明；赛前领物建议随身携带一年内合格体检证明',
        required: true
      },
      {
        name: '紧急联系人及血型信息',
        desc: '填写可即时接通的赛会紧急联系人姓名与手机号',
        required: true
      }
    ],
    officialChannel: '官方公众号「厦门马拉松赛」 / 数字心动 App',
    officialUrl: '微信搜索「厦门马拉松赛」公众号 → 点击菜单栏「赛事报名」',
    officialSite: 'https://www.xmim.org',
    qrCode: '',
    qrCaption: '',
    clubTip: '已出签，可在官网查询结果和后续候补安排。'
  },
  {
    id: 'cq-2027',
    name: '2027 重庆马拉松',
    shortName: '重庆马拉松',
    status: 'upcoming',
    statusText: '已出签 · 特定资格报名以官网为准',
    certifications: [],
    projectTypes: ['全程马拉松 (42.195km)', '迷你跑 (5km)'],
    hasFull: true,
    hasHalf: false,
    raceDate: '2027年1月10日 08:00（官方规程）',
    // 重庆马拉松官网：2027 届竞赛规程及报名须知。
    schedule: {
      startDate: '2027-01-10',
      startTime: '08:00',
      // 大众报名按官网日期计算，9 月 13 日为最后一天。
      registrationOpensAt: '2026-09-02T00:00:00+08:00',
      registrationClosesAt: '2026-09-14T00:00:00+08:00',
      // 华龙网 9 月 23 日晚报道确认已出签。
      drawPublishedAt: '2026-09-23T19:09:00+08:00'
    },
    location: '重庆市（具体地点以官方规程为准）',
    regPeriod: '2026年9月2日—9月13日（已结束）',
    regDeadline: '大众已出签；官网另有特定资格选手报名安排',
    scale: '待核实',
    fee: '¥200 / 人（官方报名须知）',
    highlights: '大众抽签结果已公布。赛事日期、报名和参赛要求以重庆马拉松官网公告为准。',
    introDetails: [
      '具体赛道、组别和规模请以官方竞赛规程为准。',
      '大众预报名时间为2026年9月2日至9月13日，现已结束。',
      '报名入口：重庆马拉松官网或官方微信公众号。'
    ],
    materials: [
      {
        name: '个人实名身份证明',
        desc: '用于赛事报名实名校验、人身意外险投保及博览会本人领物',
        required: true
      },
      {
        name: '中国田协认证全马/半马完赛证书',
        desc: '满足重马直通线或提升 A/B 分区等级的选手须上传 PDF/图片证书',
        required: false
      },
      {
        name: '一年内体检报告（含心电图）',
        desc: '包含血压、心率及静息心电图结论，领物及参赛前自查健康风险',
        required: true
      }
    ],
    officialChannel: '官方公众号「重庆马拉松」 / 渝快办报名专区',
    officialUrl: '微信搜索「重庆马拉松」公众号 → 底部菜单「重马报名」',
    officialSite: 'https://www.cqmarathon.com',
    qrCode: '',
    qrCaption: '',
    clubTip: '页面原报名时间和3月比赛日期与官方信息不符，已改按官网公告标注。'
  },
  {
    id: 'wx-2027',
    name: '2027 无锡马拉松',
    shortName: '无锡马拉松',
    status: 'upcoming',
    statusText: '赛事信息待官方公布',
    certifications: [],
    projectTypes: ['全程马拉松 (42.195km)', '半程马拉松 (21.0975km)'],
    hasFull: true,
    hasHalf: true,
    raceDate: '待官方公布',
    location: '江苏省无锡市（具体地点待官方公布）',
    regPeriod: '待官方公布',
    regDeadline: '待官方公布',
    scale: '待官方公布',
    fee: '待官方公布',
    highlights: '2027届赛事日期、报名时间、规模及规程尚待官方公布。',
    introDetails: [
      '2026届官方规程不能作为2027届日期和路线依据。',
      '报名方式、组别、费用与规模待2027届官方公告。',
      '二维码未核实，不提供图片扫码。'
    ],
    materials: [
      {
        name: '二代身份证/有效护照信息',
        desc: '报名账号须完成实名认证，不可代领参赛包',
        required: true
      },
      {
        name: '2025—2026 年度官方完赛证书',
        desc: '用于成绩直通免抽签资格审核及分枪起跑区划定',
        required: false
      },
      {
        name: '电子参赛声明 & 赛前健康体检单',
        desc: '报名时在线确认《参赛声明》，领物前须准备一年内含心电图体检记录',
        required: true
      },
      {
        name: '退改候补绑定支付账户',
        desc: '预报名先缴费、未中签自动原路退回，选择参加候补需保持通道畅通',
        required: false
      }
    ],
    officialChannel: '官方小程序「参赛助手」 / 公众号「无锡马拉松」',
    officialUrl: '微信小程序搜索「参赛助手」选择 2027 无锡马拉松',
    officialSite: 'https://wuximarathon.com',
    qrCode: '',
    qrCaption: '',
    clubTip: '请以无锡马拉松官方网站后续发布的2027届信息为准。'
  },
  {
    id: 'sz-2026',
    name: '2026 深圳南山半程马拉松',
    shortName: '南山半马',
    status: 'upcoming',
    statusText: '报名信息待官方公布',
    certifications: [],
    projectTypes: ['半程马拉松 (21.0975km)'],
    hasFull: false,
    hasHalf: true,
    raceDate: '2026年12月20日（赛事目录；发枪时间待官方公布）',
    location: '广东省深圳市南山区',
    regPeriod: '未查到组委会发布报名时间；待官方公布',
    regDeadline: '报名截止日期及名额公布时间待核实',
    scale: '待官方公布',
    fee: '待官方公布',
    highlights: '已核实赛事目录列出的比赛日期为2026年12月20日；截至2026年11月17日未查到组委会正式报名公告。',
    introDetails: [
      '当前未查到本届正式竞赛规程，路线及起终点待官方公布。',
      '报名通道、报名截止日期、名额和费用均待组委会公告核实。',
      '勿使用页面旧二维码；其是否指向本届有效报名入口无法确认。'
    ],
    materials: [
      {
        name: '个人身份证明及常住联系手机',
        desc: '用于接收中签短信、领物码与赛道应急通知',
        required: true
      },
      {
        name: '半马/10公里完赛成绩证明',
        desc: '如参加百团竞速或争取前排出发区，须提交一年内有效完赛成绩单',
        required: false
      },
      {
        name: '健康自评及一年内体检证明',
        desc: '确认无高血压、心肌炎等禁忌症，领物签署纸质或电子免责声明',
        required: true
      }
    ],
    officialChannel: '官方报名通道待组委会公告核实',
    officialUrl: '请通过主办方/组委会正式公告确认入口；暂未确认报名通道',
    officialSite: '',
    qrCode: '',
    qrCaption: '',
    clubTip: '截至2026年11月17日，报名截止日期、官方报名入口及二维码有效性均待核实。'
  },
  {
    id: 'wh-2027',
    name: '2027 武汉马拉松',
    shortName: '武汉马拉松',
    status: 'upcoming',
    statusText: '即将开启 · 报名预告',
    certifications: ['世界田联金标', '中国田协 A1 类'],
    projectTypes: ['全程马拉松 (42.195km)', '半程马拉松 (21.0975km)', '13公里跑'],
    hasFull: true,
    hasHalf: true,
    raceDate: '待官方公布',
    location: '湖北省武汉市（具体地点待官方公布）',
    regPeriod: '待官方公布',
    regDeadline: '待官方公布',
    scale: '待官方公布',
    fee: '待官方公布',
    highlights: '2027届赛事日期、报名时间、规模及规程尚待官方公布。',
    introDetails: [
      '赛道路线和组别以2027届官方竞赛规程为准。',
      '官方报名时间和通道待公布。',
      '二维码未核实，不提供图片扫码。'
    ],
    materials: [
      {
        name: '实名认证身份证件',
        desc: '须本人实名注册马拉马拉或官方平台账号',
        required: true
      },
      {
        name: '近两年田协认证完赛证书（PDF/JPG）',
        desc: '提前保存清晰无遮挡成绩证书图片，以便开放报名时快速上传分区',
        required: false
      },
      {
        name: '年度体检心电图报告',
        desc: '拟报全马或半马选手建议提前完成赛前常规心肺体检',
        required: true
      }
    ],
    officialChannel: '官方公众号「武汉马拉松」 / 马拉马拉 App',
    officialUrl: '关注「武汉马拉松」公众号订阅开报提醒，开放后扫码直达',
    officialSite: 'https://www.wuhanmarathon.org',
    qrCode: '',
    qrCaption: '',
    clubTip: '请以武汉马拉松官方渠道发布的2027届公告为准。'
  },
  {
    id: 'jjh-2027',
    name: '2027 苏州金鸡湖半程马拉松',
    shortName: '金鸡湖半马',
    status: 'upcoming',
    statusText: '即将开启 · 报名预告',
    certifications: ['中国田协 A1 类', '长三角口碑半马'],
    projectTypes: ['半程马拉松 (21.0975km)', '健康跑'],
    hasFull: false,
    hasHalf: true,
    raceDate: '待2027届官方公布',
    location: '江苏省苏州市工业园区（具体地点待公布）',
    regPeriod: '待官方公布',
    regDeadline: '待官方公布',
    scale: '待官方公布',
    fee: '待官方公布',
    highlights: '苏州工业园区政府采购信息可确认2025—2027年有赛事服务安排；2027届比赛日期、报名和规程待组委会公布。',
    introDetails: [
      '赛事路线及起终点待2027届官方规程公布。',
      '报名方式、组别和费用待官方公告。',
      '二维码未核实，不提供图片扫码。'
    ],
    materials: [
      {
        name: '有效身份证件信息',
        desc: '报名与保险投保必填，港澳台及外籍跑友需准备对应证件扫描件',
        required: true
      },
      {
        name: '近期 10km 或半马完赛证明',
        desc: '部分精英区或优先批次需要提供近一年跑步记录或官方证书',
        required: false
      },
      {
        name: '《参赛者健康安全声明》',
        desc: '报名页面在线勾选确认，如有需要按官方要求补充体检材料',
        required: true
      }
    ],
    officialChannel: '官方公众号「金鸡湖半程马拉松」',
    officialUrl: '关注公众号「金鸡湖半程马拉松」等待开报推送',
    officialSite: 'https://www.suzhoumarathon.com',
    qrCode: '',
    qrCaption: '',
    clubTip: '请以赛事主办方后续发布的2027届信息为准。'
  }
];

function normalizeEventList(events) {
  return Array.isArray(events) ? events : MARATHON_EVENTS;
}

function getMarathonEvents(filterKey, events) {
  const list = normalizeEventList(events);
  switch (filterKey) {
    case 'open':
      return list.filter((item) => item && item.status === 'open');
    case 'upcoming':
      return list.filter((item) => item && item.status === 'upcoming');
    case 'full':
      return list.filter((item) => item && item.hasFull);
    case 'half':
      return list.filter((item) => item && item.hasHalf);
    case 'all':
    default:
      return list.slice();
  }
}

function getMarathonSummary(events) {
  const list = normalizeEventList(events);
  let openCount = 0;
  let upcomingCount = 0;
  let fullCount = 0;
  let halfCount = 0;

  list.forEach((item) => {
    if (!item) return;
    if (item.status === 'open') openCount += 1;
    if (item.status === 'upcoming') upcomingCount += 1;
    if (item.hasFull) fullCount += 1;
    if (item.hasHalf) halfCount += 1;
  });

  return {
    totalCount: list.length,
    openCount: openCount,
    upcomingCount: upcomingCount,
    fullCount: fullCount,
    halfCount: halfCount
  };
}

function getMarathonById(id, events) {
  if (!id) return null;
  const target = String(id).trim();
  if (!target) return null;
  const list = normalizeEventList(events);
  return list.find((item) => item && String(item.id) === target) || null;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const POSTER_STATUS_LABELS = {
  pending: '报名待公布',
  upcoming: '待报名',
  open: '报名中',
  closed: '报名截止',
  drawn: '已出签',
  started: '已开跑'
};

function getMarathonPosterInfo(event, now = Date.now()) {
  const schedule = (event && event.schedule) || {};
  const raceDay = Date.parse(schedule.startDate + 'T00:00:00Z');
  const raceStart = Date.parse(schedule.startDate + 'T' + schedule.startTime + ':00+08:00');
  const today = Math.floor((now + BEIJING_OFFSET_MS) / DAY_MS);
  const days = raceDay / DAY_MS - today;
  const started = days < 0 || (days === 0 && now >= raceStart);

  const registrationOpens = Date.parse(schedule.registrationOpensAt);
  const registrationCloses = Date.parse(schedule.registrationClosesAt);
  // 这里只录入确认已公布的抽签结果时间。
  const drawPublished = Date.parse(schedule.drawPublishedAt);
  let status = 'pending';
  if (started) status = 'started';
  else if (now >= drawPublished) status = 'drawn';
  else if (now >= registrationCloses) status = 'closed';
  else if (now >= registrationOpens) status = 'open';
  else if (now < registrationOpens) status = 'upcoming';
  else if (event && event.status === 'open') status = 'open';

  let raceStartLabel = '';
  if (Number.isFinite(raceDay)) {
    const date = new Date(raceDay);
    raceStartLabel = (date.getUTCMonth() + 1) + '月' + date.getUTCDate() + '日';
    if (Number.isFinite(raceStart)) raceStartLabel += ' ' + schedule.startTime;
  }

  return {
    posterStatus: status,
    posterStatusLabel: POSTER_STATUS_LABELS[status],
    raceStartLabel,
    daysToStart: !started && days >= 0 ? days : null
  };
}

module.exports = {
  DEFAULT_QR_CODE,
  COMMON_MATERIALS,
  MARATHON_EVENTS,
  getMarathonEvents,
  getMarathonSummary,
  getMarathonById,
  getMarathonPosterInfo
};
