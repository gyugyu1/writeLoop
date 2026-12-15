package com.writeloop.util;

import jakarta.servlet.http.HttpServletRequest;

import java.util.Locale;
import java.util.Objects;

public enum ClientPlatform {
    IOS_APP, ANDROID_APP, WEB_MOBILE, WEB_DESKTOP, UNKNOWN;

    public static ClientPlatform detect(HttpServletRequest request) {
        if (request == null) return UNKNOWN;
        String explicit = header(request, "X-WriteLoop-Platform");
        if ("ios".equals(explicit)) return IOS_APP;
        if ("android".equals(explicit)) return ANDROID_APP;

        String ua = header(request, "User-Agent");
        String mobile = header(request, "Sec-CH-UA-Mobile");
        boolean browser = ua.contains("mozilla/") || "?0".equals(mobile) || "?1".equals(mobile)
                || !header(request, "Sec-CH-UA").isEmpty() || !header(request, "Sec-CH-UA-Platform").isEmpty();
        String auth = request.getHeader("Authorization");
        boolean bearer = auth != null && auth.regionMatches(true, 0, "Bearer ", 0, 7) && auth.length() > 7;
        if (!"web".equals(explicit) && (bearer || !browser)) {
            if (!ua.contains("android") && !ua.contains("okhttp")
                    && containsAny(ua, "cfnetwork", "darwin", "ios", "iphone", "ipad")) return IOS_APP;
            if (containsAny(ua, "okhttp", "dalvik", "android", "reactnative", "expo")) return ANDROID_APP;
        }
        if (!browser && !"web".equals(explicit)) return UNKNOWN;
        return "?1".equals(mobile) || containsAny(ua, "mobi", "android", "iphone", "ipad", "ipod")
                ? WEB_MOBILE : WEB_DESKTOP;
    }

    private static String header(HttpServletRequest request, String name) {
        return Objects.toString(request.getHeader(name), "").trim().toLowerCase(Locale.ROOT);
    }

    private static boolean containsAny(String ua, String... markers) {
        for (String marker : markers) {
            if (ua.contains(marker)) return true;
        }
        return false;
    }
}
