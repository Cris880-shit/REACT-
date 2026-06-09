import dayjs, { type Dayjs } from 'dayjs';

export type CalendarRuleType = 'holiday' | 'holiday_vacation' | 'workday';
export type CalendarRule = { type: CalendarRuleType; name: string };
export type YearRulesMap = Record<string, CalendarRule>;

export type CalendarDayStatus = {
  status: string;
  label: string;
  isWorkDay: boolean;
  isStatutoryHoliday: boolean;
  isFuture: boolean;
  ruleType?: CalendarRuleType | 'weekend' | null;
  appealApproved?: boolean;
};

export const APPEAL_APPROVED_ATTENDANCE_STATUSES = ['申诉通过', '正常'] as const;

export const isAppealApprovedAttendance = (
  status?: string,
  approvedAppealDates?: ReadonlySet<string> | string[],
  dateKey?: string,
): boolean => {
  if (status === '申诉通过') return true;
  const dates = approvedAppealDates instanceof Set ? approvedAppealDates : new Set(approvedAppealDates || []);
  return !!(dateKey && dates.has(dateKey));
};

/** 仅严格大于今天才算未来（今天及过去可申诉、可显示未打卡） */
export const isFutureDate = (dateString: string, today: Dayjs = dayjs()): boolean =>
  dayjs(dateString.slice(0, 10)).startOf('day').isAfter(today.startOf('day'));

export const isDateInDisplayMonth = (date: Dayjs, displayMonth: Dayjs): boolean =>
  date.isSame(displayMonth, 'month');

/** 禁止选择今天之后的日期（加班/请假/补卡） */
export const disableFutureDate = (current: Dayjs, today: Dayjs = dayjs()): boolean =>
  !!current && current.startOf('day').isAfter(today.startOf('day'));

const isWeekend = (dateString: string): boolean => {
  const weekday = dayjs(dateString.slice(0, 10)).day();
  return weekday === 0 || weekday === 6;
};

const stripHolidaySuffix = (name: string) => name.replace(/假期$/, '').trim() || '法定假日';

/** 无历年规则时的兜底：仅按周一至周五 / 周末 */
export const checkIsWorkDayFallback = (dateString: string): boolean => {
  const weekday = dayjs(dateString.slice(0, 10)).day();
  return weekday !== 0 && weekday !== 6;
};

/** 根据数据库下发的年度规则判定是否工作日 */
export const checkIsWorkDayFromRules = (dateString: string, rules: YearRulesMap): boolean => {
  const dateKey = dateString.slice(0, 10);
  const rule = rules[dateKey];
  if (rule?.type === 'workday') return true;
  if (rule?.type === 'holiday' || rule?.type === 'holiday_vacation') return false;
  return checkIsWorkDayFallback(dateKey);
};

export const resolveRulePresentation = (
  dateString: string,
  rule?: CalendarRule | null,
): {
  label: string;
  ruleType: CalendarRuleType | 'weekend' | null;
  isWorkDay: boolean;
  isStatutoryHoliday: boolean;
} => {
  const dateKey = dateString.slice(0, 10);

  if (rule?.type === 'holiday') {
    return {
      label: rule.name || '法定假日',
      ruleType: 'holiday',
      isWorkDay: false,
      isStatutoryHoliday: true,
    };
  }

  if (rule?.type === 'holiday_vacation') {
    const base = stripHolidaySuffix(rule.name || '法定假日');
    return {
      label: `${base}假期`,
      ruleType: 'holiday_vacation',
      isWorkDay: false,
      isStatutoryHoliday: true,
    };
  }

  if (rule?.type === 'workday') {
    return {
      label: '补班',
      ruleType: 'workday',
      isWorkDay: true,
      isStatutoryHoliday: false,
    };
  }

  if (!checkIsWorkDayFallback(dateKey) && isWeekend(dateKey)) {
    return {
      label: '双休',
      ruleType: 'weekend',
      isWorkDay: false,
      isStatutoryHoliday: false,
    };
  }

  return {
    label: '工作日',
    ruleType: null,
    isWorkDay: checkIsWorkDayFallback(dateKey),
    isStatutoryHoliday: false,
  };
};

export const isFestivalDisplayLabel = (label: string): boolean =>
  label !== '双休' && label !== '放假' && label !== '工作日' && label !== '-' && label !== '补班';

/**
 * 日历展示：优先级 节日/假期 > 补班 > 双休 > 考勤流水
 * @param yearRules 来自 GET /api/calendar/rules?year=
 */
export const resolveCalendarDayStatus = (
  date: string,
  record?: { status?: string; clock_in?: string | null; clock_out?: string | null } | null,
  yearRules?: YearRulesMap,
  today: Dayjs = dayjs(),
  approvedAppealDates?: ReadonlySet<string> | string[],
): CalendarDayStatus => {
  const dateKey = date.slice(0, 10);
  const rule = yearRules?.[dateKey];
  const presentation = resolveRulePresentation(dateKey, rule);
  const isWorkDay = yearRules ? checkIsWorkDayFromRules(dateKey, yearRules) : presentation.isWorkDay;
  const isFuture = isFutureDate(dateKey, today);
  const appealApproved = isAppealApprovedAttendance(record?.status, approvedAppealDates, dateKey);

  const asAppealApprovedDay = (
    partial: Pick<CalendarDayStatus, 'isWorkDay' | 'isStatutoryHoliday' | 'isFuture' | 'ruleType'>,
  ): CalendarDayStatus => ({
    ...partial,
    status: '正常',
    label: '正常(申诉通过)',
    appealApproved: true,
  });

  const offDayByRule =
    rule?.type === 'holiday' || rule?.type === 'holiday_vacation' || presentation.ruleType === 'weekend';

  if (isFuture) {
    if (rule?.type === 'holiday' || rule?.type === 'holiday_vacation') {
      return {
        status: '放假',
        label: presentation.label,
        isWorkDay: false,
        isStatutoryHoliday: true,
        isFuture: true,
        ruleType: presentation.ruleType,
      };
    }
    if (rule?.type === 'workday') {
      return {
        status: '-',
        label: '补班',
        isWorkDay: true,
        isStatutoryHoliday: false,
        isFuture: true,
        ruleType: 'workday',
      };
    }
    if (!isWorkDay) {
      return {
        status: '放假',
        label: '双休',
        isWorkDay: false,
        isStatutoryHoliday: false,
        isFuture: true,
        ruleType: 'weekend',
      };
    }
    return {
      status: '-',
      label: '-',
      isWorkDay: true,
      isStatutoryHoliday: false,
      isFuture: true,
      ruleType: null,
    };
  }

  if (rule?.type === 'holiday' || rule?.type === 'holiday_vacation') {
    return {
      status: '放假',
      label: presentation.label,
      isWorkDay: false,
      isStatutoryHoliday: true,
      isFuture: false,
      ruleType: presentation.ruleType,
    };
  }

  if (!isWorkDay && offDayByRule) {
    if (record?.clock_in || record?.clock_out) {
      if (appealApproved) {
        return asAppealApprovedDay({
          isWorkDay: false,
          isStatutoryHoliday: false,
          isFuture: false,
          ruleType: 'weekend',
        });
      }
      const st = record.status || '正常';
      return {
        status: st,
        label: st,
        isWorkDay: false,
        isStatutoryHoliday: false,
        isFuture: false,
        ruleType: 'weekend',
      };
    }
    return {
      status: '放假',
      label: '双休',
      isWorkDay: false,
      isStatutoryHoliday: false,
      isFuture: false,
      ruleType: 'weekend',
    };
  }

  if (record?.clock_in || record?.clock_out) {
    if (appealApproved) {
      return asAppealApprovedDay({
        isWorkDay: true,
        isStatutoryHoliday: false,
        isFuture: false,
        ruleType: rule?.type === 'workday' ? 'workday' : null,
      });
    }
    const st = record.status || '正常';
    return {
      status: st,
      label: st,
      isWorkDay: true,
      isStatutoryHoliday: false,
      isFuture: false,
      ruleType: rule?.type === 'workday' ? 'workday' : null,
    };
  }

  if (appealApproved) {
    return asAppealApprovedDay({
      isWorkDay: true,
      isStatutoryHoliday: false,
      isFuture: false,
      ruleType: rule?.type === 'workday' ? 'workday' : null,
    });
  }

  if (
    record?.status &&
    ['迟到', '早退', '异常早退', '已审批早退', '未打卡', '请假', '正常', '申诉通过', '产假中(免卡)', '放假', '已准假'].includes(record.status)
  ) {
    return {
      status: record.status,
      label: record.status,
      isWorkDay: true,
      isStatutoryHoliday: false,
      isFuture: false,
      ruleType: rule?.type === 'workday' ? 'workday' : null,
    };
  }

  if (rule?.type === 'workday') {
    return {
      status: '未打卡',
      label: '补班',
      isWorkDay: true,
      isStatutoryHoliday: false,
      isFuture: false,
      ruleType: 'workday',
    };
  }

  return {
    status: '未打卡',
    label: '未打卡',
    isWorkDay: true,
    isStatutoryHoliday: false,
    isFuture: false,
    ruleType: null,
  };
};
