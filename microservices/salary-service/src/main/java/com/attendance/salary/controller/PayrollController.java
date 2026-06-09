package com.attendance.salary.controller;

import com.attendance.common.dto.ApiResult;
import com.attendance.common.dto.PayrollRecalculateRequest;
import com.attendance.common.dto.PayrollRecalculateResponse;
import com.attendance.salary.service.PayrollService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@Tag(name = "薪资", description = "薪资重算（内部）与历史月份洞察查询")
public class PayrollController {
  private final PayrollService payrollService;

  public PayrollController(PayrollService payrollService) {
    this.payrollService = payrollService;
  }

  @PostMapping("/internal/payroll/recalculate")
  @Operation(summary = "内部重算薪资", description = "补卡审批通过后由 attendance-service 通过 OpenFeign 调用")
  public ApiResult<PayrollRecalculateResponse> recalculate(
      @RequestBody PayrollRecalculateRequest request) {
    if (request.getEmployeeId() == null) {
      return ApiResult.fail("employeeId 不能为空");
    }
    PayrollRecalculateResponse data = payrollService.recalculate(request);
    return ApiResult.ok("薪资已根据补卡结果重算", data);
  }

  @GetMapping("/api/payroll/insights")
  @Operation(
      summary = "历史月份薪资洞察",
      description = "优先读取 Redis 键 payroll:{employeeId}:{month}，未命中再读 H2 并回写缓存")
  public ApiResult<Map<String, Object>> insights(
      @RequestParam Long employeeId, @RequestParam(required = false) String month) {
    Map<String, Object> data = payrollService.getInsights(employeeId, month);
    return ApiResult.ok(data);
  }
}
