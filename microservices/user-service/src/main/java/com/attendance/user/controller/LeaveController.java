package com.attendance.user.controller;

import com.attendance.common.dto.ApiResult;
import com.attendance.user.entity.Employee;
import com.attendance.user.repository.EmployeeRepository;
import com.attendance.user.service.AnnualLeaveService;
import com.attendance.user.service.LeaveApplyService;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.Map;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/leaves")
@Tag(name = "休假", description = "休假申请")
public class LeaveController {
  private final EmployeeRepository employeeRepository;
  private final AnnualLeaveService annualLeaveService;
  private final LeaveApplyService leaveApplyService;

  public LeaveController(
      EmployeeRepository employeeRepository,
      AnnualLeaveService annualLeaveService,
      LeaveApplyService leaveApplyService) {
    this.employeeRepository = employeeRepository;
    this.annualLeaveService = annualLeaveService;
    this.leaveApplyService = leaveApplyService;
  }

  @PostMapping("/apply")
  public ApiResult<Map<String, Object>> applyLeave(@RequestBody Map<String, Object> body) {
    Long employeeId = Long.parseLong(String.valueOf(body.get("employeeId")));
    String leaveType = String.valueOf(body.get("leaveType"));
    LocalDate startDate = LocalDate.parse(String.valueOf(body.get("startDate")));
    LocalDate endDate = LocalDate.parse(String.valueOf(body.get("endDate")));
    String reason = body.get("reason") != null ? String.valueOf(body.get("reason")) : null;

    if (startDate.isAfter(endDate)) {
      return ApiResult.fail("开始日期不能晚于结束日期");
    }

    Employee employee =
        employeeRepository
            .findById(employeeId)
            .orElseThrow(() -> new IllegalArgumentException("员工不存在"));

    int priorWorkYears = employee.getPriorWorkYears() != null ? employee.getPriorWorkYears() : 0;
    int annualLeaveTotal =
        annualLeaveService.calculateAnnualLeave(employee.getHireDate(), priorWorkYears);
    int requestedDays = leaveApplyService.countWeekdays(startDate, endDate);
    String dbLeaveType = leaveApplyService.mapLeaveTypeToDbType(leaveType);

    if ("年假".equals(dbLeaveType) && requestedDays > annualLeaveTotal) {
      return ApiResult.fail("您的剩余法定年假不足，请选择其他假别或修改时间！");
    }

    String newStatus = leaveApplyService.mapLeaveTypeToEmployeeStatus(leaveType);
    employee.setStatus(newStatus);
    employeeRepository.save(employee);

    String statusLabel = leaveApplyService.getEmployeeStatusLabel(newStatus);
    Map<String, Object> data = new HashMap<>();
    data.put("message", "休假申请已批准，您的当前状态已变更为【" + statusLabel + "】！");
    data.put("employeeStatus", newStatus);
    data.put("employeeStatusLabel", statusLabel);
    data.put("leaveType", dbLeaveType);
    data.put("requestedDays", requestedDays);
    data.put("reason", reason);
    data.put("startDate", startDate.toString());
    data.put("endDate", endDate.toString());
    data.put("annualLeaveTotal", annualLeaveTotal);
    return ApiResult.ok(data);
  }
}
