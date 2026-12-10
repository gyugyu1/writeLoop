package com.writeloop.service;

import com.writeloop.service.StoryletSelector.*;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static com.writeloop.service.StoryletSelector.Condition.ANY;
import static com.writeloop.service.StoryletSelector.select;

class StoryletSelectorTest {
    private static Candidate<String> neutral(String id) { return new Candidate<>(id, id, ANY); }
    private static final Candidate<String> FALLBACK = neutral("neutral");

    @ParameterizedTest
    @CsvSource({"v,1,a,b,291955177,241622320,b", "v,3,a,b,1145825499,1162603118,a",
            "마을,7,🌙,달,4137430395,3388579792,달", "v,1,hxdr5m,1bbat3g,607646310,607646310,1bbat3g",
            "village,42,alpha,beta,1337653787,3084495895,alpha"})
    void agreesWithMobileIncludingSurrogatesUnsignedOrderAndCollision(String seed, long event, String x, String y,
                                                                       long hx, long hy, String expected) {
        assertThat(StoryletSelector.stableHash(seed, event, x)).isEqualTo(hx);
        assertThat(StoryletSelector.stableHash(seed, event, y)).isEqualTo(hy);
        for (var pool : List.of(List.of(neutral(x), neutral(y)), List.of(neutral(y), neutral(x)))) {
            assertThat(select(Facts.UNKNOWN, pool, FALLBACK, Map.of(), seed, event))
                    .isEqualTo(new Selection<>(expected, expected, 0, false));
        }
    }

    @Test
    void fallbackIgnoresItsOwnCooldownAndDoesNotConsumeHistory() {
        var history = Map.of("a", 2L, "b", 3L, "neutral", 3L);
        var unknown = new Candidate<>("rain", "rain", ANY.with(Field.WEATHER, "RAIN"));
        for (var pool : List.of(List.<Candidate<String>>of(), List.of(unknown),
                List.of(new Candidate<>("a", "a", ANY, 2), neutral("b")))) {
            assertThat(select(Facts.UNKNOWN, pool, FALLBACK, history, "v", 4))
                    .isEqualTo(new Selection<>("neutral", "neutral", 0, true));
        }
    }

    @Test
    void countsEachIndependentFieldOnceAndRequiresExplicitFlagsAndInclusiveBounds() {
        var fields = new EnumMap<Field, Set<String>>(Field.class);
        var condition = new Condition(Map.of(), 2, 5, Set.of("met", "open"), Set.of("away", "busy"));
        for (Field field : Field.values()) {
            fields.put(field, Set.of("match", "other"));
            condition = condition.with(field, "option", "match", "match");
        }
        var flags = Map.of("met", true, "open", true, "away", false, "busy", false);
        assertThat(condition.specificity()).isEqualTo(12);
        for (Integer level : new Integer[]{1, 2, 5, 6, null}) {
            assertThat(condition.matches(new Facts(fields, level, flags))).isEqualTo(level != null && (level == 2 || level == 5));
        }
        for (var field : Field.values()) {
            var incomplete = new EnumMap<>(fields);
            incomplete.remove(field);
            assertThat(condition.matches(new Facts(incomplete, 2, flags))).isFalse();
        }
        for (var key : flags.keySet()) {
            var changed = new HashMap<>(flags);
            for (Boolean invalid : new Boolean[]{null, !flags.get(key)}) {
                changed.put(key, invalid);
                assertThat(condition.matches(new Facts(fields, 2, changed))).isFalse();
            }
        }
    }

    @Test
    void specificityThenUnusedThenOldest() {
        var past = Map.of("a", 1L, "b", 4L);
        assertThat(select(Facts.UNKNOWN, List.of(neutral("a"), neutral("b"), neutral("c")), FALLBACK, past, "v", 10).id())
                .isEqualTo("c");
        assertThat(select(Facts.UNKNOWN, List.of(neutral("b"), neutral("a")), FALLBACK, past, "v", 10).id()).isEqualTo("a");
        var special = new Candidate<>("b", "b", ANY.with(Field.PHASES, "day"));
        assertThat(select(new Facts(Map.of(Field.PHASES, Set.of("day")), null, Map.of()),
                List.of(neutral("unused"), special), FALLBACK, past, "v", 10).id()).isEqualTo("b");
    }
}
