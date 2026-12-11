package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.writeloop.dto.NpcMissionDto.VisitQuery;

import java.text.Normalizer;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;

record NpcMemoryContext(List<String> mission, String activity, List<String> places,
                        List<String> interests, String weather, String time) {
    static final List<String> TAGS = List.of("clear", "cloudy", "rain", "snow", "storm",
            "morning", "day", "evening", "night", "home", "outdoors", "shop", "bench", "waterside", "nature",
            "walk", "read", "rest", "fish", "exercise", "gardening", "social",
            "mail", "food", "baking", "picnic", "music", "film", "stars", "travel", "camp", "pet", "craft");

    static List<String> tags(JsonNode array) {
        if (array == null || !array.isArray()) return List.of();
        var entries = new HashSet<String>();
        for (var item : array) {
            if (!item.isTextual()) return List.of();
            entries.add(item.textValue());
        }
        return normalize(entries);
    }

    private static final com.fasterxml.jackson.databind.ObjectMapper JSON = new com.fasterxml.jackson.databind.ObjectMapper();

    /** 저장된 JSON 배열 문자열을 읽는다. 비었거나 깨졌으면 빈 목록이다. */
    static List<String> tags(String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return tags(JSON.readTree(json));
        } catch (com.fasterxml.jackson.core.JsonProcessingException malformed) {
            return List.of();
        }
    }

    static List<String> normalize(Iterable<String> entries) {
        if (entries == null) return List.of();
        var normalized = new HashSet<String>();
        for (var entry : entries) {
            if (entry != null) normalized.add(Normalizer.normalize(entry, Normalizer.Form.NFC).strip().toLowerCase(Locale.ROOT));
        }
        return TAGS.stream().filter(normalized::contains).limit(4).toList();
    }

    static NpcMemoryContext of(NpcMissionCatalog npc, String missionKey, String episodeKey, Integer day,
                               NpcVisitContext visit, VisitQuery confirmed, String rawPlace) {
        var episode = NpcEpisode.forDay(episodeKey, day);
        var mission = episode != null && episode.npc == npc ? episodeTags(episode, day) : missionTags(npc, missionKey);
        var interest = switch (npc) {
            case OLIVER -> List.of("mail", "walk", "travel");
            case HAZEL -> List.of("gardening", "nature");
            case MILO -> List.of("food", "baking", "picnic");
            case LUNA -> List.of("music", "film", "stars");
            case KYLE -> List.of("travel", "camp", "exercise");
            default -> List.<String>of();
        };
        var place = visit.activity() == NpcVisitContext.Activity.SOCIAL ? null : visit.visiblePlace(npc, rawPlace);
        String location = npc.isShop() ? "shop" : confirmed != null && visit.location().name().equals(confirmed.location())
                ? (visit.location() == NpcVisitContext.Location.HOME ? "home" : "outdoors") : "";
        var places = java.util.stream.Stream.of(location, switch (place) {
            case BENCH -> "bench";
            case FOUNTAIN, BEACH, WATERFRONT, PIER -> "waterside";
            case TREE, FLOWERS -> "nature";
            case ROCK, HOUSE -> "outdoors";
            case SHOP -> "shop";
            case MAILBOX -> "mail";
            case null -> "";
        }).filter(s -> !s.isEmpty()).distinct().toList();
        String activity = switch (visit.activity()) {
            case WALK -> "walk";
            case BENCH_READ -> "read";
            case BENCH_DAYDREAM -> "rest";
            case FISH -> "fish";
            case JOG -> "exercise";
            case WATER -> "gardening";
            case SOCIAL -> "social";
            case IDLE -> "";
            case null -> "";
        };
        String sky = switch (visit.weather()) {
            case THUNDERSTORM -> "storm";
            case null -> "";
            default -> visit.weather().name().toLowerCase(Locale.ROOT);
        };
        String time = confirmed != null && visit.timeOfDay().name().equals(confirmed.timeOfDay())
                ? confirmed.timeOfDay().toLowerCase(Locale.ROOT) : "";
        return new NpcMemoryContext(mission, activity, places, interest, sky, time);
    }

    static List<String> episodeTags(NpcEpisode story, int day) {
        return switch (story) {
            case LOST_LETTER -> List.of("mail", "stars");
            case CLOUD_ROUTE -> List.of("mail", "travel");
            case MOON_SEED -> List.of("gardening", "nature");
            case GARDEN_FEAST -> day == 2 ? List.of("food", "social") : List.of("gardening", "social");
            case PICNIC_LOAF -> List.of("baking", "picnic");
            case PLUM_JAM -> List.of("food", "baking");
            case WINDOW_SONG -> List.of("music", "rain");
            case MOON_CINEMA -> List.of("film", "outdoors");
            case RIDGE_MAP -> List.of("travel", "walk");
            case LAKE_CAMP -> day == 2 ? List.of("camp", "food") : List.of("camp", "waterside");
            case WIND_CHIME -> List.of("mail", "music");
            case MUSHROOM_RING -> day == 3 ? List.of("gardening", "walk") : List.of("gardening", "nature");
            case LUNCH_BASKET -> List.of("food", "picnic");
            case STAR_DIARY -> List.of("stars", "night");
            case RIVER_RAFT -> List.of("waterside", "travel");
            case ROCKING_CHAIR -> List.of("home", "craft");
            case BUTTON_BOX -> List.of("craft");
            case RAINY_HAIR -> List.of("rain");
            case SUNSET_PALETTE -> List.of("evening");
            case TREE_HOUSE -> List.of("home", "outdoors");
        };
    }

    private static List<String> missionTags(NpcMissionCatalog npc, String key) {
        return switch (npc.id + "/" + key) {
            case "oliver/wind-letter", "oliver/parcel" -> List.of("mail");
            case "oliver/weather", "kyle/jog", "chloe/rainy-outfit" -> List.of("walk", "outdoors");
            case "oliver/travel", "kyle/map", "kyle/souvenir" -> List.of("travel");
            case "oliver/news", "oliver/greeting", "hazel/thanks" -> List.of("social");
            case "oliver/rest" -> List.of("walk", "rest");
            case "hazel/compliment", "hazel/nature", "celine/inspiration" -> List.of("walk", "nature");
            case "hazel/season", "hazel/plant", "hazel/colour" -> List.of("gardening", "nature");
            case "milo/toast", "milo/crunch", "milo/share" -> List.of("food", "baking");
            case "milo/weekend", "milo/berry", "milo/soup" -> List.of("food");
            case "milo/picnic" -> List.of("food", "picnic");
            case "luna/record", "luna/guitar", "luna/mood" -> List.of("music");
            case "luna/film", "luna/scene" -> List.of("film");
            case "luna/stars", "luna/window" -> List.of("stars", "night");
            case "kyle/pack", "kyle/camp" -> List.of("camp", "outdoors");
            case "kyle/pace", "kyle/challenge" -> List.of("walk", "exercise");
            case "arthur/reading-chair", "arthur/bookshelf" -> List.of("home", "read");
            case "arthur/wood-grain", "arthur/keepsake" -> List.of("home", "craft");
            case "bruno/house-plan", "bruno/quiet-room", "bruno/floor", "bruno/doorway" -> List.of("home");
            default -> List.of();
        };
    }

    double match(List<String> tags) {
        return (Collections.disjoint(tags, mission) ? 0 : 0.30) + (tags.contains(activity) ? 0.20 : 0)
                + (Collections.disjoint(tags, places) ? 0 : 0.15) + (Collections.disjoint(tags, interests) ? 0 : 0.15)
                + (tags.contains(weather) ? 0.12 : 0) + (tags.contains(time) ? 0.08 : 0);
    }
}
