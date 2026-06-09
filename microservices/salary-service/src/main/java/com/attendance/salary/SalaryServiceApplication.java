package com.attendance.salary;

import com.attendance.common.config.OpenApiConfig;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.cloud.client.discovery.EnableDiscoveryClient;
import org.springframework.context.annotation.Import;

@SpringBootApplication
@EnableDiscoveryClient
@Import(OpenApiConfig.class)
public class SalaryServiceApplication {
  public static void main(String[] args) {
    SpringApplication.run(SalaryServiceApplication.class, args);
  }
}
