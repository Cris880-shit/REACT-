package com.attendance.user.controller;

import com.attendance.user.entity.Employee;
import com.attendance.user.repository.EmployeeRepository;
import com.attendance.user.service.JwtService;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@Tag(name = "认证", description = "Web / 小程序登录")
public class AuthController {
  private final EmployeeRepository employeeRepository;
  private final JwtService jwtService;

  public AuthController(EmployeeRepository employeeRepository, JwtService jwtService) {
    this.employeeRepository = employeeRepository;
    this.jwtService = jwtService;
  }

  @PostMapping("/login")
  public Map<String, Object> login(@RequestBody Map<String, String> body) {
    return doLogin(body, false);
  }

  @PostMapping("/mp/login")
  public Map<String, Object> mpLogin(@RequestBody Map<String, String> body) {
    return doLogin(body, true);
  }

  private Map<String, Object> doLogin(Map<String, String> body, boolean mpOnly) {
    String username = body.get("username");
    String password = body.get("password");
    if (username == null || password == null) {
      throw new IllegalArgumentException("请填写工号和密码");
    }
    Optional<Employee> found =
        employeeRepository.findById(parseId(username))
            .or(() -> employeeRepository.findByName(username));
    Employee employee =
        found.orElseThrow(() -> new IllegalArgumentException("工号或密码错误"));
    if (mpOnly && "admin".equals(employee.getRole())) {
      throw new IllegalArgumentException("管理员请使用 Web 端登录");
    }
    if (!password.equals(employee.getPassword())) {
      throw new IllegalArgumentException("工号或密码错误");
    }
    String token = jwtService.createToken(employee);
    Map<String, Object> user = new HashMap<>();
    user.put("id", employee.getId());
    user.put("name", employee.getName());
    user.put("department", employee.getDepartment());
    user.put("position", employee.getPosition());
    user.put("role", employee.getRole());
    user.put("wxBound", employee.getWxOpenid() != null && !employee.getWxOpenid().isBlank());
    Map<String, Object> result = new HashMap<>();
    result.put("success", true);
    result.put("token", token);
    result.put("user", user);
    return result;
  }

  private Long parseId(String raw) {
    try {
      return Long.parseLong(raw);
    } catch (NumberFormatException ex) {
      return -1L;
    }
  }
}
