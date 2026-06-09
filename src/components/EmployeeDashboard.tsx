import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '@/utils/apiClient';
import {
  disableFutureDate,
  isDateInDisplayMonth,
  isFestivalDisplayLabel,
  isFutureDate,
  isAppealApprovedAttendance,
  resolveCalendarDayStatus,
  type YearRulesMap,
} from '@/utils/workdayCalendar';
import {
  Badge,
  Button,
  Calendar,
  Card,
  Col,
  DatePicker,
  List,
  Modal,
  Progress,
  Row,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  notification,
  message,
  Form,
  Input,
  InputNumber,
  Radio,
  Select,
  Checkbox,
} from 'antd';
import {
  GiftOutlined,
  InfoCircleOutlined,
  LeftOutlined,
  MailOutlined,
  RightOutlined,
  RiseOutlined,
  SmileOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import type { Dayjs } from 'dayjs';
import dayjs from 'dayjs';
import isBetween from 'dayjs/plugin/isBetween';

dayjs.extend(isBetween);

const { Title, Text, Paragraph } = Typography;
const { RangePicker } = DatePicker;

const APPEALABLE_STATUSES = ['迟到', '未打卡', '异常早退', '早退'];

type AttendanceRecord = {
  id?: number;
  date: string;
  clock_in: string | null;
  clock_out: string | null;
  status: string;
  status_in?: string | null;
  status_out?: string | null;
};

type RequestItem = {
  id: number;
  status: 'pending' | 'approved' | 'rejected';
  reason?: string | null;
  start_date?: string;
  end_date?: string;
  correction_date?: string;
  correction_time?: string;
  date?: string;
  duration?: number;
  type?: string;
  kind: 'leave' | 'correction' | 'overtime' | 'early_leave';
  planned_leave_time?: string;
};

type EmployeeMessage = {
  id: number;
  title: string;
  content: string;
  type: string;
  is_read: number;
  created_at: string;
};

type EmployeeStatusCode = 'NORMAL' | 'ON_LEAVE' | 'PREGNANT';

type EmployeeGender = 'MALE' | 'FEMALE';

type CurrentEmployeeProfile = {
  id: number;
  gender?: EmployeeGender;
  totalWorkYears?: number;
  annualLeaveTotal?: number;
};

type PayrollRecord = {
  employeeId: number;
  month: string;
  baseSalary: number;
  estimatedIncome: number;
  lateDeduction: number;
  absenceDeduction: number;
  earlyLeaveDeduction: number;
  leaveDeduction?: number;
  fullAttendanceBonus?: number;
  fullAttendanceConsecutiveMonths?: number;
  isFullAttendance?: boolean;
  leaveDays?: number;
  absenceCount?: number;
  lateCount?: number;
  chargeableLates?: number;
  abnormalDays?: number;
  source?: string;
  cacheHit?: boolean;
  cacheKey?: string;
};

type DashboardInsights = {
  employeeName: string;
  month: string;
  gender?: EmployeeGender;
  employeeStatus?: EmployeeStatusCode;
  activeLeave?: {
    startDate: string;
    endDate: string;
    leaveType?: string;
  } | null;
  attendanceExempt?: boolean;
  totalWorkYears?: number;
  annualLeaveTotal?: number;
  annualLeaveUsed?: number;
  annualLeaveRemaining?: number;
  salaryEstimate: {
    baseSalary: number;
    overtimeHours: number;
    overtimeHourlyRate: number;
    overtimePay: number;
    approvedOvertimeHours?: number;
    flexLeaveHoursRemaining?: number;
    lateCount: number;
    chargeableLates: number;
    lateDeduction: number;
    absenceCount: number;
    absenceDeduction: number;
    earlyLeaveCount?: number;
    earlyLeaveDeduction?: number;
    leaveDays?: number;
    leaveDeduction?: number;
    fullAttendanceBonus?: number;
    fullAttendanceConsecutiveMonths?: number;
    isFullAttendance?: boolean;
    estimatedIncome: number;
    explanation: string[];
  };
  flexibleTime: {
    shiftName: string;
    gracePeriodMinutes: number;
    shiftStartTime: string;
    shiftEndTime: string;
    exemptionQuota: number;
    exemptionUsed: number;
    exemptionRemaining: number;
    lateCountThisMonth: number;
    progressPercent: number;
  };
  celebrations: {
    isBirthday: boolean;
    isWorkAnniversary: boolean;
    yearsOfService: number;
    celebrationType: 'birthday' | 'anniversary' | 'both' | null;
    message: string | null;
  };
};

const statusColor = (status?: string) => {
  if (status === '-' || !status) return 'default';
  if (status === '请假' || status === '产假中(免卡)') return 'blue';
  if (status === '放假' || status === '已准假') return 'green';
  if (status === '正常' || status === '申诉通过' || status === '已审批早退') return 'green';
  if (status === '迟到' || status === '早退' || status === '异常早退' || status === '未打卡') return 'red';
  return 'default';
};


type LeaveRangeStatus = 'PREGNANT' | 'ON_LEAVE';

const normalizeDateKey = (value: string | Dayjs | null | undefined): string =>
  dayjs(value).format('YYYY-MM-DD');

const normalizeActiveLeave = (
  activeLeave?: DashboardInsights['activeLeave'],
): DashboardInsights['activeLeave'] => {
  if (!activeLeave?.startDate || !activeLeave?.endDate) return activeLeave ?? null;
  return {
    ...activeLeave,
    startDate: normalizeDateKey(activeLeave.startDate),
    endDate: normalizeDateKey(activeLeave.endDate),
  };
};

/** 判断当前日期是否落在已批准请假区间内（闭区间，统一 YYYY-MM-DD） */
const checkLeaveStatus = (
  currentDate: Dayjs | string,
  employeeStatus?: EmployeeStatusCode,
  activeLeave?: DashboardInsights['activeLeave'],
): LeaveRangeStatus | null => {
  const normalizedLeave = normalizeActiveLeave(activeLeave);
  if (!normalizedLeave?.startDate || !normalizedLeave?.endDate) return null;
  if (employeeStatus !== 'ON_LEAVE' && employeeStatus !== 'PREGNANT') return null;

  const curStr = normalizeDateKey(currentDate);
  const startStr = normalizedLeave.startDate;
  const endStr = normalizedLeave.endDate;
  const isInRange = dayjs(curStr).isBetween(startStr, endStr, 'day', '[]');

  if (!isInRange) return null;
  return employeeStatus === 'PREGNANT' ? 'PREGNANT' : 'ON_LEAVE';
};

const leaveStatusToDisplay = (leaveKind: LeaveRangeStatus | null): string | null => {
  if (leaveKind === 'PREGNANT') return '产假中(免卡)';
  if (leaveKind === 'ON_LEAVE') return '放假';
  return null;
};

const renderEmployeeStatusTag = (status?: EmployeeStatusCode) => {
  switch (status) {
    case 'ON_LEAVE':
      return <Tag color="processing">休假中</Tag>;
    case 'PREGNANT':
      return <Tag color="#eb2f96">怀孕(产假中)</Tag>;
    case 'NORMAL':
    default:
      return <Tag color="success">正常</Tag>;
  }
};

const LEAVE_HANDOVER_DAYS = 7;
const REGULAR_LEAVE_MAX_DAYS = 7;
const LEAVE_TYPE_ANNUAL = '法定年假';
const LEAVE_TYPE_MATERNITY = '孕假/产假';

const getRegularLeaveWindow = (reference: Dayjs = dayjs()) => {
  const min = reference.startOf('day');
  const max = reference.add(REGULAR_LEAVE_MAX_DAYS, 'day').startOf('day');
  return { min, max };
};

const disableRegularLeaveDate = (current: Dayjs, reference: Dayjs = dayjs()) => {
  if (!current) return false;
  const { min, max } = getRegularLeaveWindow(reference);
  const day = current.startOf('day');
  return day.isBefore(min, 'day') || day.isAfter(max, 'day');
};

const getExtendLeaveWindow = (lastEndDate: Dayjs) => {
  const start = lastEndDate.startOf('day');
  const max = start.add(REGULAR_LEAVE_MAX_DAYS, 'day').startOf('day');
  return { start, max };
};

const disableExtendLeaveDate = (current: Dayjs, lastEndDate: Dayjs) => {
  if (!current) return false;
  const { start, max } = getExtendLeaveWindow(lastEndDate);
  const day = current.startOf('day');
  return day.isBefore(start, 'day') || day.isAfter(max, 'day');
};

const resolveLatestApprovedLeave = (items: RequestItem[]) =>
  items
    .filter((item) => item.kind === 'leave' && item.status === 'approved' && item.end_date)
    .sort((a, b) => dayjs(b.end_date).valueOf() - dayjs(a.end_date).valueOf())[0] ?? null;

const countInclusiveCalendarDays = (start: Dayjs, end: Dayjs) =>
  end.startOf('day').diff(start.startOf('day'), 'day') + 1;

const getEarliestLeaveStartDate = (reference: Dayjs = dayjs()) =>
  reference.add(LEAVE_HANDOVER_DAYS, 'day').startOf('day');

const disableLeaveApplyDate = (current: Dayjs, reference: Dayjs = dayjs()) =>
  !!current && current.startOf('day').isBefore(getEarliestLeaveStartDate(reference));

const isLeaveStartDateValid = (start: Dayjs, reference: Dayjs = dayjs()) =>
  !start.startOf('day').isBefore(getEarliestLeaveStartDate(reference));

const getCurrentEmployeeProfile = (): CurrentEmployeeProfile | null => {
  try {
    const raw = localStorage.getItem('user');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.id == null) return null;
    const genderRaw = String(parsed?.gender || 'MALE').toUpperCase();
    return {
      id: Number(parsed.id),
      gender: genderRaw === 'FEMALE' ? 'FEMALE' : 'MALE',
      totalWorkYears: parsed?.totalWorkYears,
      annualLeaveTotal: parsed?.annualLeaveTotal,
    };
  } catch {
    return null;
  }
};

const getCurrentEmployeeId = (): number | null => getCurrentEmployeeProfile()?.id ?? null;

const isAppealable = (status?: string, date?: string, today: Dayjs = dayjs()) => {
  if (date && isFutureDate(date, today)) return false;
  if (!status || status === '-') return false;
  return APPEALABLE_STATUSES.includes(status);
};

const formatCurrency = (value: number) =>
  `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;

const EmployeeDashboard: React.FC = () => {
  const [now, setNow] = useState(dayjs());
  const [monthRecords, setMonthRecords] = useState<AttendanceRecord[]>([]);
  const [selectedDate, setSelectedDate] = useState<Dayjs | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [todayRecord, setTodayRecord] = useState<AttendanceRecord | null>(null);
  const [clockLoadingIn, setClockLoadingIn] = useState(false);
  const [clockLoadingOut, setClockLoadingOut] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaveSubmitting, setLeaveSubmitting] = useState(false);
  const [leaveExtendMode, setLeaveExtendMode] = useState(false);
  const [latestApprovedLeave, setLatestApprovedLeave] = useState<RequestItem | null>(null);
  const [leaveApplyOpen, setLeaveApplyOpen] = useState(false);
  const [leaveApplySubmitting, setLeaveApplySubmitting] = useState(false);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [overtimeOpen, setOvertimeOpen] = useState(false);
  const [earlyLeaveOpen, setEarlyLeaveOpen] = useState(false);
  const [requests, setRequests] = useState<RequestItem[]>([]);
  const [insights, setInsights] = useState<DashboardInsights | null>(null);
  const [insightsLoading, setInsightsLoading] = useState(true);
  const [salaryMonth, setSalaryMonth] = useState(() => dayjs());
  const salaryMonthKeyRef = useRef(dayjs().format('YYYY-MM'));
  const [payrollRecord, setPayrollRecord] = useState<PayrollRecord | null>(null);
  const [payrollLoading, setPayrollLoading] = useState(false);
  const [messages, setMessages] = useState<EmployeeMessage[]>([]);
  const [messageUnread, setMessageUnread] = useState(0);
  const [pendingAppealDates, setPendingAppealDates] = useState<string[]>([]);
  const [approvedAppealDates, setApprovedAppealDates] = useState<string[]>([]);
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealTarget, setAppealTarget] = useState<AttendanceRecord | null>(null);
  const [appealSubmitting, setAppealSubmitting] = useState(false);
  const [appealForm] = Form.useForm();
  const [leaveForm] = Form.useForm();
  const [leaveApplyForm] = Form.useForm();
  const [correctionForm] = Form.useForm();
  const [overtimeForm] = Form.useForm();
  const [earlyLeaveForm] = Form.useForm();
  const [calendarRulesByYear, setCalendarRulesByYear] = useState<Record<number, YearRulesMap>>({});
  const [calendarMonth, setCalendarMonth] = useState(() => dayjs());
  /** 切换年/月面板时短暂锁定，防止 onSelect 误开详情弹窗 */
  const panelChangeLockRef = useRef(false);
  const loadedCalendarYearsRef = useRef<Set<number>>(new Set());
  const calendarMaxYear = now.year();

  const loadTodayAndList = async () => {
    try {
      const today = await apiClient.get<{ record?: AttendanceRecord | null }>('/api/attendance/today');
      setTodayRecord(today?.record || null);
    } catch (error: any) {
      message.error(error.message || '获取考勤失败');
    }
  };

  const getRulesForDate = (dateKey: string): YearRulesMap => {
    const year = dayjs(dateKey).year();
    return calendarRulesByYear[year] || {};
  };

  const loadCalendarRules = async (year: number, force = false) => {
    if (year > calendarMaxYear) return;
    if (!force && loadedCalendarYearsRef.current.has(year)) return;
    try {
      const data = await apiClient.get<{ year: number; rules: YearRulesMap }>(
        `/api/calendar/rules?year=${year}`,
      );
      if (data?.rules) {
        setCalendarRulesByYear((prev) => ({ ...prev, [year]: data.rules }));
        loadedCalendarYearsRef.current.add(year);
      }
    } catch (error: any) {
      message.warning(error.message || `${year} 年历法加载失败`);
    }
  };

  const ensureCalendarYearsLoaded = async (monthRef = calendarMonth, anchor = now) => {
    const years = new Set<number>([
      monthRef.year(),
      anchor.year(),
      monthRef.subtract(1, 'month').year(),
      monthRef.add(1, 'month').year(),
    ]);
    await Promise.all(
      [...years].filter((year) => year <= calendarMaxYear).map((year) => loadCalendarRules(year)),
    );
  };

  const loadMonthRecords = async (monthRef = calendarMonth) => {
    try {
      const months = [monthRef.format('YYYY-MM'), now.format('YYYY-MM')];
      const uniqueMonths = [...new Set(months)];

      const results = await Promise.all(
        uniqueMonths.map((month) =>
          apiClient.get<AttendanceRecord[]>(`/api/attendance/calendar?month=${month}`),
        ),
      );

      const merged = results
        .filter((data): data is AttendanceRecord[] => Array.isArray(data))
        .flat();
      const byDate = new Map<string, AttendanceRecord>();
      merged.forEach((item) => {
        const dateKey = normalizeDateKey(item.date);
        byDate.set(dateKey, { ...item, date: dateKey });
      });
      setMonthRecords([...byDate.values()]);
    } catch (error: any) {
      message.error(error.message || '获取月历失败');
    }
  };

  const calendarMaxMonth = useMemo(
    () => dayjs().year(calendarMaxYear).month(11).startOf('month'),
    [calendarMaxYear],
  );

  const leaveApplyProfile = useMemo(() => {
    const profile = getCurrentEmployeeProfile();
    return {
      totalWorkYears: insights?.totalWorkYears ?? profile?.totalWorkYears ?? 0,
      annualLeaveTotal: insights?.annualLeaveTotal ?? profile?.annualLeaveTotal ?? 0,
      gender: (insights?.gender ?? profile?.gender ?? 'MALE') as EmployeeGender,
    };
  }, [insights]);

  const leaveApplyLeaveTypeOptions = useMemo(() => {
    const isFemale = leaveApplyProfile.gender === 'FEMALE';
    return [
      { label: '法定年假', value: '法定年假' },
      {
        label: isFemale ? '孕假/产假' : '孕假/产假',
        value: LEAVE_TYPE_MATERNITY,
        disabled: !isFemale,
      },
      { label: '普通事假', value: '普通事假' },
    ];
  }, [leaveApplyProfile.gender]);

  const openLeaveApplyModal = () => {
    leaveApplyForm.resetFields();
    setLeaveApplyOpen(true);
    loadInsights();
  };

  const openLeaveModal = async () => {
    leaveForm.resetFields();
    setLeaveExtendMode(false);
    setLatestApprovedLeave(null);
    setLeaveOpen(true);
    try {
      const data = await apiClient.get<{ leaveRequests?: RequestItem[] }>('/api/requests/employee');
      const leaveItems = (data?.leaveRequests || []).map((item) => ({ ...item, kind: 'leave' as const }));
      setLatestApprovedLeave(resolveLatestApprovedLeave(leaveItems));
    } catch {
      setLatestApprovedLeave(null);
    }
  };

  const handleLeaveExtendToggle = (checked: boolean) => {
    setLeaveExtendMode(checked);
    if (checked && latestApprovedLeave?.end_date) {
      const lockedStart = dayjs(latestApprovedLeave.end_date).startOf('day');
      leaveForm.setFieldsValue({ range: [lockedStart, lockedStart] });
      return;
    }
    leaveForm.setFieldsValue({ range: null });
  };

  const handleLeaveRangeChange = (dates: [Dayjs | null, Dayjs | null] | null) => {
    if (!leaveExtendMode || !latestApprovedLeave?.end_date) return;
    const lockedStart = dayjs(latestApprovedLeave.end_date).startOf('day');
    if (!dates?.[1]) {
      leaveForm.setFieldsValue({ range: null });
      return;
    }
    if (!dates[0]?.isSame(lockedStart, 'day')) {
      leaveForm.setFieldsValue({ range: [lockedStart, dates[1]] });
    }
  };

  const leaveRangeDisabledDate = (current: Dayjs) => {
    if (leaveExtendMode && latestApprovedLeave?.end_date) {
      return disableExtendLeaveDate(current, dayjs(latestApprovedLeave.end_date));
    }
    return disableRegularLeaveDate(current, now);
  };

  const validateAnnualLeaveRange = (
    start: Dayjs,
    end: Dayjs,
    maxAllowedDays: number = leaveApplyProfile.annualLeaveTotal,
  ): boolean => {
    const diffDays = countInclusiveCalendarDays(start, end);
    if (diffDays > maxAllowedDays) {
      message.error(
        `校验失败：您当前最多只能申请 ${maxAllowedDays} 天年假，而当前已选择 ${diffDays} 天！`,
      );
      leaveApplyForm.setFieldsValue({ range: null });
      return false;
    }
    return true;
  };

  const handleLeaveApplyRangeChange = (dates: [Dayjs | null, Dayjs | null] | null) => {
    if (!dates?.[0] || !dates[1]) return;

    const leaveType = leaveApplyForm.getFieldValue('leaveType');
    if (leaveType !== LEAVE_TYPE_ANNUAL) return;

    validateAnnualLeaveRange(dates[0], dates[1]);
  };

  const handleLeaveApplyTypeChange = (leaveType: string) => {
    if (leaveType !== LEAVE_TYPE_ANNUAL) return;

    const range = leaveApplyForm.getFieldValue('range') as [Dayjs, Dayjs] | null | undefined;
    if (range?.[0] && range[1]) {
      validateAnnualLeaveRange(range[0], range[1]);
    }
  };

  const clampCalendarMonth = (value: Dayjs): Dayjs => {
    const normalized = value.startOf('month');
    if (normalized.year() > calendarMaxYear) return calendarMaxMonth;
    if (normalized.isAfter(calendarMaxMonth, 'month')) return calendarMaxMonth;
    return normalized;
  };

  const canGoNextMonth = !calendarMonth.startOf('month').isSame(calendarMaxMonth, 'month');

  const handleCalendarPanelChange = (value: Dayjs) => {
    const normalized = clampCalendarMonth(value);
    if (normalized.isSame(calendarMonth, 'month')) return;

    panelChangeLockRef.current = true;
    setDetailOpen(false);
    setCalendarMonth(normalized);
    loadMonthRecords(normalized);
    ensureCalendarYearsLoaded(normalized, now);
    window.setTimeout(() => {
      panelChangeLockRef.current = false;
    }, 120);
  };

  /** 全局变更兜底：超出当年 12 月则强制回退到当年 12 月 */
  const handleCalendarChange = (date: Dayjs) => {
    if (!date) return;
    const clamped = clampCalendarMonth(date);
    if (!date.startOf('month').isSame(clamped, 'month')) {
      handleCalendarPanelChange(clamped);
    }
  };

  /** 快捷翻月：禁止进入明年及以后 */
  const shiftCalendarMonth = (delta: number) => {
    if (delta > 0) {
      const next = calendarMonth.add(1, 'month');
      if (next.year() > calendarMaxYear || next.isAfter(calendarMaxMonth, 'month')) return;
    }
    handleCalendarPanelChange(calendarMonth.add(delta, 'month'));
  };

  const loadAppeals = async () => {
    try {
      const data = await apiClient.get<{ pendingDates?: string[]; approvedDates?: string[] }>(
        '/api/employee/appeals',
      );
      setPendingAppealDates(data?.pendingDates || []);
      setApprovedAppealDates(data?.approvedDates || []);
    } catch {
      setPendingAppealDates([]);
      setApprovedAppealDates([]);
    }
  };

  const approvedAppealDateSet = useMemo(
    () => new Set(approvedAppealDates),
    [approvedAppealDates],
  );

  const loadRequests = async () => {
    try {
      const data = await apiClient.get<{
        leaveRequests?: RequestItem[];
        correctionRequests?: RequestItem[];
        overtimeRequests?: RequestItem[];
        earlyLeaveRequests?: RequestItem[];
      }>('/api/requests/employee');
      const leaveItems = (data?.leaveRequests || []).map((item) => ({ ...item, kind: 'leave' as const }));
      const correctionItems = (data?.correctionRequests || []).map((item) => ({
        ...item,
        kind: 'correction' as const,
      }));
      const overtimeItems = (data?.overtimeRequests || []).map((item) => ({
        ...item,
        kind: 'overtime' as const,
      }));
      const earlyLeaveItems = (data?.earlyLeaveRequests || []).map((item) => ({
        ...item,
        kind: 'early_leave' as const,
      }));
      setRequests(
        [...leaveItems, ...correctionItems, ...overtimeItems, ...earlyLeaveItems].sort(
          (a: RequestItem, b: RequestItem) => Number(b.id) - Number(a.id),
        ),
      );
    } catch {
      setRequests([]);
    }
  };

  const loadInsights = async (month = salaryMonthKeyRef.current) => {
    setInsightsLoading(true);
    try {
      const data = await apiClient.get<DashboardInsights & { success?: boolean }>(
        `/api/employee/dashboard-insights?month=${month}`,
      );
      if (data && salaryMonthKeyRef.current === month) {
        const { success: _s, ...rest } = data;
        setInsights({
          ...rest,
          month: rest.month || month,
          activeLeave: normalizeActiveLeave(rest.activeLeave),
        });
        try {
          const raw = localStorage.getItem('user');
          if (raw) {
            const user = JSON.parse(raw);
            localStorage.setItem(
              'user',
              JSON.stringify({
                ...user,
                gender: rest.gender ?? user.gender,
                totalWorkYears: rest.totalWorkYears ?? user.totalWorkYears,
                annualLeaveTotal: rest.annualLeaveTotal ?? user.annualLeaveTotal,
              }),
            );
          }
        } catch {
          /* ignore localStorage sync errors */
        }
      }
    } catch (error: any) {
      message.error(error.message || '获取个人洞察失败');
    } finally {
      setInsightsLoading(false);
    }
  };

  const loadPayroll = async (month = salaryMonthKeyRef.current) => {
    const employeeId = getCurrentEmployeeId();
    if (!employeeId) return;
    setPayrollLoading(true);
    try {
      const data = await apiClient.get<{ success?: boolean; data?: PayrollRecord } & PayrollRecord>(
        `/api/payroll?employeeId=${employeeId}&month=${month}`,
      );
      if (data && salaryMonthKeyRef.current === month) {
        const raw = (data.data ?? data) as PayrollRecord;
        setPayrollRecord({ ...raw, month: raw.month || month });
      }
    } catch (error: any) {
      message.error(error.message || '获取历史薪资失败');
      setPayrollRecord(null);
    } finally {
      setPayrollLoading(false);
    }
  };

  const loadMessages = async () => {
    try {
      const data = await apiClient.get<{ messages: EmployeeMessage[]; unreadCount: number }>(
        '/api/employee/messages',
      );
      if (data) {
        setMessages(data.messages || []);
        setMessageUnread(data.unreadCount || 0);
      }
    } catch {
      setMessages([]);
    }
  };

  const markMessageRead = async (id: number) => {
    await apiClient.post(`/api/employee/messages/${id}/read`);
    loadMessages();
  };

  useEffect(() => {
    const timer = setInterval(() => setNow(dayjs()), 1000);
    loadTodayAndList();
    ensureCalendarYearsLoaded();
    loadMonthRecords();
    loadRequests();
    loadInsights(salaryMonthKeyRef.current);
    loadPayroll(salaryMonthKeyRef.current);
    loadMessages();
    loadAppeals();
    return () => clearInterval(timer);
  }, []);

  const refreshAll = async () => {
    await Promise.all([
      loadTodayAndList(),
      ensureCalendarYearsLoaded(),
      loadMonthRecords(),
      loadRequests(),
      loadInsights(salaryMonthKeyRef.current),
      loadPayroll(salaryMonthKeyRef.current),
      loadMessages(),
      loadAppeals(),
    ]);
  };

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void refreshAll();
      }
    };
    const onFocus = () => void refreshAll();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, []);

  const openAppealModal = (record: AttendanceRecord) => {
    setAppealTarget(record);
    appealForm.resetFields();
    setAppealOpen(true);
  };

  const submitAppeal = async (values: { reason: string }) => {
    if (!appealTarget) return;
    setAppealSubmitting(true);
    try {
      await apiClient.post('/api/employee/appeals', {
        attendance_id: appealTarget.id ?? null,
        date: appealTarget.date,
        reason: values.reason,
      });
      message.success('申诉已提交，等待行政审核');
      setAppealOpen(false);
      setAppealTarget(null);
      appealForm.resetFields();
      await refreshAll();
    } catch (error: any) {
      message.error(error.message || '提交申诉失败');
    } finally {
      setAppealSubmitting(false);
    }
  };

  const renderAppealButton = (record: AttendanceRecord) => {
    if (isAppealApprovedAttendance(record.status, approvedAppealDateSet, record.date)) {
      return <Tag color="green">申诉已通过</Tag>;
    }
    if (!isAppealable(record.status, record.date, now)) return null;
    if (pendingAppealDates.includes(record.date)) {
      return <Tag color="gold">申诉审核中</Tag>;
    }
    return (
      <Button type="link" size="small" onClick={() => openAppealModal(record)}>
        申诉
      </Button>
    );
  };

  const applyTodayAttendanceRecord = (record: AttendanceRecord) => {
    const todayKey = now.format('YYYY-MM-DD');
    const normalized = { ...record, date: record.date || todayKey };
    setTodayRecord(normalized);
    setMonthRecords((prev) => {
      const rest = prev.filter((item) => item.date !== todayKey);
      return [...rest, normalized];
    });
  };

  const handleClock = async (punchType: 'in' | 'out') => {
    const punchTime = now.format('HH:mm:ss');
    const punchDate = now.format('YYYY-MM-DD');
    try {
      setClockLoadingIn(punchType === 'in');
      setClockLoadingOut(punchType === 'out');

      const data = await apiClient.post<{ message?: string; record?: AttendanceRecord }>(
        '/api/attendance/clock-in-out',
        { punchType, punchTime, punchDate },
      );

      if (data?.record) {
        applyTodayAttendanceRecord(data.record);
      }

      notification.success({
        message: punchType === 'in' ? '早安，打卡成功！' : '下班打卡成功',
        description: `打卡时间 ${punchTime}`,
        placement: 'topRight',
      });

      message.success(data?.message || '打卡成功');
      await refreshAll();
    } catch (error: any) {
      message.error(error.message || '打卡失败');
    } finally {
      setClockLoadingIn(false);
      setClockLoadingOut(false);
    }
  };

  const monthMap = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    monthRecords.forEach((item) => map.set(item.date, item));
    return map;
  }, [monthRecords]);

  const isOnActiveLeaveStatus =
    insights?.employeeStatus === 'ON_LEAVE' || insights?.employeeStatus === 'PREGNANT';

  const handleLeaveApplyClick = () => {
    if (isOnActiveLeaveStatus) {
      Modal.warning({
        title: '无需重复申请',
        content: '您当前已处于休假/产假状态，无需重复申请！',
      });
      return;
    }
    openLeaveApplyModal();
  };

  const resolveDayRecord = (date: string, existing?: AttendanceRecord | null): AttendanceRecord => {
    const dateKey = normalizeDateKey(date);
    const normalizedExisting = existing ? { ...existing, date: normalizeDateKey(existing.date) } : existing;
    const leaveKind = checkLeaveStatus(dateKey, insights?.employeeStatus, insights?.activeLeave);
    const leaveDisplay = leaveStatusToDisplay(leaveKind);

    const resolved = resolveCalendarDayStatus(
      dateKey,
      normalizedExisting,
      getRulesForDate(dateKey),
      now,
      approvedAppealDateSet,
    );
    const base = normalizedExisting || {
      date: dateKey,
      clock_in: null,
      clock_out: null,
    };
    const finalStatus = leaveDisplay || resolved.status;

    return {
      ...base,
      date: dateKey,
      status: finalStatus,
      clock_in: leaveDisplay ? null : resolved.isFuture ? null : base.clock_in,
      clock_out: leaveDisplay ? null : resolved.isFuture ? null : base.clock_out,
    };
  };

  /** 历法上连续最近 7 天；法定节假日优先覆盖 Mock 流水 */
  const lastSevenDaysRecords = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const date = now.subtract(i, 'day').format('YYYY-MM-DD');
      return resolveDayRecord(date, monthMap.get(date));
    });
  }, [monthMap, now, calendarRulesByYear, approvedAppealDateSet, insights]);

  const todayKey = now.format('YYYY-MM-DD');
  const todaySummary = useMemo(() => {
    const raw = todayRecord || monthMap.get(todayKey);
    return resolveDayRecord(todayKey, raw || undefined);
  }, [todayRecord, monthMap, todayKey, calendarRulesByYear, approvedAppealDateSet, insights]);

  const fullCellRender = (current: Dayjs, info: { type?: string }) => {
    if (info?.type && info.type !== 'date') {
      return null;
    }

    if (!isDateInDisplayMonth(current, calendarMonth) || current.year() > calendarMaxYear) {
      return (
        <div className="attendance-calendar-cell attendance-calendar-cell--outside">
          <div className="attendance-calendar-date-num attendance-calendar-date-num--off">{current.date()}</div>
        </div>
      );
    }

    const dateKey = current.format('YYYY-MM-DD');
    const record = monthMap.get(dateKey);
    const dayRecord = resolveDayRecord(dateKey, record);
    const resolved = resolveCalendarDayStatus(
      dateKey,
      dayRecord,
      getRulesForDate(dateKey),
      now,
      approvedAppealDateSet,
    );
    const leaveKind = checkLeaveStatus(current, insights?.employeeStatus, insights?.activeLeave);
    const leaveDisplay = leaveStatusToDisplay(leaveKind);
    const displayStatus = leaveDisplay || dayRecord.status;
    const displayLabel = leaveDisplay || resolved.label;
    const offDay = !resolved.isWorkDay;
    const isFuture = resolved.isFuture;
    const appealApproved = !!resolved.appealApproved && !leaveDisplay;

    const cellClass = [
      'attendance-calendar-cell',
      appealApproved ? 'attendance-calendar-cell--appeal-approved' : '',
      resolved.ruleType === 'holiday' ? 'attendance-calendar-cell--festival' : '',
      resolved.ruleType === 'holiday_vacation' ? 'attendance-calendar-cell--vacation' : '',
      resolved.ruleType === 'weekend' ? 'attendance-calendar-cell--weekend' : '',
      resolved.ruleType === 'workday' && !appealApproved ? 'attendance-calendar-cell--makeup' : '',
      offDay && !resolved.ruleType ? 'attendance-calendar-cell--off' : '',
      isFuture && resolved.isWorkDay && !appealApproved ? 'attendance-calendar-cell--future' : '',
    ]
      .filter(Boolean)
      .join(' ');

    const labelColor =
      resolved.ruleType === 'holiday'
        ? '#237804'
        : resolved.ruleType === 'holiday_vacation'
          ? '#73d13d'
          : resolved.ruleType === 'weekend'
            ? '#52c41a'
            : resolved.ruleType === 'workday'
              ? '#8c8c8c'
              : displayStatus === '放假' || displayStatus === '已准假'
                ? '#52c41a'
                : displayStatus === '产假中(免卡)'
                  ? '#0d9488'
                  : displayStatus === '-'
                  ? '#8c8c8c'
                  : undefined;
    const isNamedHoliday = isFestivalDisplayLabel(displayLabel);
    const badgeColor = leaveKind === 'PREGNANT'
      ? 'blue'
      : leaveKind === 'ON_LEAVE'
        ? 'green'
        : appealApproved
          ? 'green'
          : resolved.ruleType === 'workday'
            ? 'red'
            : statusColor(displayStatus);

    return (
      <div className={cellClass}>
        <div
          className={
            offDay || isFuture
              ? 'attendance-calendar-date-num attendance-calendar-date-num--off'
              : 'attendance-calendar-date-num'
          }
        >
          {current.date()}
        </div>
        {leaveKind === 'PREGNANT' ? (
          <div className="attendance-calendar-badge">
            <Tag color="blue">产假中(免卡)</Tag>
          </div>
        ) : leaveKind === 'ON_LEAVE' ? (
          <div className="attendance-calendar-badge">
            <Tag color="green">放假</Tag>
          </div>
        ) : (displayLabel !== '-' || offDay) ? (
          <div className="attendance-calendar-badge">
            <Badge
              color={badgeColor}
              text={
                <span
                  style={{
                    color: labelColor,
                    fontWeight: isNamedHoliday ? 600 : 400,
                  }}
                >
                  {displayLabel}
                </span>
              }
            />
          </div>
        ) : null}
      </div>
    );
  };

  const renderAttendanceCalendarHeader = ({
    value,
  }: {
    value: Dayjs;
    type: 'month' | 'year';
    onChange: (date: Dayjs) => void;
    onTypeChange: (type: 'month' | 'year') => void;
  }) => {
    const year = value.year();
    const month = value.month();
    const minYear = calendarMaxYear - 10;
    const yearOptions = Array.from({ length: calendarMaxYear - minYear + 1 }, (_, i) => {
      const y = minYear + i;
      return { label: `${y}年`, value: y };
    });
    const monthOptions = Array.from({ length: 12 }, (_, i) => ({
      label: `${i + 1}月`,
      value: i,
    }));

    return (
      <div className="attendance-calendar-custom-header">
        <Space size={8}>
          <Select
            size="small"
            value={year}
            options={yearOptions}
            popupMatchSelectWidth={false}
            onChange={(y) => handleCalendarPanelChange(value.year(y).month(month).startOf('month'))}
          />
          <Select
            size="small"
            value={month}
            options={monthOptions}
            popupMatchSelectWidth={false}
            onChange={(m) => handleCalendarPanelChange(value.month(m).startOf('month'))}
          />
        </Space>
      </div>
    );
  };

  const handleDateSelect = (
    date: Dayjs,
    selectInfo?: { source?: 'year' | 'month' | 'date' | 'customize' },
  ) => {
    if (panelChangeLockRef.current) return;
    if (selectInfo?.source && selectInfo.source !== 'date') return;
    if (!isDateInDisplayMonth(date, calendarMonth)) return;

    setSelectedDate(date);
    setDetailOpen(true);
  };

  const selectedDetail = selectedDate
    ? resolveDayRecord(selectedDate.format('YYYY-MM-DD'), monthMap.get(selectedDate.format('YYYY-MM-DD')))
    : null;

  const submitLeave = async (values: {
    range: [Dayjs, Dayjs];
    type: string;
    reason?: string;
  }) => {
    const employeeId = getCurrentEmployeeId();
    if (!employeeId) {
      message.error('未获取到当前登录员工信息，请重新登录');
      return;
    }

    const [start, end] = values.range;
    const startTime = start.format('YYYY-MM-DD');
    const endTime = end.format('YYYY-MM-DD');

    if (leaveExtendMode && latestApprovedLeave?.end_date) {
      const lockedStart = dayjs(latestApprovedLeave.end_date).startOf('day');
      const { max } = getExtendLeaveWindow(lockedStart);
      if (!start.isSame(lockedStart, 'day') || end.isBefore(lockedStart, 'day') || end.isAfter(max, 'day')) {
        message.error(`延长请假须在 ${lockedStart.format('YYYY-MM-DD')} 至 ${max.format('YYYY-MM-DD')} 之间`);
        return;
      }
    } else {
      const { min, max } = getRegularLeaveWindow(now);
      if (start.isBefore(min, 'day') || end.isAfter(max, 'day') || end.isBefore(min, 'day')) {
        message.error(`常规请假仅可选择 ${min.format('YYYY-MM-DD')} 至 ${max.format('YYYY-MM-DD')}`);
        return;
      }
    }

    setLeaveSubmitting(true);
    try {
      const data = await apiClient.post<{ msg?: string; message?: string }>('/api/applications/leave', {
        employeeId,
        leaveType: values.type,
        startTime,
        endTime,
        reason: values.reason,
      });
      message.success(data?.msg || data?.message || '请假申请已提交，等待审批');
      leaveForm.resetFields();
      setLeaveExtendMode(false);
      setLeaveOpen(false);
      await loadRequests();
    } catch (error: any) {
      message.error(error?.message || '提交请假申请失败');
    } finally {
      setLeaveSubmitting(false);
    }
  };

  const submitLeaveApply = async (values: {
    leaveType: string;
    range: [Dayjs, Dayjs];
    reason?: string;
  }) => {
    const employeeId = getCurrentEmployeeId();
    if (!employeeId) {
      message.error('未获取到当前登录员工信息，请重新登录');
      return;
    }

    const [start, end] = values.range;
    if (!isLeaveStartDateValid(start, now)) {
      Modal.warning({
        title: '工作交接期不足',
        content: `为确保工作交接，休假开始日期须至少在 ${LEAVE_HANDOVER_DAYS} 天之后！`,
      });
      return;
    }

    const employeeGender = leaveApplyProfile.gender;
    if (values.leaveType === LEAVE_TYPE_MATERNITY && employeeGender !== 'FEMALE') {
      Modal.warning({
        title: '假别限制',
        content: '孕假/产假仅限女职工申请',
      });
      return;
    }

    if (values.leaveType === LEAVE_TYPE_ANNUAL) {
      const diffDays = countInclusiveCalendarDays(start, end);
      const maxAllowedDays = leaveApplyProfile.annualLeaveTotal;
      if (diffDays > maxAllowedDays) {
        message.error(
          `校验失败：您当前最多只能申请 ${maxAllowedDays} 天年假，而当前已选择 ${diffDays} 天！`,
        );
        return;
      }
    }

    setLeaveApplySubmitting(true);
    try {
      const data = await apiClient.post<{
        success?: boolean;
        message?: string;
        error?: string;
        employeeStatus?: EmployeeStatusCode;
        employeeStatusLabel?: string;
      }>('/api/leaves/apply', {
        employeeId,
        leaveType: values.leaveType,
        startDate: start.format('YYYY-MM-DD'),
        endDate: end.format('YYYY-MM-DD'),
        reason: values.reason,
      });

      message.success(data?.message || '休假申请已批准，您的当前状态已变更为【休假中】！');
      leaveApplyForm.resetFields();
      setLeaveApplyOpen(false);
      await refreshAll();
    } catch (error: any) {
      message.error(error?.message || '提交休假申请失败');
    } finally {
      setLeaveApplySubmitting(false);
    }
  };

  const submitCorrection = async (values: any) => {
    await apiClient.post('/api/requests/correction', {
      correction_date: values.date.format('YYYY-MM-DD'),
      correction_time: values.time.format('HH:mm:ss'),
      reason: values.reason,
    });
    message.success('补卡申请已提交');
    correctionForm.resetFields();
    setCorrectionOpen(false);
    loadRequests();
  };

  const submitOvertime = async (values: {
    date: Dayjs;
    duration: number;
    type: 'flex' | 'cash';
    reason?: string;
  }) => {
    const data = await apiClient.post<{ message?: string }>('/api/employee/overtime', {
      date: values.date.format('YYYY-MM-DD'),
      duration: values.duration,
      type: values.type,
      reason: values.reason,
    });
    message.success(data?.message || '加班申请已提交');
    overtimeForm.resetFields();
    setOvertimeOpen(false);
    loadRequests();
    loadInsights();
  };

  const submitEarlyLeave = async (values: { date: Dayjs; planned_leave_time: Dayjs; reason?: string }) => {
    const data = await apiClient.post<{ message?: string }>('/api/requests/early-leave', {
      date: values.date.format('YYYY-MM-DD'),
      planned_leave_time: values.planned_leave_time.format('HH:mm:ss'),
      reason: values.reason,
    });
    message.success(data?.message || '早退申请已提交');
    earlyLeaveForm.resetFields();
    setEarlyLeaveOpen(false);
    loadRequests();
  };

  const columns = [
    { title: '日期', dataIndex: 'date', key: 'date' },
    { title: '上班', dataIndex: 'clock_in', key: 'clock_in', render: (v: string | null) => v || '-' },
    { title: '下班', dataIndex: 'clock_out', key: 'clock_out', render: (v: string | null) => v || '-' },
    {
      title: '状态',
      dataIndex: 'status',
      key: 'status',
      render: (value: string, record: AttendanceRecord) => {
        const leaveKind = checkLeaveStatus(record.date, insights?.employeeStatus, insights?.activeLeave);
        const displayStatus = leaveStatusToDisplay(leaveKind) || value;
        return (
          <Space size={4}>
            {leaveKind === 'PREGNANT' ? (
              <Tag color="blue">产假中(免卡)</Tag>
            ) : leaveKind === 'ON_LEAVE' ? (
              <Tag color="green">放假</Tag>
            ) : (
              <Tag color={statusColor(displayStatus)}>{displayStatus}</Tag>
            )}
            {renderAppealButton(record)}
          </Space>
        );
      },
    },
  ];

  const selectedMonthKey = salaryMonth.format('YYYY-MM');
  const payrollForMonth =
    payrollRecord?.month === selectedMonthKey ? payrollRecord : null;
  const insightsForMonth = insights?.month === selectedMonthKey ? insights : null;
  const salary = insightsForMonth?.salaryEstimate;
  const flex = insightsForMonth?.flexibleTime;
  const celebration = insights?.celebrations;
  const displayMonth = selectedMonthKey;
  const displayIncome = payrollForMonth?.estimatedIncome ?? salary?.estimatedIncome ?? 0;
  const displayBaseSalary = payrollForMonth?.baseSalary ?? salary?.baseSalary ?? 0;
  const displayLateDeduction = payrollForMonth?.lateDeduction ?? salary?.lateDeduction ?? 0;
  const displayAbsenceDeduction = payrollForMonth?.absenceDeduction ?? salary?.absenceDeduction ?? 0;
  const displayEarlyDeduction = payrollForMonth?.earlyLeaveDeduction ?? salary?.earlyLeaveDeduction ?? 0;
  const displayLeaveDeduction = payrollForMonth?.leaveDeduction ?? salary?.leaveDeduction ?? 0;
  const displayFullAttendanceBonus =
    payrollForMonth?.fullAttendanceBonus ?? salary?.fullAttendanceBonus ?? 0;

  const payrollTableData = [
    { key: 'base', item: '基本工资', amount: displayBaseSalary, type: 'income' as const },
    ...(displayFullAttendanceBonus > 0
      ? [{
          key: 'full-attendance',
          item: `满勤奖励（连续 ${salary?.fullAttendanceConsecutiveMonths ?? payrollForMonth?.fullAttendanceConsecutiveMonths ?? 1} 个月）`,
          amount: displayFullAttendanceBonus,
          type: 'income' as const,
        }]
      : []),
    { key: 'late', item: '迟到扣款', amount: displayLateDeduction, type: 'deduct' as const },
    {
      key: 'absence-days',
      item: `缺勤扣款（${payrollForMonth?.absenceCount ?? salary?.absenceCount ?? 0} 次）`,
      amount: displayAbsenceDeduction,
      type: 'deduct' as const,
    },
    {
      key: 'leave-days',
      item: `请假扣款（${payrollForMonth?.leaveDays ?? salary?.leaveDays ?? 0} 天）`,
      amount: displayLeaveDeduction,
      type: 'deduct' as const,
    },
    { key: 'early', item: '早退扣款', amount: displayEarlyDeduction, type: 'deduct' as const },
    { key: 'net', item: '预计实发', amount: displayIncome, type: 'net' as const },
  ];

  const handleSalaryMonthChange = (date: Dayjs | null) => {
    if (!date) return;
    const month = date.format('YYYY-MM');
    salaryMonthKeyRef.current = month;
    setSalaryMonth(date);
    setPayrollRecord(null);
    void loadPayroll(month);
    void loadInsights(month);
  };

  return (
    <div className="employee-dashboard-warm">
      {celebration?.celebrationType && (
        <div className="celebration-ribbon">
          <div className="confetti confetti-1" />
          <div className="confetti confetti-2" />
          <div className="confetti confetti-3" />
          <div className="confetti confetti-4" />
          <div className="confetti confetti-5" />
          <Space align="center" size={12}>
            {celebration.celebrationType === 'birthday' || celebration.celebrationType === 'both' ? (
              <GiftOutlined style={{ fontSize: 22 }} />
            ) : (
              <SmileOutlined style={{ fontSize: 22 }} />
            )}
            <div>
              <Text strong style={{ color: '#7c2d12', fontSize: 16 }}>
                {insights?.employeeName}，{celebration.message}
              </Text>
            </div>
          </Space>
        </div>
      )}

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card
            loading={insightsLoading || payrollLoading}
            className="salary-card"
            variant="borderless"
            title={
              <Space wrap>
                <Text style={{ color: 'rgba(255,255,255,.85)' }}>历史月份薪资</Text>
                <DatePicker
                  picker="month"
                  value={salaryMonth}
                  onChange={handleSalaryMonthChange}
                  allowClear={false}
                  format="YYYY-MM"
                />
                {payrollForMonth?.source && (
                  <Tag color={payrollForMonth.cacheHit ? 'green' : 'blue'}>
                    {payrollForMonth.cacheHit
                      ? '快照命中'
                      : payrollForMonth.source === 'generated' || payrollForMonth.source === 'calculated'
                        ? '实时计算'
                        : '数据库'}
                  </Tag>
                )}
              </Space>
            }
            style={{
              borderRadius: 16,
              background: 'linear-gradient(145deg, #0f172a 0%, #134e4a 45%, #0f766e 100%)',
              color: '#fff',
              minHeight: 200,
              boxShadow: '0 12px 40px rgba(13,148,136,.25)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <Space size={8}>
                  <RiseOutlined style={{ color: '#52c41a', fontSize: 18 }} />
                  <Text style={{ color: 'rgba(255,255,255,.72)', fontSize: 14 }}>{displayMonth} 预计收入</Text>
                  <Tooltip
                    title={
                      <div style={{ maxWidth: 280 }}>
                        <Text strong style={{ color: '#fff' }}>计算说明</Text>
                        <div style={{ marginTop: 8 }}>
                          {(salary?.explanation || []).map((line) => (
                            <div key={line} style={{ marginBottom: 4, fontSize: 13 }}>
                              {line}
                            </div>
                          ))}
                        </div>
                      </div>
                    }
                    placement="bottomLeft"
                  >
                    <InfoCircleOutlined style={{ color: 'rgba(255,255,255,.55)', cursor: 'help' }} />
                  </Tooltip>
                </Space>
                <Title level={1} style={{ margin: '12px 0 4px', color: '#fff', fontWeight: 700 }}>
                  {formatCurrency(displayIncome)}
                </Title>
                <Text style={{ color: 'rgba(255,255,255,.55)', fontSize: 13 }}>
                  {displayMonth} · 税前预估
                </Text>
              </div>
              <div
                style={{
                  textAlign: 'right',
                  padding: '12px 16px',
                  borderRadius: 14,
                  background: 'rgba(255,255,255,.08)',
                  backdropFilter: 'blur(8px)',
                }}
              >
                <div style={{ marginBottom: 8 }}>
                  <Text style={{ color: 'rgba(255,255,255,.5)', fontSize: 12 }}>基本工资</Text>
                  <div style={{ color: '#95de64', fontWeight: 600 }}>{formatCurrency(displayBaseSalary)}</div>
                </div>
                <div style={{ marginBottom: 8 }}>
                  <Text style={{ color: 'rgba(255,255,255,.5)', fontSize: 12 }}>
                    已批加班费 +{salary?.approvedOvertimeHours ?? salary?.overtimeHours ?? 0}h
                  </Text>
                  <div style={{ color: '#69c0ff', fontWeight: 600 }}>+{formatCurrency(salary?.overtimePay ?? 0)}</div>
                </div>
                {(salary?.flexLeaveHoursRemaining ?? 0) > 0 && (
                  <div style={{ marginBottom: 8 }}>
                    <Text style={{ color: 'rgba(255,255,255,.5)', fontSize: 12 }}>调休余额</Text>
                    <div style={{ color: '#ffd666', fontWeight: 600 }}>{salary?.flexLeaveHoursRemaining}h</div>
                  </div>
                )}
                {displayFullAttendanceBonus > 0 && (
                  <div style={{ marginBottom: 8 }}>
                    <Text style={{ color: 'rgba(255,255,255,.5)', fontSize: 12 }}>满勤奖励</Text>
                    <div style={{ color: '#95de64', fontWeight: 600 }}>+{formatCurrency(displayFullAttendanceBonus)}</div>
                  </div>
                )}
                <div>
                  <Text style={{ color: 'rgba(255,255,255,.5)', fontSize: 12 }}>考勤扣款</Text>
                  <div style={{ color: '#ff7875', fontWeight: 600 }}>
                    -
                    {formatCurrency(
                      displayLateDeduction +
                        displayAbsenceDeduction +
                        displayEarlyDeduction +
                        displayLeaveDeduction,
                    )}
                  </div>
                </div>
              </div>
            </div>
          </Card>
          <Card
            loading={payrollLoading}
            variant="borderless"
            style={{ marginTop: 16, borderRadius: 16 }}
            title={`${displayMonth} 薪资明细`}
          >
            <Table
              size="small"
              pagination={false}
              rowKey="key"
              dataSource={payrollTableData}
              columns={[
                { title: '项目', dataIndex: 'item', key: 'item' },
                {
                  title: '金额',
                  dataIndex: 'amount',
                  key: 'amount',
                  render: (value: number, row) => (
                    <Text
                      strong
                      style={{
                        color:
                          row.type === 'deduct' ? '#ff4d4f' : row.type === 'net' ? '#1677ff' : '#52c41a',
                      }}
                    >
                      {row.type === 'deduct' ? '-' : ''}
                      {formatCurrency(value)}
                    </Text>
                  ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} lg={10}>
          <Card
            loading={insightsLoading}
            className="flex-card"
            variant="borderless"
            style={{
              borderRadius: 20,
              background: 'linear-gradient(135deg, #fff7e6 0%, #fff1f0 100%)',
              border: '1px solid #ffd8bf',
              minHeight: 200,
            }}
          >
            <Space orientation="vertical" size={12} style={{ width: '100%' }}>
              <Space>
                <ThunderboltOutlined style={{ color: '#fa8c16', fontSize: 18 }} />
                <Text strong style={{ fontSize: 15, color: '#873800' }}>弹性时间 · 迟到豁免</Text>
              </Space>
              <div>
                <Text type="secondary" style={{ fontSize: 13 }}>
                  班次 {flex?.shiftName}（{flex?.shiftStartTime} - {flex?.shiftEndTime}，宽限 {flex?.gracePeriodMinutes ?? 0} 分钟）
                </Text>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Title level={2} style={{ margin: 0, color: '#d4380d' }}>
                  {flex?.exemptionRemaining ?? 0}
                  <Text style={{ fontSize: 16, color: '#ad6800', fontWeight: 400 }}> / {flex?.exemptionQuota ?? 3} 次</Text>
                </Title>
                <Tag color={flex?.exemptionRemaining === 0 ? 'red' : 'orange'}>
                  本月已迟到 {flex?.lateCountThisMonth ?? 0} 次
                </Tag>
              </div>
              <Progress
                percent={flex?.progressPercent ?? 100}
                strokeColor={{ from: '#ffc53d', to: '#ff7a45' }}
                railColor="#ffe7ba"
                showInfo={false}
                size={['100%', 12]}
                style={{ marginBottom: 4 }}
              />
              <Paragraph style={{ margin: 0, fontSize: 13, color: '#8c5a2b' }}>
                {flex?.exemptionRemaining === 0
                  ? '本月豁免次数已用完，后续迟到将计入薪资扣款。加油，明天早点出门～'
                  : `还有 ${flex?.exemptionRemaining ?? 0} 次迟到豁免机会，请珍惜每一次「慢一点点」的温柔。`}
              </Paragraph>
            </Space>
          </Card>
        </Col>
      </Row>

      <Card
        className="hero-card"
        style={{
          borderRadius: 16,
          background: 'linear-gradient(135deg, #0d9488 0%, #5eead4 100%)',
          color: '#fff',
          boxShadow: '0 8px 32px rgba(13,148,136,.18)',
        }}
      >
        <Space orientation="vertical" size={6}>
          <Title level={2} style={{ margin: 0, color: '#fff' }}>
            员工个人中心
          </Title>
          <Text style={{ color: '#f0f9ff', fontSize: 16 }}>
            {now.format('YYYY年MM月DD日 dddd HH:mm:ss')}
          </Text>
          <Space size={12} wrap>
            <Text style={{ color: '#fff' }}>当前状态：</Text>
            {renderEmployeeStatusTag(insights?.employeeStatus || 'NORMAL')}
            {typeof insights?.annualLeaveRemaining === 'number' ? (
              <Tag color="cyan">法定年假剩余 {insights.annualLeaveRemaining} 天</Tag>
            ) : null}
          </Space>
        </Space>
      </Card>

      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Card title="今日打卡状态" variant="outlined">
            <Space orientation="vertical" size={8} style={{ width: '100%' }}>
              <Text>
                今日状态：<Tag color={statusColor(todaySummary?.status)}>{todaySummary?.status || '未打卡'}</Tag>
              </Text>
              <Text>
                上班打卡：
                {todaySummary?.clock_in ? `打卡时间 ${todaySummary.clock_in}` : '未打卡'}
                {todaySummary?.status_in ? (
                  <Tag color={statusColor(todaySummary.status_in)} style={{ marginLeft: 8 }}>
                    {todaySummary.status_in}
                  </Tag>
                ) : null}
              </Text>
              <Text>
                下班打卡：
                {todaySummary?.clock_out ? `打卡时间 ${todaySummary.clock_out}` : '未打卡'}
                {todaySummary?.status_out ? (
                  <Tag color={statusColor(todaySummary.status_out)} style={{ marginLeft: 8 }}>
                    {todaySummary.status_out}
                  </Tag>
                ) : null}
              </Text>
            </Space>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card title="打卡操作" variant="outlined">
            <Space size="middle" wrap>
              <Button
                type="primary"
                size="large"
                loading={clockLoadingIn}
                disabled={!!todaySummary?.clock_in}
                onClick={() => handleClock('in')}
                style={
                  todaySummary?.clock_in
                    ? undefined
                    : { animation: 'pulse 1.5s ease-in-out infinite', boxShadow: '0 0 0 0 rgba(13,148,136,.45)' }
                }
              >
                {todaySummary?.clock_in ? `打卡时间：${todaySummary.clock_in}` : '上班打卡'}
              </Button>
              <Button
                size="large"
                loading={clockLoadingOut}
                disabled={!todaySummary?.clock_in || !!todaySummary?.clock_out}
                onClick={() => handleClock('out')}
                style={todaySummary?.clock_out ? undefined : { animation: 'pulse 1.5s ease-in-out infinite' }}
              >
                {todaySummary?.clock_out ? `打卡时间：${todaySummary.clock_out}` : '下班打卡'}
              </Button>
              <Button onClick={openLeaveModal}>申请请假</Button>
              <Tooltip title={isOnActiveLeaveStatus ? '您当前已处于休假/产假状态，无需重复申请！' : undefined}>
                <Button type="primary" onClick={handleLeaveApplyClick} disabled={isOnActiveLeaveStatus}>
                  申请休假
                </Button>
              </Tooltip>
              <Button onClick={() => setEarlyLeaveOpen(true)}>申请早退</Button>
              <Button onClick={() => setCorrectionOpen(true)}>申请补卡</Button>
              <Button type="primary" ghost onClick={() => setOvertimeOpen(true)}>
                申请加班
              </Button>
            </Space>
          </Card>
        </Col>
      </Row>

      <Row gutter={16}>
        <Col xs={24} lg={16}>
          <Card title="个人考勤日历" variant="outlined">
            <Calendar
              fullscreen={false}
              mode="month"
              value={calendarMonth}
              validRange={[dayjs().year(calendarMaxYear - 10).startOf('year'), now.endOf('year')]}
              headerRender={renderAttendanceCalendarHeader}
              fullCellRender={fullCellRender as any}
              onChange={handleCalendarChange}
              onPanelChange={handleCalendarPanelChange}
              onSelect={handleDateSelect}
              className="employee-attendance-calendar"
            />
            <div className="attendance-calendar-pager">
              <Space size="middle" align="center">
                <Button
                  type="default"
                  icon={<LeftOutlined />}
                  aria-label="上一月"
                  onClick={() => shiftCalendarMonth(-1)}
                />
                <Text strong className="attendance-calendar-pager-label">
                  {calendarMonth.format('YYYY年MM月')}
                </Text>
                <Button
                  type="default"
                  icon={<RightOutlined />}
                  aria-label="下一月"
                  disabled={!canGoNextMonth}
                  onClick={() => shiftCalendarMonth(1)}
                />
              </Space>
            </div>
          </Card>
        </Col>
        <Col xs={24} lg={8}>
          <Card title="最近 7 天考勤记录" variant="outlined">
            <Table
              rowKey={(row) => String(row.id ?? row.date)}
              columns={columns}
              dataSource={lastSevenDaysRecords}
              pagination={false}
            />
          </Card>
          <Card
            title={
              <Space>
                <MailOutlined />
                我的消息
                {messageUnread > 0 && <Tag color="red">{messageUnread} 条未读</Tag>}
              </Space>
            }
            variant="outlined"
            style={{ marginTop: 16 }}
          >
            <List
              dataSource={messages.slice(0, 5)}
              locale={{ emptyText: '暂无消息' }}
              renderItem={(item) => (
                <List.Item
                  style={{ opacity: item.is_read ? 0.65 : 1, cursor: 'pointer' }}
                  onClick={() => !item.is_read && markMessageRead(item.id)}
                  actions={
                    !item.is_read
                      ? [
                          <Button type="link" size="small" key="read" onClick={() => markMessageRead(item.id)}>
                            标为已读
                          </Button>,
                        ]
                      : undefined
                  }
                >
                  <List.Item.Meta
                    title={
                      <Space>
                        {!item.is_read && <Badge status="processing" />}
                        {item.title}
                        {item.type === 'reminder' && <Tag color="orange">催办</Tag>}
                      </Space>
                    }
                    description={item.content}
                  />
                </List.Item>
              )}
            />
          </Card>
          <Card title="我的申请记录" variant="outlined" style={{ marginTop: 16 }}>
            <List
              dataSource={requests}
              locale={{ emptyText: '暂无申请记录' }}
              renderItem={(item) => (
                <List.Item>
                  <List.Item.Meta
                    title={
                      item.kind === 'leave'
                        ? '请假申请'
                        : item.kind === 'early_leave'
                          ? '早退申请'
                          : item.kind === 'correction'
                            ? '补卡申请'
                            : '加班申请'
                    }
                    description={
                      item.kind === 'leave'
                        ? `${item.start_date} ~ ${item.end_date} · ${item.type || ''}`
                        : item.kind === 'early_leave'
                          ? `${item.date || ''} · 预计离司 ${item.planned_leave_time || '-'}`
                          : item.kind === 'correction'
                            ? `${item.correction_date || ''} ${item.correction_time || ''}`
                            : `${item.date || ''} · ${item.duration ?? 0}h · ${item.type === 'flex' ? '调休' : '加班费'}`
                    }
                  />
                  <Tag color={item.status === 'approved' ? 'green' : item.status === 'rejected' ? 'red' : 'gold'}>
                    {item.status === 'approved' ? '已通过' : item.status === 'rejected' ? '已拒绝' : '待审批'}
                  </Tag>
                </List.Item>
              )}
            />
          </Card>
        </Col>
      </Row>

      <Modal open={detailOpen} onCancel={() => setDetailOpen(false)} footer={null} title={`日期详情 ${selectedDate?.format('YYYY-MM-DD')}`}>
        <Space orientation="vertical" style={{ width: '100%' }}>
          <Text>
            状态：
            <Tag color={statusColor(selectedDetail?.status)}>
              {selectedDetail?.status === '-' ? '-' : selectedDetail?.status || '未打卡'}
            </Tag>
            {selectedDetail && renderAppealButton(selectedDetail)}
          </Text>
          <Text>上班：{selectedDetail?.clock_in || '-'}</Text>
          <Text>下班：{selectedDetail?.clock_out || '-'}</Text>
          <Text>上班状态：{selectedDetail?.status_in || '-'}</Text>
          <Text>下班状态：{selectedDetail?.status_out || '-'}</Text>
        </Space>
      </Modal>

      <Modal
        title="考勤异常申诉"
        open={appealOpen}
        onCancel={() => setAppealOpen(false)}
        footer={null}
        destroyOnHidden
      >
        {appealTarget && (
          <Space orientation="vertical" style={{ width: '100%' }} size={12}>
            <Text type="secondary">
              申诉日期：{appealTarget.date} · 当前状态：<Tag color={statusColor(appealTarget.status)}>{appealTarget.status}</Tag>
            </Text>
            <Form layout="vertical" form={appealForm} onFinish={submitAppeal}>
              <Form.Item
                name="reason"
                label="申诉原因"
                rules={[{ required: true, message: '请填写申诉原因' }]}
              >
                <Input.TextArea
                  rows={4}
                  placeholder="如：公出、设备异常、忘打卡等"
                  maxLength={500}
                  showCount
                />
              </Form.Item>
              <Button type="primary" htmlType="submit" block loading={appealSubmitting}>
                提交申诉
              </Button>
            </Form>
          </Space>
        )}
      </Modal>

      <Modal
        open={leaveOpen}
        onCancel={() => {
          setLeaveOpen(false);
          setLeaveExtendMode(false);
        }}
        footer={null}
        title="申请请假"
        destroyOnHidden
      >
        <Form layout="vertical" form={leaveForm} onFinish={submitLeave}>
          <Form.Item label="续假选项" style={{ marginBottom: 12 }}>
            <Checkbox
              checked={leaveExtendMode}
              disabled={!latestApprovedLeave}
              onChange={(event) => handleLeaveExtendToggle(event.target.checked)}
            >
              延长上次请假
            </Checkbox>
            {latestApprovedLeave ? (
              <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
                上次已批准：{latestApprovedLeave.start_date} ~ {latestApprovedLeave.end_date}
                {leaveExtendMode
                  ? `（起始日已锁定为 ${latestApprovedLeave.end_date}，最长再延 ${REGULAR_LEAVE_MAX_DAYS} 天）`
                  : ''}
              </Text>
            ) : (
              <Text type="secondary" style={{ display: 'block', marginTop: 8, fontSize: 12 }}>
                暂无已批准的请假记录，续假功能不可用
              </Text>
            )}
          </Form.Item>
          <Form.Item
            name="range"
            label="请假日期"
            extra={
              leaveExtendMode && latestApprovedLeave?.end_date
                ? `续假范围：${latestApprovedLeave.end_date} 至 ${dayjs(latestApprovedLeave.end_date).add(REGULAR_LEAVE_MAX_DAYS, 'day').format('YYYY-MM-DD')}`
                : `可选范围：${now.format('YYYY-MM-DD')} 至 ${now.add(REGULAR_LEAVE_MAX_DAYS, 'day').format('YYYY-MM-DD')}（最长 ${REGULAR_LEAVE_MAX_DAYS + 1} 天）`
            }
            rules={[{ required: true, message: '请选择起止日期' }]}
          >
            <RangePicker
              style={{ width: '100%' }}
              disabled={[leaveExtendMode, false]}
              disabledDate={leaveRangeDisabledDate}
              onChange={handleLeaveRangeChange}
            />
          </Form.Item>
          <Form.Item name="type" label="请假类型" rules={[{ required: true, message: '请选择类型' }]}>
            <Select options={[{ label: '事假', value: '事假' }, { label: '病假', value: '病假' }, { label: '年假', value: '年假' }]} />
          </Form.Item>
          <Form.Item name="reason" label="原因">
            <Input.TextArea rows={3} placeholder="请简要说明请假原因" maxLength={500} showCount />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={leaveSubmitting}>
            提交请假
          </Button>
        </Form>
      </Modal>

      <Modal
        open={leaveApplyOpen}
        onCancel={() => setLeaveApplyOpen(false)}
        footer={null}
        title="申请休假"
        destroyOnHidden
      >
        <Paragraph type="secondary" style={{ marginBottom: 16 }}>
          您当前的累计总工龄为 {leaveApplyProfile.totalWorkYears} 年，本年度最大法定年假天数为{' '}
          {leaveApplyProfile.annualLeaveTotal} 天。
        </Paragraph>
        <Form layout="vertical" form={leaveApplyForm} onFinish={submitLeaveApply}>
          <Form.Item
            name="leaveType"
            label="休假类型"
            rules={[{ required: true, message: '请选择休假类型' }]}
          >
            <Select options={leaveApplyLeaveTypeOptions} onChange={handleLeaveApplyTypeChange} />
          </Form.Item>
          {leaveApplyProfile.gender === 'MALE' ? (
            <Text type="secondary" style={{ display: 'block', marginTop: -12, marginBottom: 12, fontSize: 12 }}>
              孕假/产假选项已置灰：仅限女职工申请
            </Text>
          ) : null}
          <Form.Item
            name="range"
            label="休假时间"
            extra={`开始日期须至少在 ${LEAVE_HANDOVER_DAYS} 天之后，以便完成工作交接`}
            rules={[
              { required: true, message: '请选择开始与结束日期' },
              {
                validator: (_, value: [Dayjs, Dayjs] | undefined) => {
                  const [start] = value || [];
                  if (!start) return Promise.resolve();
                  if (!isLeaveStartDateValid(start, now)) {
                    return Promise.reject(
                      new Error(`开始日期须至少在 ${LEAVE_HANDOVER_DAYS} 天之后`),
                    );
                  }
                  return Promise.resolve();
                },
              },
            ]}
          >
            <RangePicker
              style={{ width: '100%' }}
              disabledDate={(current) => disableLeaveApplyDate(current, now)}
              onChange={handleLeaveApplyRangeChange}
            />
          </Form.Item>
          <Form.Item name="reason" label="请假事由" rules={[{ required: true, message: '请填写请假事由' }]}>
            <Input.TextArea rows={4} placeholder="请简要说明休假原因" maxLength={500} showCount />
          </Form.Item>
          {typeof insights?.annualLeaveRemaining === 'number' ? (
            <Paragraph type="secondary" style={{ marginTop: -8 }}>
              当前剩余法定年假：{insights.annualLeaveRemaining} 天
            </Paragraph>
          ) : null}
          <Button type="primary" htmlType="submit" block loading={leaveApplySubmitting}>
            提交申请
          </Button>
        </Form>
      </Modal>

      <Modal open={earlyLeaveOpen} onCancel={() => setEarlyLeaveOpen(false)} footer={null} title="申请早退" destroyOnHidden>
        <Form layout="vertical" form={earlyLeaveForm} onFinish={submitEarlyLeave}>
          <Form.Item name="date" label="早退日期" rules={[{ required: true, message: '请选择早退日期' }]}>
            <DatePicker style={{ width: '100%' }} disabledDate={(d) => disableFutureDate(d, now)} />
          </Form.Item>
          <Form.Item
            name="planned_leave_time"
            label="预计离司时间"
            rules={[{ required: true, message: '请选择预计离司时间' }]}
          >
            <DatePicker picker="time" format="HH:mm:ss" style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="reason" label="早退原因" rules={[{ required: true, message: '请填写早退原因' }]}>
            <Input.TextArea rows={3} placeholder="如：家中有事、就医、公务外出等" maxLength={500} showCount />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            提交早退申请
          </Button>
        </Form>
      </Modal>

      <Modal open={correctionOpen} onCancel={() => setCorrectionOpen(false)} footer={null} title="申请补卡">
        <Form layout="vertical" form={correctionForm} onFinish={submitCorrection}>
          <Form.Item name="date" label="补卡日期" rules={[{ required: true, message: '请选择日期' }]}>
            <DatePicker style={{ width: '100%' }} disabledDate={(d) => disableFutureDate(d, now)} />
          </Form.Item>
          <Form.Item name="time" label="补卡时间" rules={[{ required: true, message: '请选择时间' }]}>
            <DatePicker picker="time" showTime style={{ width: '100%' }} />
          </Form.Item>
          <Form.Item name="reason" label="原因">
            <Input.TextArea rows={3} />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            提交补卡
          </Button>
        </Form>
      </Modal>

      <Modal open={overtimeOpen} onCancel={() => setOvertimeOpen(false)} footer={null} title="申请加班" destroyOnHidden>
        <Form
          layout="vertical"
          form={overtimeForm}
          onFinish={submitOvertime}
          initialValues={{ type: 'cash', duration: 2 }}
        >
          <Form.Item name="date" label="加班日期" rules={[{ required: true, message: '请选择加班日期' }]}>
            <DatePicker style={{ width: '100%' }} disabledDate={(d) => disableFutureDate(d, now)} />
          </Form.Item>
          <Form.Item
            name="duration"
            label="加班时长（小时）"
            rules={[{ required: true, message: '请填写加班时长' }]}
          >
            <InputNumber min={0.5} max={24} step={0.5} style={{ width: '100%' }} placeholder="例如 2" />
          </Form.Item>
          <Form.Item name="type" label="补偿方式" rules={[{ required: true, message: '请选择补偿方式' }]}>
            <Radio.Group>
              <Radio value="flex">转为调休</Radio>
              <Radio value="cash">申请加班费</Radio>
            </Radio.Group>
          </Form.Item>
          <Form.Item name="reason" label="加班原因" rules={[{ required: true, message: '请填写加班原因' }]}>
            <Input.TextArea rows={3} placeholder="如：项目上线、活动筹备等" maxLength={500} showCount />
          </Form.Item>
          <Button type="primary" htmlType="submit" block>
            提交加班申请
          </Button>
        </Form>
      </Modal>

      <style>{`
        .employee-dashboard-warm {
          display: grid;
          gap: 16px;
        }

        .employee-attendance-calendar .ant-picker-calendar-mode-switch {
          display: none !important;
        }

        .attendance-calendar-custom-header {
          display: flex;
          justify-content: flex-end;
          align-items: center;
          padding: 0 4px 8px;
        }

        .employee-attendance-calendar .attendance-calendar-cell {
          min-height: 72px;
          padding: 4px 6px 6px;
          border-radius: 6px;
          display: flex;
          flex-direction: column;
          align-items: flex-start;
          gap: 4px;
        }

        .employee-attendance-calendar .attendance-calendar-cell--festival {
          background: linear-gradient(180deg, #d9f7be 0%, #f6ffed 100%);
          border: 1px solid #52c41a;
        }

        .employee-attendance-calendar .attendance-calendar-cell--vacation {
          background: linear-gradient(180deg, #f6ffed 0%, #fcffe6 100%);
          border: 1px solid #b7eb8f;
        }

        .employee-attendance-calendar .attendance-calendar-cell--weekend {
          background: linear-gradient(180deg, #f6ffed 0%, #fafafa 100%);
          border: 1px solid #d9f7be;
        }

        .employee-attendance-calendar .attendance-calendar-cell--makeup {
          background: #fafafa;
          border: 1px dashed #ffa39e;
        }

        .employee-attendance-calendar .attendance-calendar-cell--appeal-approved {
          background: linear-gradient(180deg, #f6ffed 0%, #fcffe6 100%);
          border: 1px solid #52c41a;
        }

        .employee-attendance-calendar .attendance-calendar-cell--off {
          background: linear-gradient(180deg, #f6ffed 0%, #fafafa 100%);
          border: 1px solid #d9f7be;
        }

        .employee-attendance-calendar .attendance-calendar-cell--future {
          background: #fafafa;
          border: 1px dashed #e8e8e8;
        }

        .employee-attendance-calendar .attendance-calendar-cell--outside {
          pointer-events: none;
          opacity: 0.42;
          background: #fafafa;
        }

        .employee-attendance-calendar .attendance-calendar-cell--outside .attendance-calendar-badge {
          display: none;
        }

        .employee-attendance-calendar .attendance-calendar-date-num {
          font-size: 14px;
          font-weight: 500;
          color: rgba(0, 0, 0, 0.88);
          line-height: 1.2;
        }

        .employee-attendance-calendar .attendance-calendar-date-num--off {
          color: #8c8c8c;
          font-weight: 400;
        }

        .employee-attendance-calendar .attendance-calendar-badge {
          width: 100%;
        }

        .employee-attendance-calendar .ant-picker-calendar-date {
          margin: 0;
          padding: 2px;
          border-top: none;
        }

        .employee-attendance-calendar .ant-picker-calendar-date-content {
          height: auto;
          min-height: 72px;
        }

        .attendance-calendar-pager {
          display: flex;
          justify-content: center;
          align-items: center;
          margin-top: 12px;
          padding-top: 12px;
          border-top: 1px solid #f0f0f0;
        }

        .attendance-calendar-pager-label {
          min-width: 120px;
          text-align: center;
          font-size: 15px;
          color: rgba(0, 0, 0, 0.85);
        }

        .celebration-ribbon {
          position: relative;
          overflow: hidden;
          padding: 16px 20px;
          border-radius: 16px;
          background: linear-gradient(90deg, #fff1f0, #fff7e6, #f6ffed, #fff1f0);
          border: 1px solid #ffccc7;
          box-shadow: 0 4px 20px rgba(255, 120, 117, 0.15);
          animation: ribbon-glow 3s ease-in-out infinite;
        }

        @keyframes ribbon-glow {
          0%, 100% { box-shadow: 0 4px 20px rgba(255, 120, 117, 0.15); }
          50% { box-shadow: 0 6px 28px rgba(250, 173, 20, 0.25); }
        }

        .confetti {
          position: absolute;
          width: 8px;
          height: 14px;
          border-radius: 2px;
          opacity: 0.85;
          animation: confetti-fall 4s linear infinite;
        }

        .confetti-1 { left: 8%; background: #ff7875; animation-delay: 0s; }
        .confetti-2 { left: 22%; background: #ffc53d; animation-delay: 0.6s; }
        .confetti-3 { left: 45%; background: #69c0ff; animation-delay: 1.2s; }
        .confetti-4 { left: 68%; background: #b37feb; animation-delay: 0.3s; }
        .confetti-5 { left: 88%; background: #95de64; animation-delay: 0.9s; }

        @keyframes confetti-fall {
          0% { top: -10px; transform: rotate(0deg) translateX(0); opacity: 0; }
          10% { opacity: 0.9; }
          100% { top: 100%; transform: rotate(360deg) translateX(20px); opacity: 0; }
        }

        @keyframes pulse {
          0% { transform: scale(1); box-shadow: 0 0 0 0 rgba(13,148,136,.45); }
          70% { transform: scale(1.02); box-shadow: 0 0 0 10px rgba(13,148,136,0); }
          100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(13,148,136,0); }
        }
      `}</style>
    </div>
  );
};

export default EmployeeDashboard;
