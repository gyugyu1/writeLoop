package com.writeloop.service;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.env.YamlPropertySourceLoader;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mock.env.MockEnvironment;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Locale;
import static org.assertj.core.api.Assertions.assertThat;

class OpenAiModelSettingsTest {
    @ParameterizedTest
    @CsvSource({"feedback,gpt-6.1-terra","diary,gpt-6.1-terra","now-coach-feedback,gpt-6.1-terra",
            "now-reflection,gpt-6.1-terra","coach,gpt-6-luna","npc-opening,gpt-6-luna","npc-mission,gpt-6-luna",
            "laroop-dialogue,gpt-6-luna","weekly-growth-letter,gpt-6-luna"})
    void springBindsIndependentDefaultsAndOverridesMatchingCompose(String client, String expected) throws Exception {
        var env = new MockEnvironment();
        new YamlPropertySourceLoader().load("app", new ClassPathResource("application.yml"))
                .forEach(source -> env.getPropertySources().addLast(source));
        String property = "openai." + client + "-model";
        String variable = "OPENAI_" + client.replace('-', '_').toUpperCase(Locale.ROOT) + "_MODEL";
        assertThat(env.getProperty(property)).isEqualTo(expected);
        env.setProperty(variable, "override");
        assertThat(env.getProperty(property)).isEqualTo("override");
        assertThat(Files.readString(Path.of("../../docker-compose.yml"))).contains(variable + ": ${" + variable + ":-" + expected + "}");
    }
}
