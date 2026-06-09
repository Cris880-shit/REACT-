package com.attendance.user.service;

import java.time.DayOfWeek;
import java.time.LocalDate;
import org.springframework.stereotype.Service;

@Service
public class LeaveApplyService {

  public String mapLeaveTypeToDbType(String leaveType) {
    String raw = leaveType == null ? "" : leaveType.trim();
    if (raw.contains("年假")) return "年假";
    if (raw.contains("孕") || raw.contains("产")) return "孕假";
    return "事假";
  }

  public String mapLeaveTypeToEmployeeStatus(String leaveType) {
    String raw = leaveType == null ? "" : leaveType.trim();
    if (raw.contains("孕") || raw.contains("产")) {
      return "PREGNANT";
    }
    return "ON_LEAVE";
  }

  public int countWeekdays(LocalDate startDate, LocalDate endDate) {
    int count = 0;
    LocalDate cursor = startDate;
    while (!cursor.isAfter(endDate)) {
      DayOfWeek dow = cursor.getDayOfWeek();
      if (dow != DayOfWeek.SATURDAY && dow != DayOfWeek.SUNDAY) {
        count++;
      }
      cursor = cursor.plusDays(1);
    }
    return count;
  }

  public String getEmployeeStatusLabel(String status) {
    if ("PREGNANT".equals(status)) return "怀孕(产假中)";
    if ("ON_LEAVE".equals(status)) return "休假中";
    return "正常";
  }
}
