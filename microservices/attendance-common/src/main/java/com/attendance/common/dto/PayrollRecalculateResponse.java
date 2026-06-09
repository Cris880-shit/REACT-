package com.attendance.common.dto;

public class PayrollRecalculateResponse {
  private Long employeeId;
  private String month;
  private double estimatedIncome;
  private double lateDeduction;
  private double absenceDeduction;
  private double earlyLeaveDeduction;
  private String cacheKey;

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

  public String getCacheKey() {
    return cacheKey;
  }

  public void setCacheKey(String cacheKey) {
    this.cacheKey = cacheKey;
  }
}
