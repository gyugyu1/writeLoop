package com.writeloop.service;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;

/**
 * 플레이어가 마을에서 방금 엿들은 이웃 두 명의 수다. 모바일 {@code village-npc-chatter.ts}의 수다 {@code id}와 같은 키만 받는다.
 *
 * <p>앱이 보낸 문자열은 프롬프트에 넣지 않는다. 등록된 키와 맞는 두 이웃이면 여기 적어 둔 영어 한 줄 요약만 오프닝에 넘기고,
 * 모르는 키·맞지 않는 상대는 조용히 무시한다. 요약은 두 이웃끼리의 일만 적고 플레이어에게 하는 약속은 넣지 않는다.
 */
final class NpcChatter {
    record Overheard(String id, NpcMissionCatalog partner, String summaryEn) {}

    private record Entry(NpcMissionCatalog first, NpcMissionCatalog second, String summaryEn) {}

    private static final Map<String, Entry> CHATTER = new LinkedHashMap<>();

    private static void add(String id, NpcMissionCatalog first, NpcMissionCatalog second, String summaryEn) {
        CHATTER.put(id, new Entry(first, second, summaryEn));
    }

    static {
        var oliver = NpcMissionCatalog.OLIVER;
        var hazel = NpcMissionCatalog.HAZEL;
        var milo = NpcMissionCatalog.MILO;
        var luna = NpcMissionCatalog.LUNA;
        var kyle = NpcMissionCatalog.KYLE;
        add("oliver-hazel-1", oliver, hazel,
                "Oliver told Hazel about a mushroom-shaped cloud on his route, and Hazel asked him for a picture next time.");
        add("oliver-hazel-2", oliver, hazel,
                "Hazel asked Oliver to carry herb seeds to Milo, who wants fresh rosemary for his bread.");
        add("oliver-milo-1", oliver, milo,
                "Milo offered Oliver a warm cinnamon roll after Oliver had walked since sunrise.");
        add("oliver-milo-2", oliver, milo,
                "Oliver delivered Milo a parcel of fresh farm butter that Milo had waited for all week.");
        add("oliver-luna-1", oliver, luna,
                "Luna and Oliver talked about the moon on his route, and Luna mentioned a little song she wrote about it.");
        add("oliver-luna-2", oliver, luna,
                "Oliver brought Luna a letter with a star sticker from her pen pal by the sea.");
        add("oliver-kyle-1", oliver, kyle,
                "Kyle asked Oliver which trail has the best view, and Oliver suggested a path overlooking the village.");
        add("oliver-kyle-2", oliver, kyle,
                "Oliver's feet were sore after a morning of walking, and Kyle showed him an ankle stretch.");
        add("hazel-milo-1", hazel, milo,
                "Milo asked Hazel whether mushrooms go well on bread, and they imagined a mushroom cheese toast.");
        add("hazel-milo-2", hazel, milo,
                "Milo baked strawberry muffins with berries from Hazel's garden, and Hazel tasted one.");
        add("hazel-luna-1", hazel, luna,
                "Hazel and Luna talked about moonflowers that open after sunset.");
        add("hazel-luna-2", hazel, luna,
                "Hazel wondered whether plants like music, and Luna thought of playing soft guitar in the greenhouse.");
        add("hazel-kyle-1", hazel, kyle,
                "Before a camping trip, Kyle asked Hazel which plants to avoid, and Hazel warned him about unknown berries.");
        add("hazel-kyle-2", hazel, kyle,
                "Kyle showed Hazel a rare leaf from the forest trail, and Hazel kept it for her collection.");
        add("milo-luna-1", milo, luna,
                "Luna asked Milo what helps on sleepless nights, and Milo suggested warm milk and a honey biscuit.");
        add("milo-luna-2", milo, luna,
                "Milo asked Luna to write a song about bread rising in a warm oven.");
        add("milo-kyle-1", milo, kyle,
                "Kyle asked Milo about snacks for a two-day hike, and Milo suggested oat and honey trail bars.");
        add("milo-kyle-2", milo, kyle,
                "Milo asked Kyle how he has so much energy, and Kyle talked about morning stretches and long walks.");
        add("luna-kyle-1", luna, kyle,
                "Kyle and Luna talked about stargazing at the campsite, far from the village lights.");
        add("luna-kyle-2", luna, kyle,
                "Luna asked Kyle about his travels, and Kyle said the mountain stars look close enough to touch.");
    }

    /** 이 이웃이 등장한 등록 수다이고 상대가 맞으면 요약을 돌려준다. 하나라도 어긋나면 빈 값이다. */
    static Optional<Overheard> resolve(NpcMissionCatalog npc, String chatterId, String partnerId) {
        if (npc == null || chatterId == null || partnerId == null) return Optional.empty();
        var entry = CHATTER.get(chatterId.strip());
        if (entry == null) return Optional.empty();
        String partner = partnerId.strip();
        if (entry.first() == npc && entry.second().id.equals(partner)) {
            return Optional.of(new Overheard(chatterId.strip(), entry.second(), entry.summaryEn()));
        }
        if (entry.second() == npc && entry.first().id.equals(partner)) {
            return Optional.of(new Overheard(chatterId.strip(), entry.first(), entry.summaryEn()));
        }
        return Optional.empty();
    }

    static java.util.Set<String> ids() {
        return java.util.Collections.unmodifiableSet(CHATTER.keySet());
    }

    private NpcChatter() {}
}
