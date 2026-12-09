package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.VisitQuery;

/** What the resident can see when this day's conversation starts. */
record NpcVisitContext(Weather weather, Time timeOfDay, Location location, Activity activity) {
    enum Weather { CLEAR, CLOUDY, RAIN, SNOW, THUNDERSTORM }

    enum Time {
        MORNING("아침"), DAY("낮"), EVENING("저녁"), NIGHT("밤");

        final String ko;

        Time(String ko) {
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

    enum PlaceTag {
        BENCH("beside a bench"), FOUNTAIN("beside a fountain"), TREE("near a tree"),
        FLOWERS("near some flowers"), ROCK("beside a rock"), BEACH("on the beach"),
        WATERFRONT("by the water's edge"), PIER("by the pier"), HOUSE("outside a house"),
        SHOP("outside a shop"), MAILBOX("beside a mailbox");

        final String description;

        PlaceTag(String description) {
            this.description = description;
        }
    }

    PlaceTag visiblePlace(NpcMissionCatalog npc, String raw) {
        return location == Location.VILLAGE && !npc.isShop() ? known(PlaceTag.class, raw, null) : null;
    }

    enum Activity {
        IDLE, WALK, BENCH_READ, BENCH_DAYDREAM, FISH, JOG, WATER, SOCIAL
    }

    static NpcVisitContext resolve(String weather, String time, String location, String activity, int seoulHour) {
        var place = known(Location.class, location, Location.HOME);
        var sky = known(Weather.class, weather, null);
        var action = place == Location.VILLAGE ? known(Activity.class, activity, null) : null;
        if ((sky == Weather.SNOW || sky == Weather.RAIN || sky == Weather.THUNDERSTORM)
                && (action == Activity.FISH || action == Activity.WATER || action == Activity.BENCH_READ)) {
            action = Activity.IDLE;
        }
        return new NpcVisitContext(sky, known(Time.class, time, Time.atHour(seoulHour)), place, action);
    }

    VisitQuery snapshot() {
        return new VisitQuery(weather == null ? null : weather.name(),
                timeOfDay.name(), location.name(), activity == null ? null : activity.name());
    }

    private static <E extends Enum<E>> E known(Class<E> type, String raw, E fallback) {
        for (E value : type.getEnumConstants()) {
            if (value.name().equals(raw)) return value;
        }
        return fallback;
    }
}
