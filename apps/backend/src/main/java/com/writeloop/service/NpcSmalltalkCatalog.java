package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Smalltalk;
import com.writeloop.dto.NpcMissionDto.SmalltalkOption;
import com.writeloop.service.NpcUserFactService.Fact;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

final class NpcSmalltalkCatalog {
    record Choice(String key, String labelKo, String labelEn, String replyEn, String replyKo, Fact fact) {
        SmalltalkOption option() {
            return new SmalltalkOption(key, labelKo, labelEn);
        }
    }

    record Prompt(String key, String promptEn, String promptKo, Choice first, Choice second) {
        Smalltalk view(boolean completed) {
            return new Smalltalk(key, promptEn, promptKo, completed, List.of(first.option(), second.option()));
        }

        Choice choice(String choiceKey) {
            if (first.key().equals(choiceKey)) return first;
            if (second.key().equals(choiceKey)) return second;
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "오늘의 수다 선택지를 골라 주세요.");
        }
    }

    // 저장된 키로 완료한 수다를 다시 열 수 있도록 기존 질문·선택지 키는 유지한다.
    private static final Map<NpcMissionCatalog, List<Prompt>> PROMPTS = Map.of(
            NpcMissionCatalog.OLIVER, List.of(
                    new Prompt("oliver_morning_drink", "Coffee or tea to start the day?",
                            "아침엔 커피를 즐기나, 차를 즐기나?",
                            new Choice("coffee", "따뜻한 커피", "Warm coffee",
                                    "I'll grind a few more beans. My cloud can wait.", "원두를 조금 더 갈아야겠군. 구름은 좀 기다리라지.",
                                    new Fact("preference", "morning_drink", "They like coffee in the morning.")),
                            new Choice("tea", "향긋한 차", "Fragrant tea",
                                    "There's a second cup in my satchel. Milk in yours?", "내 가방에 찻잔이 하나 더 있네. 우유도 좀 넣어 줄까?",
                                    new Fact("preference", "morning_drink", "They like tea in the morning."))),
                    new Prompt("oliver_cloud_shape", "That cloud above the postbox... a goose or a teapot?",
                            "우체통 위에 뜬 저 구름 말일세. 거위 같나, 주전자 같나?",
                            new Choice("goose", "거위", "A goose",
                                    "Ah, there's the beak! I mistook it for a spout.", "아, 저게 부리였군! 난 주전자 주둥이인 줄 알았네.",
                                    null),
                            new Choice("teapot", "주전자", "A teapot",
                                    "So it is. I hope it rains Earl Grey.", "그렇군. 저 구름에선 얼그레이가 내리면 좋겠네.",
                                    null)),
                    new Prompt("oliver_postcard", "Which postcards do you like getting?",
                            "자네는 어떤 엽서를 받으면 반갑나?",
                            new Choice("sketch", "손그림 엽서", "Hand-drawn ones",
                                    "Hold still, little cloud. I'm drawing you for a friend.", "구름아, 잠깐만 가만있으렴. 친구에게 널 그려 보내게.",
                                    new Fact("preference", "postcard_style", "They enjoy hand-drawn postcards.")),
                            new Choice("photo", "사진 엽서", "Photo postcards",
                                    "I've a photo of the village taken from my cloud.", "내 구름 위에서 찍은 마을 사진이 한 장 있네.",
                                    new Fact("preference", "postcard_style", "They enjoy photo postcards."))),
                    new Prompt("oliver_rest", "Shall we rest by the pond or under that willow?",
                            "연못가에서 쉴까, 저 버드나무 아래서 쉴까?",
                            new Choice("pond", "연못가에서", "By the pond",
                                    "The ducks have kept my usual bench dry. How kind.", "오리들이 내 단골 벤치를 뽀송하게 남겨 뒀군. 기특해라.",
                                    null),
                            new Choice("willow", "버드나무 아래서", "Under the willow",
                                    "Mind the branches. That one nearly posted my hat.", "가지 조심하게. 저 녀석이 내 모자를 부칠 뻔했어.",
                                    null))),
            NpcMissionCatalog.HAZEL, List.of(
                    new Prompt("hazel_herbs", "Which herb do you like to smell, mint or rosemary?",
                            "민트랑 로즈메리 중에 어떤 향을 좋아해?",
                            new Choice("mint", "민트", "Mint",
                                    "Rub this leaf gently. Even my fingers smell fresh now.", "이 잎을 살살 문질러 봐. 내 손끝에서도 벌써 상쾌한 향이 나.",
                                    new Fact("preference", "herb_scent", "They like the scent of mint.")),
                            new Choice("rosemary", "로즈메리", "Rosemary",
                                    "Close your eyes. It's a whole pine wood in one pot.", "눈 감아 봐. 화분 하나에 솔숲이 통째로 들어 있지?",
                                    new Fact("preference", "herb_scent", "They like the scent of rosemary."))),
                    new Prompt("hazel_snail", "What shall we call the snail on my watering can?",
                            "내 물뿌리개에 앉은 달팽이 이름을 뭐라고 할까?",
                            new Choice("button", "단추", "Button",
                                    "Button! You could fasten my coat with that shell.", "단추야! 네 껍데기로 내 외투를 여미면 딱이겠다.",
                                    null),
                            new Choice("puddle", "웅덩이", "Puddle",
                                    "Puddle it is. Look, a tiny wave from one feeler!", "웅덩이로 하자. 봐, 더듬이 하나로 살짝 인사하네!",
                                    null)),
                    new Prompt("hazel_flowers", "Do you like big sunflowers or tiny violets?",
                            "넌 커다란 해바라기가 좋아, 조그만 제비꽃이 좋아?",
                            new Choice("sunflower", "해바라기", "Sunflowers",
                                    "Mine grew past the fence. Even the neighbours can say hi.", "우리 해바라기는 울타리보다 커졌어. 옆집에서도 인사할 수 있어.",
                                    new Fact("preference", "favorite_flower", "They like sunflowers.")),
                            new Choice("violet", "제비꽃", "Violets",
                                    "Come closer. There's a little purple patch by your shoe.", "이리 가까이 와 봐. 네 신발 옆에 보랏빛 꽃밭이 있어.",
                                    new Fact("preference", "favorite_flower", "They like violets."))),
                    new Prompt("hazel_pot", "Stripes or spots for this little mushroom pot?",
                            "이 작은 버섯 화분에 줄무늬를 그릴까, 점을 찍을까?",
                            new Choice("stripes", "줄무늬", "Stripes",
                                    "I'll turn the pot. You hold the brush nice and still.", "내가 화분을 돌릴게. 넌 붓을 가만히 들고 있어 줘.",
                                    null),
                            new Choice("spots", "물방울무늬", "Spots",
                                    "Dip your thumb in the paint. I'll add little ones.", "엄지에 물감을 묻혀 봐. 그 옆에 작은 점은 내가 찍을게.",
                                    null))),
            NpcMissionCatalog.MILO, List.of(
                    new Prompt("milo_toast", "What's your favourite toast topping, jam or butter?",
                            "토스트에 발라 먹을 땐 잼이 좋아, 버터가 좋아?",
                            new Choice("jam", "딸기잼", "Strawberry jam",
                                    "Try the corner first! That's where the berries piled up.", "모서리부터 먹어 봐! 딸기가 거기 수북이 쌓였어.",
                                    new Fact("preference", "toast_topping", "They like strawberry jam on toast.")),
                            new Choice("butter", "버터", "Butter",
                                    "Quick, while it's hot! Look at that butter melt.", "얼른, 따뜻할 때! 버터 녹는 것 좀 봐.",
                                    new Fact("preference", "toast_topping", "They like butter on toast."))),
                    new Prompt("milo_cookies", "Soft cookies or ones that snap?",
                            "넌 말랑한 쿠키를 좋아해, 톡 부러지는 쿠키를 좋아해?",
                            new Choice("soft", "말랑한 쿠키", "Soft cookies",
                                    "Middle of the tray, then. That one's still warm!", "그럼 쟁반 한가운데 걸로 먹어. 그게 아직 따끈해!",
                                    new Fact("preference", "cookie_texture", "They like soft cookies.")),
                            new Choice("crisp", "바삭한 쿠키", "Crisp cookies",
                                    "Here, an edge piece. Hear that lovely crackle?", "자, 가장자리에서 구운 거야. 바삭 소리 들려?",
                                    new Fact("preference", "cookie_texture", "They like crisp cookies."))),
                    new Prompt("milo_bun", "Bunny ears or a curly tail for this last bun?",
                            "마지막 빵 반죽엔 토끼 귀를 붙일까, 꼬불꼬불한 꼬리를 붙일까?",
                            new Choice("ears", "토끼 귀", "Bunny ears",
                                    "One ear flopped! I think I'll leave it like that.", "한쪽 귀가 축 처졌어! 그냥 이대로 구울래.",
                                    null),
                            new Choice("tail", "꼬불꼬불 꼬리", "A curly tail",
                                    "One more twist. Oh, it looks like a sleepy piglet!", "한 번만 더 꼬자. 어, 졸고 있는 아기 돼지 같아!",
                                    null)),
                    new Prompt("milo_picnic", "Where shall we spread our picnic blanket?",
                            "우리 소풍 담요 어디에 펼칠까?",
                            new Choice("orchard", "과수원에서", "In the orchard",
                                    "Apple blossom on a sandwich! That's a fancy lunch.", "샌드위치 위에 사과꽃이 앉았어! 근사한 점심이네.",
                                    null),
                            new Choice("creek", "시냇가에서", "By the creek",
                                    "I'll weigh the corners down with these lunch boxes.", "담요 귀퉁이는 이 도시락들로 눌러 둘게.",
                                    null))),
            NpcMissionCatalog.LUNA, List.of(
                    new Prompt("luna_record", "What do you like on a quiet evening, jazz or folk?",
                            "조용한 저녁엔 재즈를 즐겨 들어, 포크를 즐겨 들어?",
                            new Choice("jazz", "재즈", "Jazz",
                                    "Hear those brushes? Like rain on the roof.", "브러시로 드럼 쓸어내는 소리 들려? 지붕에 내리는 비 같아.",
                                    new Fact("preference", "evening_music", "They enjoy jazz on quiet evenings.")),
                            new Choice("folk", "포크", "Folk",
                                    "I know this tune. Mind if I play along?", "나 이 멜로디 알아. 같이 연주해도 돼?",
                                    new Fact("preference", "evening_music", "They enjoy folk music on quiet evenings."))),
                    new Prompt("luna_stars", "Those stars by the moon. A kite or a little boat?",
                            "달 옆에 저 별들. 연 같아, 작은 배 같아?",
                            new Choice("kite", "연", "A kite",
                                    "I see the string now. It runs right down to the oak.", "이제 연줄이 보여. 저 참나무까지 쭉 이어지네.",
                                    null),
                            new Choice("boat", "작은 배", "A little boat",
                                    "Room for two, I think. The moon can be our sail.", "둘은 타겠네. 달을 돛으로 쓰면 되겠다.",
                                    null)),
                    new Prompt("luna_cinema", "Do you like old comedies or mysteries?",
                            "옛날 영화는 코미디가 좋아, 미스터리가 좋아?",
                            new Choice("comedy", "코미디", "Comedies",
                                    "This one always gets me. I'll slide the popcorn over.", "난 이걸 보면 꼭 웃게 돼. 팝콘은 네 쪽으로 밀어 둘게.",
                                    new Fact("preference", "film_genre", "They like old comedies.")),
                            new Choice("mystery", "미스터리", "Mysteries",
                                    "Keep an eye on the umbrella. That's all I'll say.", "우산을 잘 봐 둬. 딱 거기까지만 말할게.",
                                    new Fact("preference", "film_genre", "They like mystery films."))),
                    new Prompt("luna_guitar", "Hum along, or shall I play that bit again?",
                            "같이 흥얼거릴래, 아니면 그 부분 다시 들려줄까?",
                            new Choice("hum", "같이 흥얼거릴래", "I'll hum along",
                                    "There it is. Your voice fits right between the notes.", "바로 그거야. 음 사이에 네 목소리가 쏙 들어가네.",
                                    null),
                            new Choice("again", "다시 들려줘", "Play it again",
                                    "Here, a little slower. I like how the last note hangs.", "이번엔 좀 천천히. 난 마지막 음이 맴도는 게 좋아.",
                                    null))),
            NpcMissionCatalog.KYLE, List.of(
                    new Prompt("kyle_trail", "On a hike, do you prefer shady woods or open ridges?",
                            "산길에선 그늘진 숲이 좋아, 탁 트인 능선이 좋아?",
                            new Choice("woods", "그늘진 숲", "Shady woods",
                                    "Let's take the fern trail. It's cool even at noon.", "고사리 길로 가자. 거긴 한낮에도 시원해.",
                                    new Fact("preference", "trail_preference", "They prefer shady woodland trails.")),
                            new Choice("ridge", "탁 트인 능선", "Open ridges",
                                    "Up we go! You can see the whole river from that ridge.", "올라가자! 저 능선에 서면 강줄기가 한눈에 보여.",
                                    new Fact("preference", "trail_preference", "They like hiking along open ridges."))),
                    new Prompt("kyle_souvenir", "What do you keep from a trip, maps or photos?",
                            "넌 여행에서 돌아올 때 지도랑 사진 중에 뭘 간직해?",
                            new Choice("maps", "접은 지도", "Folded maps",
                                    "My oldest one still has sand tucked into the folds.", "내 제일 오래된 지도는 접힌 틈에 아직도 모래가 있어.",
                                    new Fact("preference", "travel_keepsake", "They keep maps from their travels.")),
                            new Choice("photos", "여행 사진", "Photos",
                                    "Stand by that sign. I'll get the mountain in the frame!", "저 표지판 옆에 서 봐. 산도 같이 나오게 찍어 줄게!",
                                    new Fact("preference", "travel_keepsake", "They keep photos from their travels."))),
                    new Prompt("kyle_break", "Shall we skip stones or cool our feet in the stream?",
                            "물수제비를 뜰까, 개울에 발을 담글까?",
                            new Choice("stones", "물수제비 뜨기", "Skip stones",
                                    "Try this flat one. My last stone went straight down!", "이 납작한 돌로 해 봐. 아까 내 돌은 곧장 가라앉았어!",
                                    null),
                            new Choice("feet", "발 담그기", "Cool our feet",
                                    "Ooh, that's cold! Leave your boots up here with mine.", "어우, 차갑다! 네 등산화도 내 거랑 여기 올려 둬.",
                                    null)),
                    new Prompt("kyle_camp", "Hang the lantern by the tent or beside our chairs?",
                            "등불을 텐트 옆에 걸까, 우리 의자 옆에 걸까?",
                            new Choice("tent", "텐트 옆", "By the tent",
                                    "There! Our tent looks like a little house now.", "됐다! 이제 우리 텐트가 조그만 집 같아.",
                                    null),
                            new Choice("chairs", "의자 옆", "By the chairs",
                                    "Pull up a chair. There's light to read the map by.", "의자 끌어와. 이 정도 불빛이면 지도를 읽을 수 있겠다.",
                                    null))));

    static Prompt resolve(NpcMissionCatalog npc, LocalDate date, String savedKey) {
        var prompts = PROMPTS.get(npc);
        if (savedKey == null) return prompts.get(Math.floorMod(date.toEpochDay(), prompts.size()));
        return prompts.stream().filter(prompt -> prompt.key().equals(savedKey)).findFirst().orElseThrow();
    }

    static Optional<Prompt> findByPromptKey(String key) {
        return PROMPTS.values().stream().flatMap(List::stream).filter(p -> p.key().equals(key)).findFirst();
    }

    private NpcSmalltalkCatalog() {}
}
