package com.attendance.common.config;

import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Contact;
import io.swagger.v3.oas.models.info.Info;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
public class OpenApiConfig {

  @Bean
  public OpenAPI customOpenAPI(
      @Value("${spring.application.name:attendance-service}") String serviceName) {
    return new OpenAPI()
        .info(
            new Info()
                .title(serviceName + " API")
                .description("考勤管理系统微服务集群 — " + serviceName)
                .version("1.0.0")
                .contact(new Contact().name("Attendance MS").email("dev@example.com")));
  }
}
