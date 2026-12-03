// 后台接口交付并联调后，再将 enabled 改为 true。
module.exports = {
  enabled: false,
  readEndpoint: 'marathon/getrecommendations',
  writeEndpoint: 'marathon/recommend',
  limit: 3,
  defaultIds: ['zs-2026', 'wx-2027'],
  // 旧推荐配置可能仍包含已下架赛事。
  retiredIds: ['xm-2027', 'cq-2027'],
  posters: {
    'zs-2026': '/images/marathon/zs-2026.jpg',
    'wx-2027': '/images/marathon/wx-2027.jpg'
  }
}
