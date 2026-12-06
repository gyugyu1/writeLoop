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
        IDLE("Nice to have a little company out here", "밖에서 이렇게 만나니 반가워요"),
        WALK("I just took a walk through the village", "마을을 한 바퀴 걷고 있었어요"),
        BENCH_READ("I've been reading on this bench", "이 벤치에 앉아 책을 읽고 있었어요"),
        BENCH_DAYDREAM("I've been daydreaming on this bench", "이 벤치에 앉아 이런저런 생각을 하고 있었어요"),
        FISH("I've been down by the water with my fishing rod", "물가에 낚싯대를 드리우고 있었어요"),
        JOG("I just went for a jog around the village", "마을을 한 바퀴 뛰고 왔어요"),
        WATER("I've just been watering the flowers", "방금 꽃에 물을 주고 왔어요"),
        SOCIAL("I've been chatting with a neighbour", "이웃이랑 잠깐 수다를 떨었어요");

        final String en;
        final String ko;

        Activity(String en, String ko) {
            this.en = en;
            this.ko = ko;
        }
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

    String greetingEn() {
        String when = weather == null
                ? (timeOfDay == Time.NIGHT ? "tonight" : "this " + timeOfDay.en)
                : "on this " + weather.en + " " + timeOfDay.en;
        if (location == Location.HOME) return "Come in, it's lovely to have company " + when + ".";
        var outside = activity == null ? Activity.IDLE : activity;
        return outside.en + " " + when + ".";
    }

    String greetingKo() {
        String when = weather == null ? "오늘 " + timeOfDay.ko : weather.ko + " " + timeOfDay.ko;
        if (location == Location.HOME) return when + "에 이렇게 찾아와 주니 반가워요.";
        var outside = activity == null ? Activity.IDLE : activity;
        return when + "에 " + outside.ko + ".";
    }
}

