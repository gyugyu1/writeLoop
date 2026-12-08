package com.writeloop.service;

import com.writeloop.service.NpcVisitContext.Activity;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

record NpcVisitGreeting(String en, String ko) {
    private static final List<NpcVisitGreeting> ARTHUR = List.of(
            new NpcVisitGreeting("I've been sanding a little oak chair.", "작은 참나무 의자를 다듬고 있었어요."),
            new NpcVisitGreeting("My wood box smells of cedar when I open it.", "나무 상자를 열면 삼나무 향이 나요."),
            new NpcVisitGreeting("My plane made one long ribbon of pine today.", "오늘은 소나무를 대패질하다 긴 리본 같은 대팻밥이 나왔어요."),
            new NpcVisitGreeting("I found a knot shaped like a tiny owl.", "작은 부엉이를 닮은 옹이를 발견했어요."));
    private static final List<NpcVisitGreeting> CHLOE = List.of(
            new NpcVisitGreeting("I've been pairing scarves with denim.", "오늘은 청바지에 맞는 스카프를 고르고 있었어요."),
            new NpcVisitGreeting("Look at the little fox stitched on this cuff.", "이 소맷단에 수놓은 작은 여우 좀 보세요."),
            new NpcVisitGreeting("These yellow hats in a row look like daffodils!", "노란 모자들을 모아 두니 꼭 수선화 같아요!"),
            new NpcVisitGreeting("I found a blue button in my spool of ribbon.", "리본 타래 속에서 파란 단추가 나왔어요."));
    private static final List<NpcVisitGreeting> LEO = List.of(
            new NpcVisitGreeting("The curls on my practice wig finally settled.", "연습용 가발의 컬이 드디어 자리를 잡았어요."),
            new NpcVisitGreeting("I just heard my scissors echo in here.", "방금 가위 소리가 미용실에 또각또각 울렸어요."),
            new NpcVisitGreeting("I've been trying a braid with four strands.", "머리카락을 네 가닥으로 나눠 땋아 보고 있었어요."),
            new NpcVisitGreeting("My combs are all lined up from big to small.", "빗을 큰 것부터 작은 것까지 나란히 놓아 봤어요."));
    private static final List<NpcVisitGreeting> CELINE = List.of(
            new NpcVisitGreeting("This rose shade looks different by the window.", "창가에선 이 장밋빛이 조금 다르게 보여요."),
            new NpcVisitGreeting("I found a hint of lilac in this grey.", "이 회색 안에 라일락빛이 살짝 숨어 있어요."),
            new NpcVisitGreeting("My clean brushes are soft as feathers.", "깨끗이 씻은 브러시가 깃털처럼 보드라워요."),
            new NpcVisitGreeting("I've been mixing a shade the colour of milk tea.", "밀크티를 닮은 빛깔을 섞어 보고 있었어요."));
    private static final List<NpcVisitGreeting> BRUNO = List.of(
            new NpcVisitGreeting("I've been sketching a room with a sunny nook.", "햇볕 드는 자리가 있는 방을 그려 보고 있었어요."),
            new NpcVisitGreeting("My pencil is getting shorter with every sketch.", "밑그림을 그릴 때마다 연필이 조금씩 짧아져요."),
            new NpcVisitGreeting("This little arch took three tries to draw.", "이 작은 아치 하나를 세 번 만에 그렸어요."),
            new NpcVisitGreeting("I like the tiny shadows my house model casts.", "집 모형 아래 생긴 자그마한 그림자가 마음에 들어요."));

    private static NpcVisitGreeting daily(List<NpcVisitGreeting> lines, NpcVisitContext visit, LocalDate date) {
        return lines.get(Math.floorMod(date.toEpochDay() + visit.timeOfDay().ordinal(), lines.size()));
    }

    static NpcVisitGreeting forVisit(NpcMissionCatalog npc, NpcVisitContext visit, LocalDate date) {
        // A null scene here means indoors. Outdoors, missing activity means standing in the village.
        Activity scene = visit.location() == NpcVisitContext.Location.HOME ? null
                : Objects.requireNonNullElse(visit.activity(), Activity.IDLE);
        if (!npc.isShop() && scene == Activity.IDLE && visit.weather() == NpcVisitContext.Weather.SNOW) {
            return switch (npc) {
                default -> throw new IllegalStateException(npc.name());
                case OLIVER -> new NpcVisitGreeting("The snow makes the village look like a postcard.", "눈이 내리니 마을이 꼭 엽서 같더라.");
                case HAZEL -> new NpcVisitGreeting("The buds are tucked under a blanket of snow.", "꽃봉오리들이 눈 이불을 덮었네.");
                case MILO -> new NpcVisitGreeting("That snow looks just like powdered sugar!", "저 눈 좀 봐, 꼭 슈거파우더 같아!");
                case LUNA -> new NpcVisitGreeting("Snow makes everything sound softer.", "눈이 오니 소리가 좀 부드러워졌네.");
                case KYLE -> new NpcVisitGreeting("My boots leave great tracks in the snow!", "눈 위에 내 발자국이 큼직하게 찍히네!");
            };
        }
        return switch (npc) {
            case ARTHUR -> daily(ARTHUR, visit, date);
            case CHLOE -> daily(CHLOE, visit, date);
            case LEO -> daily(LEO, visit, date);
            case CELINE -> daily(CELINE, visit, date);
            case BRUNO -> daily(BRUNO, visit, date);
            case OLIVER -> oliver(scene);
            case HAZEL -> hazel(scene);
            case MILO -> milo(scene);
            case LUNA -> luna(scene);
            case KYLE -> kyle(scene);
        };
    }

    private static NpcVisitGreeting oliver(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("My letters can wait.", "편지는 잠깐 접어 둬도 되겠어.");
            case IDLE -> new NpcVisitGreeting("Hmm, the sky looks like a postcard.", "하늘이 꼭 엽서 한 장 같더라.");
            case WALK -> new NpcVisitGreeting("I took the slow lane.", "느긋하게 골목을 걸어 봤어.");
            case BENCH_READ -> new NpcVisitGreeting("I lost my place in a poem.", "벤치에서 시를 읽다 어느 줄이었나 잊었어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("My thoughts drift like clouds.", "벤치에 앉으니 생각도 구름처럼 흘러가더라.");
            case FISH -> new NpcVisitGreeting("My fishing rod barely stirs.", "낚싯대 끝이 가만있더라.");
            case JOG -> new NpcVisitGreeting("My letters bounced with every step.", "살살 뛰어도 가방 속 편지가 들썩이더라.");
            case WATER -> new NpcVisitGreeting("I gave each sprout a little drink.", "새싹마다 물을 조금씩 나눠 줬어.");
            case SOCIAL -> new NpcVisitGreeting("A neighbour's story stayed with me.", "이웃이 들려준 얘기가 마음에 남더라.");
        };
    }

    private static NpcVisitGreeting hazel(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("My ferns look happy.", "고사리가 기분 좋아 보이네.");
            case IDLE -> new NpcVisitGreeting("Even the little buds have company.", "작은 꽃봉오리들도 네 덕에 덜 심심하겠다.");
            case WALK -> new NpcVisitGreeting("I spotted a shy little bud on my walk.", "걷다가 수줍게 고개 내민 꽃봉오리를 봤어.");
            case BENCH_READ -> new NpcVisitGreeting("I'm reading up on ferns.", "벤치에 앉아 고사리 키우는 법을 읽고 있어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I'm dreaming of tiny seedlings.", "벤치에 앉아 꼬물꼬물 싹이 나는 상상을 해.");
            case FISH -> new NpcVisitGreeting("I'm watching my float like a shy bud.", "꽃봉오리 살피듯 낚시찌를 가만히 보고 있어.");
            case JOG -> new NpcVisitGreeting("I jogged past the flower beds.", "화단 곁을 살살 뛰었어.");
            case WATER -> new NpcVisitGreeting("My thirsty ferns had a good soak.", "목마른 고사리한테 물을 흠뻑 줬어.");
            case SOCIAL -> new NpcVisitGreeting("A neighbour asked about my seedlings.", "이웃이 우리 새싹들 안부를 물어 주더라.");
        };
    }

    private static NpcVisitGreeting milo(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("I've been thinking about crunchy toast!", "바삭한 토스트 생각하고 있었어!");
            case IDLE -> new NpcVisitGreeting("Even the air smells toasty!", "바깥 공기에도 고소한 냄새가 나!");
            case WALK -> new NpcVisitGreeting("My belly rumbled on my walk!", "걷는데 배에서 꼬르륵 소리가 났어!");
            case BENCH_READ -> new NpcVisitGreeting("I'm on the sticky bun chapter!", "벤치에서 시럽 듬뿍 얹은 빵 얘기를 읽고 있어!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I'm dreaming up a giant bun!", "벤치만 한 빵을 상상하고 있어!");
            case FISH -> new NpcVisitGreeting("My belly keeps scaring the fish!", "배에서 나는 꼬르륵 소리에 물고기가 도망가겠어!");
            case JOG -> new NpcVisitGreeting("That jog gave me an appetite!", "한바탕 뛰었더니 빵 한 덩이도 다 먹겠어!");
            case WATER -> new NpcVisitGreeting("My mint got a good drink!", "민트에 물을 듬뿍 줬어!");
            case SOCIAL -> new NpcVisitGreeting("We talked pie crusts. Flaky wins!", "이웃이랑 파이 얘길 했어. 바삭한 게 최고야!");
        };
    }

    private static NpcVisitGreeting luna(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("My records sound softer in here.", "집에서 듣는 음반 소리가 좀 더 부드럽네.");
            case IDLE -> new NpcVisitGreeting("The village has a slow beat.", "마을 박자가 한결 느리네.");
            case WALK -> new NpcVisitGreeting("My steps found a beat.", "걷다 보니 발소리에 박자가 붙더라.");
            case BENCH_READ -> new NpcVisitGreeting("I'm reading album notes.", "벤치에서 음반 속지를 읽고 있어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("A tune found me on this bench.", "벤치에서 멍하니 있다가 가락 하나가 떠올랐어.");
            case FISH -> new NpcVisitGreeting("My float keeps time.", "낚시찌가 오르내리는 게 꼭 박자 같네.");
            case JOG -> new NpcVisitGreeting("I ran to a bass line.", "베이스 소리에 맞춰 가볍게 뛰었어.");
            case WATER -> new NpcVisitGreeting("My watering can hums a low note.", "화분에 물을 주는데 물뿌리개에서 낮은 음이 나네.");
            case SOCIAL -> new NpcVisitGreeting("We traded song titles.", "이웃이랑 좋아하는 곡 제목을 주고받았어.");
        };
    }

    private static NpcVisitGreeting kyle(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("My map is open on the table.", "식탁에 지도를 쫙 폈어.");
            case IDLE -> new NpcVisitGreeting("My legs are itching for a climb!", "산길을 달리고 싶어서 다리가 근질근질해!");
            case WALK -> new NpcVisitGreeting("I found a shortcut on my walk!", "걷다가 지름길을 찾았어!");
            case BENCH_READ -> new NpcVisitGreeting("I'm reading trail notes. Steep climb!", "벤치에서 산행기를 읽고 있어. 경사가 굉장해!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I can picture the whole ridge!", "벤치에서 눈을 감으니 능선이 쫙 그려져!");
            case FISH -> new NpcVisitGreeting("That float took a dive!", "낚시찌가 쑥 들어갔어!");
            case JOG -> new NpcVisitGreeting("I hit my stride on the hill!", "언덕을 뛰는데 발에 탄력이 딱 붙더라!");
            case WATER -> new NpcVisitGreeting("I hauled water to the flower beds!", "화단까지 물을 날랐어!");
            case SOCIAL -> new NpcVisitGreeting("We swapped trail tips. Good stuff!", "이웃이랑 산길 얘길 나눴어. 꽤 쏠쏠했지!");
        };
    }
}
