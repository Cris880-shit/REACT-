package com.attendance.user.config;

import com.attendance.user.entity.Employee;
import com.attendance.user.entity.EmployeeStatus;
import com.attendance.user.repository.EmployeeRepository;
import java.time.LocalDate;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class DataInitializer {
  @Bean
  CommandLineRunner seedEmployees(EmployeeRepository repo) {
    return args -> {
      seedIfMissing(repo, demo("王五", "设计部", "UI设计师", "2023-03-20", 2, EmployeeStatus.NORMAL));
      seedIfMissing(repo, demo("赵六", "行政部", "行政助理", "2024-01-10", 0, EmployeeStatus.NORMAL));
      seedIfMissing(repo, demo("钱七", "财务部", "财务专员", "2021-05-20", 3, EmployeeStatus.ON_LEAVE));
      seedIfMissing(repo, demo("孙八", "人事部", "人事主管", "2015-08-01", 6, EmployeeStatus.PREGNANT));
    };
  }

  private Employee demo(
      String name,
      String department,
      String position,
      String hireDate,
      int priorYears,
      EmployeeStatus status) {
    Employee e = new Employee();
    e.setName(name);
    e.setDepartment(department);
    e.setPosition(position);
    e.setPassword("123456");
    e.setRole("employee");
    e.setBaseSalary(8000.0);
    e.setHireDate(LocalDate.parse(hireDate));
    e.setPriorWorkYears(priorYears);
    e.setStatus(status.name());
    return e;
  }

  private void seedIfMissing(EmployeeRepository repo, Employee employee) {
    if (repo.findByName(employee.getName()).isPresent()) {
      return;
    }
    repo.save(employee);
  }
}
