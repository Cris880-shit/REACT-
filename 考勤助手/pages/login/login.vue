<template>
  <view class="login-page">
    <view class="brand">
      <view class="logo">勤</view>
      <text class="brand-title">考勤助手</text>
      <text class="brand-sub">企业合规考勤 · 微信安全登录</text>
    </view>

    <button class="wx-btn" :loading="wxLoading" @tap="handleWxLogin">
      微信一键授权登录
    </button>
    <text v-if="wxCodeReady" class="wx-hint">✓ 已获取微信凭证，请完成下方工号绑定</text>
    <text v-if="guestModeHint" class="guest-hint">{{ guestModeHint }}</text>

    <view class="bind-card">
      <text class="bind-title">员工工号绑定</text>
      <view class="field">
        <text class="label">工号</text>
        <input
          :value="username"
          class="input"
          placeholder="请输入工号或姓名（如：王五）"
          placeholder-class="placeholder"
          @input="onUsernameInput"
        />
      </view>
      <view class="field">
        <text class="label">密码</text>
        <input
          :value="password"
          class="input"
          password
          placeholder="请输入密码（默认 123456）"
          placeholder-class="placeholder"
          @input="onPasswordInput"
        />
      </view>
      <button class="bind-btn" :loading="submitting" @tap="handleBindLogin">绑定并进入</button>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { mpLogin, saveUserInfo, navigateAfterLogin } from '@/utils/auth.js';

const formatLoginErrorDetail = (error) => {
  const lines = [error?.message || '登录失败'];
  if (error?.statusCode) {
    lines.push(`HTTP 状态码：${error.statusCode}`);
  }
  if (error?.responseBody) {
    try {
      lines.push(`响应体：${JSON.stringify(error.responseBody, null, 2)}`);
    } catch {
      lines.push(`响应体：${String(error.responseBody)}`);
    }
  }
  return lines.join('\n\n');
};

const username = ref('');
const password = ref('');
const wxCode = ref('');
const wxCodeReady = ref(false);
const wxLoading = ref(false);
const submitting = ref(false);
const guestModeHint = ref('');

const onUsernameInput = (e) => {
  username.value = e.detail?.value ?? '';
};

const onPasswordInput = (e) => {
  password.value = e.detail?.value ?? '';
};

const handleWxLogin = () => {
  wxLoading.value = true;
  guestModeHint.value = '';
  uni.login({
    provider: 'weixin',
    success: (res) => {
      if (res.code) {
        wxCode.value = res.code;
        wxCodeReady.value = true;
        uni.showToast({ title: '微信授权成功', icon: 'success' });
      } else {
        uni.showToast({ title: '未获取到微信 code', icon: 'none' });
      }
    },
    fail: () => {
      guestModeHint.value = '游客模式下微信登录为模拟返回，可直接用工号密码绑定进入';
      uni.showToast({ title: '游客模式：请直接工号登录', icon: 'none' });
    },
    complete: () => {
      wxLoading.value = false;
    },
  });
};

const handleBindLogin = async () => {
  const name = String(username.value || '').trim();
  const pwd = String(password.value || '');

  if (!name || !pwd) {
    uni.showToast({ title: '请填写工号和密码', icon: 'none' });
    return;
  }

  if (!wxCode.value) {
    uni.showModal({
      title: '提示',
      content: '未获取微信凭证（游客模式常见）。是否继续用工号密码登录？',
      success: (res) => {
        if (res.confirm) submitLogin(name, pwd);
      },
    });
    return;
  }

  await submitLogin(name, pwd);
};

const submitLogin = async (name, pwd) => {
  submitting.value = true;
  try {
    const payload = {
      username: name,
      password: pwd,
    };
    if (wxCode.value) {
      payload.code = wxCode.value;
    }

    console.log('[login] 即将请求 /api/mp/login, payload=', payload);

    const data = await mpLogin(payload);

    const token = data.token || data.data?.token;
    const user = data.user || data.data?.user;
    if (!token || !user) {
      throw new Error('登录响应缺少 token 或 user');
    }

    saveUserInfo(user, token);
    uni.showToast({ title: '登录成功', icon: 'success' });
    setTimeout(() => {
      navigateAfterLogin(user);
    }, 400);
  } catch (error) {
    uni.showModal({
      title: '登录失败',
      content: formatLoginErrorDetail(error),
      showCancel: false,
    });
  } finally {
    submitting.value = false;
  }
};
</script>

<style lang="scss" scoped>
.login-page {
  min-height: 100vh;
  padding: 80rpx 48rpx 48rpx;
  box-sizing: border-box;
  background: linear-gradient(180deg, #e6f4ff 0%, #f5f7fa 40%);
}

.brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  margin-bottom: 64rpx;
}

.logo {
  width: 128rpx;
  height: 128rpx;
  border-radius: 32rpx;
  background: linear-gradient(135deg, #1677ff, #4096ff);
  color: #fff;
  font-size: 64rpx;
  font-weight: 800;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 16rpx 48rpx rgba(22, 119, 255, 0.35);
}

.brand-title {
  margin-top: 28rpx;
  font-size: 44rpx;
  font-weight: 700;
  color: #111827;
}

.brand-sub {
  margin-top: 12rpx;
  font-size: 26rpx;
  color: #6b7280;
}

.wx-btn {
  width: 100%;
  height: 96rpx;
  line-height: 96rpx;
  border-radius: 48rpx;
  background: linear-gradient(135deg, #1677ff 0%, #4096ff 100%);
  color: #fff;
  font-size: 32rpx;
  font-weight: 600;
  border: none;
  box-shadow: 0 12rpx 32rpx rgba(22, 119, 255, 0.3);
}

.wx-btn::after {
  border: none;
}

.wx-hint {
  display: block;
  text-align: center;
  margin-top: 16rpx;
  font-size: 24rpx;
  color: #52c41a;
}

.guest-hint {
  display: block;
  text-align: center;
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #fa8c16;
  line-height: 1.5;
  padding: 0 16rpx;
}

.bind-card {
  margin-top: 48rpx;
  background: #fff;
  border-radius: 24rpx;
  padding: 36rpx 32rpx;
  box-shadow: 0 8rpx 32rpx rgba(0, 0, 0, 0.06);
}

.bind-title {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 28rpx;
}

.field {
  margin-bottom: 24rpx;
}

.label {
  display: block;
  font-size: 26rpx;
  color: #6b7280;
  margin-bottom: 12rpx;
}

.input {
  height: 88rpx;
  padding: 0 24rpx;
  background: #f9fafb;
  border-radius: 16rpx;
  font-size: 28rpx;
  color: #111827;
}

.placeholder {
  color: #9ca3af;
}

.bind-btn {
  margin-top: 16rpx;
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  border-radius: 44rpx;
  background: #111827;
  color: #fff;
  font-size: 30rpx;
  font-weight: 600;
  border: none;
}

.bind-btn::after {
  border: none;
}
</style>
