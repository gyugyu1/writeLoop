package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.writeloop.persistence.AdminWebhookSettingEntity;
import lombok.RequiredArgsConstructor;
import okhttp3.*;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.server.ResponseStatusException;

import java.io.IOException;
import java.net.*;
import java.time.Duration;
import java.util.List;
import java.util.Map;

@Component
@RequiredArgsConstructor
public class AdminWebhookClient {
    private final ObjectMapper mapper;
    // 검증한 주소 목록 자체를 연결에 사용한다. 프록시, 리다이렉트, 재시도로 검사를 우회하지 않는다.
    private final OkHttpClient client = new OkHttpClient.Builder()
            .proxy(Proxy.NO_PROXY).dns(AdminWebhookClient::publicAddresses)
            .followRedirects(false).followSslRedirects(false).retryOnConnectionFailure(false)
            .callTimeout(Duration.ofSeconds(5)).connectTimeout(Duration.ofSeconds(5))
            .readTimeout(Duration.ofSeconds(5)).writeTimeout(Duration.ofSeconds(5)).build();

    public record Result(boolean success, Integer statusCode, String message) {}

    static void validate(String url) {
        try {
            var target = target(url);
            publicAddresses(target.host());
        } catch (IllegalArgumentException | UnknownHostException ex) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "공개 HTTPS 웹훅 주소를 입력해 주세요.");
        }
    }

    private static HttpUrl target(String url) {
        URI uri = URI.create(url);
        if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null ||
                uri.getUserInfo() != null || uri.getFragment() != null) throw new IllegalArgumentException();
        var target = HttpUrl.get(url);
        if (!target.isHttps()) throw new IllegalArgumentException();
        return target;
    }

    private static List<InetAddress> publicAddresses(String host) throws UnknownHostException {
        String name = host.toLowerCase(java.util.Locale.ROOT).replaceFirst("[.]$", "");
        if (name.equals("localhost") || name.endsWith(".localhost") || name.equals("metadata.google.internal")) {
            throw new UnknownHostException();
        }
        var addresses = Dns.SYSTEM.lookup(host);
        for (var address : addresses) {
            if (!isPublic(address)) throw new UnknownHostException();
        }
        return addresses;
    }

    static boolean isPublic(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) return false;
        byte[] bytes = address.getAddress();
        int first = bytes[0] & 255;
        int second = bytes[1] & 255;
        if (address instanceof Inet6Address) {
            // 전역 유니캐스트만 허용하고 IPv4 터널링 주소는 제외한다.
            return (first & 224) == 32 && !(first == 32 && (second == 2 ||
                    (second == 1 && bytes[2] == 0 && bytes[3] == 0)));
        }
        return first > 0 && first < 224 && !(first == 100 && second >= 64 && second <= 127)
                && !(first == 198 && (second == 18 || second == 19))
                && !(first == 192 && second == 0 && bytes[2] == 0)
                && !address.getHostAddress().equals("168.63.129.16");
    }

    static Map<String,String> payload(AdminWebhookSettingEntity setting, String text) {
        return switch (setting.getProvider()) {
            case "DISCORD" -> Map.of("content", text);
            case "TELEGRAM" -> Map.of("chat_id", setting.getTelegramChatId(), "text", text);
            case "SLACK" -> Map.of("text", text);
            default -> Map.of("message", text, "text", text);
        };
    }

    public Result send(AdminWebhookSettingEntity setting, String text) {
        try {
            var request = new Request.Builder().url(target(setting.getWebhookUrl()))
                    .post(RequestBody.create(mapper.writeValueAsBytes(payload(setting, text)),
                            MediaType.get("application/json"))).build();
            try (var response = client.newCall(request).execute()) {
                return new Result(response.isSuccessful(), response.code(),
                        response.isSuccessful() ? "발송 성공" : "발송 실패 (HTTP " + response.code() + ")");
            }
        } catch (IOException | IllegalArgumentException ex) {
            // 예외와 응답 본문에는 URL에 포함된 토큰이 들어갈 수 있다.
            return new Result(false, null, "웹훅 연결 실패");
        }
    }
}
