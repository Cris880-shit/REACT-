package com.attendance.user.service;

import java.time.LocalDate;
import java.time.Period;
import org.springframework.stereotype.Service;

@Service
public class AnnualLeaveService {

  public int calculateTotalWorkYears(LocalDate hireDate, int priorWorkYears) {
    if (hireDate == null) {
      return Math.max(0, priorWorkYears);
    }
    int currentCompanyYears = Period.between(hireDate, LocalDate.now()).getYears();
    return Math.max(0, currentCompanyYears + priorWorkYears);
  }

  /** 按《职工带薪年休假条例》折算法定年假天数 */
  public int calculateAnnualLeave(LocalDate hireDate, int priorWorkYears) {
    int totalWorkYears = calculateTotalWorkYears(hireDate, priorWorkYears);
    if (totalWorkYears < 1) return 0;
    if (totalWorkYears < 10) return 5;
    if (totalWorkYears < 20) return 10;
    return 15;
  }
}
