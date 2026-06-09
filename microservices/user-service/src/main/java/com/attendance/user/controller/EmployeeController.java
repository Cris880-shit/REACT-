package com.attendance.user.controller;

import com.attendance.common.dto.ApiResult;
import com.attendance.user.entity.Employee;
import com.attendance.user.entity.EmployeeStatus;
import com.attendance.user.repository.EmployeeRepository;
import com.attendance.user.service.AnnualLeaveService;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api")
@Tag(name = "员工", description = "员工主数据与年假")
public class EmployeeController {
  private final EmployeeRepository employeeRepository;
  private final AnnualLeaveService annualLeaveService;

  public EmployeeController(
      EmployeeRepository employeeRepository, AnnualLeaveService annualLeaveService) {
    this.employeeRepository = employeeRepository;
    this.annualLeaveService = annualLeaveService;
  }

  @GetMapping({"/employees", "/user/employees"})
  public ApiResult<List<Map<String, Object>>> listEmployees(
      @RequestParam(required = false) String search,
      @RequestParam(required = false) String department) {
    List<Employee> all = employeeRepository.findAll();
    List<Map<String, Object>> data =
        all.stream()
            .filter(e -> !"admin".equals(e.getRole()))
            .filter(e -> search == null || search.isBlank() || e.getName().contains(search))
            .filter(
                e ->
                    department == null
                        || department.isBlank()
                        || department.equals(e.getDepartment()))
            .map(this::toEmployeeView)
            .collect(Collectors.toList());
    return ApiResult.ok(data);
  }

  @GetMapping("/employees/{id}")
  public ApiResult<Map<String, Object>> getEmployee(@PathVariable Long id) {
    Employee employee =
        employeeRepository
            .findById(id)
            .orElseThrow(() -> new IllegalArgumentException("员工不存在"));
    return ApiResult.ok(toEmployeeView(employee));
  }

  @PostMapping("/employees")
  public ApiResult<Map<String, Object>> createEmployee(@RequestBody Map<String, Object> body) {
    Employee employee = applyEmployeePayload(new Employee(), body);
    employeeRepository.save(employee);
    return ApiResult.ok(toEmployeeView(employee));
  }

  @PutMapping("/employees/{id}")
  public ApiResult<Map<String, Object>> updateEmployee(
      @PathVariable Long id, @RequestBody Map<String, Object> body) {
    Employee employee =
        employeeRepository
            .findById(id)
            .orElseThrow(() -> new IllegalArgumentException("员工不存在"));
    applyEmployeePayload(employee, body);
    employeeRepository.save(employee);
    return ApiResult.ok(toEmployeeView(employee));
  }

  private Employee applyEmployeePayload(Employee employee, Map<String, Object> body) {
    if (body.get("name") != null) employee.setName(String.valueOf(body.get("name")));
    if (body.get("department") != null) {
      employee.setDepartment(String.valueOf(body.get("department")));
    }
    if (body.get("position") != null) employee.setPosition(String.valueOf(body.get("position")));
    if (body.get("hire_date") != null) {
      employee.setHireDate(LocalDate.parse(String.valueOf(body.get("hire_date"))));
    }
    if (body.get("prior_work_years") != null) {
      employee.setPriorWorkYears(Integer.parseInt(String.valueOf(body.get("prior_work_years"))));
    }
    if (body.get("status") != null) {
      employee.setStatus(String.valueOf(body.get("status")));
    }
    return employee;
  }

  private Map<String, Object> toEmployeeView(Employee employee) {
    int priorWorkYears = employee.getPriorWorkYears() != null ? employee.getPriorWorkYears() : 0;
    int totalWorkYears =
        annualLeaveService.calculateTotalWorkYears(employee.getHireDate(), priorWorkYears);
    int annualLeaveTotal =
        annualLeaveService.calculateAnnualLeave(employee.getHireDate(), priorWorkYears);
    EmployeeStatus status = EmployeeStatus.fromValue(employee.getStatus());

    Map<String, Object> data = new HashMap<>();
    data.put("id", employee.getId());
    data.put("name", employee.getName());
    data.put("department", employee.getDepartment());
    data.put("position", employee.getPosition());
    data.put("role", employee.getRole());
    data.put("baseSalary", employee.getBaseSalary());
    data.put("prior_work_years", priorWorkYears);
    data.put("status", status.name());
    data.put("attendanceExempt", status.isAttendanceExempt());
    if (employee.getHireDate() != null) {
      data.put("hire_date", employee.getHireDate().toString());
    }
    data.put("totalWorkYears", totalWorkYears);
    data.put("annualLeaveTotal", annualLeaveTotal);
    return data;
  }
}
