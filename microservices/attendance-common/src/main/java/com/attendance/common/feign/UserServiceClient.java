package com.attendance.common.feign;

import com.attendance.common.dto.ApiResult;
import java.util.List;
import java.util.Map;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.GetMapping;

@FeignClient(name = "user-service")
public interface UserServiceClient {
  @GetMapping("/api/employees")
  ApiResult<List<Map<String, Object>>> listEmployees();
}
