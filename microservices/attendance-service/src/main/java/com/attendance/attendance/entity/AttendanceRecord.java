package com.attendance.attendance.entity;

import jakarta.persistence.*;

@Entity
@Table(
    name = "attendance",
    uniqueConstraints = @UniqueConstraint(columnNames = {"employee_id", "work_date"}))
public class AttendanceRecord {
  @Id
  @GeneratedValue(strategy = GenerationType.IDENTITY)
  private Long id;

  @Column(name = "employee_id", nullable = false)
  private Long employeeId;

  @Column(name = "work_date", nullable = false)
  private String workDate;

  private String clockIn;
  private String clockOut;
  private String status = "正常";
  private String statusIn;
  private String statusOut;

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

  public String getWorkDate() {
    return workDate;
  }

  public void setWorkDate(String workDate) {
    this.workDate = workDate;
  }

  public String getClockIn() {
    return clockIn;
  }

  public void setClockIn(String clockIn) {
    this.clockIn = clockIn;
  }

  public String getClockOut() {
    return clockOut;
  }

  public void setClockOut(String clockOut) {
    this.clockOut = clockOut;
  }

  public String getStatus() {
    return status;
  }

  public void setStatus(String status) {
    this.status = status;
  }

  public String getStatusIn() {
    return statusIn;
  }

  public void setStatusIn(String statusIn) {
    this.statusIn = statusIn;
  }

  public String getStatusOut() {
    return statusOut;
  }

  public void setStatusOut(String statusOut) {
    this.statusOut = statusOut;
  }
}
