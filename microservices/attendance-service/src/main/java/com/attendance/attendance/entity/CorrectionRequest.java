package com.attendance.attendance.entity;

import jakarta.persistence.*;

@Entity
@Table(name = "correction_requests")
public class CorrectionRequest {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "employee_id", nullable = false)
  private Long employeeId;

  @Column(name = "correction_date", nullable = false)
  private String correctionDate;

  @Column(name = "correction_time")
  private String correctionTime;

  private String reason;
  private String status = "pending";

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

  public String getCorrectionDate() {
    return correctionDate;
  }

  public void setCorrectionDate(String correctionDate) {
    this.correctionDate = correctionDate;
  }

  public String getCorrectionTime() {
    return correctionTime;
  }

  public void setCorrectionTime(String correctionTime) {
    this.correctionTime = correctionTime;
  }

  public String getReason() {
    return reason;
  }

  public void setReason(String reason) {
    this.reason = reason;
  }

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }
}
