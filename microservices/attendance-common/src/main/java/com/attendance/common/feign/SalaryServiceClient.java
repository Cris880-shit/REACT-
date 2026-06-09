package com.attendance.common.feign;

import com.attendance.common.dto.ApiResult;
import com.attendance.common.dto.PayrollRecalculateRequest;
import com.attendance.common.dto.PayrollRecalculateResponse;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

@FeignClient(name = "salary-service")
public interface SalaryServiceClient {
  @PostMapping("/internal/payroll/recalculate")
  ApiResult<PayrollRecalculateResponse> recalculate(@RequestBody PayrollRecalculateRequest request);
}
