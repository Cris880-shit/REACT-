package com.attendance.common.dto;

public class PayrollRecalculateRequest {
  private Long employeeId;
  private String correctionDate;
  private String month;
  private Long correctionRequestId;

  public Long getEmployeeId() {
    return employeeId;
  }

  public void setEmployeeId(Long employeeId) {
    this.employeeId = employeeId;
  }

  public String getCorrectionDate() {
    return correctionDate;
  }

  public void setCorrectionDate(String correctionDate) {
    this.correctionDate = correctionDate;
  }

  public String getMonth() {
    return month;
  }

  public void setMonth(String month) {
    this.month = month;
  }

  public Long getCorrectionRequestId() {
    return correctionRequestId;
  }

  public void setCorrectionRequestId(Long correctionRequestId) {
    this.correctionRequestId = correctionRequestId;
  }
}
