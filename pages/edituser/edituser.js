// pages/edituser/edituser.js
const util = require('../../utils/util.js')
const app = getApp()
const defaultAvatarUrl = 'https://mmbiz.qpic.cn/mmbiz/icTdbqWNOwNRna42FI242Lcia07jQodd2FJGIYQfG0LAJGFxM4FbnQP6yfMxBgJ0F3YRqJCJ1aPAK2dQagdusBZg/0';

function safeDecode(value) {
  if (!value || value === 'undefined' || value === 'null') return '';
  try {
    return decodeURIComponent(value);
  } catch (err) {
    return String(value);
  }
}

Page({
  data: {
    avatarUrl: defaultAvatarUrl,
    nickName: '',
    avatarChanged: false,
    theme: (typeof wx.getSystemInfoSync === 'function' && wx.getSystemInfoSync().theme) || 'light'
  },

  onChooseAvatar(e) {
    const avatarUrl = e && e.detail && e.detail.avatarUrl;
    if (!avatarUrl) return;
    this.setData({
      avatarUrl: avatarUrl,
      avatarChanged: true
    });
  },

  submitProfileUpdate(headerUrl, nickname) {
    const hideLoading = () => {
      if (typeof wx.hideLoading === 'function') wx.hideLoading({ fail: () => {} });
    };
    const data = {
      userId: app.globalData.userId,
      header: headerUrl,
      name: nickname
    };
    util.request('user/updatewxuser', 'POST', data, '数据加载中 ...', (res) => {
      hideLoading();
      if (res && res.data && res.data.success) {
        wx.showToast({ title: '保存成功', icon: 'success', duration: 1000 });
        setTimeout(() => {
          wx.navigateBack({ delta: 1 });
        }, 800);
      } else {
        wx.showToast({ title: (res && res.data && res.data.error) || '保存失败，请重试', icon: 'none' });
      }
    }, () => {
      hideLoading();
    });
  },

  formSubmit(e) {
    const rawNick = (e && e.detail && e.detail.value && e.detail.value.nickname) || this.data.nickName || '';
    const nickname = String(rawNick).trim();
    if (!nickname) {
      wx.showToast({ title: '请输入昵称', icon: 'none' });
      return;
    }

    const avatarUrl = String(this.data.avatarUrl || '');
    const isLocalFile = this.data.avatarChanged || /^(?:wxfile:\/\/|http:\/\/tmp\/|file:\/\/)/i.test(avatarUrl);
    if (typeof wx.showLoading === 'function') {
      wx.showLoading({ title: '正在保存...', mask: true });
    }
    const hideLoading = () => {
      if (typeof wx.hideLoading === 'function') wx.hideLoading({ fail: () => {} });
    };

    if (!isLocalFile) {
      this.submitProfileUpdate(avatarUrl, nickname);
      return;
    }

    wx.uploadFile({
      filePath: avatarUrl,
      name: 'file',
      url: 'https://applet.51welink.com/sport/user/uploadimg',
      formData: {
        userId: app.globalData.userId,
        fileId: 'file'
      },
      success: (ret) => {
        let obj = {};
        try {
          obj = JSON.parse(ret.data);
        } catch (err) {
          obj = {};
        }
        const uploadedUrl = obj && obj.data && obj.data.img;
        if (!uploadedUrl) {
          hideLoading();
          wx.showToast({ title: '上传头像失败，请重试', icon: 'none' });
          return;
        }
        this.submitProfileUpdate(uploadedUrl, nickname);
      },
      fail: () => {
        hideLoading();
        wx.showToast({ title: '上传头像失败，请重试', icon: 'none' });
      }
    });
  },

  onLoad(options) {
    const decodedAvatar = safeDecode(options && options.avatarurl);
    const decodedNickname = safeDecode(options && options.nickname);
    this.setData({
      avatarUrl: decodedAvatar || defaultAvatarUrl,
      nickName: decodedNickname,
      avatarChanged: false
    });
    if (typeof wx.onThemeChange === 'function') {
      wx.onThemeChange((result) => {
        this.setData({ theme: result.theme });
      });
    }
  }
})
