import { API_BASE_URL } from './config.js';

/** uni.request 默认超时（毫秒） */
export const REQUEST_TIMEOUT_MS = 8000;

const NETWORK_TIMEOUT_MESSAGE = '网络连接超时，请检查后端局域网服务是否开启！';

const isDevelopEnv = () => {
  try {
    const info = uni.getAccountInfoSync?.();
    return info?.miniProgram?.envVersion !== 'release';
  } catch {
    return true;
  }
};

function parseResponseBody(raw) {
  if (raw == null) return {};
  if (typeof raw === 'object') return raw;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) {
      return { _empty: true };
    }
    if (trimmed.startsWith('<')) {
      throw new Error('服务器返回了非 JSON 响应，请检查 API 地址是否正确、后端是否已启动');
    }
    try {
      return JSON.parse(trimmed);
    } catch {
      return { error: trimmed.slice(0, 120) };
    }
  }
  return {};
}

function formatApiErrorMessage(body, statusCode) {
  if (!body || typeof body !== 'object') {
    return `请求失败 (${statusCode})`;
  }
  if (body._empty) {
    return `服务器返回了空响应体 (${statusCode})，请检查请求体格式或后端日志`;
  }
  const candidates = [
    body.message,
    body.error,
    body.msg,
    body.data?.message,
    body.data?.error,
    body.data?.msg,
  ];
  for (const item of candidates) {
    const text = item == null ? '' : String(item).trim();
    if (text) return text;
  }
  if (body.received) {
    return `请求参数无效，服务端收到：${JSON.stringify(body.received)}`;
  }
  return `请求失败 (${statusCode})`;
}

function createApiError(body, statusCode) {
  const message = formatApiErrorMessage(body, statusCode);
  const error = new Error(message);
  error.statusCode = statusCode;
  error.responseBody = body;
  return error;
}

function createNetworkError(err) {
  const errMsg = String(err?.errMsg || err?.message || err || '').trim();
  const isTimeout = /timeout/i.test(errMsg);
  const message = isTimeout
    ? NETWORK_TIMEOUT_MESSAGE
    : (errMsg || '网络请求失败，请检查局域网 IP 与后端服务是否已启动');
  const error = new Error(message);
  error.isNetworkError = true;
  error.isTimeout = isTimeout;
  return error;
}

/** 从 Error 对象提取适合展示的网络/业务提示文案 */
export function getNetworkErrorMessage(error, fallback = '操作未成功') {
  if (!error) return fallback;
  if (error.isNetworkError || error.isTimeout) return error.message || NETWORK_TIMEOUT_MESSAGE;
  const text = String(error.message || '').trim();
  if (/timeout/i.test(text)) return NETWORK_TIMEOUT_MESSAGE;
  return text || fallback;
}

/** 网络超时/断网时弹出友好提示（不阻塞后续 finally 重置 loading） */
export function showNetworkErrorModal(error, title = '提示') {
  uni.showModal({
    title,
    content: getNetworkErrorMessage(error),
    showCancel: false,
  });
}

/** 统一解析单体/标准 code+data 两种响应结构 */
export function normalizeApiPayload(res) {
  const statusCode = res.statusCode;
  const body = parseResponseBody(res.data);

  if (statusCode === 200) {
    if (Array.isArray(body)) {
      return { success: true, list: body, data: body };
    }

    if (body.code === 200 && body.data !== undefined && body.data !== null) {
      const inner = body.data || {};
      return {
        success: true,
        code: 200,
        msg: body.msg,
        token: inner.token ?? body.token,
        user: inner.user ?? body.user,
        ...inner,
        ...body,
      };
    }

    if (body.error != null && String(body.error).trim()) {
      throw createApiError(body, statusCode);
    }

    if (body.success === false && Number(body.code) >= 400) {
      throw createApiError(body, statusCode);
    }

    return {
      success: body.success !== false,
      code: body.code ?? 200,
      msg: body.msg,
      message: body.message,
      token: body.token ?? body.data?.token,
      user: body.user ?? body.data?.user,
      ...body,
      ...(body.data && typeof body.data === 'object' && !Array.isArray(body.data) ? body.data : {}),
    };
  }

  if (isDevelopEnv() && body.code === 200) {
    const inner = body.data || {};
    return {
      success: true,
      code: 200,
      token: inner.token ?? body.token,
      user: inner.user ?? body.user,
      ...inner,
    };
  }

  throw createApiError(body, statusCode);
}

function buildRequestData(method, data) {
  const upperMethod = String(method || 'GET').toUpperCase();
  if (data == null || upperMethod === 'GET' || upperMethod === 'HEAD') {
    return data;
  }
  // 微信小程序必须显式 JSON.stringify 一次；uni 不会二次编码字符串
  return typeof data === 'string' ? data : JSON.stringify(data);
}

export function request(options) {
  const userInfo = uni.getStorageSync('userInfo') || {};
  const token = userInfo.token;

  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE_URL}${options.url}`,
      method: options.method || 'GET',
      data: buildRequestData(options.method, options.data),
      timeout: options.timeout ?? REQUEST_TIMEOUT_MS,
      // 使用 text 避免 400 等非 200 响应时 res.data 被置空
      dataType: 'text',
      header: {
        'content-type': 'application/json; charset=utf-8',
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.header || {}),
      },
      success: (res) => {
        try {
          const payload = normalizeApiPayload(res);
          resolve(payload);
        } catch (error) {
          if (!error.statusCode) {
            error.statusCode = res.statusCode;
          }
          if (!error.responseBody) {
            error.responseBody = parseResponseBody(res.data);
          }
          if (res.statusCode === 401 || res.statusCode === 403) {
            uni.removeStorageSync('userInfo');
            uni.reLaunch({ url: '/pages/login/login' });
          }
          reject(error);
        }
      },
      fail: (err) => {
        reject(createNetworkError(err));
      },
    });
  });
}

function buildFormBody(data) {
  return Object.keys(data || {})
    .filter((key) => data[key] != null && data[key] !== '')
    .map((key) => `${encodeURIComponent(key)}=${encodeURIComponent(String(data[key]))}`)
    .join('&');
}

/** 申诉/早退：approve → approved，reject → rejected */
function normalizeAuditDecision(decision) {
  const value = String(decision || '').trim().toLowerCase();
  if (value === 'approve' || value === 'approved') return 'approved';
  if (value === 'reject' || value === 'rejected') return 'rejected';
  return value;
}

/** 请假/补卡：approve/reject（路径或 Body 动作） */
function normalizeApplicationDecision(decision) {
  const value = String(decision || '').trim().toLowerCase();
  if (value === 'approve' || value === 'approved') return 'approve';
  if (value === 'reject' || value === 'rejected') return 'reject';
  return value;
}

export function mpLogin(payload) {
  // 微信开发者工具 POST body 经常传不到后端，参数挂 URL query 最可靠
  const query = buildFormBody(payload);

  return new Promise((resolve, reject) => {
    uni.request({
      url: `${API_BASE_URL}/api/mp/login?${query}`,
      method: 'POST',
      data: '',
      timeout: REQUEST_TIMEOUT_MS,
      header: {
        Accept: 'application/json',
      },
      success: (res) => {
        try {
          const result = normalizeApiPayload(res);
          resolve(result);
        } catch (error) {
          if (!error.statusCode) {
            error.statusCode = res.statusCode;
          }
          if (!error.responseBody) {
            error.responseBody = parseResponseBody(res.data);
          }
          reject(error);
        }
      },
      fail: (err) => {
        reject(createNetworkError(err));
      },
    });
  });
}

export function fetchTodayAttendance(employeeId) {
  const query = employeeId ? `?employee_id=${employeeId}` : '';
  return request({
    url: `/api/attendance/today${query}`,
    method: 'GET',
  });
}

export function clockIn(payload) {
  return request({
    url: '/api/attendance/clockIn',
    method: 'POST',
    data: payload,
  });
}

export function fetchEmployeeProfile(employeeId) {
  return request({
    url: `/api/employees/${employeeId}`,
    method: 'GET',
  });
}

/** 历史月份薪资（单体 GET /api/payroll） */
export function fetchPayroll(employeeId, month) {
  const query = buildFormBody({
    employeeId: String(employeeId),
    month: String(month),
  });
  return request({
    url: `/api/payroll?${query}`,
    method: 'GET',
  });
}

/** 提交请假申请 POST /api/applications/leave */
export function submitLeaveApplication(payload) {
  return request({
    url: '/api/applications/leave',
    method: 'POST',
    data: payload,
  });
}

/** 假期余额看板 GET /api/vacation/balance */
export function fetchVacationBalance(employeeId, year) {
  const query = buildFormBody({
    employeeId: String(employeeId),
    ...(year ? { year: String(year) } : {}),
  });
  return request({
    url: `/api/vacation/balance?${query}`,
    method: 'GET',
  });
}

/** 检测是否存在可申诉的异常考勤 GET /api/attendance/check-status */
export function checkAttendanceStatus(employeeId) {
  const query = buildFormBody({
    employeeId: String(employeeId),
  });
  return request({
    url: `/api/attendance/check-status?${query}`,
    method: 'GET',
  });
}

/** 提交考勤异常申诉 POST /api/applications/appeal */
export function submitAppeal(payload) {
  const query = buildFormBody(payload);
  return request({
    url: `/api/applications/appeal?${query}`,
    method: 'POST',
    data: payload,
  });
}

/** 管理员：批量考勤运维 */
export function batchAttendanceAction(action, date) {
  return request({
    url: '/api/attendance/batch-action',
    method: 'POST',
    data: { action, date },
  });
}

/** 管理员：当日考勤列表与汇总 */
export function fetchAttendanceList(date) {
  const query = buildFormBody({ date: String(date) });
  return request({
    url: `/api/attendance?${query}`,
    method: 'GET',
  });
}

/** 管理员：今日考勤简报（全员名单 + 汇总） */
export function fetchTodaySummary(date) {
  const query = buildFormBody({ date: String(date) });
  return request({
    url: `/api/attendance/today-summary?${query}`,
    method: 'GET',
  });
}

/** 管理员：待审批申请（申诉/请假/补卡/早退/加班，统一接口） */
export function fetchAdminPendingApprovals() {
  return request({
    url: '/api/admin/approvals/pending',
    method: 'GET',
  });
}

/** 管理员：待审批申请（请假/补卡/早退，兼容旧接口） */
export function fetchPendingApplications() {
  return request({
    url: '/api/applications/pending',
    method: 'GET',
  });
}

/** 管理员：待处理考勤申诉（兼容旧接口） */
export async function fetchAdminAppeals(status = 'pending') {
  const query = buildFormBody({ status });
  const data = await request({
    url: `/api/admin/appeals?${query}`,
    method: 'GET',
  });
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.list)) return data.list;
  if (Array.isArray(data?.data)) return data.data;
  return Object.values(data || {}).filter(
    (item) => item && typeof item === 'object' && item.id != null && item.employee_id != null,
  );
}

/** 管理员：审批请假/补卡 POST /api/applications/:kind/:id/handle */
export function approveApplication(kind, id, action) {
  const normalizedAction = normalizeApplicationDecision(action);
  const query = buildFormBody({
    action: normalizedAction,
    kind: String(kind),
    id: Number(id),
  });
  return request({
    url: `/api/applications/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/handle?${query}`,
    method: 'POST',
    data: {
      kind: String(kind),
      id: Number(id),
      action: normalizedAction,
    },
  });
}

/** 管理员：处理考勤申诉 POST /api/admin/appeals/:id/handle */
export function handleAdminAppeal(appealId, action) {
  const normalizedAction = normalizeAuditDecision(action);
  const query = buildFormBody({ action: normalizedAction, id: Number(appealId) });
  return request({
    url: `/api/admin/appeals/${encodeURIComponent(appealId)}/handle?${query}`,
    method: 'POST',
    data: {
      id: Number(appealId),
      action: normalizedAction,
    },
  });
}

/** 管理员：处理早退申请 POST /api/admin/early-leave/:id/handle */
export function handleEarlyLeaveRequest(requestId, action) {
  const normalizedAction = normalizeAuditDecision(action);
  const query = buildFormBody({ action: normalizedAction, id: Number(requestId) });
  return request({
    url: `/api/admin/early-leave/${encodeURIComponent(requestId)}/handle?${query}`,
    method: 'POST',
    data: {
      id: Number(requestId),
      action: normalizedAction,
    },
  });
}

/** 管理员：处理加班申请 POST /api/admin/overtime/:id/handle */
export function handleOvertimeRequest(requestId, action) {
  const normalizedAction = normalizeAuditDecision(action);
  const query = buildFormBody({ action: normalizedAction, id: Number(requestId) });
  return request({
    url: `/api/admin/overtime/${encodeURIComponent(requestId)}/handle?${query}`,
    method: 'POST',
    data: {
      id: Number(requestId),
      action: normalizedAction,
    },
  });
}

/** 员工：获取消息列表 GET /api/messages?employeeId=xxx */
export function fetchEmployeeMessages(employeeId) {
  const query = buildFormBody({ employeeId: Number(employeeId) });
  return request({
    url: `/api/messages?${query}`,
    method: 'GET',
  });
}

/** 员工：标记消息已读 POST /api/messages/:id/read */
export function markMessageRead(messageId, employeeId) {
  const query = buildFormBody({ employeeId: Number(employeeId) });
  return request({
    url: `/api/messages/${encodeURIComponent(messageId)}/read?${query}`,
    method: 'POST',
    data: { employeeId: Number(employeeId) },
  });
}

/** 登录成功后按角色分流 */
export function navigateAfterLogin(user) {
  const role = user?.role || getUserInfo()?.role;
  if (role === 'admin') {
    uni.reLaunch({ url: '/pages/admin/index' });
    return;
  }
  uni.switchTab({ url: '/pages/index/index' });
}

export function saveUserInfo(user, token) {
  const userInfo = { ...user, token };
  uni.setStorageSync('userInfo', userInfo);
  return userInfo;
}

export function getUserInfo() {
  return uni.getStorageSync('userInfo') || null;
}

export function clearUserInfo() {
  uni.removeStorageSync('userInfo');
}

export function isLoggedIn() {
  const info = getUserInfo();
  return !!(info && info.token);
}

export function mergeEmployeeToUserInfo(employee, token) {
  const current = getUserInfo() || {};
  const merged = {
    ...current,
    id: employee.id,
    name: employee.name,
    department: employee.department,
    position: employee.position,
    role: employee.role,
    gender: employee.gender,
    status: employee.status || 'NORMAL',
    totalWorkYears: employee.totalWorkYears,
    annualLeaveTotal: employee.annualLeaveTotal,
    annualLeaveUsed: employee.annualLeaveUsed,
    annualLeaveRemaining: employee.annualLeaveRemaining,
    estimatedIncome: employee.estimatedIncome,
    activeLeave: employee.activeLeave,
    token: token || current.token,
  };
  saveUserInfo(merged, merged.token);
  return merged;
}
