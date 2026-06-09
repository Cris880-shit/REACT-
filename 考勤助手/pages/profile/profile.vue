<template>
  <view class="page">
    <view class="profile-card">
      <view class="profile-card__top">
        <view class="avatar">{{ avatarText }}</view>
        <view class="profile-info">
          <view class="name-row">
            <text class="name">{{ user.name || '—' }}</text>
            <view class="status-tag" :class="statusTagClass">{{ statusLabel }}</view>
          </view>
          <text class="dept">{{ user.department || '—' }} · {{ user.position || '—' }}</text>
        </view>
      </view>
      <view class="tenure-row">
        <text>累计工龄 {{ user.totalWorkYears ?? 0 }} 年</text>
        <text class="dot">·</text>
        <text>本年度法定年假 {{ user.annualLeaveTotal ?? 0 }} 天</text>
      </view>
    </view>

    <view class="vacation-board">
      <view class="vacation-board__header">
        <text class="vacation-board__title">我的假期余额</text>
        <text class="vacation-board__year">{{ vacationBalance.year || currentYear }} 年度</text>
      </view>

      <view v-if="vacationLoading" class="vacation-board__loading">
        <text>加载中...</text>
      </view>

      <view v-else class="vacation-grid">
        <view class="vacation-cell vacation-cell--annual">
          <text class="vacation-cell__label">带薪年假剩余</text>
          <text class="vacation-cell__value">{{ vacationBalance.annualLeaveRemaining ?? 0 }}<text class="unit">天</text></text>
        </view>
        <view class="vacation-cell vacation-cell--flex">
          <text class="vacation-cell__label">调休剩余</text>
          <text class="vacation-cell__value">{{ vacationBalance.flexLeaveHoursRemaining ?? 0 }}<text class="unit">小时</text></text>
        </view>
        <view class="vacation-cell vacation-cell--used">
          <text class="vacation-cell__label">已休假天数</text>
          <text class="vacation-cell__value">{{ vacationBalance.usedLeaveDays ?? 0 }}<text class="unit">天</text></text>
        </view>
      </view>
    </view>

    <view class="salary-board">
      <view class="salary-board__header">
        <text class="salary-board__title">历史月份薪资</text>
        <picker mode="date" fields="month" :value="selectedMonth" @change="onMonthChange">
          <view class="month-picker">
            <text class="month-picker__value">{{ displayMonth }}</text>
            <text class="month-picker__arrow">▼</text>
          </view>
        </picker>
      </view>

      <view v-if="loading" class="salary-board__loading">
        <text>加载中...</text>
      </view>

      <view v-else class="salary-board__body">
        <view class="salary-highlight">
          <text class="salary-highlight__label">{{ displayMonth }} 预计实发</text>
          <text class="salary-highlight__value">¥{{ formatMoney(displayPayroll.estimatedIncome) }}</text>
        </view>

        <view class="salary-row">
          <text class="salary-row__label">基本薪资</text>
          <text class="salary-row__value">¥{{ formatMoney(displayPayroll.baseSalary) }}</text>
        </view>
        <view v-if="displayPayroll.fullAttendanceBonus > 0" class="salary-row">
          <text class="salary-row__label">
            满勤奖励
            <text v-if="displayPayroll.fullAttendanceConsecutiveMonths > 1" class="salary-row__sub">
              （连续 {{ displayPayroll.fullAttendanceConsecutiveMonths }} 个月）
            </text>
          </text>
          <text class="salary-row__value salary-row__value--bonus">+¥{{ formatMoney(displayPayroll.fullAttendanceBonus) }}</text>
        </view>
        <view class="salary-row">
          <text class="salary-row__label">
            考勤扣款
            <text v-if="displayPayroll.absenceCount > 0" class="salary-row__sub">
              （缺勤 {{ displayPayroll.absenceCount }} 次）
            </text>
            <text v-if="displayPayroll.leaveDays > 0" class="salary-row__sub">
              （请假 {{ displayPayroll.leaveDays }} 天）
            </text>
          </text>
          <text class="salary-row__value salary-row__value--deduct">-¥{{ formatMoney(attendanceDeduction) }}</text>
        </view>
        <view class="salary-row salary-row--net">
          <text class="salary-row__label">最终实发工资</text>
          <text class="salary-row__value salary-row__value--net">¥{{ formatMoney(displayPayroll.estimatedIncome) }}</text>
        </view>

        <text v-if="payrollSource" class="salary-board__hint">{{ payrollSource }}</text>
      </view>
    </view>

    <view class="action-section">
      <button class="logout-btn" @tap="handleLogout">退出登录</button>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import {
  clearUserInfo,
  fetchEmployeeProfile,
  fetchPayroll,
  fetchVacationBalance,
  getUserInfo,
  mergeEmployeeToUserInfo,
} from '@/utils/auth.js';

const DEFAULT_MONTH = '2026-05';
const currentYear = new Date().getFullYear();

const user = ref({});
const payroll = ref({});
const payrollMonth = ref('');
const loading = ref(false);
const vacationLoading = ref(false);
const vacationBalance = ref({
  year: currentYear,
  annualLeaveRemaining: 0,
  flexLeaveHoursRemaining: 0,
  usedLeaveDays: 0,
});
const selectedMonth = ref(DEFAULT_MONTH);
const selectedMonthKeyRef = { current: DEFAULT_MONTH };

const emptyPayroll = () => ({
  baseSalary: 0,
  estimatedIncome: 0,
  lateDeduction: 0,
  absenceDeduction: 0,
  earlyLeaveDeduction: 0,
  leaveDeduction: 0,
  fullAttendanceBonus: 0,
  fullAttendanceConsecutiveMonths: 0,
  absenceCount: 0,
  leaveDays: 0,
});

function formatMonthValue(date) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return DEFAULT_MONTH;
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

const displayMonth = computed(() => {
  const parts = String(selectedMonth.value || '').split('-');
  if (parts.length >= 2) return `${parts[0]}年${parts[1]}月`;
  return selectedMonth.value;
});

const displayPayroll = computed(() => {
  if (payrollMonth.value === selectedMonth.value && payroll.value?.month) {
    return payroll.value;
  }
  if (payrollMonth.value === selectedMonth.value) {
    return payroll.value;
  }
  return emptyPayroll();
});

const attendanceDeduction = computed(() => {
  const p = displayPayroll.value;
  return (
    Number(p.lateDeduction || 0) +
    Number(p.absenceDeduction || 0) +
    Number(p.earlyLeaveDeduction || 0) +
    Number(p.leaveDeduction || 0)
  );
});

const payrollSource = computed(() => {
  if (payrollMonth.value !== selectedMonth.value) return '';
  if (payroll.value.cacheHit) return '数据来源：缓存/数据库快照';
  if (payroll.value.source === 'calculated' || payroll.value.source === 'generated') {
    return '数据来源：实时计算';
  }
  if (payroll.value.source === 'db') return '数据来源：历史快照';
  return '';
});

const showPayrollError = (error) => {
  uni.showModal({
    title: '薪资加载失败',
    content: error?.message || '请检查后端是否已启动',
    showCancel: false,
  });
};

const refreshPayroll = async (employeeId, month) => {
  try {
    const data = await fetchPayroll(employeeId, month);
    if (selectedMonthKeyRef.current !== month) return;
    const record = { ...(data.data || data), month: (data.data || data).month || month };
    payroll.value = record;
    payrollMonth.value = month;
  } catch (error) {
    if (selectedMonthKeyRef.current !== month) return;
    payroll.value = emptyPayroll();
    payrollMonth.value = month;
    showPayrollError(error);
  }
};

const refreshVacationBalance = async (employeeId) => {
  vacationLoading.value = true;
  try {
    const data = await fetchVacationBalance(employeeId, currentYear);
    const record = data.data || data;
    vacationBalance.value = {
      year: record.year || currentYear,
      annualLeaveRemaining: record.annualLeaveRemaining ?? 0,
      flexLeaveHoursRemaining: record.flexLeaveHoursRemaining ?? 0,
      usedLeaveDays: record.usedLeaveDays ?? 0,
    };
  } catch (error) {
    uni.showModal({
      title: '假期余额加载失败',
      content: error.message || '请检查后端是否已启动',
      showCancel: false,
    });
  } finally {
    vacationLoading.value = false;
  }
};

const refreshUserFromServer = async () => {
  const cached = getUserInfo();
  if (!cached?.id || !cached?.token) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }

  loading.value = true;
  try {
    const employee = await fetchEmployeeProfile(cached.id);
    const merged = mergeEmployeeToUserInfo(employee, cached.token);
    user.value = { ...merged };
    await Promise.all([
      refreshPayroll(cached.id, selectedMonthKeyRef.current),
      refreshVacationBalance(cached.id),
    ]);
  } catch (error) {
    uni.showModal({
      title: '同步失败',
      content: error?.message || '同步员工数据失败',
      showCancel: false,
    });
    user.value = { ...cached };
  } finally {
    loading.value = false;
  }
};

const onMonthChange = async (e) => {
  const value = e.detail?.value || selectedMonth.value;
  const month = formatMonthValue(`${value}-01`);
  selectedMonthKeyRef.current = month;
  selectedMonth.value = month;
  payroll.value = emptyPayroll();
  payrollMonth.value = '';

  const cached = getUserInfo();
  if (!cached?.id) return;

  loading.value = true;
  try {
    await refreshPayroll(cached.id, month);
  } finally {
    loading.value = false;
  }
};

onShow(() => {
  refreshUserFromServer();
});

const avatarText = computed(() => (user.value.name ? user.value.name.slice(0, 1) : '员'));

const statusLabel = computed(() => {
  if (user.value.status === 'PREGNANT') return '产假中(免卡)';
  if (user.value.status === 'ON_LEAVE') return '休假中';
  return '正常';
});

const statusTagClass = computed(() => {
  if (user.value.status === 'PREGNANT') return 'status-tag--blue';
  if (user.value.status === 'ON_LEAVE') return 'status-tag--cyan';
  return 'status-tag--green';
});

const formatMoney = (val) => Number(val || 0).toLocaleString('zh-CN');

const handleLogout = () => {
  uni.showModal({
    title: '退出登录',
    content: '确定要退出当前账号吗？',
    success: (res) => {
      if (res.confirm) {
        clearUserInfo();
        uni.reLaunch({ url: '/pages/login/login' });
      }
    },
  });
};
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 32rpx 48rpx;
  box-sizing: border-box;
  background: #f5f7fa;
}

.profile-card {
  background: linear-gradient(135deg, #ffffff 0%, #f0f7ff 100%);
  border-radius: 24rpx;
  padding: 36rpx 32rpx;
  box-shadow: 0 8rpx 32rpx rgba(22, 119, 255, 0.08);
  border: 1rpx solid rgba(22, 119, 255, 0.08);
}

.profile-card__top {
  display: flex;
  align-items: center;
}

.avatar {
  width: 112rpx;
  height: 112rpx;
  border-radius: 50%;
  background: linear-gradient(135deg, #1677ff, #69b1ff);
  color: #fff;
  font-size: 44rpx;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.profile-info {
  flex: 1;
  margin-left: 28rpx;
}

.name-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 12rpx;
}

.name {
  font-size: 38rpx;
  font-weight: 700;
  color: #111827;
}

.status-tag {
  font-size: 22rpx;
  padding: 6rpx 16rpx;
  border-radius: 8rpx;
  color: #fff;
  font-weight: 500;
}

.status-tag--green {
  background: #52c41a;
}

.status-tag--blue {
  background: #1677ff;
}

.status-tag--cyan {
  background: #13c2c2;
}

.dept {
  display: block;
  margin-top: 10rpx;
  font-size: 26rpx;
  color: #6b7280;
}

.tenure-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin-top: 28rpx;
  padding-top: 24rpx;
  border-top: 1rpx solid #e5e7eb;
  font-size: 24rpx;
  color: #6b7280;
  gap: 8rpx;
}

.dot {
  color: #d1d5db;
}

.asset-strip {
  margin-top: 24rpx;
}

.vacation-board {
  margin-top: 24rpx;
  background: #fff;
  border-radius: 24rpx;
  padding: 28rpx 24rpx 32rpx;
  box-shadow: 0 8rpx 32rpx rgba(82, 196, 26, 0.08);
  border: 1rpx solid rgba(82, 196, 26, 0.08);
}

.vacation-board__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24rpx;
}

.vacation-board__title {
  font-size: 30rpx;
  font-weight: 700;
  color: #111827;
}

.vacation-board__year {
  font-size: 24rpx;
  color: #9ca3af;
}

.vacation-board__loading {
  padding: 32rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: #9ca3af;
}

.vacation-grid {
  display: flex;
  gap: 16rpx;
}

.vacation-cell {
  flex: 1;
  background: #f9fafb;
  border-radius: 16rpx;
  padding: 24rpx 16rpx;
  text-align: center;
}

.vacation-cell__label {
  display: block;
  font-size: 22rpx;
  color: #9ca3af;
  margin-bottom: 10rpx;
  line-height: 1.4;
}

.vacation-cell__value {
  font-size: 34rpx;
  font-weight: 700;
  color: #111827;
}

.vacation-cell--annual .vacation-cell__value {
  color: #52c41a;
}

.vacation-cell--flex .vacation-cell__value {
  color: #1677ff;
}

.vacation-cell--used .vacation-cell__value {
  color: #f59e0b;
}

.asset-item {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx 24rpx;
  box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

.asset-label {
  display: block;
  font-size: 24rpx;
  color: #9ca3af;
  margin-bottom: 12rpx;
}

.asset-value {
  font-size: 36rpx;
  font-weight: 700;
  color: #52c41a;
}

.unit {
  font-size: 26rpx;
  font-weight: 500;
  margin-left: 4rpx;
}

.salary-board {
  margin-top: 24rpx;
  background: #fff;
  border-radius: 24rpx;
  padding: 28rpx 24rpx 32rpx;
  box-shadow: 0 8rpx 32rpx rgba(22, 119, 255, 0.08);
  border: 1rpx solid rgba(22, 119, 255, 0.06);
}

.salary-board__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 24rpx;
}

.salary-board__title {
  font-size: 30rpx;
  font-weight: 700;
  color: #111827;
}

.month-picker {
  display: flex;
  align-items: center;
  gap: 8rpx;
  padding: 12rpx 20rpx;
  background: #f0f7ff;
  border-radius: 12rpx;
}

.month-picker__value {
  font-size: 28rpx;
  font-weight: 600;
  color: #1677ff;
}

.month-picker__arrow {
  font-size: 20rpx;
  color: #1677ff;
}

.salary-board__loading {
  padding: 48rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: #9ca3af;
}

.salary-highlight {
  padding: 28rpx 24rpx;
  margin-bottom: 16rpx;
  border-radius: 16rpx;
  background: linear-gradient(135deg, #0f172a 0%, #134e4a 45%, #0f766e 100%);
}

.salary-highlight__label {
  display: block;
  font-size: 24rpx;
  color: rgba(255, 255, 255, 0.72);
  margin-bottom: 8rpx;
}

.salary-highlight__value {
  font-size: 48rpx;
  font-weight: 700;
  color: #fff;
}

.salary-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20rpx 0;
  border-bottom: 1rpx solid #f3f4f6;
}

.salary-row--net {
  border-bottom: none;
  padding-top: 24rpx;
  margin-top: 8rpx;
  border-top: 1rpx dashed #e5e7eb;
}

.salary-row__label {
  font-size: 26rpx;
  color: #6b7280;
}

.salary-row__sub {
  font-size: 22rpx;
  color: #9ca3af;
}

.salary-row__value {
  font-size: 28rpx;
  font-weight: 600;
  color: #111827;
}

.salary-row__value--deduct {
  color: #ef4444;
}

.salary-row__value--bonus {
  color: #16a34a;
}

.salary-row__value--net {
  font-size: 32rpx;
  color: #1677ff;
}

.salary-board__hint {
  display: block;
  margin-top: 16rpx;
  font-size: 22rpx;
  color: #9ca3af;
}

.action-section {
  margin-top: 40rpx;
}

.logout-btn {
  width: 100%;
  height: 88rpx;
  line-height: 88rpx;
  border-radius: 44rpx;
  background: #fff;
  color: #6b7280;
  font-size: 28rpx;
  border: 1rpx solid #e5e7eb;
}

.logout-btn::after {
  border: none;
}
</style>
