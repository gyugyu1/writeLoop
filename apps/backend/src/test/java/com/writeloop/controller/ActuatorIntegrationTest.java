package com.writeloop.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.support.IntegrationTestSupport;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;

class ActuatorIntegrationTest extends IntegrationTestSupport {

    @Test
    void exposesLimitedActuatorEndpointsAndPreservesDockerHealthContract() {
        var health = rest.getForEntity("/actuator/health", JsonNode.class);
        assertThat(health.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(health.getBody().size()).isOne();
        assertThat(health.getBody().path("status").asText()).isEqualTo("UP");
        assertThat(rest.getForEntity("/actuator/info", String.class).getStatusCode()).isEqualTo(HttpStatus.OK);
        var metrics = rest.getForEntity("/actuator/metrics", JsonNode.class);
        assertThat(metrics.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(metrics.getBody().path("names").size()).isPositive();
        assertThat(rest.getForEntity("/actuator/env", String.class).getStatusCode()).isEqualTo(HttpStatus.NOT_FOUND);

        var docker = rest.getForEntity("/health", JsonNode.class);
        assertThat(docker.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(docker.getHeaders().getFirst("X-Request-Id")).isNotBlank();
        JsonNode body = docker.getBody();
        assertThat(body.path("status").asText()).isEqualTo("ok");
        assertThat(body.path("service").asText()).isEqualTo("english-learning-backend");
        assertThat(body.path("database").asText()).isEqualTo("up");
        assertThat(body.path("redis").asText()).isEqualTo("up");
        assertThat(body.path("timestamp").asText()).isNotBlank();
    }
}
