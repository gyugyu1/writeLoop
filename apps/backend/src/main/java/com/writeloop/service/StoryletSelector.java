package com.writeloop.service;

import java.util.Collection;
import java.util.Comparator;
import java.util.EnumMap;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/** Pure selector. Strings and hashes use UTF-16 code units, as in the mobile client. */
final class StoryletSelector {
    enum Field { TIME_SLOTS, PHASES, WEATHER, LOCATIONS, ZONES, PLACE_TAGS, ACTIVITIES, MOODS, TONES }

    record Facts(Map<Field, Set<String>> fields, Integer friendship, Map<String, Boolean> flags) {
        static final Facts UNKNOWN = new Facts(Map.of(), null, Map.of());
    }

    record Condition(Map<Field, Set<String>> fields, Integer minFriendship, Integer maxFriendship,
                     Set<String> requiredFlags, Set<String> excludedFlags) {
        static final Condition ANY = new Condition(Map.of(), null, null, Set.of(), Set.of());

        Condition with(Field field, String... alternatives) {
            var copy = new EnumMap<Field, Set<String>>(Field.class);
            copy.putAll(fields);
            copy.put(field, Set.copyOf(java.util.Arrays.asList(alternatives)));
            return new Condition(Map.copyOf(copy), minFriendship, maxFriendship, requiredFlags, excludedFlags);
        }

        boolean matches(Facts facts) {
            for (var field : fields.entrySet()) {
                var actual = facts.fields().get(field.getKey());
                if (actual == null || java.util.Collections.disjoint(actual, field.getValue())) return false;
            }
            Integer level = facts.friendship();
            return (minFriendship == null || level != null && level >= minFriendship)
                    && (maxFriendship == null || level != null && level <= maxFriendship)
                    && requiredFlags.stream().allMatch(key -> Boolean.TRUE.equals(facts.flags().get(key)))
                    && excludedFlags.stream().allMatch(key -> Boolean.FALSE.equals(facts.flags().get(key)));
        }

        int specificity() {
            return fields.size() + (minFriendship != null || maxFriendship != null ? 1 : 0)
                    + (requiredFlags.isEmpty() ? 0 : 1) + (excludedFlags.isEmpty() ? 0 : 1);
        }
    }

    record Candidate<T>(String id, T payload, Condition when, int cooldownEvents) {
        Candidate(String id, T payload, Condition when) { this(id, payload, when, 1); }
    }

    record Selection<T>(String id, T payload, int specificity, boolean usedFallback) {}

    /** lastUsed contains the last committed event number for each ID within this group. */
    static <T> Selection<T> select(Facts facts, Collection<Candidate<T>> candidates, Candidate<T> fallback,
                                   Map<String, Long> lastUsed, String seed, long eventNo) {
        Objects.requireNonNull(fallback);
        if (fallback.when().specificity() != 0) throw new IllegalArgumentException("Fallback must be unconditional");
        var order = Comparator.<Candidate<T>>comparingInt(c -> c.when().specificity()).reversed()
                .thenComparing(c -> lastUsed.get(c.id()), Comparator.nullsFirst(Comparator.naturalOrder()))
                .thenComparingLong(c -> stableHash(seed, eventNo, c.id()))
                .thenComparing(Candidate::id);
        return candidates.stream().filter(c -> c.when().matches(facts))
                .filter(c -> !lastUsed.containsKey(c.id()) || eventNo - lastUsed.get(c.id()) > c.cooldownEvents())
                .min(order).map(c -> new Selection<>(c.id(), c.payload(), c.when().specificity(), false))
                .orElseGet(() -> new Selection<>(fallback.id(), fallback.payload(), 0, true));
    }

    static long stableHash(String seed, long eventNo, String id) {
        String input = seed + "|" + eventNo + "|" + id;
        int h = 0x811c9dc5;
        for (int i = 0; i < input.length(); i++) h = (h ^ input.charAt(i)) * 0x01000193;
        return Integer.toUnsignedLong(h);
    }

    private StoryletSelector() {}
}
