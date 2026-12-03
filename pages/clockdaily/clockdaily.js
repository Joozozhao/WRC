// pages/clockin/clockin.js
var util = require('../../utils/util.js');
var clockSportTime = require('../../utils/clock-sport-time.js');
// 获取应用实例
const app = getApp()
Page({
  /**
   * 页面的初始数据
   */
  data: {
    userId: 0,
    showView: false,
    addView: true, 
    formatDate: '',
    date: '',
    sportDate: '',
    sportTimePart: '',
    tempFilePaths: '',
    actyId: 0,
    isShow_03: false,
    speed:'',
    steps: 0,
    steps_frequency: 0,
    stride: 0,
    timeArray: [
      ['3分钟','4分钟','5分钟','6分钟','7分钟','8分钟','9分钟','10分钟'],
      ['0秒','1秒','2秒','3秒','4秒','5秒','6秒','7秒','8秒','9秒','10秒','11秒','12秒','13秒','14秒','15秒','16秒','17秒','18秒','19秒','20秒','21秒','22秒','23秒','24秒','25秒','26秒','27秒','28秒','29秒','30秒','31秒','32秒','33秒','34秒','35秒','36秒','37秒','38秒','39秒','40秒','41秒','42秒','43秒','44秒','45秒','46秒','47秒','48秒','49秒','50秒','51秒','52秒','53秒','54秒','55秒','56秒','57秒','58秒','59秒']
    ],
    clockTimes: 0,
    disable: '',
    focus: false,
    subscribe: false
  },
  back: function(){
    wx.switchTab({ url: '../index/index' })
  },
  goLogin: function() {
    var that = this
    util.performLogin({
      app: app,
      onSuccess: function(auth) {
        that.setData({ userId: auth.userId })
        that.initDay()
      }
    })
  },
  uploadAction:function(){ 
    var that = this
    var openId = app.globalData.openId
    if(openId==''||openId== undefined){
      wx.showToast({
        title: '请先登录小程序！',
        icon: 'none'
      })
      setTimeout(function(){
        wx.switchTab({
          url: '../index/index',
        })
      },1000)
      return
    }
    wx.chooseImage({
      count: 1,
      sizeType: ['original','compressed'],
      sourceType: ['album','camera'],
      success:function(res) {
        var tempFilePaths = res.tempFilePaths
        var userId = app.globalData.userId
        console.log(tempFilePaths)
        if (typeof wx.showLoading === 'function') {
          wx.showLoading({ title: '正在识别截图...', mask: true })
        } else {
          wx.showToast({ icon: 'loading', title: '正在上传' })
        }
        var hideUploadLoading = function () {
          if (typeof wx.hideLoading === 'function') {
            wx.hideLoading({ fail: function () {} })
          }
        }
        wx.uploadFile({
          filePath: res.tempFilePaths[0],
          name: 'file',
          url: 'https://applet.51welink.com/sport/user/uploadimg',
          formData: { userId: userId, fileId: 'file' },
          success: function(ret){
            hideUploadLoading()
            console.log(ret);
            var obj = {}
            try {
              obj = JSON.parse(ret.data)
            } catch (err) {
              obj = {}
            }
            console.log(obj)
            var ocrData = (obj && obj.data) || {}
            var speedData = ocrData.speed
            console.log(speedData)
            if (speedData !== undefined && speedData !== null && String(speedData) !== '') {
              var speed = String(speedData)
              if (speed.substring(0, 1) == 0) {
                speed = speed.substring(1, 2) + speed.substring(2).replace("'", "′").replace("\"", "″")
              } else {
                speed = speed.replace("'", "′").replace("\"", "″")
              }
              that.setData({
                speed: speed
              })
            }
            var ocrPatch = {}
            var ocrKeys = ['distance', 'time', 'energy', 'steps', 'steps_frequency', 'stride']
            for (var i = 0; i < ocrKeys.length; i++) {
              var key = ocrKeys[i]
              if (ocrData[key] !== undefined && ocrData[key] !== null) {
                ocrPatch[key] = ocrData[key]
              }
            }
            if (Object.keys(ocrPatch).length > 0) {
              that.setData(ocrPatch)
            }
            var rawSportDate = ocrData.date !== undefined && ocrData.date !== null && String(ocrData.date).trim() !== ''
              ? ocrData.date
              : (ocrData.sportTime || ocrData.sport_time || ocrData.startTime || ocrData.start_time || ocrData.datetime)
            var timeState = clockSportTime.resolveSportTimeState(rawSportDate, new Date())
            if (timeState.recognized) {
              that._userPickedSportTime = false
              that.applySportTime(timeState)
            } else if (!that._userPickedSportTime || !that.data.date) {
              that.applySportTime(timeState)
            }
            console.log(rawSportDate)
            if (obj && obj.data) {
              that.setData({
                tempFilePaths: ocrData.img || '',
                addView: false,
                showView: true
              })
            }
          },
          fail: function(ret){
            hideUploadLoading()
            wx.showToast({ title: '上传失败，请重试', icon: 'none' })
            console.log(ret)
          }
        })
      }
    })
  },
  applySportTime: function(state) {
    this.setData({
      sportDate: state.sportDate,
      sportTimePart: state.sportTimePart,
      date: state.date
    })
  },
  onSportDateChange: function(e) {
    var picked = e && e.detail ? e.detail.value : ''
    this._userPickedSportTime = true
    this.applySportTime(clockSportTime.mergePickedSportDate(picked, this.data.sportTimePart, new Date()))
  },
  onSportTimeChange: function(e) {
    var picked = e && e.detail ? e.detail.value : ''
    this._userPickedSportTime = true
    this.applySportTime(clockSportTime.mergePickedSportTime(this.data.sportDate, picked, new Date()))
  },
  delete: function(){
    this.setData({
      showView: false,
      addView: true,
      tempFilePaths: ''
    })
  },
  pickerSpeed: function () {
    this.setData({
      clas: '',
      isShow_03: true,
      focus: false
    })
  },
  sureCallBack_03 (e) {
    this.setData({
      isShow_03: false,
      speed: parseFloat(e.detail.choosedData[0]) + '′' + parseFloat(e.detail.choosedData[1]) + '″'
    })
    console.log(e.detail)
  },
  cancleCallBack_03 () {
    this.setData({
      isShow_03: false,
    })
  },
  initDay: function(){
    var that = this
    var userId = app.globalData.userId
    if(!userId || userId <= 0) return
    var data = {
      userId : userId
    }
    console.log(data)
    util.request('user/getserialday', 'POST', data, '数据加载中 ...', (res)=>{
      if (res.data && res.data.success && res.data.data) {
        that.setData({ clockTimes: res.data.data.clockTimes || 0 })
      }
    })
  },
  submit: function(e){
    var that = this
    var formatDate = e.detail.value
    var userId = app.globalData.userId
    if (!userId || userId <= 0) {
      wx.showToast({ title: '请先登录小程序！', icon: 'none' })
      return
    }
    var fallbackSportTime = (that.data.sportDate && that.data.sportTimePart)
      ? (that.data.sportDate + ' ' + that.data.sportTimePart)
      : ''
    var data = {
      userId : userId,
      actyId: 0,
      img: that.data.tempFilePaths,
      distance: formatDate.distance,
      speed: that.data.speed,
      remark: '',
      sportTime: formatDate.date || that.data.date || fallbackSportTime || clockSportTime.formatCurrentSportTime(new Date()).date,
      duration: formatDate.time || that.data.time,
      energy: formatDate.energy || that.data.energy,
      steps: that.data.steps,
      stepRate: that.data.steps_frequency,
      stride: that.data.stride
    }
    console.log(data)
    if(that.data.tempFilePaths == ''){
      wx.showToast({
        title: '请上传图片!',
        icon: 'none',
        duration: 1500
      })
      return false
    }
    if(!formatDate.distance || Number(formatDate.distance) <= 0){
      wx.showToast({
        title: '距离不能为空!',
        icon: 'none',
        duration: 1500
      })
      return false
    }
    if(that.data.speed == ''){
      wx.showToast({
        title: '配速不能为空!',
        icon: 'none',
        duration: 1500
      })
      return false
    }
    var tmplIds = [
      'atI2vNoA9gxEHR7iiJ8SXNC5-To5F3nz1GdAiJ9jKT8',
      'WFf_l_J8AUitCUTw6x0dztYEz5P_zB5CN6MKUtARrVA',
      'qxTeZfuzyqFwoPYMJ-C8wIfRJaladzRyVDA4CRr2b7c',
      'DidkgePsPJU2N2xnJMEVEhmGu7jwQuXeHnW5T3c3J5E'
    ]
    wx.requestSubscribeMessage({
      tmplIds: tmplIds,
      success: function(result) {
        if (tmplIds.some(function(id) { return result[id] === 'accept' })) {
          util.request('user/setSubscribe', 'POST', { userId: userId }, '', function() {})
        }
      }
    })
    util.request('user/uploadsport', 'POST', data, '数据加载中 ...', (res)=>{
      console.log(res)
      if(res.data.success){
        console.log(formatDate.distance)
        console.log(that.data.clockTimes)
        that.setData({
          disable: true
        })
        // if(formatDate.distance>=5&&that.data.clockTimes==0){
        //   wx.showToast({
        //     title: '恭喜您，获得2积分',
        //     icon: 'none',
        //     duration: 2000
        //   })
        // } else {
        //   wx.showToast({
        //     title: '打卡成功',
        //     duration: 2000
        //   })
        // }  
        wx.showToast({
          title: '打卡成功',
          icon: 'none',
          duration: 1500
        })  
        setTimeout(function(){
          wx.switchTab({
            url: '../index/index',
          })
        }, 1500)

      }else{
        wx.showToast({
          title: res.data.error,
          icon: 'none',
          duration: 1500
        })  
      }
    })
  },
  myLogin: function(userId) {
    var that = this
    console.log("----"+userId)
    if (userId < 1 || userId == undefined) {
      wx.showModal({
        content: '请先登录小程序！',
        success(res) {
          if (res.confirm) {
            util.showLogin((res) => {
              var data = {
                code: res.code,
                encryptedData: "",
                iv: ""
              }
              //取用户的openid
              util.request('user/wxlogin', 'POST', data, '登录中...', (loginRes) => {
                var regData = {
                  openId: loginRes.data.data.openid,
                  imgUrl: res.userInfo.avatarUrl,
                  nickName: res.userInfo.nickName,
                  sex: res.userInfo.gender,
                  unionid: loginRes.data.data.unionid
                }
                util.request('user/wxregister', 'POST', regData, '', (regRes) => {
                  app.globalData.userId = regRes.data.UserId
                  app.globalData.openId = regData.openId
                  wx.setStorageSync('userId', regRes.data.UserId)
                  wx.setStorageSync('openId', regData.openId)
                  var data = {
                    id: regRes.data.UserId,
                    openId: regData.openId
                  }
                  wx.showLoading({
                    title: '加载中',
                    mask: true
                  })
                  util.request('/user/getuserinfo', 'POST', data, '拼命加载中 ...', (res) => {
                    if (res.data.success) {
                      that.setData({
                        avatarUrl: res.data.data.header_url,
                        nickName: res.data.data.nick_name,
                        score: res.data.data.score,
                        level: res.data.data.level,
                        userId: res.data.data.id,
                        duty: res.data.data.duty
                      })
                      if (res.data.data.duty == '团长,管理员' || res.data.data.duty == '管理员,团长') {
                        that.setData({
                          duty: '管理员/团长',
                        })
                      }
                      wx.hideLoading({
                        success: (res) => {},
                      })
                    } else {
                      app.globalData.userId = 0;
                      that.setData({
                        userId: 0
                      })
                      wx.clearStorageSync();
                      wx.hideLoading({
                        success: (res) => {},
                      })
                    }
                  })
                })
              })
            })
          } else if (res.cancel) {
            console.log('用户点击取消')
          }
        }
      })
    }
  },
  /**
   * 生命周期函数--监听页面加载
   */
  onLoad: function (options) {
    if (wx.canIUse && wx.canIUse('hideShareMenu')) {
      wx.hideShareMenu({ fail: function() {} })
    }
    var userId = app.globalData.userId || (wx.getStorageSync && wx.getStorageSync('userId')) || 0
    if (!app.globalData.openId && wx.getStorageSync) {
      var cachedOpenId = wx.getStorageSync('openId')
      if (cachedOpenId) app.globalData.openId = cachedOpenId
    }
    this._userPickedSportTime = false
    this.setData({
      userId: userId || 0
    })
    this.applySportTime(clockSportTime.formatCurrentSportTime(new Date()))
    if (!userId || userId <= 0) return
    var data = {
      id: userId
    }
    var that = this
    util.request('user/get', 'POST', data, '数据加载中...', (res)=>{
      if(res.data.success){
        that.setData({
          subscribe: res.data.data.subscribe
        })

      }
    })
    this.initDay()
  },
  onShow: function () {
    var userId = app.globalData.userId || (wx.getStorageSync && wx.getStorageSync('userId')) || 0
    if (!app.globalData.openId && wx.getStorageSync) {
      var cachedOpenId = wx.getStorageSync('openId')
      if (cachedOpenId) app.globalData.openId = cachedOpenId
    }
    if (userId && userId !== this.data.userId) {
      this.setData({ userId: userId })
    }
    if (!this.data.sportDate || !this.data.sportTimePart || !this.data.date) {
      this.applySportTime(clockSportTime.formatCurrentSportTime(new Date()))
    }
  }
})
