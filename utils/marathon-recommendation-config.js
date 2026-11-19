// 后台接口交付并联调后，再将 enabled 改为 true。
module.exports = {
  enabled: false,
  readEndpoint: 'marathon/getrecommendations',
  writeEndpoint: 'marathon/recommend',
  limit: 3,
  defaultIds: ['xm-2027', 'cq-2027', 'wx-2027'],
  posters: {
    'xm-2027': '/images/marathon/xm-2027.jpg',
    'cq-2027': '/images/marathon/cq-2027.jpg',
    'wx-2027': '/images/marathon/wx-2027.jpg'
  }
}
