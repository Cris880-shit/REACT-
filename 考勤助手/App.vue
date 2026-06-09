<script setup>
import { onLaunch, onShow } from '@dcloudio/uni-app';
import { isLoggedIn } from '@/utils/auth.js';

onLaunch(() => {
  if (!isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/login' });
    return;
  }
  const pages = getCurrentPages();
  const route = pages[0]?.route || '';
  if (route === 'pages/login/login') {
    uni.switchTab({ url: '/pages/index/index' });
  }
});

onShow(() => {
  const pages = getCurrentPages();
  const route = pages[pages.length - 1]?.route || '';
  if (route && route !== 'pages/login/login' && !isLoggedIn()) {
    uni.reLaunch({ url: '/pages/login/login' });
  }
});
</script>

<style lang="scss">
page {
  background-color: #f5f7fa;
  color: #1f2937;
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB',
    'Microsoft YaHei', sans-serif;
}
</style>
