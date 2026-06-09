package com.attendance.user.service;

import com.attendance.user.entity.Employee;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import javax.crypto.SecretKey;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {
  private final SecretKey key;
  private final long expireDays;

  public JwtService(
      @Value("${jwt.secret}") String secret, @Value("${jwt.expire-days}") long expireDays) {
    this.key = Keys.hmacShaKeyFor(secret.getBytes(StandardCharsets.UTF_8));
    this.expireDays = expireDays;
  }

  public String createToken(Employee employee) {
    Instant now = Instant.now();
    return Jwts.builder()
        .subject(String.valueOf(employee.getId()))
        .claim("username", employee.getName())
        .claim("role", employee.getRole())
        .issuedAt(Date.from(now))
        .expiration(Date.from(now.plus(expireDays, ChronoUnit.DAYS)))
        .signWith(key)
        .compact();
  }
}
