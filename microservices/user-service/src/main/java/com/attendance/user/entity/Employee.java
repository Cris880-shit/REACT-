package com.attendance.user.entity;

import jakarta.persistence.*;
import java.time.LocalDate;

@Entity
@Table(name = "employees")
public class Employee {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(nullable = false)
  private String name;

  private String department;
  private String position;
  private String password = "123456";
  private String role = "employee";
  private Double baseSalary = 8000.0;
  private String wxOpenid;

  @Column(name = "hire_date")
  private LocalDate hireDate;

  @Column(name = "prior_work_years")
  private Integer priorWorkYears = 0;

  @Column(name = "status")
  private String status = EmployeeStatus.NORMAL.name();

  public Long getId() {
    return id;
  }

  public void setId(Long id) {
    this.id = id;
  }

  public String getName() {
    return name;
  }

  public void setName(String name) {
    this.name = name;
  }

  public String getDepartment() {
    return department;
  }

  public void setDepartment(String department) {
    this.department = department;
  }

  public String getPosition() {
    return position;
  }

  public void setPosition(String position) {
    this.position = position;
  }

  public String getPassword() {
    return password;
  }

  public void setPassword(String password) {
    this.password = password;
  }

  public String getRole() {
    return role;
  }

  public void setRole(String role) {
    this.role = role;
  }

  public Double getBaseSalary() {
    return baseSalary;
  }

  public void setBaseSalary(Double baseSalary) {
    this.baseSalary = baseSalary;
  }

  public String getWxOpenid() {
    return wxOpenid;
  }

  public void setWxOpenid(String wxOpenid) {
    this.wxOpenid = wxOpenid;
  }

  public LocalDate getHireDate() {
    return hireDate;
  }

  public void setHireDate(LocalDate hireDate) {
    this.hireDate = hireDate;
  }

  public Integer getPriorWorkYears() {
    return priorWorkYears;
  }

  public void setPriorWorkYears(Integer priorWorkYears) {
    this.priorWorkYears = priorWorkYears;
  }

  public String getStatus() {
    return status != null ? status : EmployeeStatus.NORMAL.name();
  }

  public void setStatus(String status) {
    this.status = EmployeeStatus.fromValue(status).name();
  }
}
