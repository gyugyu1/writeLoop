package com.writeloop.service;

import com.writeloop.service.NpcVisitContext.Activity;
import java.util.Objects;

record NpcVisitGreeting(String en, String ko) {
    static NpcVisitGreeting forVisit(NpcMissionCatalog npc, NpcVisitContext visit) {
        // A null scene here means indoors. Outdoors, missing activity means standing in the village.
        Activity scene = visit.location() == NpcVisitContext.Location.HOME ? null
                : Objects.requireNonNullElse(visit.activity(), Activity.IDLE);
        var line = switch (npc) {
            case OLIVER -> oliver(scene);
            case HAZEL -> hazel(scene);
            case MILO -> milo(scene);
            case LUNA -> luna(scene);
            case KYLE -> kyle(scene);
        };
        return new NpcVisitGreeting(line.en.formatted(visit.whenEn()), line.ko.formatted(visit.whenKo()));
    }

    private static NpcVisitGreeting oliver(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Come in. My letters can wait %s.", "어서 와. %s 편지는 잠깐 접어 둬도 되겠어.");
            case IDLE -> new NpcVisitGreeting("Hmm, the sky looks like a postcard %s.", "%s 하늘이 꼭 엽서 한 장 같더라.");
            case WALK -> new NpcVisitGreeting("I took the slow lane %s.", "%s 느긋하게 골목을 걸어 봤어.");
            case BENCH_READ -> new NpcVisitGreeting("I lost my place in a poem %s.", "%s 벤치에서 시를 읽다 어느 줄이었나 잊었어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("My thoughts drift like clouds %s.", "%s 벤치에 앉으니 생각도 구름처럼 흘러가더라.");
            case FISH -> new NpcVisitGreeting("My fishing rod barely stirs %s.", "%s 낚싯대 끝이 가만있더라.");
            case JOG -> new NpcVisitGreeting("My letters bounced with every step %s.", "%s 살살 뛰어도 가방 속 편지가 들썩이더라.");
            case WATER -> new NpcVisitGreeting("I gave each sprout a little drink %s.", "%s 새싹마다 물을 조금씩 나눠 줬어.");
            case SOCIAL -> new NpcVisitGreeting("A neighbour's story stayed with me %s.", "%s 이웃이 들려준 얘기가 마음에 남더라.");
        };
    }

    private static NpcVisitGreeting hazel(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("There's room by my ferns %s, love.", "%s 고사리 옆자리가 비었네. 이리 와.");
            case IDLE -> new NpcVisitGreeting("Even the little buds have company %s.", "%s 작은 꽃봉오리들도 네 덕에 덜 심심하겠다.");
            case WALK -> new NpcVisitGreeting("I spotted a shy little bud on my walk %s.", "%s 걷다가 수줍게 고개 내민 꽃봉오리를 봤어.");
            case BENCH_READ -> new NpcVisitGreeting("I'm reading up on ferns %s.", "%s 벤치에 앉아 고사리 키우는 법을 읽고 있어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I'm dreaming of tiny seedlings %s.", "%s 벤치에 앉아 꼬물꼬물 싹이 나는 상상을 해.");
            case FISH -> new NpcVisitGreeting("I'm watching my float like a shy bud %s.", "%s 꽃봉오리 살피듯 낚시찌를 가만히 보고 있어.");
            case JOG -> new NpcVisitGreeting("I jogged past the flower beds %s.", "%s 화단 곁을 살살 뛰었어. 여린 잎이 다칠까 봐.");
            case WATER -> new NpcVisitGreeting("My thirsty ferns had a good soak %s.", "%s 목마른 고사리한테 물을 흠뻑 줬어.");
            case SOCIAL -> new NpcVisitGreeting("A neighbour asked about my seedlings %s.", "%s 이웃이 우리 새싹들 안부를 물어 주더라.");
        };
    }

    private static NpcVisitGreeting milo(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Smell that toast? My kitchen's busy %s!", "토스트 냄새 나지? %s 우리 부엌이 바빠!");
            case IDLE -> new NpcVisitGreeting("Even the air smells toasty %s!", "%s 바깥 공기에도 고소한 냄새가 나!");
            case WALK -> new NpcVisitGreeting("My belly rumbled on my walk %s!", "%s 걷는데 배에서 꼬르륵 소리가 났어!");
            case BENCH_READ -> new NpcVisitGreeting("I'm on the sticky bun chapter %s!", "%s 벤치에서 시럽 듬뿍 얹은 빵 얘기를 읽고 있어!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I'm dreaming up a giant bun %s!", "%s 벤치만 한 빵을 상상하고 있어!");
            case FISH -> new NpcVisitGreeting("My belly keeps scaring the fish %s!", "%s 낚시하는데 자꾸 배가 꼬르륵거려. 물고기 다 도망가겠어!");
            case JOG -> new NpcVisitGreeting("That jog gave me an appetite %s!", "%s 한바탕 뛰었더니 빵 한 덩이도 다 먹겠어!");
            case WATER -> new NpcVisitGreeting("My mint got a good drink %s!", "%s 민트에 물을 듬뿍 줬어. 벌써 향긋해!");
            case SOCIAL -> new NpcVisitGreeting("We talked pie crusts %s. Flaky wins!", "%s 이웃이랑 파이 얘길 했어. 바삭한 게 최고야!");
        };
    }

    private static NpcVisitGreeting luna(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("My records sound softer in here %s.", "%s 집에서 듣는 음반 소리가 좀 더 부드럽네.");
            case IDLE -> new NpcVisitGreeting("The village has a slow beat %s.", "%s 마을 박자가 한결 느리네.");
            case WALK -> new NpcVisitGreeting("My steps found a beat %s.", "%s 걷다 보니 발소리에 박자가 붙더라.");
            case BENCH_READ -> new NpcVisitGreeting("I'm reading album notes %s.", "%s 벤치에서 음반 속지를 읽고 있어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("A tune found me on this bench %s.", "%s 벤치에서 멍하니 있다가 가락 하나가 떠올랐어.");
            case FISH -> new NpcVisitGreeting("My float keeps time %s.", "%s 낚시찌가 오르내리는 게 꼭 박자 같네.");
            case JOG -> new NpcVisitGreeting("I ran to a bass line %s.", "%s 베이스 소리에 맞춰 가볍게 뛰었어.");
            case WATER -> new NpcVisitGreeting("My watering can hums a low note %s.", "%s 화분에 물을 주는데 물뿌리개에서 낮은 음이 나네.");
            case SOCIAL -> new NpcVisitGreeting("We traded song titles %s.", "%s 이웃이랑 좋아하는 곡 제목을 주고받았어.");
        };
    }

    private static NpcVisitGreeting kyle(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Maps on the table %s! Come on in.", "%s 식탁에 지도를 쫙 폈어! 들어와.");
            case IDLE -> new NpcVisitGreeting("My legs are itching for a climb %s!", "%s 다리가 근질근질해. 산길도 거뜬하겠어!");
            case WALK -> new NpcVisitGreeting("I found a shortcut on my walk %s!", "%s 걷다가 지름길을 찾았어. 이 맛이지!");
            case BENCH_READ -> new NpcVisitGreeting("I'm reading trail notes %s. Steep climb!", "%s 벤치에서 산행기를 읽고 있어. 경사가 굉장해!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I can picture the whole ridge %s!", "%s 벤치에서 눈을 감으니 능선이 쫙 그려져!");
            case FISH -> new NpcVisitGreeting("That float took a dive %s!", "%s 낚시찌가 쑥 들어갔어!");
            case JOG -> new NpcVisitGreeting("I hit my stride on the hill %s!", "%s 언덕을 뛰는데 발에 탄력이 딱 붙더라!");
            case WATER -> new NpcVisitGreeting("I hauled water to the flower beds %s!", "%s 화단까지 물을 날랐어. 팔 운동도 되더라!");
            case SOCIAL -> new NpcVisitGreeting("We swapped trail tips %s. Good stuff!", "%s 이웃이랑 산길 얘길 나눴어. 꽤 쏠쏠했지!");
        };
    }
}
