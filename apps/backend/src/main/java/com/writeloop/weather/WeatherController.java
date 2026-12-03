package com.writeloop.weather;

import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class WeatherController {
    private final SeoulWeatherService service;

    WeatherController(SeoulWeatherService service) {
        this.service = service;
    }

    @GetMapping("/api/weather")
    ResponseEntity<WeatherResponse> weather() {
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "public, max-age=300").body(service.current());
    }
}
