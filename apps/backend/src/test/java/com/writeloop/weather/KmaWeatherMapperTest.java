package com.writeloop.weather;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatIllegalArgumentException;

class KmaWeatherMapperTest {
    @ParameterizedTest
    @CsvSource({"강수없음,0", "1mm 미만,0.5", "30.0~50.0mm,30", "50.0mm 이상,50", "2.3,2.3", "15mm,15"})
    void parsesAmountsAndKoreanRanges(String raw, double expected) {
        assertThat(KmaWeatherMapper.precipitationMm(raw)).isEqualTo(expected);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "미상", "-999", "NaN", "30mm?"})
    void rejectsMissingOrInvalidAmounts(String raw) {
        assertThatIllegalArgumentException().isThrownBy(() -> KmaWeatherMapper.precipitationMm(raw));
    }

    @ParameterizedTest
    @CsvSource({
            "3,2,16,95,1,4,1,SNOW", "7,-3,0,50,3,1,0,SNOW",
            "2,1,1,50,3,1,1,SNOW", "6,1.1,16,50,3,1,1,RAIN",
            "1,10,14.9,50,3,1,0,RAIN", "5,10,15,50,3,1,0,THUNDERSTORM",
            "1,10,1,50,3,1,1,THUNDERSTORM", "0,10,0,92,2.5,4,1,THUNDERSTORM",
            "0,10,0,92,2.5,4,0,FOG", "0,10,0,92,2.6,4,0,OVERCAST",
            "0,10,0,91,2.5,3,0,PARTLY_CLOUDY", "0,10,0,50,1,1,0,CLEAR"
    })
    void mapsConditionsInPriorityOrder(int pty, double temp, double rain, int humidity, double wind,
                                       int sky, double lightning, WeatherCondition expected) {
        assertThat(KmaWeatherMapper.condition(pty, temp, rain, humidity, wind, sky, lightning)).isEqualTo(expected);
    }
}
