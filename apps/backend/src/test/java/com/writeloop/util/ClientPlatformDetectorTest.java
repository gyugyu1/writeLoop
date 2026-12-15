package com.writeloop.util;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.mock.web.MockHttpServletRequest;

import static org.assertj.core.api.Assertions.assertThat;

class ClientPlatformDetectorTest {
    @ParameterizedTest
    @CsvSource({
            "Mozilla/5.0 (iPhone) Mobile, Bearer test, , , IOS_APP",
            "Mozilla/5.0 (Android), Bearer test, , , ANDROID_APP",
            "Expo iOS CFNetwork Darwin, , , , IOS_APP",
            "okhttp iPhone, , , , ANDROID_APP",
            "Dalvik, , , , ANDROID_APP",
            "Mozilla/5.0 (iPad), , , , WEB_MOBILE",
            "Mozilla/5.0 (Linux), , ?1, , WEB_MOBILE",
            "Mozilla/5.0 (Windows), , , , WEB_DESKTOP",
            "okhttp, Bearer test, , ios, IOS_APP",
            "Darwin, , , android, ANDROID_APP",
            "Mozilla/5.0 (Android), Bearer test, , web, WEB_MOBILE",
            "Mozilla/5.0, , ?0, web, WEB_DESKTOP",
            "curl/8, , , invalid, UNKNOWN",
            " , , , , UNKNOWN"
    })
    void classifiesOnlyKnownPlatforms(String ua, String auth, String mobile, String explicit, ClientPlatform expected) {
        var request = new MockHttpServletRequest();
        if (ua != null) request.addHeader("User-Agent", ua);
        if (auth != null) request.addHeader("Authorization", auth);
        if (mobile != null) request.addHeader("Sec-CH-UA-Mobile", mobile);
        if (explicit != null) request.addHeader("X-WriteLoop-Platform", explicit);
        assertThat(ClientPlatform.detect(request)).isEqualTo(expected);
    }

    @Test
    void missingRequestIsUnknown() {
        assertThat(ClientPlatform.detect(null)).isEqualTo(ClientPlatform.UNKNOWN);
    }
}
