<template>
  <view class="admin-page">
    <!-- Tab 0: 运维与状态 -->
    <view v-show="currentTab === 0" class="tab-panel">
      <view class="hero-card">
        <text class="hero-card__title">运维控制台</text>
        <text class="hero-card__date">{{ todayLabel }}</text>
      </view>

      <view class="batch-row">
        <button
          class="batch-btn batch-btn--green"
          :loading="batchLoading === 'checkIn'"
          @tap="runBatch('checkIn')"
        >
          一键打卡
        </button>
        <button
          class="batch-btn batch-btn--red"
          :loading="batchLoading === 'late'"
          @tap="runBatch('late')"
        >
          一键迟到
        </button>
        <button
          class="batch-btn batch-btn--gray"
          :loading="batchLoading === 'reset'"
          @tap="runBatch('reset')"
        >
          一键重置
        </button>
      </view>

      <view class="summary-card">
        <text class="summary-card__title">今日考勤简报</text>
        <view v-if="dashboardLoading" class="summary-loading">加载中...</view>
        <view v-else>
          <view class="stat-grid">
            <view
              class="stat-item stat-item--ok"
              :class="{ 'stat-item--active': filterStatus === 'normal' }"
              @tap="setFilterStatus('normal')"
            >
              <text class="stat-item__value">{{ summary.checkedIn }}</text>
              <text class="stat-item__label">已正常打卡</text>
            </view>
            <view
              class="stat-item stat-item--bad"
              :class="{ 'stat-item--active': filterStatus === 'absent' }"
              @tap="setFilterStatus('absent')"
            >
              <text class="stat-item__value">{{ summary.abnormal }}</text>
              <text class="stat-item__label">异常缺勤</text>
            </view>
            <view
              class="stat-item stat-item--leave"
              :class="{ 'stat-item--active': filterStatus === 'leave' }"
              @tap="setFilterStatus('leave')"
            >
              <text class="stat-item__value">{{ summary.onLeave }}</text>
              <text class="stat-item__label">请假/休假</text>
            </view>
          </view>
          <view class="progress-wrap">
            <view class="progress-bar">
              <view class="progress-bar__fill" :style="{ width: summary.rate + '%' }" />
            </view>
            <text class="progress-text">出勤率 {{ summary.rate }}%（{{ summary.total }} 人）</text>
          </view>
        </view>
      </view>

      <view class="mini-list">
        <view class="mini-list__head">
          <text class="mini-list__title">员工状态速览</text>
          <view class="mini-list__tools">
            <text v-if="filterStatus !== 'all'" class="filter-tag">{{ filterStatusLabel }} · {{ filteredAttendanceList.length }} 人</text>
            <text
              v-if="filterStatus !== 'all'"
              class="filter-reset"
              @tap="setFilterStatus('all')"
            >
              显示全部
            </text>
          </view>
        </view>
        <view v-if="dashboardLoading" class="summary-loading">加载部门列表...</view>
        <view v-else-if="!groupedAttendanceByDepartment.length" class="mini-list__empty">
          {{ filterStatus === 'all' ? '暂无数据' : '该分类下暂无员工' }}
        </view>
        <view v-else class="dept-accordion-list">
          <view
            v-for="group in groupedAttendanceByDepartment"
            :key="group.departmentName"
            class="dept-accordion"
          >
            <view class="dept-accordion__header" @tap="toggleDepartment(group.departmentName)">
              <text class="dept-accordion__name">{{ group.departmentName }}</text>
              <view class="dept-accordion__meta">
                <text class="dept-accordion__count" :class="countBadgeClass">
                  {{ group.count }} 人
                </text>
                <text class="dept-accordion__arrow">
                  {{ isDepartmentExpanded(group.departmentName) ? '▼' : '▶' }}
                </text>
              </view>
            </view>
            <view v-if="isDepartmentExpanded(group.departmentName)" class="dept-accordion__body">
              <view
                v-for="row in group.employees"
                :key="row.employee_id"
                class="dept-employee-row"
              >
                <view class="dept-employee-row__info">
                  <text class="dept-employee-row__name">{{ row.name }}</text>
                  <text v-if="row.clock_in || row.clock_out" class="dept-employee-row__time">
                    {{ row.clock_in || '—' }} / {{ row.clock_out || '—' }}
                  </text>
                </view>
                <text
                  class="mini-list__status"
                  :class="'mini-list__status--' + statusClass(row.status)"
                >
                  {{ row.status }}
                </text>
              </view>
            </view>
          </view>
        </view>
      </view>
    </view>

    <!-- Tab 1: 审批中心 -->
    <view v-show="currentTab === 1" class="tab-panel">
      <view class="section-head">
        <text class="section-head__title">审批信息中心</text>
        <text class="section-head__badge">{{ auditItems.length }} 待办</text>
      </view>

      <view v-if="auditLoading" class="summary-loading">加载审批列表...</view>
      <view v-else-if="!auditItems.length" class="empty-audit">
        <text>🎉 暂无待审批事项</text>
      </view>
      <view v-else class="audit-list">
        <view v-for="item in auditItems" :key="item.key" class="audit-card">
          <view class="audit-card__head">
            <text class="audit-card__type">{{ item.typeLabel }}</text>
            <text class="audit-card__time">{{ item.subtitle }}</text>
          </view>
          <text class="audit-card__name">{{ item.employee_name }} · {{ item.employee_department }}</text>
          <text class="audit-card__reason">{{ item.reason || '无说明' }}</text>
          <view class="audit-card__actions">
            <button
              class="audit-btn audit-btn--reject"
              :loading="auditProcessing[item.key] === 'reject'"
              :disabled="!!auditProcessing[item.key]"
              @tap="handleAudit(item, 'reject')"
            >
              拒绝
            </button>
            <button
              class="audit-btn audit-btn--approve"
              :loading="auditProcessing[item.key] === 'approve'"
              :disabled="!!auditProcessing[item.key]"
              @tap="handleAudit(item, 'approve')"
            >
              同意
            </button>
          </view>
        </view>
      </view>
    </view>

    <!-- Tab 2: 管理员个人中心 -->
    <view v-show="currentTab === 2" class="tab-panel">
      <view class="profile-card">
        <view class="profile-avatar">{{ avatarText }}</view>
        <text class="profile-name">{{ user.name || '管理员' }}</text>
        <view class="profile-tag">超级管理员</view>
        <text class="profile-dept">{{ user.department || '系统管理部' }} · {{ user.position || '管理员' }}</text>
      </view>
      <view class="profile-info-card">
        <view class="info-row">
          <text class="info-row__label">账号 ID</text>
          <text class="info-row__value">{{ user.id || '—' }}</text>
        </view>
        <view class="info-row">
          <text class="info-row__label">角色权限</text>
          <text class="info-row__value">admin</text>
        </view>
      </view>
      <button class="logout-btn" @tap="handleLogout">退出登录</button>
    </view>

    <!-- 自定义底部 TabBar -->
    <view class="admin-tabbar">
      <view
        v-for="tab in tabs"
        :key="tab.key"
        class="admin-tabbar__item"
        :class="{ 'admin-tabbar__item--active': currentTab === tab.key }"
        @tap="switchTab(tab.key)"
      >
        <view class="admin-tabbar__icon-wrap">
          <text class="admin-tabbar__icon">{{ tab.icon }}</text>
          <view
            v-if="tab.key === AUDIT_TAB_BAR_INDEX && auditBadgeCount > 0"
            class="admin-tabbar__badge"
          >
            {{ auditBadgeText }}
          </view>
        </view>
        <text class="admin-tabbar__label">{{ tab.label }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { computed, ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import {
  approveApplication,
  batchAttendanceAction,
  clearUserInfo,
  fetchAdminPendingApprovals,
  fetchTodaySummary,
  getUserInfo,
  handleAdminAppeal,
  handleEarlyLeaveRequest,
  handleOvertimeRequest,
  showNetworkErrorModal,
} from '@/utils/auth.js';

const tabs = [
  { key: 0, icon: '🧭', label: '运维' },
  { key: 1, icon: '💬', label: '审批' },
  { key: 2, icon: '👤', label: '我的' },
];

const AUDIT_TAB_BAR_INDEX = 1;
const auditBadgeCount = ref(0);

const auditBadgeText = computed(() =>
  auditBadgeCount.value > 99 ? '99+' : String(auditBadgeCount.value),
);

/** 同步待办数量到底部 TabBar 角标（自定义 TabBar + 原生 API 双通道） */
const updateTabBarBadge = () => {
  const count = auditItems.value.length;
  auditBadgeCount.value = count;

  const badgeText = count > 99 ? '99+' : String(count);
  if (count > 0) {
    uni.setTabBarBadge({
      index: AUDIT_TAB_BAR_INDEX,
      text: badgeText,
      fail: () => {},
    });
    return;
  }
  uni.removeTabBarBadge({
    index: AUDIT_TAB_BAR_INDEX,
    fail: () => {},
  });
};

const currentTab = ref(0);
const user = ref({});
const today = ref(formatToday());
const batchLoading = ref('');
const dashboardLoading = ref(false);
const auditLoading = ref(false);
const summary = ref({ checkedIn: 0, abnormal: 0, onLeave: 0, total: 0, rate: 0 });
const attendanceRecords = ref([]);
const filterStatus = ref('all');
const activeDepartments = ref([]);
const auditItems = ref([]);
/** 审批按钮 loading 状态（按 item.key 独立维护，避免列表刷新后 idx 失效） */
const auditProcessing = ref({});

const setAuditProcessing = (key, value) => {
  if (!key) return;
  const next = { ...auditProcessing.value };
  if (value) {
    next[key] = value;
  } else {
    delete next[key];
  }
  auditProcessing.value = next;
};

const clearAllAuditProcessing = () => {
  auditProcessing.value = {};
};

const NORMAL_STATUSES = ['正常', '已审批早退'];
const ABSENT_STATUSES = ['未打卡', '迟到', '早退', '异常早退'];
const LEAVE_STATUS_KEYWORDS = ['请假', '休假', '年假', '调休', '放假', '准假', '产假', 'leave', 'vacation'];

const isLeaveLikeStatus = (status) => {
  const statusText = String(status || '').trim().toLowerCase();
  if (!statusText) return false;
  return LEAVE_STATUS_KEYWORDS.some((keyword) =>
    statusText.includes(keyword.toLowerCase()),
  );
};

const buildSummaryFromRecords = (records) => {
  let checkedIn = 0;
  let abnormal = 0;
  let onLeave = 0;
  records.forEach((row) => {
    const s = row.status || '未打卡';
    if (isLeaveLikeStatus(s)) onLeave += 1;
    else if (NORMAL_STATUSES.includes(s)) checkedIn += 1;
    else if (ABSENT_STATUSES.includes(s)) abnormal += 1;
  });
  const total = records.length;
  return {
    checkedIn,
    abnormal,
    onLeave,
    total,
    rate: total ? Math.round((checkedIn / total) * 100) : 0,
  };
};

const matchesFilterStatus = (status, filter) => {
  const s = status || '未打卡';
  if (filter === 'normal') return NORMAL_STATUSES.includes(s);
  if (filter === 'leave') return isLeaveLikeStatus(s);
  if (filter === 'absent') return ABSENT_STATUSES.includes(s);
  return true;
};

const filteredAttendanceList = computed(() => {
  if (filterStatus.value === 'all') return attendanceRecords.value;
  return attendanceRecords.value.filter((row) =>
    matchesFilterStatus(row.status, filterStatus.value),
  );
});

const groupedAttendanceByDepartment = computed(() => {
  const bucket = new Map();
  filteredAttendanceList.value.forEach((row) => {
    const departmentName = row.employee_department || '未分配部门';
    if (!bucket.has(departmentName)) {
      bucket.set(departmentName, []);
    }
    bucket.get(departmentName).push(row);
  });

  return Array.from(bucket.entries())
    .map(([departmentName, employees]) => ({
      departmentName,
      count: employees.length,
      employees: employees.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-CN')),
    }))
    .sort((a, b) => a.departmentName.localeCompare(b.departmentName, 'zh-CN'));
});

const countBadgeClass = computed(() => {
  if (filterStatus.value === 'absent') return 'dept-accordion__count--bad';
  if (filterStatus.value === 'normal') return 'dept-accordion__count--ok';
  if (filterStatus.value === 'leave') return 'dept-accordion__count--leave';
  return 'dept-accordion__count--neutral';
});

const isDepartmentExpanded = (departmentName) =>
  activeDepartments.value.includes(departmentName);

const collapseAllDepartments = () => {
  activeDepartments.value = [];
};

const toggleDepartment = (departmentName) => {
  if (isDepartmentExpanded(departmentName)) {
    activeDepartments.value = activeDepartments.value.filter((name) => name !== departmentName);
    return;
  }
  activeDepartments.value = [...activeDepartments.value, departmentName];
};

const filterStatusLabel = computed(() => {
  const map = {
    all: '全部',
    normal: '已正常打卡',
    absent: '异常缺勤',
    leave: '请假/休假',
  };
  return map[filterStatus.value] || '全部';
});

const setFilterStatus = (status) => {
  filterStatus.value = status;
  collapseAllDepartments();
};

function formatToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

const todayLabel = computed(() => {
  const parts = today.value.split('-');
  return parts.length >= 3 ? `${parts[0]}年${parts[1]}月${parts[2]}日` : today.value;
});

const avatarText = computed(() => (user.value.name ? user.value.name.slice(0, 1) : '管'));

const statusClass = (status) => {
  if (status === '正常') return 'ok';
  if (isLeaveLikeStatus(status)) return 'leave';
  return 'bad';
};

const ensureAdmin = () => {
  const info = getUserInfo();
  if (!info?.token) {
    uni.reLaunch({ url: '/pages/login/login' });
    return false;
  }
  if (info.role !== 'admin') {
    uni.showModal({
      title: '无权访问',
      content: '当前账号不是管理员，将返回员工首页',
      showCancel: false,
      success: () => uni.switchTab({ url: '/pages/index/index' }),
    });
    return false;
  }
  user.value = { ...info };
  return true;
};

const loadDashboard = async () => {
  dashboardLoading.value = true;
  try {
    const data = await fetchTodaySummary(today.value);
    const payload = data.data || data;
    const employees = payload.employees || [];
    attendanceRecords.value = employees.map((row) => ({
      employee_id: row.employee_id || row.employeeId,
      name: row.name,
      employee_department: row.employee_department || row.department,
      status: row.status,
      clock_in: row.clock_in || row.clockIn,
      clock_out: row.clock_out || row.clockOut,
    }));

    summary.value = buildSummaryFromRecords(attendanceRecords.value);
  } catch (error) {
    showNetworkErrorModal(error, '加载失败');
  } finally {
    collapseAllDepartments();
    dashboardLoading.value = false;
  }
};

const buildAuditItems = (payload) => {
  const list = [];

  (payload?.appealRequests || []).forEach((row) => {
    list.push({
      key: `appeal-${row.id}`,
      kind: 'appeal',
      id: row.id,
      typeLabel: '异常考勤申诉',
      subtitle: `${row.date} · ${row.original_status || '异常'}`,
      employee_name: row.employee_name,
      employee_department: row.employee_department,
      reason: row.reason,
    });
  });

  (payload?.leaveRequests || []).forEach((row) => {
    list.push({
      key: `leave-${row.id}`,
      kind: 'leave',
      id: row.id,
      typeLabel: `${row.type || '事假'}申请`,
      subtitle: `${row.start_date} ~ ${row.end_date}`,
      employee_name: row.employee_name,
      employee_department: row.employee_department,
      reason: row.reason,
    });
  });

  (payload?.correctionRequests || []).forEach((row) => {
    list.push({
      key: `correction-${row.id}`,
      kind: 'correction',
      id: row.id,
      typeLabel: '补卡申请',
      subtitle: `${row.correction_date} ${row.correction_time || ''}`,
      employee_name: row.employee_name,
      employee_department: row.employee_department,
      reason: row.reason,
    });
  });

  (payload?.earlyLeaveRequests || []).forEach((row) => {
    list.push({
      key: `early-${row.id}`,
      kind: 'early_leave',
      id: row.id,
      typeLabel: '早退申请',
      subtitle: `${row.start_date || row.correction_date}`,
      employee_name: row.employee_name,
      employee_department: row.employee_department,
      reason: row.reason,
    });
  });

  (payload?.overtimeRequests || []).forEach((row) => {
    const typeLabel = row.type === 'flex' ? '调休' : '加班费';
    list.push({
      key: `overtime-${row.id}`,
      kind: 'overtime',
      id: row.id,
      typeLabel: '加班申请',
      subtitle: `${row.date} · ${row.duration}h · ${typeLabel}`,
      employee_name: row.employee_name,
      employee_department: row.employee_department,
      reason: row.reason,
    });
  });

  return list;
};

const loadAuditList = async () => {
  auditLoading.value = true;
  try {
    const payload = await fetchAdminPendingApprovals();
    auditItems.value = buildAuditItems(payload);
  } catch (error) {
    showNetworkErrorModal(error, '审批加载失败');
    auditItems.value = [];
  } finally {
    auditLoading.value = false;
    clearAllAuditProcessing();
    updateTabBarBadge();
  }
};

const runBatch = (action) => {
  const execute = async () => {
    batchLoading.value = action;
    try {
      const data = await batchAttendanceAction(action, today.value);
      uni.showModal({
        title: '操作成功',
        content: data.message || '批量操作已完成',
        showCancel: false,
      });
      await loadDashboard();
      filterStatus.value = 'all';
      collapseAllDepartments();
    } catch (error) {
      showNetworkErrorModal(error, '操作失败');
    } finally {
      batchLoading.value = '';
    }
  };

  if (action === 'reset') {
    uni.showModal({
      title: '确认重置',
      content: `将清空 ${today.value} 的全部考勤记录，是否继续？`,
      success: (res) => {
        if (res.confirm) execute();
      },
    });
    return;
  }
  execute();
};

const handleAudit = async (item, decision) => {
  const itemKey = item?.key;
  if (!itemKey || auditProcessing.value[itemKey]) return;

  setAuditProcessing(itemKey, decision);

  const showResultModal = (result, approveTitle, fallback) => {
    const isSoftFail = result?.success === false;
    uni.showModal({
      title: isSoftFail ? '提示' : (decision === 'approve' ? approveTitle : '已拒绝'),
      content: result?.message || result?.msg || fallback,
      showCancel: false,
    });
  };

  try {
    let result;
    if (item.kind === 'appeal') {
      result = await handleAdminAppeal(item.id, decision);
      showResultModal(result, '已通过', '申诉处理完成，考勤/薪资将同步更新');
    } else if (item.kind === 'early_leave') {
      result = await handleEarlyLeaveRequest(item.id, decision);
      showResultModal(result, '处理完成', '早退申请已处理');
    } else if (item.kind === 'overtime') {
      result = await handleOvertimeRequest(item.id, decision);
      showResultModal(result, '处理完成', '加班申请已处理');
    } else {
      result = await approveApplication(item.kind, item.id, decision);
      showResultModal(result, '处理完成', '申请已处理');
    }
    await loadAuditList();
    if (currentTab.value === 0) await loadDashboard();
  } catch (error) {
    showNetworkErrorModal(error, '审批失败');
  } finally {
    setAuditProcessing(itemKey, '');
  }
};

const switchTab = (key) => {
  currentTab.value = key;
  if (key === 0) loadDashboard();
  if (key === 1) loadAuditList();
};

const handleLogout = () => {
  uni.showModal({
    title: '退出登录',
    content: '确定退出管理控制台？',
    success: (res) => {
      if (res.confirm) {
        clearUserInfo();
        uni.reLaunch({ url: '/pages/login/login' });
      }
    },
  });
};

onShow(() => {
  if (!ensureAdmin()) return;
  today.value = formatToday();
  if (currentTab.value === 0) loadDashboard();
  loadAuditList();
});
</script>

<style lang="scss" scoped>
.admin-page {
  min-height: 100vh;
  padding-bottom: calc(120rpx + env(safe-area-inset-bottom));
  background: #f3f4f6;
  box-sizing: border-box;
}

.tab-panel {
  padding: 24rpx 28rpx 32rpx;
}

.hero-card {
  padding: 32rpx 28rpx;
  border-radius: 24rpx;
  background: linear-gradient(135deg, #111827 0%, #1f2937 60%, #374151 100%);
  color: #fff;
  margin-bottom: 24rpx;
}

.hero-card__title {
  display: block;
  font-size: 36rpx;
  font-weight: 700;
}

.hero-card__date {
  display: block;
  margin-top: 8rpx;
  font-size: 26rpx;
  opacity: 0.75;
}

.batch-row {
  display: flex;
  gap: 12rpx;
  margin-bottom: 24rpx;
}

.batch-btn {
  flex: 1;
  min-width: 0;
  height: 88rpx;
  padding: 0 8rpx;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 24rpx;
  font-weight: 600;
  border-radius: 16rpx;
  border: none;
  color: #fff;
  text-align: center;
  line-height: 1.2;
  box-sizing: border-box;
}

.batch-btn::after {
  border: none;
}

.batch-btn--green {
  background: linear-gradient(135deg, #52c41a, #389e0d);
}

.batch-btn--red {
  background: linear-gradient(135deg, #ff4d4f, #cf1322);
}

.batch-btn--gray {
  background: linear-gradient(135deg, #9ca3af, #6b7280);
}

.summary-card,
.profile-info-card,
.mini-list {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx 24rpx;
  margin-bottom: 24rpx;
  box-shadow: 0 4rpx 20rpx rgba(0, 0, 0, 0.04);
}

.summary-card__title,
.mini-list__title,
.section-head__title {
  font-size: 30rpx;
  font-weight: 700;
  color: #111827;
}

.mini-list__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  margin-bottom: 8rpx;
}

.mini-list__tools {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.filter-tag {
  font-size: 22rpx;
  color: #1677ff;
  background: #e6f4ff;
  padding: 6rpx 14rpx;
  border-radius: 999rpx;
}

.filter-reset {
  font-size: 22rpx;
  color: #6b7280;
  padding: 6rpx 10rpx;
}

.summary-loading {
  padding: 32rpx 0;
  text-align: center;
  color: #9ca3af;
  font-size: 26rpx;
}

.stat-grid {
  display: flex;
  gap: 16rpx;
  margin-top: 20rpx;
}

.stat-item {
  flex: 1;
  text-align: center;
  padding: 20rpx 12rpx;
  border-radius: 16rpx;
  background: #f9fafb;
  border: 2rpx solid transparent;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.stat-item--active {
  border-color: currentColor;
  box-shadow: 0 6rpx 20rpx rgba(0, 0, 0, 0.08);
}

.stat-item--ok.stat-item--active {
  border-color: #52c41a;
  background: #f6ffed;
}

.stat-item--bad.stat-item--active {
  border-color: #ef4444;
  background: #fff1f0;
}

.stat-item--leave.stat-item--active {
  border-color: #1677ff;
  background: #e6f4ff;
}

.stat-item__value {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
}

.stat-item__label {
  display: block;
  margin-top: 8rpx;
  font-size: 22rpx;
  color: #6b7280;
}

.stat-item--ok .stat-item__value {
  color: #52c41a;
}

.stat-item--bad .stat-item__value {
  color: #ef4444;
}

.stat-item--leave .stat-item__value {
  color: #1677ff;
}

.progress-wrap {
  margin-top: 24rpx;
}

.progress-bar {
  height: 16rpx;
  background: #e5e7eb;
  border-radius: 999rpx;
  overflow: hidden;
}

.progress-bar__fill {
  height: 100%;
  background: linear-gradient(90deg, #52c41a, #1677ff);
  border-radius: 999rpx;
  transition: width 0.3s ease;
}

.progress-text {
  display: block;
  margin-top: 12rpx;
  font-size: 24rpx;
  color: #6b7280;
}

.dept-accordion-list {
  margin-top: 16rpx;
  display: flex;
  flex-direction: column;
  gap: 16rpx;
}

.dept-accordion {
  border-radius: 16rpx;
  overflow: hidden;
  background: #f9fafb;
  border: 1rpx solid #e5e7eb;
}

.dept-accordion__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 22rpx 24rpx;
  background: linear-gradient(135deg, #1f2937 0%, #374151 100%);
}

.dept-accordion__header:active {
  opacity: 0.92;
}

.dept-accordion__name {
  flex: 1;
  min-width: 0;
  font-size: 28rpx;
  font-weight: 700;
  color: #f9fafb;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dept-accordion__meta {
  display: flex;
  align-items: center;
  gap: 12rpx;
  flex-shrink: 0;
}

.dept-accordion__count {
  font-size: 22rpx;
  font-weight: 700;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
  line-height: 1.3;
}

.dept-accordion__count--neutral {
  color: #e5e7eb;
  background: rgba(255, 255, 255, 0.14);
}

.dept-accordion__count--ok {
  color: #bbf7d0;
  background: rgba(34, 197, 94, 0.28);
}

.dept-accordion__count--bad {
  color: #fecaca;
  background: rgba(239, 68, 68, 0.35);
}

.dept-accordion__count--leave {
  color: #bfdbfe;
  background: rgba(59, 130, 246, 0.32);
}

.dept-accordion__arrow {
  font-size: 22rpx;
  color: rgba(255, 255, 255, 0.72);
  width: 28rpx;
  text-align: center;
}

.dept-accordion__body {
  padding: 8rpx 16rpx 8rpx 32rpx;
  background: #fff;
  border-top: 1rpx solid #e5e7eb;
}

.dept-employee-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16rpx;
  padding: 18rpx 8rpx 18rpx 16rpx;
  border-bottom: 1rpx solid #f3f4f6;
}

.dept-employee-row:last-child {
  border-bottom: none;
}

.dept-employee-row__info {
  flex: 1;
  min-width: 0;
}

.dept-employee-row__name {
  display: block;
  font-size: 26rpx;
  font-weight: 600;
  color: #111827;
}

.dept-employee-row__time {
  display: block;
  margin-top: 6rpx;
  font-size: 22rpx;
  color: #9ca3af;
}

.mini-list__status {
  font-size: 22rpx;
  font-weight: 600;
  padding: 4rpx 12rpx;
  border-radius: 8rpx;
}

.mini-list__status--ok {
  color: #52c41a;
  background: #f6ffed;
}

.mini-list__status--bad {
  color: #ef4444;
  background: #fff1f0;
}

.mini-list__status--leave {
  color: #1677ff;
  background: #e6f4ff;
}

.mini-list__empty {
  padding: 24rpx 0;
  text-align: center;
  color: #9ca3af;
  font-size: 24rpx;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 20rpx;
}

.section-head__badge {
  font-size: 24rpx;
  color: #fff;
  background: #ef4444;
  padding: 6rpx 16rpx;
  border-radius: 999rpx;
}

.empty-audit {
  padding: 80rpx 0;
  text-align: center;
  color: #6b7280;
  font-size: 28rpx;
}

.audit-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 24rpx;
  margin-bottom: 20rpx;
  box-shadow: 0 4rpx 16rpx rgba(0, 0, 0, 0.04);
}

.audit-card__head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 12rpx;
}

.audit-card__type {
  font-size: 26rpx;
  font-weight: 700;
  color: #1677ff;
}

.audit-card__time {
  font-size: 22rpx;
  color: #9ca3af;
}

.audit-card__name {
  display: block;
  font-size: 28rpx;
  font-weight: 600;
  color: #111827;
}

.audit-card__reason {
  display: block;
  margin-top: 8rpx;
  font-size: 24rpx;
  color: #6b7280;
  line-height: 1.5;
}

.audit-card__actions {
  display: flex;
  gap: 16rpx;
  margin-top: 20rpx;
}

.audit-btn {
  flex: 1;
  height: 72rpx;
  line-height: 72rpx;
  border-radius: 12rpx;
  font-size: 26rpx;
  font-weight: 600;
  border: none;
}

.audit-btn::after {
  border: none;
}

.audit-btn--reject {
  background: #fff;
  color: #ef4444;
  border: 1rpx solid #fecaca;
}

.audit-btn--approve {
  background: linear-gradient(135deg, #1677ff, #4096ff);
  color: #fff;
}

.profile-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 48rpx 32rpx;
  background: linear-gradient(135deg, #111827, #374151);
  border-radius: 24rpx;
  color: #fff;
  margin-bottom: 24rpx;
}

.profile-avatar {
  width: 120rpx;
  height: 120rpx;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.15);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 48rpx;
  font-weight: 700;
}

.profile-name {
  margin-top: 20rpx;
  font-size: 38rpx;
  font-weight: 700;
}

.profile-tag {
  margin-top: 12rpx;
  padding: 6rpx 20rpx;
  border-radius: 999rpx;
  background: #f59e0b;
  font-size: 22rpx;
  font-weight: 600;
}

.profile-dept {
  margin-top: 16rpx;
  font-size: 24rpx;
  opacity: 0.8;
}

.info-row {
  display: flex;
  justify-content: space-between;
  padding: 16rpx 0;
  border-bottom: 1rpx solid #f3f4f6;
}

.info-row__label {
  font-size: 26rpx;
  color: #6b7280;
}

.info-row__value {
  font-size: 26rpx;
  color: #111827;
  font-weight: 600;
}

.logout-btn {
  width: 100%;
  height: 96rpx;
  line-height: 96rpx;
  border-radius: 48rpx;
  background: #fff;
  color: #ef4444;
  font-size: 30rpx;
  font-weight: 600;
  border: 1rpx solid #fecaca;
}

.logout-btn::after {
  border: none;
}

.admin-tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  background: #fff;
  border-top: 1rpx solid #e5e7eb;
  padding-bottom: env(safe-area-inset-bottom);
  z-index: 100;
}

.admin-tabbar__item {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 16rpx 0 12rpx;
  color: #9ca3af;
}

.admin-tabbar__item--active {
  color: #1677ff;
}

.admin-tabbar__icon-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.admin-tabbar__icon {
  font-size: 36rpx;
}

.admin-tabbar__badge {
  position: absolute;
  top: -8rpx;
  right: -20rpx;
  min-width: 28rpx;
  height: 28rpx;
  padding: 0 8rpx;
  border-radius: 999rpx;
  background: #ff4d4f;
  color: #fff;
  font-size: 18rpx;
  font-weight: 700;
  line-height: 28rpx;
  text-align: center;
  box-sizing: border-box;
  border: 2rpx solid #fff;
}

.admin-tabbar__label {
  margin-top: 4rpx;
  font-size: 22rpx;
  font-weight: 600;
}
</style>
