package com.writeloop.service;

import com.writeloop.dto.AppVersionStatusDto;
import com.writeloop.persistence.AppVersionSettingRepository;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class AppVersionServiceTest {

    @ParameterizedTest
    @ValueSource(strings = {"ios", "android"})
    void defaults_offer_an_optional_update_from_the_minimum_supported_version(String platform) {
        new ApplicationContextRunner()
                .withBean(AppVersionSettingRepository.class, () -> mock(AppVersionSettingRepository.class))
                .withBean(AppVersionService.class)
                .run(context -> {
                    AppVersionService service = context.getBean(AppVersionService.class);
                    AppVersionStatusDto status = service.getStatus(platform, "1.0.0");

                    assertThat(status.latestVersion()).isEqualTo("1.0.10");
                    assertThat(status.minimumSupportedVersion()).isEqualTo("1.0.0");
                    assertThat(status.updateAvailable()).isTrue();
                    assertThat(status.forceUpdate()).isFalse();
                    assertThat(service.getStatus(platform, "1.0.10").updateAvailable()).isFalse();
                });
    }
}
