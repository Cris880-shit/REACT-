<template>
  <view class="page">
    <view class="page-header">
      <text class="page-title">消息中心</text>
      <text class="page-subtitle">系统通知与考勤提醒</text>
    </view>

    <view v-if="loading" class="state-tip">加载消息中...</view>
    <view v-else-if="!messages.length" class="state-tip">暂无消息，审批结果与系统提醒会显示在这里</view>

    <view v-else class="message-list">
      <view
        v-for="item in messages"
        :key="item.id"
        class="message-card"
        :class="{ 'message-card--unread': item.isRead === 0 }"
        @tap="readMessage(item)"
      >
        <view class="message-card__head">
          <view class="message-card__badge-row">
            <view class="message-card__badge" :class="`message-card__badge--${item.typeKey}`">
              {{ item.badge }}
            </view>
            <view v-if="item.isRead === 0" class="message-card__dot" />
          </view>
          <text class="message-card__time">{{ item.timeLabel }}</text>
        </view>
        <text class="message-card__title">{{ item.title }}</text>
        <text class="message-card__content">{{ item.content }}</text>
      </view>
    </view>
  </view>
</template>

<script setup>
import { ref } from 'vue';
import { onShow } from '@dcloudio/uni-app';
import { fetchEmployeeMessages, getUserInfo, markMessageRead } from '@/utils/auth.js';

const loading = ref(false);
const messages = ref([]);

const TYPE_BADGE_MAP = {
  approval: { badge: '审批', typeKey: 'system' },
  system: { badge: '系统', typeKey: 'system' },
  reminder: { badge: '提醒', typeKey: 'remind' },
  leak_card_prompt: { badge: '提醒', typeKey: 'remind' },
};

const formatMessageTime = (createTime) => {
  if (!createTime) return '';
  const normalized = String(createTime).replace(' ', 'T');
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) return String(createTime);

  const now = new Date();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  const clock = `${hh}:${mm}`;

  const isSameDay = (a, b) =>
    a.getFullYear() === b.getFullYear()
    && a.getMonth() === b.getMonth()
    && a.getDate() === b.getDate();

  if (isSameDay(date, now)) return `今天 ${clock}`;

  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  if (isSameDay(date, yesterday)) return `昨天 ${clock}`;

  return `${date.getMonth() + 1}月${date.getDate()}日 ${clock}`;
};

const mapMessageItem = (row) => {
  const typeMeta = TYPE_BADGE_MAP[row.type] || TYPE_BADGE_MAP.system;
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    type: row.type || 'system',
    typeKey: typeMeta.typeKey,
    badge: typeMeta.badge,
    isRead: row.isRead === 1 || row.is_read === 1 ? 1 : 0,
    createTime: row.createTime || row.created_at,
    timeLabel: formatMessageTime(row.createTime || row.created_at),
  };
};

const loadMessages = async () => {
  const user = getUserInfo();
  if (!user?.id) {
    messages.value = [];
    return;
  }

  loading.value = true;
  try {
    const data = await fetchEmployeeMessages(user.id);
    const rows = Array.isArray(data?.messages) ? data.messages : [];
    messages.value = rows.map(mapMessageItem);
  } catch (error) {
    uni.showToast({
      title: error.message || '消息加载失败',
      icon: 'none',
    });
    messages.value = [];
  } finally {
    loading.value = false;
  }
};

const readMessage = async (item) => {
  const user = getUserInfo();
  if (!user?.id) return;

  uni.showModal({
    title: item.title,
    content: `${item.content}\n\n${item.timeLabel}`,
    showCancel: false,
  });

  if (item.isRead === 1) return;

  try {
    await markMessageRead(item.id, user.id);
    const idx = messages.value.findIndex((row) => row.id === item.id);
    if (idx >= 0) {
      messages.value[idx] = { ...messages.value[idx], isRead: 1 };
    }
  } catch (error) {
    uni.showToast({
      title: error.message || '标记已读失败',
      icon: 'none',
    });
  }
};

onShow(() => {
  loadMessages();
});
</script>

<style lang="scss" scoped>
.page {
  min-height: 100vh;
  padding: 24rpx 32rpx 48rpx;
  box-sizing: border-box;
  background: #f3f4f6;
}

.page-header {
  margin-bottom: 32rpx;
}

.page-title {
  display: block;
  font-size: 40rpx;
  font-weight: 700;
  color: #111827;
}

.page-subtitle {
  display: block;
  margin-top: 8rpx;
  font-size: 26rpx;
  color: #9ca3af;
}

.state-tip {
  padding: 80rpx 0;
  text-align: center;
  font-size: 26rpx;
  color: #9ca3af;
}

.message-list {
  display: flex;
  flex-direction: column;
  gap: 24rpx;
}

.message-card {
  background: #fff;
  border-radius: 20rpx;
  padding: 28rpx 32rpx;
  box-shadow: 0 4rpx 24rpx rgba(0, 0, 0, 0.05);
  border: 2rpx solid transparent;
}

.message-card--unread {
  border-color: rgba(22, 119, 255, 0.12);
  background: linear-gradient(180deg, #f8fbff 0%, #ffffff 100%);
}

.message-card:active {
  opacity: 0.92;
}

.message-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 16rpx;
}

.message-card__badge-row {
  display: flex;
  align-items: center;
  gap: 10rpx;
}

.message-card__badge {
  font-size: 22rpx;
  padding: 6rpx 16rpx;
  border-radius: 8rpx;
  color: #fff;
  font-weight: 500;
}

.message-card__badge--system {
  background: #1677ff;
}

.message-card__badge--remind {
  background: #fa8c16;
}

.message-card__dot {
  width: 14rpx;
  height: 14rpx;
  border-radius: 50%;
  background: #ff4d4f;
  flex-shrink: 0;
}

.message-card__time {
  font-size: 24rpx;
  color: #9ca3af;
}

.message-card__title {
  display: block;
  font-size: 30rpx;
  font-weight: 600;
  color: #1f2937;
  margin-bottom: 12rpx;
}

.message-card__content {
  font-size: 28rpx;
  color: #4b5563;
  line-height: 1.6;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
</style>
