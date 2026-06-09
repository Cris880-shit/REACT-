package com.attendance.attendance.controller;

import com.attendance.attendance.entity.AttendanceRecord;
import com.attendance.attendance.entity.CorrectionRequest;
import com.attendance.attendance.repository.AttendanceRecordRepository;
import com.attendance.attendance.repository.CorrectionRequestRepository;
import com.attendance.attendance.service.ApplicationApprovalService;
import com.attendance.attendance.service.AttendanceBatchService;
import com.attendance.common.dto.ApiResult;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@Tag(name = "考勤", description = "打卡、补卡申请与审批（审批通过触发 Feign → 薪资服务）")
public class AttendanceController {
  private static final DateTimeFormatter TIME_FMT = DateTimeFormatter.ofPattern("HH:mm");

  private final AttendanceRecordRepository attendanceRepository;
  private final CorrectionRequestRepository correctionRepository;
  private final ApplicationApprovalService approvalService;
  private final AttendanceBatchService batchService;

  public AttendanceController(
      AttendanceRecordRepository attendanceRepository,
      CorrectionRequestRepository correctionRepository,
      ApplicationApprovalService approvalService,
      AttendanceBatchService batchService) {
    this.attendanceRepository = attendanceRepository;
    this.correctionRepository = correctionRepository;
    this.approvalService = approvalService;
    this.batchService = batchService;
  }

  @PostMapping("/attendance/batch-action")
  public Map<String, Object> batchAction(@RequestBody Map<String, Object> body) {
    String action = String.valueOf(body.getOrDefault("action", "")).trim();
    String date = body.get("date") == null ? null : String.valueOf(body.get("date"));
    if (!List.of("checkIn", "absent", "reset").contains(action)) {
      throw new IllegalArgumentException("action 无效，允许值：checkIn / absent / reset");
    }
    return batchService.execute(action, date);
  }

  @PostMapping("/attendance/punch")
  public Map<String, Object> punch(@RequestBody Map<String, Object> body) {
    Long employeeId = longValue(body.get("employeeId"));
    String type = String.valueOf(body.getOrDefault("type", "in"));
    String today = LocalDate.now().toString();
    String now = LocalTime.now().format(TIME_FMT);

    AttendanceRecord record =
        attendanceRepository
            .findByEmployeeIdAndWorkDate(employeeId, today)
            .orElseGet(
                () -> {
                  AttendanceRecord r = new AttendanceRecord();
                  r.setEmployeeId(employeeId);
                  r.setWorkDate(today);
                  return r;
                });

    if ("in".equals(type)) {
      record.setClockIn(now);
      record.setStatusIn("正常");
    } else {
      record.setClockOut(now);
      record.setStatusOut("正常");
    }
    record.setStatus("正常");
    attendanceRepository.save(record);

    Map<String, Object> result = new HashMap<>();
    result.put("success", true);
    result.put("date", today);
    result.put("clockIn", record.getClockIn());
    result.put("clockOut", record.getClockOut());
    return result;
  }

  @GetMapping("/attendance/calendar")
  public ApiResult<List<AttendanceRecord>> calendar(
      @RequestParam Long employeeId,
      @RequestParam String start,
      @RequestParam String end) {
    return ApiResult.ok(
        attendanceRepository.findByEmployeeIdAndWorkDateBetween(employeeId, start, end));
  }

  @PostMapping("/requests/correction")
  public Map<String, Object> submitCorrection(@RequestBody Map<String, String> body) {
    Long employeeId = longValue(body.get("employeeId"));
    String correctionDate = body.get("correction_date");
    String correctionTime = body.get("correction_time");
    if (employeeId == null || correctionDate == null || correctionTime == null) {
      throw new IllegalArgumentException("参数缺失");
    }
    CorrectionRequest req = new CorrectionRequest();
    req.setEmployeeId(employeeId);
    req.setCorrectionDate(correctionDate);
    req.setCorrectionTime(correctionTime);
    req.setReason(body.get("reason"));
    req.setStatus("pending");
    correctionRepository.save(req);

    Map<String, Object> result = new HashMap<>();
    result.put("success", true);
    result.put("id", req.getId());
    return result;
  }

  @GetMapping("/requests/correction")
  public ApiResult<List<CorrectionRequest>> listCorrections(@RequestParam Long employeeId) {
    return ApiResult.ok(correctionRepository.findByEmployeeIdOrderByIdDesc(employeeId));
  }

  @GetMapping("/admin/pending-corrections")
  public ApiResult<List<CorrectionRequest>> pendingCorrections() {
    return ApiResult.ok(correctionRepository.findByStatus("pending"));
  }

  @PutMapping("/applications/correction/{id}/{action}")
  public Map<String, Object> approveCorrection(
      @PathVariable Long id, @PathVariable String action) {
    return approvalService.approveCorrection(id, action);
  }

  private Long longValue(Object raw) {
    if (raw == null) return null;
    if (raw instanceof Number n) return n.longValue();
    return Long.parseLong(String.valueOf(raw));
  }
}
