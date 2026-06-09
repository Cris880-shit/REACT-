<template>
  <view class="page">
    <view class="header-card">
      <view class="date-row">
        <text class="date-text">{{ currentDate }}</text>
        <text class="week-text">{{ weekLabel }}</text>
      </view>
      <text class="time-text">{{ currentTime }}</text>
      <view class="location-row">
        <text class="location-icon">📍</text>
        <text class="location-text">{{ locationText }}</text>
      </view>
    </view>

    <view class="clock-section">
      <view
        class="clock-btn"
        :class="{ 'clock-btn--done': isClockedIn }"
        @tap="handleClockIn"
      >
        <text class="clock-btn__main">{{ clockBtnMainText }}</text>
        <text class="clock-btn__sub">{{ clockBtnSubText }}</text>
      </view>
    </view>

    <view v-if="todayStatus" class="status-chip">
      <text>今日考勤状态：{{ todayStatus }}</text>
    </view>

    <view class="quick-grid">
      <view class="quick-item quick-item--leave" @tap="openLeaveModal">
        <text class="quick-item__icon">📝</text>
        <text class="quick-item__label">请假申请</text>
      </view>
      <view class="quick-item quick-item--appeal" @tap="handleAppealEntry">
        <text class="quick-item__icon">⚠️</text>
        <text class="quick-item__label">异常申诉</text>
      </view>
      <view class="quick-item quick-item--record" @tap="showRecordTip">
        <text class="quick-item__icon">📋</text>
        <text class="quick-item__label">考勤记录</text>
      </view>
    </view>

    <view class="tips-card">
      <text class="tips-title">温馨提示</text>
      <text class="tips-desc">打卡与请假数据实时同步至云端服务器，与 Web 管理端保持一致。</text>
    </view>

    <view v-if="leaveModalVisible" class="modal-mask" @tap="closeLeaveModal">
      <view class="leave-modal" @tap.stop>
        <view class="leave-modal__header">
          <text class="leave-modal__title">请假申请</text>
          <text class="leave-modal__close" @tap="closeLeaveModal">✕</text>
        </view>

        <view class="form-item">
          <text class="form-label">请假类型</text>
          <picker mode="selector" :range="leaveTypeLabels" :value="leaveTypeIndex" @change="onLeaveTypeChange">
            <view class="form-picker">
              <text>{{ leaveTypeLabels[leaveTypeIndex] }}</text>
              <text class="form-picker__arrow">▼</text>
            </view>
          </picker>
        </view>

        <view class="form-item">
          <text class="form-label">开始时间</text>
          <picker mode="date" :value="leaveForm.startTime" @change="onStartDateChange">
            <view class="form-picker">
              <text>{{ leaveForm.startTime || '请选择' }}</text>
              <text class="form-picker__arrow">▼</text>
            </view>
          </picker>
        </view>

        <view class="form-item">
          <text class="form-label">结束时间</text>
          <picker mode="date" :value="leaveForm.endTime" :start="leaveForm.startTime" @change="onEndDateChange">
            <view class="form-picker">
              <text>{{ leaveForm.endTime || '请选择' }}</text>
              <text class="form-picker__arrow">▼</text>
            </view>
          </picker>
        </view>

        <view class="form-item">
          <text class="form-label">请假事由</text>
          <textarea
            v-model="leaveForm.reason"
            class="form-textarea"
            placeholder="请简要说明请假原因"
            maxlength="200"
            :show-confirm-bar="false"
          />
        </view>

        <button class="submit-btn" :loading="leaveSubmitting" :disabled="leaveSubmitting" @tap="handleSubmitLeave">
          提交申请
        </button>
      </view>
    </view>

    <view v-if="appealModalVisible" class="modal-mask" @tap="closeAppealModal">
      <view class="leave-modal" @tap.stop>
        <view class="leave-modal__header">
          <text class="leave-modal__title">考勤异常申诉</text>
          <text class="leave-modal__close" @tap="closeAppealModal">✕</text>
        </view>

        <view class="exception-banner">
          <text class="exception-banner__label">异常日期</text>
          <text class="exception-banner__date">{{ appealException.exceptionDate }}</text>
          <view class="exception-banner__tag">{{ appealException.exceptionType }}</view>
        </view>

        <view class="form-item">
          <text class="form-label">申诉原因</text>
          <textarea
            v-model="appealForm.reason"
            class="form-textarea"
            placeholder="请详细说明异常原因，便于行政审核"
            maxlength="300"
            :show-confirm-bar="false"
          />
        </view>

        <button
          class="submit-btn submit-btn--appeal"
          :loading="appealSubmitting"
          :disabled="appealSubmitting"
          @tap="handleSubmitAppeal"
        >
          提交申诉
        </button>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { onLoad, onShow } from '@dcloudio/uni-app';
import { clockIn, checkAttendanceStatus, fetchTodayAttendance, getUserInfo, submitAppeal, submitLeaveApplication } from '@/utils/auth.js';

const isClockedIn = ref(false);
const attendanceExempt = ref(false);
const todayStatus = ref('');
const clockLoading = ref(false);
const now = ref(new Date());
const locationText = ref('正在获取定位...');
let timer = null;

const leaveModalVisible = ref(false);
const leaveSubmitting = ref(false);
const leaveTypeLabels = ['事假', '病假', '年假'];
const leaveTypeIndex = ref(0);
const leaveForm = ref({
  startTime: '',
  endTime: '',
  reason: '',
});

const appealModalVisible = ref(false);
const appealChecking = ref(false);
const appealSubmitting = ref(false);
const appealException = ref({
  exceptionDate: '',
  exceptionType: '',
  attendanceId: null,
  message: '',
});
const appealForm = ref({ reason: '' });

const weekNames = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

const currentDate = computed(() => {
  const d = now.value;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}年${m}月${day}日`;
});

const weekLabel = computed(() => weekNames[now.value.getDay()]);

const currentTime = computed(() => {
  const d = now.value;
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${h}:${min}:${s}`;
});

const clockBtnMainText = computed(() => {
  if (attendanceExempt.value) return '免打卡';
  return isClockedIn.value ? '已考勤' : '上班打卡';
});

const clockBtnSubText = computed(() => {
  if (attendanceExempt.value) return '当前处于休假/产假免卡状态';
  return isClockedIn.value ? '今日已完成打卡' : '点击同步云端考勤';
});

const formatToday = () => {
  const d = now.value;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const formatClockTime = () => {
  const d = now.value;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  const s = String(d.getSeconds()).padStart(2, '0');
  return `${y}-${m}-${day} ${h}:${min}:${s}`;
};

const fetchLocation = () => {
  uni.getLocation({
    type: 'wgs84',
    success: (res) => {
      locationText.value = `当前GPS: [${res.longitude.toFixed(4)}, ${res.latitude.toFixed(4)}] 内部合规打卡点`;
    },
    fail: () => {
      locationText.value = '定位获取失败，请检查微信定位权限';
    },
  });
};

const syncTodayAttendance = async () => {
  const userInfo = getUserInfo();
  if (!userInfo?.id) return;

  try {
    const data = await fetchTodayAttendance(userInfo.id);
    attendanceExempt.value = !!data.attendanceExempt;
    todayStatus.value = data.record?.status || (data.record ? '已记录' : '未打卡');
    isClockedIn.value = !!(data.record?.clock_in) || !!data.attendanceExempt;
  } catch (error) {
    uni.showToast({ title: error.message || '同步考勤失败', icon: 'none' });
  }
};

const handleClockIn = async () => {
  const userInfo = getUserInfo();
  if (!userInfo?.id) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }

  if (attendanceExempt.value) {
    uni.showToast({ title: '当前免打卡，无需重复操作', icon: 'none' });
    return;
  }

  if (isClockedIn.value) {
    uni.showToast({ title: '今日已打卡', icon: 'none' });
    return;
  }

  if (locationText.value.includes('失败') || locationText.value.includes('正在获取')) {
    uni.showToast({ title: '请先允许定位后再打卡', icon: 'none' });
    fetchLocation();
    return;
  }

  clockLoading.value = true;
  try {
    const data = await clockIn({
      employeeId: userInfo.id,
      location: locationText.value,
      clockTime: formatClockTime(),
    });

    isClockedIn.value = true;
    todayStatus.value = data.record?.status || '正常';
    uni.showToast({ title: '打卡数据已同步至云端！', icon: 'success' });
    await syncTodayAttendance();
  } catch (error) {
    uni.showToast({ title: error.message || '打卡失败', icon: 'none' });
  } finally {
    clockLoading.value = false;
  }
};

const resetLeaveForm = () => {
  const today = formatToday();
  leaveTypeIndex.value = 0;
  leaveForm.value = {
    startTime: today,
    endTime: today,
    reason: '',
  };
};

const openLeaveModal = () => {
  const userInfo = getUserInfo();
  if (!userInfo?.id) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }
  resetLeaveForm();
  leaveModalVisible.value = true;
};

const closeLeaveModal = () => {
  leaveModalVisible.value = false;
};

const onLeaveTypeChange = (e) => {
  leaveTypeIndex.value = Number(e.detail?.value || 0);
};

const onStartDateChange = (e) => {
  leaveForm.value.startTime = e.detail?.value || leaveForm.value.startTime;
  if (leaveForm.value.endTime && leaveForm.value.endTime < leaveForm.value.startTime) {
    leaveForm.value.endTime = leaveForm.value.startTime;
  }
};

const onEndDateChange = (e) => {
  leaveForm.value.endTime = e.detail?.value || leaveForm.value.endTime;
};

const handleSubmitLeave = async () => {
  const userInfo = getUserInfo();
  if (!userInfo?.id) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }

  const { startTime, endTime, reason } = leaveForm.value;
  if (!startTime || !endTime) {
    uni.showModal({
      title: '提示',
      content: '请选择开始与结束时间',
      showCancel: false,
    });
    return;
  }
  if (startTime > endTime) {
    uni.showModal({
      title: '提示',
      content: '开始时间不能晚于结束时间',
      showCancel: false,
    });
    return;
  }
  if (!String(reason || '').trim()) {
    uni.showModal({
      title: '提示',
      content: '请填写请假事由',
      showCancel: false,
    });
    return;
  }

  leaveSubmitting.value = true;
  try {
    const result = await submitLeaveApplication({
      employeeId: userInfo.id,
      leaveType: leaveTypeLabels[leaveTypeIndex.value],
      startTime,
      endTime,
      reason: String(reason).trim(),
    });
    closeLeaveModal();
    uni.showModal({
      title: '提交成功',
      content: result.msg || result.message || '请假申请已提交，等待审批',
      showCancel: false,
    });
  } catch (error) {
    uni.showModal({
      title: '提交失败',
      content: error.message || '请假申请提交失败',
      showCancel: false,
    });
  } finally {
    leaveSubmitting.value = false;
  }
};

const showRecordTip = () => {
  uni.showToast({ title: '请在 Web 端查看完整考勤记录', icon: 'none' });
};

const closeAppealModal = () => {
  appealModalVisible.value = false;
  appealForm.value = { reason: '' };
};

const handleAppealEntry = async () => {
  const userInfo = getUserInfo();
  if (!userInfo?.id) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }
  if (appealChecking.value) return;

  appealChecking.value = true;
  try {
    const data = await checkAttendanceStatus(userInfo.id);
    const result = data.data || data;

    if (!result.hasException) {
      uni.showToast({
        title: '您的考勤状态正常，无需申诉',
        icon: 'success',
      });
      return;
    }

    appealException.value = {
      exceptionDate: result.exceptionDate || '',
      exceptionType: result.exceptionType || '异常',
      attendanceId: result.attendanceId ?? null,
      message: result.message || '',
    };
    appealForm.value = { reason: '' };
    appealModalVisible.value = true;
  } catch (error) {
    uni.showModal({
      title: '检测失败',
      content: error.message || '无法检测考勤状态，请稍后重试',
      showCancel: false,
    });
  } finally {
    appealChecking.value = false;
  }
};

const handleSubmitAppeal = async () => {
  const userInfo = getUserInfo();
  if (!userInfo?.id) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }

  const reason = String(appealForm.value.reason || '').trim();
  if (!reason) {
    uni.showModal({
      title: '提示',
      content: '请填写申诉原因',
      showCancel: false,
    });
    return;
  }

  appealSubmitting.value = true;
  try {
    const result = await submitAppeal({
      employeeId: userInfo.id,
      exceptionDate: appealException.value.exceptionDate,
      appealReason: reason,
      ...(appealException.value.attendanceId
        ? { attendanceId: appealException.value.attendanceId }
        : {}),
    });
    closeAppealModal();
    uni.showModal({
      title: '提交成功',
      content: result.msg || result.message || '申诉已提交，等待行政审核',
      showCancel: false,
    });
  } catch (error) {
    uni.showModal({
      title: '提交失败',
      content: error.message || '申诉提交失败',
      showCancel: false,
    });
  } finally {
    appealSubmitting.value = false;
  }
};

onLoad(() => {
  fetchLocation();
});

onShow(() => {
  syncTodayAttendance();
});

onMounted(() => {
  timer = setInterval(() => {
    now.value = new Date();
  }, 1000);
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  padding: 32rpx 32rpx 48rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.header-card {
  background: linear-gradient(135deg, #1677ff 0%, #69b1ff 100%);
  border-radius: 24rpx;
  padding: 36rpx 32rpx;
  color: #fff;
  box-shadow: 0 12rpx 40rpx rgba(22, 119, 255, 0.25);
}

.date-row {
  display: flex;
  align-items: baseline;
  gap: 16rpx;
}

.date-text {
  font-size: 34rpx;
  font-weight: 600;
}

.week-text {
  font-size: 26rpx;
  opacity: 0.9;
}

.time-text {
  display: block;
  margin-top: 12rpx;
  font-size: 56rpx;
  font-weight: 700;
  letter-spacing: 2rpx;
  font-variant-numeric: tabular-nums;
}

.location-row {
  display: flex;
  align-items: flex-start;
  margin-top: 28rpx;
  padding-top: 24rpx;
  border-top: 1rpx solid rgba(255, 255, 255, 0.25);
}

.location-icon {
  font-size: 28rpx;
  margin-right: 8rpx;
  flex-shrink: 0;
}

.location-text {
  flex: 1;
  font-size: 26rpx;
  opacity: 0.95;
  line-height: 1.5;
  word-break: break-all;
}

.clock-section {
  display: flex;
  justify-content: center;
  margin: 56rpx 0 24rpx;
}

.clock-btn {
  width: 360rpx;
  height: 360rpx;
  border-radius: 50%;
  background: linear-gradient(145deg, #ff4d4f, #cf1322);
  box-shadow: 0 20rpx 60rpx rgba(255, 77, 79, 0.45);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  transition: background 0.45s ease, box-shadow 0.45s ease, transform 0.2s ease;
}

.clock-btn:active {
  transform: scale(0.97);
}

.clock-btn--done {
  background: linear-gradient(145deg, #52c41a, #389e0d);
  box-shadow: 0 20rpx 60rpx rgba(82, 196, 26, 0.45);
}

.clock-btn__main {
  font-size: 44rpx;
  font-weight: 700;
  color: #fff;
}

.clock-btn__sub {
  margin-top: 16rpx;
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.9);
  text-align: center;
  padding: 0 24rpx;
}

.status-chip {
  text-align: center;
  margin-bottom: 24rpx;
  font-size: 26rpx;
  color: #1677ff;
}

.quick-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 20rpx;
  margin-bottom: 24rpx;
}

.quick-item {
  flex: 1;
  min-width: calc(33.33% - 16rpx);
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx 16rpx;
  display: flex;
  flex-direction: column;
  align-items: center;
  box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

.quick-item:active {
  opacity: 0.85;
}

.quick-item__icon {
  font-size: 48rpx;
  margin-bottom: 12rpx;
}

.quick-item__label {
  font-size: 24rpx;
  font-weight: 600;
  color: #374151;
  text-align: center;
}

.quick-item--leave {
  border: 1rpx solid rgba(22, 119, 255, 0.12);
}

.quick-item--appeal {
  border: 1rpx solid rgba(245, 158, 11, 0.2);
}

.quick-item--record {
  border: 1rpx solid rgba(82, 196, 26, 0.12);
}

.tips-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx 32rpx;
  box-shadow: 0 4rpx 24rpx rgba(0, 0, 0, 0.04);
}

.tips-title {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 12rpx;
}

.tips-desc {
  font-size: 26rpx;
  color: #6b7280;
  line-height: 1.6;
}

.modal-mask {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.45);
  display: flex;
  align-items: flex-end;
  z-index: 999;
}

.leave-modal {
  width: 100%;
  background: #fff;
  border-radius: 32rpx 32rpx 0 0;
  padding: 32rpx 32rpx calc(32rpx + env(safe-area-inset-bottom));
  box-sizing: border-box;
  max-height: 85vh;
  overflow-y: auto;
}

.leave-modal__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 28rpx;
}

.leave-modal__title {
  font-size: 34rpx;
  font-weight: 700;
  color: #111827;
}

.leave-modal__close {
  font-size: 36rpx;
  color: #9ca3af;
  padding: 8rpx;
}

.form-item {
  margin-bottom: 24rpx;
}

.form-label {
  display: block;
  font-size: 26rpx;
  color: #6b7280;
  margin-bottom: 12rpx;
}

.form-picker {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 24rpx;
  background: #f9fafb;
  border-radius: 16rpx;
  font-size: 28rpx;
  color: #111827;
}

.form-picker__arrow {
  font-size: 20rpx;
  color: #9ca3af;
}

.form-textarea {
  width: 100%;
  min-height: 160rpx;
  padding: 24rpx;
  background: #f9fafb;
  border-radius: 16rpx;
  font-size: 28rpx;
  color: #111827;
  box-sizing: border-box;
}

.submit-btn {
  margin-top: 16rpx;
  width: 100%;
  height: 96rpx;
  line-height: 96rpx;
  border-radius: 48rpx;
  background: linear-gradient(135deg, #1677ff 0%, #4096ff 100%);
  color: #fff;
  font-size: 32rpx;
  font-weight: 600;
  border: none;
}

.submit-btn::after {
  border: none;
}

.submit-btn--appeal {
  background: linear-gradient(135deg, #f59e0b 0%, #f97316 100%);
}

.exception-banner {
  padding: 24rpx;
  margin-bottom: 24rpx;
  border-radius: 16rpx;
  background: linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%);
  border: 1rpx solid rgba(245, 158, 11, 0.2);
}

.exception-banner__label {
  display: block;
  font-size: 24rpx;
  color: #92400e;
  margin-bottom: 8rpx;
}

.exception-banner__date {
  display: block;
  font-size: 36rpx;
  font-weight: 700;
  color: #78350f;
  margin-bottom: 12rpx;
}

.exception-banner__tag {
  display: inline-block;
  padding: 6rpx 16rpx;
  border-radius: 8rpx;
  background: #f59e0b;
  color: #fff;
  font-size: 24rpx;
  font-weight: 600;
}
</style>
