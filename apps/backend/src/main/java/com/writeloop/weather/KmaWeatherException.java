package com.writeloop.weather;

import java.io.IOException;
import java.util.regex.Pattern;

/**
 * 기상청 갱신 실패. 서비스 키·요청 URL·응답 본문이 들어갈 수 있는 원문은 담지 않고,
 * 고정된 작업 이름·단계·HTTP 상태·숫자 결과 코드만 담는다.
 */
class KmaWeatherException extends IOException {
    enum Stage { HTTP_STATUS, PARSE, RESULT_CODE, EMPTY_ITEMS, PUBLICATION_MISMATCH }

    private static final Pattern NUMERIC_CODE = Pattern.compile("\\d{1,3}");
    private final String reason;

    // 원인 예외 메시지에 요청 URI가 들어갈 수 있어 cause는 연결하지 않는다.
    KmaWeatherException(String operation, Stage stage, int httpStatus, String resultCode) {
        super(reason(operation, stage, httpStatus, resultCode));
        this.reason = getMessage();
    }

    /** 로그에 남겨도 안전한 사유 코드. */
    String reason() {
        return reason;
    }

    private static String reason(String operation, Stage stage, int httpStatus, String resultCode) {
        StringBuilder text = new StringBuilder(operation).append(':').append(stage).append(":http=").append(httpStatus);
        if (stage == Stage.RESULT_CODE) {
            text.append(":code=").append(resultCode != null && NUMERIC_CODE.matcher(resultCode).matches() ? resultCode : "?");
        }
        return text.toString();
    }
}
