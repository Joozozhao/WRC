// 后台接口交付并联调后，再将 enabled 改为 true。
module.exports = {
  enabled: false,
  readEndpoint: 'marathon/getrecommendations',
  writeEndpoint: 'marathon/recommend',
  limit: 3,
  defaultIds: ['wx-2027'],
  // 旧推荐配置可能仍包含已下架赛事。
  retiredIds: ['xm-2027', 'cq-2027', 'zs-2026'],
  posters: {
    'wx-2027': '/images/marathon/wx-2027.jpg'
  }
}
