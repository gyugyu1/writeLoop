package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.VisitQuery;
import com.writeloop.persistence.NpcMissionSessionRepository.Assignment;
import com.writeloop.service.StoryletSelector.Candidate;
import com.writeloop.service.StoryletSelector.Facts;
import com.writeloop.service.StoryletSelector.Field;

import java.time.LocalDate;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;

record NpcStoryletContext(Facts facts, String seed, long eventNo, List<Assignment> recent) {
    static NpcStoryletContext of(NpcMissionCatalog npc, LocalDate date, NpcVisitContext visit,
                                 VisitQuery query, String placeTag, int level, int mood, List<Assignment> recent) {
        var fields = new EnumMap<Field, Set<String>>(Field.class);
        if (visit.weather() != null) fields.put(Field.WEATHER, Set.of(visit.weather().name()));
        // The scene renderer supplies defaults for old clients. Only confirmed facts unlock a script.
        if (query != null && visit.timeOfDay().name().equals(query.timeOfDay()))
            fields.put(Field.TIME_SLOTS, Set.of(query.timeOfDay()));
        if (npc.isShop()) fields.put(Field.LOCATIONS, Set.of("SHOP"));
        else if (query != null && visit.location().name().equals(query.location()))
            fields.put(Field.LOCATIONS, Set.of(query.location()));
        var place = visit.visiblePlace(npc, placeTag);
        if (place != null) fields.put(Field.PLACE_TAGS, Set.of(place.name()));
        if (visit.activity() != null) fields.put(Field.ACTIVITIES, Set.of(visit.activity().name()));
        fields.put(Field.MOODS, Set.of(Integer.toString(mood)));
        if (NpcMood.tone(mood) != null) fields.put(Field.TONES, Set.of(NpcMood.tone(mood)));
        return new NpcStoryletContext(new Facts(fields, level, Map.of()), npc.id,
                date.toEpochDay(), recent);
    }

    <T> T select(List<Candidate<T>> pool, Candidate<T> fallback, Function<Assignment, String> groupKey) {
        var history = new HashMap<String, Long>();
        // Rank actual assignments, so that a week without a visit consumes no cooldown.
        long previous = eventNo;
        for (var row : recent) {
            var key = groupKey.apply(row);
            if (key != null) history.putIfAbsent(key, --previous);
        }
        return StoryletSelector.select(facts, pool, fallback, history, seed, eventNo).payload();
    }
}
