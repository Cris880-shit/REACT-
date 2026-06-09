package com.attendance.salary.service;

import com.attendance.common.dto.PayrollRecalculateRequest;
import com.attendance.common.dto.PayrollRecalculateResponse;
import com.attendance.salary.entity.PayrollSnapshot;
import com.attendance.salary.repository.PayrollSnapshotRepository;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PayrollService {
  private static final Logger log = LoggerFactory.getLogger(PayrollService.class);

  private final PayrollSnapshotRepository repository;
  private final ObjectProvider<StringRedisTemplate> redisProvider;
  private final ObjectMapper objectMapper;
  private final double defaultBaseSalary;

  public PayrollService(
      PayrollSnapshotRepository repository,
      ObjectProvider<StringRedisTemplate> redisProvider,
      ObjectMapper objectMapper,
      @Value("${payroll.default-base-salary}") double defaultBaseSalary) {
    this.repository = repository;
    this.redisProvider = redisProvider;
    this.objectMapper = objectMapper;
    this.defaultBaseSalary = defaultBaseSalary;
  }

  public String cacheKey(Long employeeId, String month) {
    return "payroll:" + employeeId + ":" + month;
  }

  private Map<String, Object> snapshotToMap(PayrollSnapshot snapshot, boolean cacheHit, String source) {
    Map<String, Object> data = new HashMap<>();
    data.put("employeeId", snapshot.getEmployeeId());
    data.put("month", snapshot.getMonth());
    data.put("baseSalary", snapshot.getBaseSalary());
    data.put("estimatedIncome", snapshot.getEstimatedIncome());
    data.put("lateDeduction", snapshot.getLateDeduction());
    data.put("absenceDeduction", snapshot.getAbsenceDeduction());
    data.put("earlyLeaveDeduction", snapshot.getEarlyLeaveDeduction());
    data.put("abnormalDays", snapshot.getAbnormalDays());
    data.put("cacheKey", cacheKey(snapshot.getEmployeeId(), snapshot.getMonth()));
    data.put("cacheHit", cacheHit);
    data.put("source", source);
    return data;
  }

  private void writeCache(PayrollSnapshot snapshot) {
    StringRedisTemplate redis = redisProvider.getIfAvailable();
    if (redis == null) {
      return;
    }
    try {
      Map<String, Object> payload = snapshotToMap(snapshot, true, "redis");
      payload.remove("cacheHit");
      payload.remove("source");
      redis
          .opsForValue()
          .set(
              cacheKey(snapshot.getEmployeeId(), snapshot.getMonth()),
              objectMapper.writeValueAsString(payload),
              Duration.ofHours(24));
    } catch (Exception ex) {
      log.warn("写入 Redis 薪资缓存失败: {}", ex.getMessage());
    }
  }

  private Optional<Map<String, Object>> readCache(Long employeeId, String month) {
    StringRedisTemplate redis = redisProvider.getIfAvailable();
    if (redis == null) {
      return Optional.empty();
    }
    String raw = redis.opsForValue().get(cacheKey(employeeId, month));
    if (raw == null || raw.isBlank()) {
      return Optional.empty();
    }
    try {
      Map<String, Object> data;
      if (raw.trim().startsWith("{")) {
        data = objectMapper.readValue(raw, new TypeReference<Map<String, Object>>() {});
      } else {
        data = new HashMap<>();
        data.put("employeeId", employeeId);
        data.put("month", month);
        data.put("estimatedIncome", Double.parseDouble(raw.trim()));
        data.put("cacheKey", cacheKey(employeeId, month));
      }
      data.put("cacheHit", true);
      data.putIfAbsent("source", "redis");
      data.putIfAbsent("cacheKey", cacheKey(employeeId, month));
      return Optional.of(data);
    } catch (Exception ex) {
      log.warn("读取 Redis 薪资缓存失败，将回源数据库: {}", ex.getMessage());
      return Optional.empty();
    }
  }

  /** Redis 优先 → H2 → 自动重算并回写 Redis */
  public Map<String, Object> getInsights(Long employeeId, String month) {
    String targetMonth =
        month != null && !month.isBlank()
            ? month
            : java.time.LocalDate.now().toString().substring(0, 7);

    Optional<Map<String, Object>> cached = readCache(employeeId, targetMonth);
    if (cached.isPresent()) {
      return cached.get();
    }

    Optional<PayrollSnapshot> existing = repository.findByEmployeeIdAndMonth(employeeId, targetMonth);
    if (existing.isPresent()) {
      PayrollSnapshot snapshot = existing.get();
      writeCache(snapshot);
      return snapshotToMap(snapshot, false, "db");
    }

    PayrollRecalculateRequest request = new PayrollRecalculateRequest();
    request.setEmployeeId(employeeId);
    request.setMonth(targetMonth);
    recalculate(request);

    PayrollSnapshot snapshot =
        repository
            .findByEmployeeIdAndMonth(employeeId, targetMonth)
            .orElseThrow(() -> new IllegalStateException("薪资快照生成失败"));
    return snapshotToMap(snapshot, false, "generated");
  }

  @Transactional
  public PayrollRecalculateResponse recalculate(PayrollRecalculateRequest request) {
    Long employeeId = request.getEmployeeId();
    String month =
        request.getMonth() != null
            ? request.getMonth()
            : java.time.LocalDate.now().toString().substring(0, 7);

    PayrollSnapshot snapshot =
        repository
            .findByEmployeeIdAndMonth(employeeId, month)
            .orElseGet(
                () -> {
                  PayrollSnapshot s = new PayrollSnapshot();
                  s.setEmployeeId(employeeId);
                  s.setMonth(month);
                  s.setBaseSalary(defaultBaseSalary);
                  s.setAbnormalDays(2);
                  return s;
                });

    if (request.getCorrectionDate() != null) {
      snapshot.setAbnormalDays(Math.max(0, snapshot.getAbnormalDays() - 1));
    }
    snapshot.setLateDeduction(snapshot.getAbnormalDays() * 50.0);
    snapshot.setAbsenceDeduction(snapshot.getAbnormalDays() * 120.0);
    snapshot.setEarlyLeaveDeduction(snapshot.getAbnormalDays() * 30.0);
    double deductions =
        snapshot.getLateDeduction()
            + snapshot.getAbsenceDeduction()
            + snapshot.getEarlyLeaveDeduction();
    snapshot.setEstimatedIncome(snapshot.getBaseSalary() - deductions);
    repository.save(snapshot);
    writeCache(snapshot);

    PayrollRecalculateResponse response = new PayrollRecalculateResponse();
    response.setEmployeeId(employeeId);
    response.setMonth(month);
    response.setEstimatedIncome(snapshot.getEstimatedIncome());
    response.setLateDeduction(snapshot.getLateDeduction());
    response.setAbsenceDeduction(snapshot.getAbsenceDeduction());
    response.setEarlyLeaveDeduction(snapshot.getEarlyLeaveDeduction());
    response.setCacheKey(cacheKey(employeeId, month));
    return response;
  }

  public Optional<PayrollSnapshot> findSnapshot(Long employeeId, String month) {
    return repository.findByEmployeeIdAndMonth(employeeId, month);
  }
}
