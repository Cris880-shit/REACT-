package com.attendance.attendance.service;

import com.attendance.attendance.entity.AttendanceRecord;
import com.attendance.attendance.entity.CorrectionRequest;
import com.attendance.attendance.repository.AttendanceRecordRepository;
import com.attendance.attendance.repository.CorrectionRequestRepository;
import com.attendance.common.dto.ApiResult;
import com.attendance.common.dto.PayrollRecalculateRequest;
import com.attendance.common.dto.PayrollRecalculateResponse;
import com.attendance.common.feign.SalaryServiceClient;
import java.util.HashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ApplicationApprovalService {
  private static final Logger log = LoggerFactory.getLogger(ApplicationApprovalService.class);

  private final CorrectionRequestRepository correctionRepository;
  private final AttendanceRecordRepository attendanceRepository;
  private final SalaryServiceClient salaryServiceClient;

  public ApplicationApprovalService(
      CorrectionRequestRepository correctionRepository,
      AttendanceRecordRepository attendanceRepository,
      SalaryServiceClient salaryServiceClient) {
    this.correctionRepository = correctionRepository;
    this.attendanceRepository = attendanceRepository;
    this.salaryServiceClient = salaryServiceClient;
  }

  @Transactional
  public Map<String, Object> approveCorrection(Long id, String action) {
    if (!"approve".equals(action) && !"reject".equals(action)) {
      throw new IllegalArgumentException("审批路由不存在");
    }
    CorrectionRequest existing =
        correctionRepository
            .findById(id)
            .orElseThrow(() -> new IllegalArgumentException("补卡申请不存在"));
    if (!"pending".equals(existing.getStatus())) {
      Map<String, Object> dup = new HashMap<>();
      dup.put("success", false);
      dup.put("message", "该补卡申请已被处理");
      return dup;
    }

    String targetStatus = "approve".equals(action) ? "approved" : "rejected";
    existing.setStatus(targetStatus);
    correctionRepository.save(existing);

    PayrollRecalculateResponse payrollSync = null;
    if ("approved".equals(targetStatus)) {
      applyCorrectionToAttendance(existing);
      payrollSync = notifySalaryService(existing);
    }

    Map<String, Object> result = new HashMap<>();
    result.put("success", true);
    result.put(
        "message", "approved".equals(targetStatus) ? "补卡已通过" : "补卡已拒绝");
    if (payrollSync != null) {
      result.put("payrollSync", payrollSync);
    }
    return result;
  }

  private void applyCorrectionToAttendance(CorrectionRequest request) {
    AttendanceRecord row =
        attendanceRepository
            .findByEmployeeIdAndWorkDate(request.getEmployeeId(), request.getCorrectionDate())
            .orElse(null);
    if (row != null) {
      row.setStatus("正常");
      if (row.getStatusIn() == null) row.setStatusIn("正常");
      if (row.getStatusOut() == null) row.setStatusOut("正常");
      attendanceRepository.save(row);
      return;
    }
    if (request.getCorrectionTime() != null && !request.getCorrectionTime().isBlank()) {
      AttendanceRecord created = new AttendanceRecord();
      created.setEmployeeId(request.getEmployeeId());
      created.setWorkDate(request.getCorrectionDate());
      created.setClockIn(request.getCorrectionTime());
      created.setStatusIn("正常");
      created.setStatus("正常");
      attendanceRepository.save(created);
    }
  }

  private PayrollRecalculateResponse notifySalaryService(CorrectionRequest request) {
    PayrollRecalculateRequest feignReq = new PayrollRecalculateRequest();
    feignReq.setEmployeeId(request.getEmployeeId());
    feignReq.setCorrectionDate(request.getCorrectionDate());
    feignReq.setCorrectionRequestId(request.getId());
    String month =
        request.getCorrectionDate() != null && request.getCorrectionDate().length() >= 7
            ? request.getCorrectionDate().substring(0, 7)
            : null;
    feignReq.setMonth(month);

    try {
      ApiResult<PayrollRecalculateResponse> response = salaryServiceClient.recalculate(feignReq);
      if (response != null && response.isSuccess()) {
        log.info(
            "补卡审批已通知薪资服务重算: employeeId={}, month={}",
            request.getEmployeeId(),
            month);
        return response.getData();
      }
      log.warn("薪资服务重算返回非成功: {}", response != null ? response.getMessage() : "null");
    } catch (Exception ex) {
      log.error("OpenFeign 调用薪资服务失败，考勤审批仍成功", ex);
    }
    return null;
  }
}
