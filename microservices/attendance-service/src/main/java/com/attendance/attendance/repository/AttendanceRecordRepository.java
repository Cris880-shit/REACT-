package com.attendance.attendance.repository;

import com.attendance.attendance.entity.AttendanceRecord;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AttendanceRecordRepository extends JpaRepository<AttendanceRecord, Long> {
  Optional<AttendanceRecord> findByEmployeeIdAndWorkDate(Long employeeId, String workDate);

  List<AttendanceRecord> findByEmployeeIdAndWorkDateBetween(
      Long employeeId, String start, String end);

  List<AttendanceRecord> findByWorkDate(String workDate);

  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query("delete from AttendanceRecord r where r.workDate = :workDate")
  int deleteByWorkDate(@Param("workDate") String workDate);
}
