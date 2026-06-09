package com.attendance.user.entity;

public enum EmployeeStatus {
  NORMAL,
  ON_LEAVE,
  PREGNANT;

  public static EmployeeStatus fromValue(String raw) {
    if (raw == null || raw.isBlank()) {
      return NORMAL;
    }
    try {
      return EmployeeStatus.valueOf(raw.trim().toUpperCase());
    } catch (IllegalArgumentException ex) {
      return NORMAL;
    }
  }

  public boolean isAttendanceExempt() {
    return this == ON_LEAVE || this == PREGNANT;
  }
}
