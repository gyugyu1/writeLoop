package com.writeloop.service;

import com.writeloop.service.NpcVisitContext.Activity;
import java.time.LocalDate;
import java.util.List;
import java.util.Objects;

record NpcVisitGreeting(String en, String ko) {
    private static final List<NpcVisitGreeting> ARTHUR = List.of(
            new NpcVisitGreeting("The grain on this oak chair is quite remarkable.", "이 참나무 의자의 결이 참으로 훌륭하군요."),
            new NpcVisitGreeting("This cedar still smells wonderful after all these years.", "이 삼나무는 세월이 지나도 향이 참 좋군요."),
            new NpcVisitGreeting("I have just finished polishing this table.", "마침 이 탁자를 다 닦았네요."),
            new NpcVisitGreeting("I am quite pleased with how this chair turned out.", "이 의자는 제법 마음에 들게 나왔군요."));
    private static final List<NpcVisitGreeting> CHLOE = List.of(
            new NpcVisitGreeting("Obsessed with this scarf and denim combo!", "이 스카프랑 데님 조합에 푹 빠졌어요!"),
            new NpcVisitGreeting("That tiny fox on the cuff is such a fun touch!", "소맷단 여우 자수가 딱 포인트예요!"),
            new NpcVisitGreeting("These yellow hats really stand out!", "노란 모자가 확 눈에 띄네요!"),
            new NpcVisitGreeting("Love how this blue button pulls it all together!", "파란 단추 하나로 코디가 딱 완성됐어요!"));
    private static final List<NpcVisitGreeting> LEO = List.of(
            new NpcVisitGreeting("Hey there, I just tried a new cut on this wig!", "어서 와요, 이 가발에 새 스타일을 시도해 봤어요!"),
            new NpcVisitGreeting("I finally found my favorite comb!", "드디어 제가 아끼는 빗을 찾았어요!"),
            new NpcVisitGreeting("I just learned a new way to braid hair!", "머리 땋는 법을 하나 더 배웠어요!"),
            new NpcVisitGreeting("These new scissors are so easy to use!", "새 가위가 손에 딱 맞는데요!"));
    private static final List<NpcVisitGreeting> CELINE = List.of(
            new NpcVisitGreeting("How lovely this rose shade looks by the window.", "창가에서 보니 이 장밋빛이 참 곱네요."),
            new NpcVisitGreeting("There's just a hint of lilac in this grey.", "이 회색엔 연보랏빛이 살짝 감도네요."),
            new NpcVisitGreeting("These brushes feel so soft after a wash.", "씻고 나니 브러시가 참 보드랍네요."),
            new NpcVisitGreeting("I do like this warm shade of beige.", "이 따뜻한 베이지색이 참 마음에 드네요."));
    private static final List<NpcVisitGreeting> BRUNO = List.of(
            new NpcVisitGreeting("Just finished the floor plan.", "방금 평면도를 다 그렸네요."),
            new NpcVisitGreeting("This old pencil still does the trick.", "이 낡은 연필도 아직 쓸 만하네요."),
            new NpcVisitGreeting("That doorway needs to be wider.", "저 문은 좀 더 넓혀야겠네요."),
            new NpcVisitGreeting("The roof fits now.", "이제 지붕이 딱 맞네요."));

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
                case OLIVER -> new NpcVisitGreeting("The village looks rather lovely in the snow.", "눈 내리는 마을 풍경이 참 좋네.");
                case HAZEL -> new NpcVisitGreeting("Aw, I hope you're staying warm in this snow.", "어머, 눈 오는데 따뜻하게 입고 다녀.");
                case MILO -> new NpcVisitGreeting("Ooh, look how big those snowflakes are!", "우와, 눈송이가 진짜 크잖아!");
                case LUNA -> new NpcVisitGreeting("Snow makes it kinda quiet.", "눈 오니까 은근 조용하네.");
                case KYLE -> new NpcVisitGreeting("Whoa, check out those huge footprints in the snow!", "대박, 눈에 찍힌 큼직한 발자국 좀 봐!");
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
            case null -> new NpcVisitGreeting("I was just catching up on my letters.", "마침 밀린 편지를 쓰던 참이네.");
            case IDLE -> new NpcVisitGreeting("It's rather nice to be out for a bit.", "잠깐 바깥바람을 쐬니 참 좋네.");
            case WALK -> new NpcVisitGreeting("The long way round is rather lovely.", "빙 돌아가는 길도 제법 좋더군.");
            case BENCH_READ -> new NpcVisitGreeting("I've lost my place in this book, I'm afraid.", "책을 어디까지 읽었는지 그만 잊었네.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I quite enjoy sitting here doing nothing.", "여기 가만히 앉아 있는 것도 제법 좋네.");
            case FISH -> new NpcVisitGreeting("Not a single bite so far, I'm afraid.", "아직 한 번도 입질이 없네.");
            case JOG -> new NpcVisitGreeting("A short jog was quite enough for me.", "난 잠깐 뛰는 걸로 충분하더군.");
            case WATER -> new NpcVisitGreeting("The soil was rather dry, so I gave it a good soak.", "흙이 제법 말랐길래 물을 듬뿍 줬네.");
            case SOCIAL -> new NpcVisitGreeting("I had a lovely chat with a neighbour just now.", "방금 이웃과 즐겁게 얘기를 나눴네.");
        };
    }

    private static NpcVisitGreeting hazel(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Aw, my fern's got a new leaf.", "어머, 고사리에 새 잎이 났구나.");
            case IDLE -> new NpcVisitGreeting("Aw, it's so nice to see you out here.", "어머, 여기서 만나니 참 반갑다.");
            case WALK -> new NpcVisitGreeting("A little walk always helps me relax.", "살살 걷다 보면 마음이 편해지더라구.");
            case BENCH_READ -> new NpcVisitGreeting("I'm taking my time with this book.", "이 책은 천천히 읽고 있어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("It's so peaceful just sitting here.", "여기 앉아 있으니 마음이 참 편해.");
            case FISH -> new NpcVisitGreeting("I find it so relaxing to watch the float.", "찌를 가만히 보고 있으면 마음이 편해지더라구.");
            case JOG -> new NpcVisitGreeting("A little jog did me good.", "살살 뛰니까 몸이 좀 풀리더라구.");
            case WATER -> new NpcVisitGreeting("Aw, these flowers really needed some water.", "어머, 꽃에 물 줄 때가 됐구나.");
            case SOCIAL -> new NpcVisitGreeting("It was so sweet of my neighbour to ask how I was.", "이웃이 안부를 물어 줘서 참 고맙더라구.");
        };
    }

    private static NpcVisitGreeting milo(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Ooh, my bread just came out of the oven!", "우와, 방금 빵이 다 구워졌어!");
            case IDLE -> new NpcVisitGreeting("Ooh, I'm so glad I ran into you!", "우와, 여기서 만나다니 진짜 반갑잖아!");
            case WALK -> new NpcVisitGreeting("I walked way farther than I meant to!", "걷다 보니 생각보다 훨씬 멀리 왔잖아!");
            case BENCH_READ -> new NpcVisitGreeting("Ooh, I can't put this book down!", "우와, 이 책 진짜 재밌어서 못 놓겠어!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("I almost fell asleep on this bench!", "나 이 벤치에서 깜빡 잠들 뻔했잖아!");
            case FISH -> new NpcVisitGreeting("Ooh, I just got a bite!", "우와, 방금 입질이 왔어!");
            case JOG -> new NpcVisitGreeting("I ran the whole way without stopping!", "나 한 번도 안 쉬고 끝까지 뛰었잖아!");
            case WATER -> new NpcVisitGreeting("Oops, I got water all over my shoes!", "앗, 물 주다가 신발이 다 젖었잖아!");
            case SOCIAL -> new NpcVisitGreeting("My neighbor just told me the funniest joke!", "방금 이웃이 농담했는데 진짜 웃겼어!");
        };
    }

    private static NpcVisitGreeting luna(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Found an old record I thought I'd lost.", "잃어버린 줄 알았던 음반을 찾았어.");
            case IDLE -> new NpcVisitGreeting("Kinda quiet in the village.", "마을이 꽤 조용하네.");
            case WALK -> new NpcVisitGreeting("Just out for a walk.", "그냥 좀 걷는 중이야.");
            case BENCH_READ -> new NpcVisitGreeting("Still reading the same page.", "아직도 같은 쪽 읽고 있어.");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("Low-key love this bench for daydreaming.", "멍때리기엔 이 벤치가 은근 좋아.");
            case FISH -> new NpcVisitGreeting("That float hasn't moved once.", "찌가 한 번도 안 움직이네.");
            case JOG -> new NpcVisitGreeting("Just ran a lap.", "한 바퀴 뛰고 왔어.");
            case WATER -> new NpcVisitGreeting("This watering can's kinda heavy.", "이 물뿌리개 은근 무겁네.");
            case SOCIAL -> new NpcVisitGreeting("Just had a good chat.", "방금 나눈 얘기 꽤 괜찮았어.");
        };
    }

    private static NpcVisitGreeting kyle(Activity scene) {
        return switch (scene) {
            case null -> new NpcVisitGreeting("Just found my old map!", "대박, 예전에 쓰던 지도 찾았어!");
            case IDLE -> new NpcVisitGreeting("Feels awesome to get outside!", "밖에 나오니까 완전 좋다!");
            case WALK -> new NpcVisitGreeting("No way, I found a shortcut on my walk!", "대박, 걷다가 지름길 찾았어!");
            case BENCH_READ -> new NpcVisitGreeting("This book is way better than I expected!", "이 책 생각보다 완전 재밌어!");
            case BENCH_DAYDREAM -> new NpcVisitGreeting("Whoa, I totally zoned out there!", "와, 잠깐 완전 멍때렸네!");
            case FISH -> new NpcVisitGreeting("Whoa, that float just went under!", "우와, 방금 찌가 쏙 들어갔어!");
            case JOG -> new NpcVisitGreeting("Crushed that uphill run!", "오르막도 거뜬히 뛰었지!");
            case WATER -> new NpcVisitGreeting("Two cans of water, no sweat!", "물뿌리개 두 통쯤은 문제없지!");
            case SOCIAL -> new NpcVisitGreeting("Just heard an awesome story from my neighbor!", "방금 이웃한테 끝내주는 얘길 들었어!");
        };
    }
}
