export type AttendanceListMeta = {
  date?: string;
  isWorkDay: boolean;
  expectedAttendance: number;
  holidayLabel?: string | null;
  abnormalCount?: number;
};

export type AttendanceListResponse = {
  records: Record<string, unknown>[];
  meta: AttendanceListMeta;
};

/** 兼容旧版纯数组与新版 { records, meta } 包装 */
export const unwrapAttendanceResponse = (data: unknown): AttendanceListResponse => {
  if (Array.isArray(data)) {
    return {
      records: data,
      meta: {
        isWorkDay: true,
        expectedAttendance: data.length,
        holidayLabel: null,
      },
    };
  }
  const payload = data as AttendanceListResponse | null;
  return {
    records: (payload?.records as Record<string, unknown>[]) || [],
    meta: payload?.meta || {
      isWorkDay: true,
      expectedAttendance: 0,
      holidayLabel: null,
    },
  };
};
