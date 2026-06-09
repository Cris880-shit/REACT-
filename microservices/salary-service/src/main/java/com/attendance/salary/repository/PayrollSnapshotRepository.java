package com.attendance.salary.repository;

import com.attendance.salary.entity.PayrollSnapshot;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface PayrollSnapshotRepository extends JpaRepository<PayrollSnapshot, Long> {
  Optional<PayrollSnapshot> findByEmployeeIdAndMonth(Long employeeId, String month);
}
