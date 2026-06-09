package com.attendance.attendance.service;

import com.attendance.attendance.entity.AttendanceRecord;
import com.attendance.attendance.repository.AttendanceRecordRepository;
import com.attendance.common.dto.ApiResult;
import com.attendance.common.dto.PayrollRecalculateRequest;
import com.attendance.common.feign.SalaryServiceClient;
import com.attendance.common.feign.UserServiceClient;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AttendanceBatchService {
  private static final Logger log = LoggerFactory.getLogger(AttendanceBatchService.class);
  private static final String CLOCK_IN = "09:00";
  private static final String CLOCK_OUT = "18:00";

  private final AttendanceRecordRepository attendanceRepository;
  private final UserServiceClient userServiceClient;
  private final SalaryServiceClient salaryServiceClient;

  public AttendanceBatchService(
      AttendanceRecordRepository attendanceRepository,
      UserServiceClient userServiceClient,
      SalaryServiceClient salaryServiceClient) {
    this.attendanceRepository = attendanceRepository;
    this.userServiceClient = userServiceClient;
    this.salaryServiceClient = salaryServiceClient;
  }

  @Transactional
  public Map<String, Object> execute(String action, String date) {
    String targetDate =
        date == null || date.isBlank() ? LocalDate.now().toString() : date.trim();
    if (!List.of("checkIn", "absent", "reset").contains(action)) {
      throw new IllegalArgumentException("action 无效，允许值：checkIn / absent / reset");
    }

    List<Long> employeeIds = loadEmployeeIds();
    int affectedCount = 0;
    Set<Long> touchedEmployees = new HashSet<>();

    if ("reset".equals(action)) {
      List<AttendanceRecord> existing = attendanceRepository.findByWorkDate(targetDate);
      existing.forEach(row -> touchedEmployees.add(row.getEmployeeId()));
      affectedCount = attendanceRepository.deleteByWorkDate(targetDate);
      refreshPayrollCache(touchedEmployees, targetDate);
      Map<String, Object> result = new HashMap<>();
      result.put("success", true);
      result.put(
          "message",
          "已清空 " + targetDate + " 的全部考勤记录（" + affectedCount + " 条）");
      result.put("action", action);
      result.put("date", targetDate);
      result.put("affectedCount", affectedCount);
      return result;
    }

    if (employeeIds.isEmpty()) {
      Map<String, Object> empty = new HashMap<>();
      empty.put("success", true);
      empty.put("message", "没有可操作的员工");
      empty.put("action", action);
      empty.put("date", targetDate);
      empty.put("affectedCount", 0);
      return empty;
    }

    switch (action) {
      case "checkIn" -> {
        for (Long employeeId : employeeIds) {
          AttendanceRecord record =
              attendanceRepository
                  .findByEmployeeIdAndWorkDate(employeeId, targetDate)
                  .orElseGet(
                      () -> {
                        AttendanceRecord created = new AttendanceRecord();
                        created.setEmployeeId(employeeId);
                        created.setWorkDate(targetDate);
                        return created;
                      });
          record.setClockIn(CLOCK_IN);
          record.setClockOut(CLOCK_OUT);
          record.setStatusIn("正常");
          record.setStatusOut("正常");
          record.setStatus("正常");
          attendanceRepository.save(record);
          touchedEmployees.add(employeeId);
          affectedCount += 1;
        }
      }
      case "absent" -> {
        for (Long employeeId : employeeIds) {
          AttendanceRecord record =
              attendanceRepository
                  .findByEmployeeIdAndWorkDate(employeeId, targetDate)
                  .orElseGet(
                      () -> {
                        AttendanceRecord created = new AttendanceRecord();
                        created.setEmployeeId(employeeId);
                        created.setWorkDate(targetDate);
                        return created;
                      });
          record.setClockIn(null);
          record.setClockOut(null);
          record.setStatusIn(null);
          record.setStatusOut(null);
          record.setStatus("未打卡");
          attendanceRepository.save(record);
          touchedEmployees.add(employeeId);
          affectedCount += 1;
        }
      }
      default -> throw new IllegalArgumentException("action 无效，允许值：checkIn / absent / reset");
    }

    refreshPayrollCache(touchedEmployees, targetDate);

    String actionLabel = "checkIn".equals(action) ? "全员正常打卡" : "全员缺勤异常";

    Map<String, Object> result = new HashMap<>();
    result.put("success", true);
    result.put("message", targetDate + " " + actionLabel + "完成，共处理 " + affectedCount + " 人");
    result.put("action", action);
    result.put("date", targetDate);
    result.put("affectedCount", affectedCount);
    return result;
  }

  private List<Long> loadEmployeeIds() {
    try {
      ApiResult<List<Map<String, Object>>> response = userServiceClient.listEmployees();
      if (response == null || !response.isSuccess() || response.getData() == null) {
        return List.of();
      }
      List<Long> ids = new ArrayList<>();
      for (Map<String, Object> row : response.getData()) {
        Object rawId = row.get("id");
        if (rawId instanceof Number number) {
          ids.add(number.longValue());
        } else if (rawId != null) {
          ids.add(Long.parseLong(String.valueOf(rawId)));
        }
      }
      return ids;
    } catch (Exception ex) {
      log.warn("通过 user-service 获取员工列表失败，将回退为已有考勤员工: {}", ex.getMessage());
      return attendanceRepository.findAll().stream()
          .map(AttendanceRecord::getEmployeeId)
          .distinct()
          .toList();
    }
  }

  private void refreshPayrollCache(Set<Long> employeeIds, String targetDate) {
    if (employeeIds.isEmpty() || targetDate == null || targetDate.length() < 7) {
      return;
    }
    String month = targetDate.substring(0, 7);
    for (Long employeeId : employeeIds) {
      PayrollRecalculateRequest request = new PayrollRecalculateRequest();
      request.setEmployeeId(employeeId);
      request.setMonth(month);
      try {
        salaryServiceClient.recalculate(request);
      } catch (Exception ex) {
        log.warn("批量考勤后刷新薪资缓存失败 employeeId={}: {}", employeeId, ex.getMessage());
      }
    }
  }
}
