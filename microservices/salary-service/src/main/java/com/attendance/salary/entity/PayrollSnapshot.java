package com.attendance.salary.entity;

import jakarta.persistence.*;

@Entity
@Table(
    name = "payroll_snapshots",
    uniqueConstraints = @UniqueConstraint(columnNames = {"employee_id", "month"}))
public class PayrollSnapshot {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "employee_id", nullable = false)
  private Long employeeId;

  @Column(nullable = false)
  private String month;

  private double baseSalary;
  private double estimatedIncome;
  private double lateDeduction;
  private double absenceDeduction;
  private double earlyLeaveDeduction;
  private int abnormalDays;

  public Long getId() {
    return id;
  }

  public void setId(Long id) {
    this.id = id;
  }

  public Long getEmployeeId() {
    return employeeId;
  }

  public void setEmployeeId(Long employeeId) {
    this.employeeId = employeeId;
  }

  public String getMonth() {
    return month;
  }

  public void setMonth(String month) {
    this.month = month;
  }

  public double getBaseSalary() {
    return baseSalary;
  }

  public void setBaseSalary(double baseSalary) {
    this.baseSalary = baseSalary;
  }

  public double getEstimatedIncome() {
    return estimatedIncome;
  }

  public void setEstimatedIncome(double estimatedIncome) {
    this.estimatedIncome = estimatedIncome;
  }

  public double getLateDeduction() {
    return lateDeduction;
  }

  public void setLateDeduction(double lateDeduction) {
    this.lateDeduction = lateDeduction;
  }

  public double getAbsenceDeduction() {
    return absenceDeduction;
  }

  public void setAbsenceDeduction(double absenceDeduction) {
    this.absenceDeduction = absenceDeduction;
  }

  public double getEarlyLeaveDeduction() {
    return earlyLeaveDeduction;
  }

  public void setEarlyLeaveDeduction(double earlyLeaveDeduction) {
    this.earlyLeaveDeduction = earlyLeaveDeduction;
  }

  public int getAbnormalDays() {
    return abnormalDays;
  }

  public void setAbnormalDays(int abnormalDays) {
    this.abnormalDays = abnormalDays;
  }
}
