// pages/userinfor/userinfor.js
var util = require('../../utils/util.js');
const { toDisplayMemberLevel } = require('../../utils/member-level.js')
var now_date = util.formatDate(new Date());
// 获取应用实例
const app = getApp()
Page({
  /**
   * 页面的初始数据
   */
  data: {
    avatarUrl: "../../images/default.png", //用户头像
    formatDate: '',
    birthday: '',
    address: '',
    jacket: '',
    trousers: '',
    shoes: '',
    sex: 1,
    addressArray: ['北京', '日照', '其他地区'],
    jacketArray: ['S', 'M', 'L', 'XL', '2XL'],
    trousersArray: ['S', 'M', 'L', 'XL', '2XL'],
    shoesArray: ['35', '36', '37', '38', '39', '40', '41', '42', '43', '44', '45'],
    headArray: ['50cm', '51cm', '52cm', '53cm', '54cm', '55cm', '56cm', '57cm', '58cm'],
    handArray: ['15cm', '16cm', '17cm', '18cm', '19cm', '20cm', '21cm'],
    addressIndex: 0,
    jacketIndex: 0,
    trousersIndex: 0,
    headIndex: 0,
    handIndex: 0,
    shoesIndex: 0,
    index: 0,
    endDate: now_date,
    accountInfo: ''
  },
  radiocon1: function () {
    this.setData({
      sex: 1
    })
  },
  onShow: function(){
    this.initUser();
  },
  radiocon2: function () {
    this.setData({
      sex: 2
    })
  },
  //日期
  // dateChange: function (e) {
  //   var that = this
  //   that.setData({
  //     clas: '',
  //     birthday: e.detail.value
  //   })
  //   console.log(this.data.birthday)
  // },
  //地区选择
  pickerSelected: function (e) {
    var idx = Number(e.detail.value) || 0
    this.setData({
      clas: '',
      addressIndex: idx,
      address: this.data.addressArray[idx]
    })
  },
  pickerJacket: function (e) {
    var idx = Number(e.detail.value) || 0
    this.setData({
      clas: '',
      jacketIndex: idx,
      jacket: this.data.jacketArray[idx]
    })
  },
  pickerTrousers: function (e) {
    var idx = Number(e.detail.value) || 0
    this.setData({
      clas: '',
      trousersIndex: idx,
      trousers: this.data.trousersArray[idx]
    })
  },
  pickerHead: function (e) {
    var idx = Number(e.detail.value) || 0
    this.setData({
      clas: '',
      headIndex: idx,
      headSize: this.data.headArray[idx]
    })
  },
  pickerHand: function (e) {
    var idx = Number(e.detail.value) || 0
    this.setData({
      clas: '',
      handIndex: idx,
      handSize: this.data.handArray[idx]
    })
  },
  pickerShoes: function (e) {
    var idx = Number(e.detail.value) || 0
    this.setData({
      clas: '',
      shoesIndex: idx,
      shoes: this.data.shoesArray[idx]
    })
  },
  loginout() {
    wx.showModal({
      title: '提示',
      content: '您确定要退出登录吗',
      success: function (res) {
        if (res.confirm) {
          wx.setStorageSync('userId', '');
          wx.setStorageSync('openId', '');
          app.globalData.userId = 0;
          app.globalData.openId = '';
          wx.reLaunch({
            url: '/pages/index/index'
          })
        }
      }
    })
  },
  onSubmit: function (e) {
    var formatDate = (e && e.detail && e.detail.value) || {}
    var userId = app.globalData.userId
    if (!String(formatDate.name || '').trim()) {
      wx.showToast({
        title: '姓名不能为空!',
        icon: 'none',
        duration: 1500
      })
      return false
    }
    if (!this.data.sex) {
      wx.showToast({
        title: '请选择性别!',
        icon: 'none',
        duration: 1500
      })
      return false
    }
    if (!this.data.address) {
      wx.showToast({
        title: '地区不能为空!',
        icon: 'none',
        duration: 1500
      })
      return false
    }
    var data = {
      userId: userId,
      mobile: formatDate.mobile,
      name: formatDate.name,
      sex: this.data.sex,
      birth: formatDate.birthday,
      address: this.data.address,
      shoes: this.data.shoes,
      trousers: formatDate.trousers,
      jacket: formatDate.jacket,
      head_size: formatDate.headSize,
      hand_size: formatDate.handSize
    }
    util.request('user/updateuser', 'POST', data, '数据加载中...', (res) => {
      if (res && res.data && res.data.success) {
        wx.showToast({
          title: '保存成功',
          icon: 'success',
          duration: 1000
        })
        setTimeout(function () {
          wx.switchTab({
            url: '../index/index'
          })
        }, 1500)
      } else {
        wx.showToast({
          title: (res && res.data && res.data.error) || '保存失败，请重试',
          icon: 'none',
          duration: 1500
        })
      }
    })
  },
  cancle: function () {
    wx.navigateBack({
      delta: 1
    })
  },

  /**
   * 生命周期函数--监听页面加载
   */
  onLoad: function (options) {
    wx.hideShareMenu({}) //此页面禁止转发
    this.initUser()
    this.initInfor()
    //获取当前小程序版本号
    const accountInfo = wx.getAccountInfoSync();
    const versionNumber=accountInfo.miniProgram.version;
    this.setData({
     versionNumber:versionNumber
    })
  },
  initUser: function () {
    var that = this;
    var userId = app.globalData.userId
    if (userId > 0) {
      //已登录
      that.setData({
        userId: userId
      })
      var data = {
        id: userId
      }
      util.request('user/get', 'POST', data, '数据加载中 ...', (res) => {
        console.log(res);
        if (res.data.success) {
          that.setData({
            avatarUrl: res.data.data.header_url,
            nickName: res.data.data.nick_name,
            score: res.data.data.score,
            duty: res.data.data.duty,
            level: res.data.data.level,
            levelLabel: toDisplayMemberLevel(res.data.data.level),
            userId: res.data.data.id
          })
        }
      })
    } else {
      that.setData({
        userId: 0
      })
    }
  },
  editUrl: function(){
    wx.navigateTo({
      url: '../edituser/edituser?avatarurl=' + encodeURIComponent(this.data.avatarUrl || '') + '&nickname=' + encodeURIComponent(this.data.nickName || '')
    })
  },
  syncPickerIndices: function (user) {
    const patch = {}
    const pairs = [
      ['address', 'addressArray', 'addressIndex'],
      ['jacket', 'jacketArray', 'jacketIndex'],
      ['trousers', 'trousersArray', 'trousersIndex'],
      ['headSize', 'headArray', 'headIndex'],
      ['handSize', 'handArray', 'handIndex'],
      ['shoes', 'shoesArray', 'shoesIndex']
    ]
    pairs.forEach(([valueKey, arrayKey, indexKey]) => {
      const list = this.data[arrayKey] || []
      const idx = list.indexOf(user[valueKey])
      patch[indexKey] = idx >= 0 ? idx : 0
    })
    this.setData(patch)
  },
  initInfor: function (e) {
    var that = this
    var userId = app.globalData.userId
    if (!userId || userId <= 0) return
    var data = {
      id: userId
    }
    util.request('user/get', 'POST', data, '数据加载中...', (res) => {
      if (res && res.data && res.data.success && res.data.data) {
        var user = res.data.data
        var nextState = {
          nickName: user.nick_name,
          mobile: user.mobile,
          name: user.name,
          sex: user.sex,
          birthday: user.birthday,
          address: user.address,
          trousers: user.trousers,
          jacket: user.jacket,
          headSize: user.head_size,
          handSize: user.hand_size,
          shoes: user.shoe_size
        }
        that.setData(nextState)
        that.syncPickerIndices(nextState)
      }
    })
  }
})
