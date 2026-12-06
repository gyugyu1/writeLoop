package com.writeloop.service;

/** What the resident can see when this day's conversation starts. */
record NpcVisitContext(Weather weather, Time timeOfDay, Location location, Activity activity) {
    enum Weather {
        CLEAR("clear", "맑은"), CLOUDY("cloudy", "흐린"), RAIN("rainy", "비 오는"),
        SNOW("snowy", "눈 오는"), THUNDERSTORM("stormy", "천둥 치는");

        final String en;
        final String ko;

        Weather(String en, String ko) {
            this.en = en;
            this.ko = ko;
        }
    }

    enum Time {
        MORNING("morning", "아침"), DAY("afternoon", "낮"), EVENING("evening", "저녁"), NIGHT("night", "밤");

        final String en;
        final String ko;

        Time(String en, String ko) {
            this.en = en;
            this.ko = ko;
        }

        static Time atHour(int hour) {
            if (hour < 5 || hour >= 21) return NIGHT;
            if (hour < 12) return MORNING;
            if (hour < 17) return DAY;
            return EVENING;
        }
    }

    enum Location { HOME, VILLAGE }

    enum Activity {
        IDLE, WALK, BENCH_READ, BENCH_DAYDREAM, FISH, JOG, WATER, SOCIAL
    }

    static NpcVisitContext resolve(String weather, String time, String location, String activity, int seoulHour) {
        var place = known(Location.class, location, Location.HOME);
        return new NpcVisitContext(known(Weather.class, weather, null), known(Time.class, time, Time.atHour(seoulHour)),
                place, place == Location.VILLAGE ? known(Activity.class, activity, null) : null);
    }

    private static <E extends Enum<E>> E known(Class<E> type, String raw, E fallback) {
        for (E value : type.getEnumConstants()) {
            if (value.name().equals(raw)) return value;
        }
        return fallback;
    }

    String whenEn() {
        if (weather == null && timeOfDay == Time.NIGHT) return "tonight";
        return "this " + (weather == null ? "" : weather.en + " ") + timeOfDay.en;
    }

    String whenKo() {
        return (weather == null ? "오늘" : weather.ko) + " " + timeOfDay.ko + "엔";
    }
}
