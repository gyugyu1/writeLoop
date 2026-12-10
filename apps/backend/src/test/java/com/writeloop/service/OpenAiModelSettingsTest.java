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
    @CsvSource({"now-coach-feedback-reasoning-effort,''", "now-reflection-reasoning-effort,''",
            "now-coach-feedback-request-timeout-seconds,20", "now-reflection-request-timeout-seconds,20"})
    void nowSettingsHaveIndependentDefaultsAndOverridesMatchingCompose(String name, String expected) throws Exception {
        assertSettingMatchesCompose(name, expected, expected.isEmpty() ? "low" : "15");
    }

    @ParameterizedTest
    @CsvSource({"feedback,gpt-6.1-terra","diary,gpt-6.1-terra","now-coach-feedback,gpt-6.1-terra",
            "now-reflection,gpt-6.1-terra","coach,gpt-6-luna","npc-opening,gpt-6-luna","npc-mission,gpt-6-luna",
            "laroop-dialogue,gpt-6-luna","weekly-growth-letter,gpt-6-luna"})
    void springBindsIndependentDefaultsAndOverridesMatchingCompose(String client, String expected) throws Exception {
        assertSettingMatchesCompose(client + "-model", expected, "override");
    }

    private void assertSettingMatchesCompose(String name, String expected, String override) throws Exception {
        var env = new MockEnvironment()
                .withProperty("OPENAI_COACH_REASONING_EFFORT", "high")
                .withProperty("OPENAI_FEEDBACK_REASONING_EFFORT", "high");
        new YamlPropertySourceLoader().load("app", new ClassPathResource("application.yml"))
                .forEach(source -> env.getPropertySources().addLast(source));
        String property = "openai." + name;
        String variable = "OPENAI_" + name.replace('-', '_').toUpperCase(Locale.ROOT);
        assertThat(env.getProperty(property)).isEqualTo(expected);
        env.setProperty(variable, override);
        assertThat(env.getProperty(property)).isEqualTo(override);
        assertThat(Files.readString(Path.of("../../docker-compose.yml"))).contains(variable + ": ${" + variable + ":-" + expected + "}");
    }
}
