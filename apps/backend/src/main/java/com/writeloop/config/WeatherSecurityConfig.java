package com.writeloop.config;

import org.springframework.boot.autoconfigure.security.SecurityProperties;
import org.springframework.boot.web.servlet.DelegatingFilterProxyRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.context.AbstractSecurityWebApplicationInitializer;
import org.springframework.security.web.util.matcher.RequestMatcher;

@Configuration(proxyBeanMethods = false)
class WeatherSecurityConfig {
    private static final String PATH = "/api/weather";
    private static final RequestMatcher WEATHER_PATH = request ->
            request.getRequestURI().equals(request.getContextPath() + PATH);
    static final RequestMatcher PUBLIC_WEATHER = request ->
            "GET".equals(request.getMethod()) && WEATHER_PATH.matches(request);

    // 기본 전역 등록 대신 날씨 URL에만 Spring Security 서블릿 필터를 연결한다.
    @Bean
    DelegatingFilterProxyRegistrationBean weatherFilterRegistration(SecurityProperties properties) {
        var registration = new DelegatingFilterProxyRegistrationBean(
                AbstractSecurityWebApplicationInitializer.DEFAULT_FILTER_NAME);
        registration.addUrlPatterns(PATH);
        registration.setOrder(properties.getFilter().getOrder());
        return registration;
    }

    @Bean
    SecurityFilterChain weatherSecurityFilterChain(HttpSecurity http) throws Exception {
        return http.securityMatcher(WEATHER_PATH)
                .cors(Customizer.withDefaults())
                .authorizeHttpRequests(auth -> auth.requestMatchers(PUBLIC_WEATHER).permitAll().anyRequest().denyAll())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .build();
    }
}
