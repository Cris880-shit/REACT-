package com.attendance.attendance.repository;

import com.attendance.attendance.entity.CorrectionRequest;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CorrectionRequestRepository extends JpaRepository<CorrectionRequest, Long> {
  List<CorrectionRequest> findByEmployeeIdOrderByIdDesc(Long employeeId);

  List<CorrectionRequest> findByStatus(String status);
}
