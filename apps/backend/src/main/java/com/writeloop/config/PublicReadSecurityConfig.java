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
class PublicReadSecurityConfig {
    private static final String WEATHER = "/api/weather";
    private static final String DIALOGUE_PACK = "/api/village/dialogue-pack";
    private static final RequestMatcher PUBLIC_PATH = request ->
            request.getRequestURI().equals(request.getContextPath() + WEATHER)
                    || request.getRequestURI().equals(request.getContextPath() + DIALOGUE_PACK);
    static final RequestMatcher PUBLIC_GET = request ->
            "GET".equals(request.getMethod()) && PUBLIC_PATH.matches(request);

    // 공개 읽기 경로에만 Spring Security 서블릿 필터를 연결한다.
    @Bean
    DelegatingFilterProxyRegistrationBean publicReadFilterRegistration(SecurityProperties properties) {
        var registration = new DelegatingFilterProxyRegistrationBean(
                AbstractSecurityWebApplicationInitializer.DEFAULT_FILTER_NAME);
        registration.addUrlPatterns(WEATHER, DIALOGUE_PACK);
        registration.setOrder(properties.getFilter().getOrder());
        return registration;
    }

    @Bean
    SecurityFilterChain publicReadSecurityFilterChain(HttpSecurity http) throws Exception {
        return http.securityMatcher(PUBLIC_PATH)
                .cors(Customizer.withDefaults())
                .authorizeHttpRequests(auth -> auth.requestMatchers(PUBLIC_GET).permitAll().anyRequest().denyAll())
                .sessionManagement(session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .build();
    }
}
