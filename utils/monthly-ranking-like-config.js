// 后台接口交付并联调后，再将 enabled 改为 true。
module.exports = {
  enabled: false,
  summaryEndpoint: 'user/getmonthlikes',
  likeEndpoint: 'user/likerank',
  dailyLimitPerTarget: 1,
  allowSelfLike: false
}
