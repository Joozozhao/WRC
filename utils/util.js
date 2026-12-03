const log = require('../log.js')
function formatTime(date) {  
  var year = date.getFullYear()  
  var month = date.getMonth() + 1  
  var day = date.getDate()  
  var hour = date.getHours()  
  var minute = date.getMinutes()  
  var second = date.getSeconds()  
  return [year, month, day].map(formatNumber).join('-') + ' ' + [hour, minute, second].map(formatNumber).join(':')  
}  

function formatDate(date) {  
  var year = date.getFullYear()  
  var month = date.getMonth() + 1  
  var day = date.getDate()  
  
  return [year, month, day].map(formatNumber).join('-')
}
  
function formatNumber(n) {  
  n = n.toString()  
  return n[1] ? n : '0' + n  
}
// 切割日期首位数中的0
function dislodgeZero(str) {
  let strArray = str.split("-");
  strArray = strArray.map(function(val) {
    if (val[0] == "0") {
      return (val = val.slice(1));
    } else {
      return val;
    }
  });
  return strArray.join("-");
}
// const fmtUrl = "http://47.93.234.22/"
const fmtUrl = "https://applet.51welink.com/"
const baseUrl = fmtUrl + "sport/";
const request = function(url, method, data, msg, succ, fail){
  wx.request({
    url: baseUrl + url,
    data: data,
    method: method,
    header: {
      'content-type': 'application/x-www-form-urlencoded'
    },
    success: res => {
      log.info("success："+JSON.stringify(res));
      if(succ) succ(res);
    },
    fail: err => {
      wx.showToast({
        title: '网络错误，请稍后再试...',
        icon: 'none',
        duration: 1500
      })
      log.error("----http request error! -----"+JSON.stringify(err));
      if(fail) fail(err);
    },
    complete: com => {
      log.info("请求地址："+url);
      log.info("请求结果：", com.data);
    }
  })
}
const showLogin = function(succ, fail){
  var defaultUserInfo = { nickName: '微信跑友', avatarUrl: '', gender: 1 };
  var loginWithUserInfo = function(userInfo) {
    var safeUserInfo = userInfo || defaultUserInfo;
    wx.login({
      success: function(wxLoginRes) {
        if (wxLoginRes && wxLoginRes.code) {
          var result = {
            userInfo: safeUserInfo,
            code: wxLoginRes.code
          };
          if (succ) succ(result);
        } else {
          wx.showToast({ title: '微信登录失败，请重试', icon: 'none' });
          if (fail) fail(wxLoginRes);
        }
      },
      fail: function(err) {
        wx.showToast({ title: '微信登录失败，请重试', icon: 'none' });
        if (fail) fail(err);
      }
    });
  };
  if (typeof wx.getUserProfile === 'function') {
    wx.getUserProfile({
      desc: '用于完善个人信息', // 声明获取用户个人信息后的用途，后续会展示在弹窗中，请谨慎填写
      success: function(res) {
        loginWithUserInfo((res && res.userInfo) || defaultUserInfo);
      },
      fail: function(err) {
        var msg = (err && err.errMsg) || '';
        var isExplicitCancel = /(?:cancel|deny)/i.test(msg)
          && Number(err && err.errno) !== 112
          && !/(?:privacy|scope|gesture|support)/i.test(msg);
        if (isExplicitCancel) {
          wx.showToast({ title: '已取消登录', icon: 'none' });
          if (fail) fail(err);
        } else {
          loginWithUserInfo(defaultUserInfo);
        }
      }
    });
  } else {
    loginWithUserInfo(defaultUserInfo);
  }
}

function extractUserId(body) {
  if (!body || typeof body !== 'object') return 0;
  var nested = (body.data && typeof body.data === 'object') ? body.data : {};
  return Number(body.UserId || body.userId || body.id || nested.UserId || nested.userId || nested.id || 0);
}

const performLogin = function(options) {
  var opts = options || {};
  var currentApp = opts.app || (typeof getApp === 'function' ? getApp() : null);
  var hideLoading = function() {
    if (typeof wx.hideLoading === 'function') {
      wx.hideLoading({ fail: function() {} });
    }
  };
  var persistAndNotify = function(userId, openId) {
    if (currentApp && currentApp.globalData) {
      currentApp.globalData.userId = userId;
      currentApp.globalData.openId = openId;
    }
    if (typeof wx.setStorageSync === 'function') {
      wx.setStorageSync('userId', userId);
      wx.setStorageSync('openId', openId);
    }
    hideLoading();
    if (typeof opts.onSuccess === 'function') {
      opts.onSuccess({ userId: userId, openId: openId });
    }
    wx.showToast({ title: opts.successToast || '登录成功', icon: 'none' });
  };
  var failLogin = function(err) {
    hideLoading();
    wx.showToast({ title: '登录失败，请稍后重试', icon: 'none' });
    if (typeof opts.onFail === 'function') opts.onFail(err);
  };

  showLogin(function(profile) {
    var wxUser = (profile && profile.userInfo) || {};
    var code = profile && profile.code;
    if (!code) {
      failLogin(profile);
      return;
    }
    if (typeof wx.showLoading === 'function') {
      wx.showLoading({ title: '登录中...', mask: true });
    }
    request('user/wxlogin', 'POST', { code: code, encryptedData: '', iv: '' }, '登录中...', function(loginRes) {
      var loginBody = (loginRes && loginRes.data) || {};
      var loginData = (loginBody.data && typeof loginBody.data === 'object') ? loginBody.data : {};
      var openId = loginData.openid || loginData.open_id || '';
      var unionid = loginData.unionid || '';
      var directUserId = Number(loginData.UserId || loginData.userId || loginData.id || 0);
      if (directUserId > 0 && openId) {
        persistAndNotify(directUserId, openId);
        return;
      }
      if (!openId) {
        failLogin(loginRes);
        return;
      }
      var regData = {
        openId: openId,
        imgUrl: wxUser.avatarUrl || '',
        nickName: wxUser.nickName || '微信跑友',
        sex: wxUser.gender || 1,
        unionid: unionid
      };
      request('user/wxregister', 'POST', regData, '', function(regRes) {
        var newUserId = extractUserId(regRes && regRes.data);
        if (!(newUserId > 0)) {
          failLogin(regRes);
          return;
        }
        persistAndNotify(newUserId, openId);
      }, function(err) {
        hideLoading();
        if (typeof opts.onFail === 'function') opts.onFail(err);
      });
    }, function(err) {
      hideLoading();
      if (typeof opts.onFail === 'function') opts.onFail(err);
    });
  }, opts.onFail);
};
  
function isPhone(value) {
  if (!/^1(3|4|5|6|7|8)\d{9}$/.test(value)) {
    return false
  } else {
     return true
  }
}

module.exports = {  
  formatTime: formatTime,
  formatDate: formatDate,
  dislodgeZero: dislodgeZero,
  request: request,
  showLogin: showLogin,
  performLogin: performLogin,
  isPhone: isPhone
}