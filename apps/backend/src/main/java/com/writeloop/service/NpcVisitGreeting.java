package com.writeloop.service;

import com.writeloop.service.NpcVisitContext.Activity;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

record NpcVisitGreeting(String en, String ko) {
    private static final List<NpcVisitGreeting> ARTHUR = List.of(
            new NpcVisitGreeting("The grain on this oak chair is quite remarkable.", "이 참나무 의자의 결이 참으로 훌륭하군요."),
            new NpcVisitGreeting("A fine cedar box keeps its fragrance for years.", "잘 만든 삼나무 함은 향이 오래가지요."),
            new NpcVisitGreeting("A single pine shaving, as fine as silk.", "소나무 대팻밥 한 줄이 명주처럼 곱군요."),
            new NpcVisitGreeting("This knot bears a striking resemblance to an owl.", "이 옹이는 부엉이를 꼭 빼닮았군요."));
    private static final List<NpcVisitGreeting> CHLOE = List.of(
            new NpcVisitGreeting("Obsessed with this scarf and denim combo!", "이 스카프랑 데님 조합에 푹 빠졌어요!"),
            new NpcVisitGreeting("That tiny fox on the cuff is such a fun touch!", "소맷단 여우 자수가 딱 포인트예요!"),
            new NpcVisitGreeting("These yellow hats make a total statement!", "노란 모자들 존재감이 확실하네요!"),
            new NpcVisitGreeting("Love how this blue button pulls it all together!", "파란 단추 하나로 코디가 딱 완성됐어요!"));
    private static final List<NpcVisitGreeting> LEO = List.of(
            new NpcVisitGreeting("Hey there, even my wig looks sharp today!", "어서 와요, 오늘은 연습용 가발까지 멋진데요!"),
            new NpcVisitGreeting("Snip, snip, even my scissors have rhythm!", "사각사각, 제 가위도 리듬 좀 타는데요!"),
            new NpcVisitGreeting("Four strands, one braid, no fuss at all!", "네 가닥으로 땋아도 거뜬하네요!"),
            new NpcVisitGreeting("Big combs to little ones, quite the lineup!", "큰 빗부터 작은 빗까지 줄 세우니 깔끔한데요!"));
    private static final List<NpcVisitGreeting> CELINE = List.of(
            new NpcVisitGreeting("How lovely this rose shade looks by the window.", "창가에서 보니 이 장밋빛이 참 곱네요."),
            new NpcVisitGreeting("A hint of lilac in this grey, subtle yet striking.", "회색 속 라일락빛이 은은하게 눈길을 끄네요."),
            new NpcVisitGreeting("Freshly washed brushes feel exquisitely soft.", "갓 씻은 브러시가 더없이 보드랍네요."),
            new NpcVisitGreeting("This milk tea shade has such a delicate warmth.", "이 밀크티 빛깔은 온기가 참 은은하지요."));
    private static final List<NpcVisitGreeting> BRUNO = List.of(
            new NpcVisitGreeting("Sunny nook, simple plan.", "양지에 한 자리면 딱 좋네요."),
            new NpcVisitGreeting("Short pencil, still does the trick.", "짧은 연필도 쓸 만하네요."),
            new NpcVisitGreeting("Three sketches, one solid arch.", "세 번 그리니 아치가 튼튼해 보이네요."),
            new NpcVisitGreeting("Good shade under this model roof.", "모형 지붕 그늘이 딱 좋네요."));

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
                case OLIVER -> new NpcVisitGreeting("A spot of snow turns the village into a postcard.", "눈이 살짝 오니 마을이 엽서가 되더군.");
                case HAZEL -> new NpcVisitGreeting("Aw, the buds look cozy under the snow.", "어머, 꽃눈들이 눈 이불을 포근히 덮었구나.");
                case MILO -> new NpcVisitGreeting("Ooh, powdered sugar snow on every roof!", "우와, 지붕마다 슈거파우더 같은 눈이 잔뜩이잖아!");
                case LUNA -> new NpcVisitGreeting("Snow makes it kinda quiet.", "눈 오니까 은근 조용하네.");
                case KYLE -> new NpcVisitGreeting("No way, check out those huge boot prints in the snow!", "대박, 눈에 찍힌 큼직한 장화 자국 좀 봐!");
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
            case null -> new NpcVisitGreeting("I daresay the letters can wait a bit.", "편지는 잠시 미뤄 둬도 되겠더군.");
            case IDLE -> new NpcVisitGreeting("Hmm, a splendid sky for a postcard.", "음, 엽서에 담기 참 좋은 하늘이네.");
            case WALK -> new NpcVisitGreeting("The long way round is rather lovely.", "빙 돌아가는 길도 제법 좋더군.");
            case BENCH_READ -> new NpcVisitGreeting("Lost my place in a poem, I'm afraid.", "시를 읽다가 그만 읽던 줄을 놓쳤네.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("A spot of daydreaming on the bench does wonders.", "벤치에서 잠시 몽상에 잠기는 것도 참 좋네.");
            case FISH -> new NpcVisitGreeting("Not so much as a twitch of the float.", "찌가 꿈쩍도 않더군.");
            case JOG -> new NpcVisitGreeting("A gentle trot sent my letters dancing.", "살살 뛰어도 편지들이 들썩이더군.");
            case WATER -> new NpcVisitGreeting("A drop of water perked those little shoots right up.", "물 몇 방울에 새싹이 금세 기운을 차리더군.");
            case SOCIAL -> new NpcVisitGreeting("A neighbour had a rather splendid tale to tell.", "이웃이 제법 근사한 얘기를 들려주더군.");
        };
    }

    private static NpcVisitGreeting hazel(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Aw, the ferns are uncurling at last.", "어머, 고사리가 드디어 잎을 펼쳤구나.");
            case IDLE -> new NpcVisitGreeting("How sweet, two little buds side by side.", "어쩜, 꽃봉오리 둘이 나란히 붙었구나.");
            case WALK -> new NpcVisitGreeting("A little bud peeked out on my walk, so sweet.", "걷다 보니 꽃봉오리가 살짝 고개를 내밀었더라구.");
            case BENCH_READ -> new NpcVisitGreeting("I'm reading about keeping little ferns cozy.", "어린 고사리를 따뜻이 돌보는 법을 읽고 있어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I keep picturing my seedlings all tucked in.", "포근히 잠든 새싹들이 자꾸 눈에 밟히더라구.");
            case FISH -> new NpcVisitGreeting("Watching the float takes the edge off things.", "찌를 가만히 보니 마음이 한결 놓이더라구.");
            case JOG -> new NpcVisitGreeting("A gentle jog by the flowers did me good.", "꽃 곁에서 살살 뛰니 몸이 좀 풀리더라구.");
            case WATER -> new NpcVisitGreeting("Aw, my ferns really needed that drink.", "어머, 고사리가 물이 많이 고팠구나.");
            case SOCIAL -> new NpcVisitGreeting("How sweet of my neighbour to ask about the sprouts.", "이웃이 새싹 안부까지 물어 주니 참 고맙더라구.");
        };
    }

    private static NpcVisitGreeting milo(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("I'm obsessed with that first crunch of toast!", "토스트 첫입에 바삭하는 소리, 진짜 못 잊겠어!");
            case IDLE -> new NpcVisitGreeting("Ooh, even the air smells like toast!", "우와, 공기까지 토스트 냄새가 나잖아!");
            case WALK -> new NpcVisitGreeting("My stomach legit growled the whole walk!", "걷는 내내 배에서 진짜 꼬르륵거렸잖아!");
            case BENCH_READ -> new NpcVisitGreeting("Ooh, the sticky bun chapter is seriously good!", "우와, 시럽 빵 얘기 나오는 이 장 진짜 재밌어!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("Picture a bun as big as this bench!", "상상해 봐, 이 벤치만 한 빵이라니!");
            case FISH -> new NpcVisitGreeting("My belly's so loud the fish might hear it!", "배가 어찌나 울리는지 물고기도 듣겠어!");
            case JOG -> new NpcVisitGreeting("One jog and I'm hungry enough for a whole loaf!", "한 번 뛰고 나니 빵 한 덩이가 거뜬하잖아!");
            case WATER -> new NpcVisitGreeting("Ooh, wet mint smells just like my favorite cookies!", "우와, 물 준 민트에서 최애 쿠키 냄새가 나잖아!");
            case SOCIAL -> new NpcVisitGreeting("We talked pie crusts, and flaky wins hands down!", "파이 얘길 했는데 역시 바삭한 게 압승이야!");
        };
    }

    private static NpcVisitGreeting luna(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Records sound kinda soft in here.", "여기선 음반 소리가 은근 부드럽네.");
            case IDLE -> new NpcVisitGreeting("Chill beat in the village.", "마을 박자, 꽤 느긋하네.");
            case WALK -> new NpcVisitGreeting("My steps found a groove.", "발걸음에 은근 리듬이 붙네.");
            case BENCH_READ -> new NpcVisitGreeting("Just reading the liner notes.", "그냥 음반 속지 읽는 중이야.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("Low-key love this bench for daydreaming.", "멍때리기엔 이 벤치가 은근 좋아.");
            case FISH -> new NpcVisitGreeting("That float keeps a solid beat.", "저 찌, 박자 잘 타네.");
            case JOG -> new NpcVisitGreeting("Just ran to a bass line.", "베이스에 맞춰 좀 뛰었어.");
            case WATER -> new NpcVisitGreeting("Low hum from the watering can.", "물뿌리개에서 낮은 음이 나네.");
            case SOCIAL -> new NpcVisitGreeting("We traded tracks. Solid picks.", "곡을 주고받았어. 선곡 괜찮던데.");
        };
    }

    private static NpcVisitGreeting kyle(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Got my map out, totally stoked!", "지도만 펼쳐도 완전 신나!");
            case IDLE -> new NpcVisitGreeting("I'm so ready to hit the hills!", "언덕길 달릴 생각에 벌써 신나!");
            case WALK -> new NpcVisitGreeting("No way, I found a shortcut on my walk!", "대박, 걷다가 지름길 찾았어!");
            case BENCH_READ -> new NpcVisitGreeting("Just read about a seriously steep trail!", "방금 읽은 산행기, 경사가 장난 아냐!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("Just picturing that ridge gets me stoked!", "그 능선만 상상해도 완전 신나!");
            case FISH -> new NpcVisitGreeting("Whoa, that float totally vanished!", "우와, 찌가 순식간에 쏙 사라졌어!");
            case JOG -> new NpcVisitGreeting("Crushed that uphill run!", "오르막도 거뜬히 뛰었지!");
            case WATER -> new NpcVisitGreeting("Two cans of water, no sweat!", "물뿌리개 두 통쯤은 문제없지!");
            case SOCIAL -> new NpcVisitGreeting("Got a solid tip while swapping trail stories!", "산길 얘기하다가 완전 좋은 정보 건졌지!");
        };
    }
}
