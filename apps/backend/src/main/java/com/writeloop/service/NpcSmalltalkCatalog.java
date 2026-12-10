package com.writeloop.service;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.writeloop.dto.NpcMissionDto.Smalltalk;
import com.writeloop.dto.NpcMissionDto.SmalltalkOption;
import com.writeloop.service.NpcUserFactService.Fact;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static com.writeloop.service.StoryletSelector.Field.*;

final class NpcSmalltalkCatalog {
    record Choice(String key, String labelKo, String labelEn, String replyEn, String replyKo,
                  @JsonIgnoreProperties({"importance", "contextTags"}) Fact fact) {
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
                            "아침엔 커피가 좋아, 아니면 차가 좋아?",
                            new Choice("coffee", "따뜻한 커피", "Warm coffee",
                                    "Hmm, grinding beans seems to slow the morning down.", "원두를 갈다 보면 아침이 조금 천천히 가는 것 같더라.",
                                    new Fact("preference", "morning_drink", "They like coffee in the morning.")),
                            new Choice("tea", "향긋한 차", "Fragrant tea",
                                    "Hmm, I like mine with milk. How do you take yours?", "난 우유를 조금 넣는 게 좋더라. 넌 어떻게 마셔?",
                                    new Fact("preference", "morning_drink", "They like tea in the morning."))),
                    new Prompt("oliver_cloud_shape", "That cloud above the postbox... a goose or a teapot?",
                            "우체통 위 저 구름, 거위 같아? 아니면 주전자 같아?",
                            new Choice("goose", "거위", "A goose",
                                    "Ah, there's the beak! I mistook it for a spout.", "아, 저게 부리였구나! 난 주전자 주둥이인 줄 알았어.",
                                    null),
                            new Choice("teapot", "주전자", "A teapot",
                                    "So it is. I hope it rains Earl Grey.", "그러게. 저 구름에선 얼그레이가 내릴지도 몰라.",
                                    null)),
                    new Prompt("oliver_postcard", "Which postcards do you like getting?",
                            "넌 어떤 엽서를 받으면 반가워?",
                            new Choice("sketch", "손그림 엽서", "Hand-drawn ones",
                                    "Hold still, little cloud. I'm drawing you for a friend.", "구름아, 잠깐만 가만있으렴. 친구에게 네 모습을 그려 보내고 싶어.",
                                    new Fact("preference", "postcard_style", "They enjoy hand-drawn postcards.")),
                            new Choice("photo", "사진 엽서", "Photo postcards",
                                    "I've a photo of the village taken from my cloud.", "내 구름 위에서 찍은 마을 사진이 한 장 있어.",
                                    new Fact("preference", "postcard_style", "They enjoy photo postcards."))),
                    new Prompt("oliver_rest", "Where do you like to rest, by water or under a tree?",
                            "쉬기엔 연못가가 좋아, 버드나무 그늘이 좋아?",
                            new Choice("pond", "연못가에서", "By the pond",
                                    "The ducks have kept my usual bench dry. How kind.", "오리들이 내 단골 벤치를 뽀송하게 남겨 뒀더라. 참 다정하지?",
                                    null),
                            new Choice("willow", "버드나무 아래서", "Under the willow",
                                    "A willow branch once lifted my hat clean off.", "버드나무 가지가 슬쩍 내 모자를 벗긴 적도 있어.",
                                    null))),
            NpcMissionCatalog.HAZEL, List.of(
                    new Prompt("hazel_herbs", "Which herb do you like to smell, mint or rosemary?",
                            "민트랑 로즈메리 중에 어떤 향을 좋아해?",
                            new Choice("mint", "민트", "Mint",
                                    "Even my fingers smell fresh after touching mint.", "민트 잎을 살짝 만지면 손끝까지 상쾌해지더라구.",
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
                                    "They make the sweetest little purple patches.", "제비꽃이 옹기종기 모이면 작은 보랏빛 꽃밭 같더라구.",
                                    new Fact("preference", "favorite_flower", "They like violets."))),
                    new Prompt("hazel_pot", "Stripes or spots for this little mushroom pot?",
                            "이 작은 버섯 화분에 줄무늬를 그릴까, 점을 찍을까?",
                            new Choice("stripes", "줄무늬", "Stripes",
                                    "I like painting stripes like little blades of grass.", "줄무늬를 그리면 풀잎이 돋아난 것 같더라구.",
                                    null),
                            new Choice("spots", "물방울무늬", "Spots",
                                    "Oh, tiny spots look just like seeds!", "작은 점을 콕콕 찍으면 꼭 씨앗 같겠어!",
                                    null))),
            NpcMissionCatalog.MILO, List.of(
                    new Prompt("milo_toast", "What's your favourite toast topping, jam or butter?",
                            "토스트에 발라 먹을 땐 잼이 좋아, 버터가 좋아?",
                            new Choice("jam", "딸기잼", "Strawberry jam",
                                    "Ooh, I love the corner where the berries pile up!", "딸기가 수북이 쌓인 모서리, 난 거기가 완전 좋아!",
                                    new Fact("preference", "toast_topping", "They like strawberry jam on toast.")),
                            new Choice("butter", "버터", "Butter",
                                    "Whoa, melting butter smells amazing on toast!", "우와, 토스트 위에서 버터 녹는 냄새는 진짜 대박이야!",
                                    new Fact("preference", "toast_topping", "They like butter on toast."))),
                    new Prompt("milo_cookies", "Soft cookies or ones that snap?",
                            "넌 말랑한 쿠키를 좋아해, 톡 부러지는 쿠키를 좋아해?",
                            new Choice("soft", "말랑한 쿠키", "Soft cookies",
                                    "The middle ones stay softest. Serious cookie wisdom!", "가운데서 구운 게 제일 말랑해. 이건 내 쿠키 비법이야!",
                                    new Fact("preference", "cookie_texture", "They like soft cookies.")),
                            new Choice("crisp", "바삭한 쿠키", "Crisp cookies",
                                    "Ooh, the edge pieces make the loudest crunch!", "가장자리 쿠키는 한 입만 베어도 와작! 소리부터 대박이야!",
                                    new Fact("preference", "cookie_texture", "They like crisp cookies."))),
                    new Prompt("milo_bun", "Bunny ears or a curly tail for this last bun?",
                            "마지막 빵 반죽엔 토끼 귀를 붙일까, 꼬불꼬불한 꼬리를 붙일까?",
                            new Choice("ears", "토끼 귀", "Bunny ears",
                                    "One ear flopped! I think I'll leave it like that.", "한쪽 귀가 축 처졌어! 그냥 이대로 구울래.",
                                    null),
                            new Choice("tail", "꼬불꼬불 꼬리", "A curly tail",
                                    "One more twist. Oh, it looks like a sleepy piglet!", "한 번만 더 꼬자. 어, 졸고 있는 아기 돼지 같아!",
                                    null)),
                    new Prompt("milo_picnic", "Which picnic spot do you like best?",
                            "소풍 가면 어디서 먹는 게 제일 좋아?",
                            new Choice("orchard", "과수원에서", "In the orchard",
                                    "Apple blossom on a sandwich! That's a fancy lunch.", "샌드위치 위에 사과꽃이 앉았어! 근사한 점심이네.",
                                    null),
                            new Choice("creek", "시냇가에서", "By the creek",
                                    "Ooh, a creek makes a great soundtrack for lunch!", "시냇물 소리 들으면 평범한 도시락도 완전 맛있잖아!",
                                    null))),
            NpcMissionCatalog.LUNA, List.of(
                    new Prompt("luna_record", "What do you like on a quiet evening, jazz or folk?",
                            "조용한 저녁엔 재즈를 즐겨 들어, 포크를 즐겨 들어?",
                            new Choice("jazz", "재즈", "Jazz",
                                    "Hear those brushes? Like rain on the roof.", "브러시로 드럼 쓸어내는 소리 들려? 지붕에 내리는 비 같아.",
                                    new Fact("preference", "evening_music", "They enjoy jazz on quiet evenings.")),
                            new Choice("folk", "포크", "Folk",
                                    "Kind of feels like an old friend, that tune.", "그 멜로디는 오랜 친구 같은 느낌이야.",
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
                                    "That last scene still makes me laugh.", "마지막 장면은 다시 봐도 웃음이 나.",
                                    new Fact("preference", "film_genre", "They like old comedies.")),
                            new Choice("mystery", "미스터리", "Mysteries",
                                    "Keep an eye on the umbrella. That's all I'll say.", "우산을 잘 봐 둬. 딱 거기까지만 말할게.",
                                    new Fact("preference", "film_genre", "They like mystery films."))),
                    new Prompt("luna_guitar", "When a tune sticks, do you hum it or play it again?",
                            "귀에 맴도는 곡은 흥얼거리는 편이야, 다시 듣는 편이야?",
                            new Choice("hum", "흥얼거리는 편", "I hum it",
                                    "Same. Some tunes are just made for humming.", "나도 그래. 흥얼거리기 딱 좋은 곡이 있잖아.",
                                    null),
                            new Choice("again", "다시 듣는 편", "I play it again",
                                    "I replay the ending. I like how the last note hangs.", "난 끝부분을 다시 들어. 마지막 음이 맴도는 게 좋거든.",
                                    null))),
            NpcMissionCatalog.KYLE, List.of(
                    new Prompt("kyle_trail", "On a hike, do you prefer shady woods or open ridges?",
                            "산길에선 그늘진 숲이 좋아, 탁 트인 능선이 좋아?",
                            new Choice("woods", "그늘진 숲", "Shady woods",
                                    "No joke, the fern trail stays cool even at noon!", "고사리 길은 한낮에도 시원해. 달리기엔 최고지!",
                                    new Fact("preference", "trail_preference", "They prefer shady woodland trails.")),
                            new Choice("ridge", "탁 트인 능선", "Open ridges",
                                    "Hey, you can see the whole river from that ridge!", "저 능선에선 강줄기가 한눈에 보여. 속이 뻥 뚫려!",
                                    new Fact("preference", "trail_preference", "They like hiking along open ridges."))),
                    new Prompt("kyle_souvenir", "What do you keep from a trip, maps or photos?",
                            "넌 여행에서 돌아올 때 지도랑 사진 중에 뭘 간직해?",
                            new Choice("maps", "접은 지도", "Folded maps",
                                    "My oldest one still has sand tucked into the folds.", "내 제일 오래된 지도는 접힌 틈에 아직도 모래가 있어.",
                                    new Fact("preference", "travel_keepsake", "They keep maps from their travels.")),
                            new Choice("photos", "여행 사진", "Photos",
                                    "My favorite shots have a mountain in the frame!", "난 사진에 산이 꼭 나오게 찍어. 능선이 멋지잖아!",
                                    new Fact("preference", "travel_keepsake", "They keep photos from their travels."))),
                    new Prompt("kyle_break", "At a stream, do you skip stones or cool your feet?",
                            "개울에 가면 물수제비를 떠, 발을 담가?",
                            new Choice("stones", "물수제비 뜨기", "Skip stones",
                                    "Flat stones are best. My last one went straight down!", "납작한 돌이 최고지! 아까 내가 던진 건 퐁당 가라앉았지만!",
                                    null),
                            new Choice("feet", "발 담그기", "Cool our feet",
                                    "Ice-cold water after a hike? The best!", "산길 달리고 찬물에 발 담그면 진짜 최고지!",
                                    null)),
                    new Prompt("kyle_camp", "Where do you like a camp lantern, by the tent or the chairs?",
                            "캠핑 등불은 텐트 옆이 좋아, 의자 옆이 좋아?",
                            new Choice("tent", "텐트 옆", "By the tent",
                                    "A lit tent looks like a tiny house!", "텐트에 불이 켜지면 작은 집 같아!",
                                    null),
                            new Choice("chairs", "의자 옆", "By the chairs",
                                    "Perfect for reading a map after dark!", "해 진 뒤 의자에 앉아 지도 보기엔 딱이지!",
                                    null))),
            NpcMissionCatalog.ARTHUR, List.of(
                    new Prompt("arthur_taste", "Rounded edges or straight lines for a table?", "탁자 모서리는 둥근 게 좋으세요, 반듯한 게 좋으세요?",
                            new Choice("round", "둥근 모서리", "Rounded edges",
                                    "A soft edge feels good under the palm.", "둥근 모서리는 손에 닿는 느낌이 참 편해요.", null),
                            new Choice("straight", "반듯한 선", "Straight lines",
                                    "A clean line brings out the grain.", "반듯한 선을 따라 나뭇결이 잘 보여요.", null)),
                    new Prompt("arthur_shavings", "Do these wood shavings look like ribbons or curls?",
                            "이 대팻밥은 리본 같으세요, 곱슬머리 같으세요?",
                            new Choice("ribbons", "리본", "Ribbons",
                                    "I see it too. That long strip just needs a bow.", "그러네요. 긴 가닥을 묶으면 꼭 리본이겠어요.", null),
                            new Choice("curls", "곱슬머리", "Curls",
                                    "That little spiral could be a doll's fringe.", "돌돌 말린 게 꼭 인형 앞머리 같아요.", null)),
                    new Prompt("arthur_sounds", "Which workshop sound do you like, tapping or sanding?",
                            "작업장에선 톡톡 두드리는 소리와 사각대는 사포 소리 중 뭐가 좋으세요?",
                            new Choice("taps", "톡톡 두드리는 소리", "Tapping",
                                    "My mallet makes a little tune on the pegs.", "나무못을 두드리다 보면 작은 가락이 생겨요.", null),
                            new Choice("sanding", "사각대는 소리", "Sanding",
                                    "It gets quieter as the wood gets smoother.", "나무가 매끈해질수록 소리도 잦아들어요.", null)),
                    new Prompt("arthur_knob", "A brass knob or a painted one for this drawer?",
                            "서랍 손잡이는 황동이 좋으세요, 색을 칠한 게 좋으세요?",
                            new Choice("brass", "황동 손잡이", "Brass",
                                    "Old brass has such a mellow glow.", "오래된 황동은 빛이 참 은은해요.", null),
                            new Choice("paint", "색칠한 손잡이", "A painted knob",
                                    "One spot of blue can wake up a whole drawer.", "파란 점 하나만 있어도 서랍이 산뜻해 보여요.", null))),
            NpcMissionCatalog.CHLOE, List.of(
                    new Prompt("chloe_taste", "Stripes or dots for a scarf?", "스카프에는 줄무늬가 좋으세요, 물방울무늬가 좋으세요?",
                            new Choice("stripes", "줄무늬", "Stripes",
                                    "A stripe peeking out of a collar is so crisp.", "옷깃 사이로 보이는 줄무늬가 참 산뜻해요.", null),
                            new Choice("dots", "물방울무늬", "Dots",
                                    "Little dots make a plain coat feel playful.", "작은 물방울무늬가 수수한 코트에 생기를 줘요.", null)),
                    new Prompt("chloe_buttons", "Shell buttons or wooden ones on a cardigan?",
                            "카디건 단추는 자개랑 나무 중에 어느 쪽이 좋으세요?",
                            new Choice("shell", "자개 단추", "Shell buttons",
                                    "They flash a little pink when you turn.", "몸을 돌릴 때마다 분홍빛이 살짝 돌아요.", null),
                            new Choice("wood", "나무 단추", "Wooden buttons",
                                    "Wood looks cosy against a chunky knit.", "도톰한 니트에 나무 단추를 달면 포근해 보여요.", null)),
                    new Prompt("chloe_display", "Fold the sleeves up or leave them long on the mannequin?",
                            "마네킹 셔츠 소매는 접을까요, 길게 둘까요?",
                            new Choice("fold", "접은 소매", "Fold them up",
                                    "A folded cuff lets the lining peek out.", "소매를 접으니 안감이 살짝 보여요.", null),
                            new Choice("long", "긴 소매", "Leave them long",
                                    "I like that long line from shoulder to wrist.", "어깨에서 손목까지 이어지는 선이 예뻐요.", null)),
                    new Prompt("chloe_pin", "A bird pin or a leaf pin for this hat?",
                            "이 모자에는 새 모양 브로치와 잎사귀 브로치 중 뭐가 어울릴까요?",
                            new Choice("bird", "새 브로치", "A bird pin",
                                    "It looks like a sparrow perched on the brim.", "참새 한 마리가 챙에 앉은 것 같아요.", null),
                            new Choice("leaf", "잎사귀 브로치", "A leaf pin",
                                    "That little leaf looks lovely against the felt.", "작은 잎사귀가 펠트랑 참 잘 어울려요.", null))),
            NpcMissionCatalog.LEO, List.of(
                    new Prompt("leo_taste", "A side part or a centre part?", "옆가르마와 가운데 가르마 중 어느 쪽이 좋으세요?",
                            new Choice("side", "옆가르마", "Side part",
                                    "I love how that sweeps the fringe aside.", "앞머리가 옆으로 자연스럽게 흐르는 게 예뻐요.", null),
                            new Choice("centre", "가운데 가르마", "Centre part",
                                    "That frames the face so neatly.", "얼굴 양옆으로 머리카락이 단정하게 떨어져요.", null)),
                    new Prompt("leo_music", "Jazz or pop in the salon today?",
                            "오늘 미용실에선 재즈랑 팝 중에 뭐가 듣고 싶으세요?",
                            new Choice("jazz", "재즈", "Jazz",
                                    "A little piano suits a quiet trim.", "잔잔한 피아노가 차분히 머리 다듬는 시간에 어울려요.", null),
                            new Choice("pop", "팝", "Pop",
                                    "My feet always tap along to a catchy chorus.", "신나는 후렴이 나오면 저도 발로 박자를 맞춰요.", null)),
                    new Prompt("leo_clip", "A star clip or a daisy clip for this braid?",
                            "이 땋은 머리에는 별 핀이랑 데이지 핀 중에 뭐가 어울릴까요?",
                            new Choice("star", "별 핀", "A star clip",
                                    "The silver star glints when you turn your head.", "고개를 돌리면 은빛 별이 반짝여요.", null),
                            new Choice("daisy", "데이지 핀", "A daisy clip",
                                    "White petals look sweet tucked into a braid.", "땋은 머리 사이에 하얀 꽃잎이 보이면 참 귀여워요.", null)),
                    new Prompt("leo_mirror", "A round mirror or an oval one for the salon wall?",
                            "미용실 벽에는 동그란 거울과 타원형 거울 중 뭐가 어울릴까요?",
                            new Choice("round", "동그란 거울", "Round",
                                    "It reminds me of a big soap bubble.", "커다란 비눗방울이 떠오르네요.", null),
                            new Choice("oval", "타원형 거울", "Oval",
                                    "An oval leaves room to see the tips of long hair.", "세로로 긴 거울은 긴 머리 끝까지 잘 보여요.", null))),
            NpcMissionCatalog.CELINE, List.of(
                    new Prompt("celine_taste", "Peach or plum for a lip tint?", "입술에는 복숭앗빛과 자두빛 중 어느 쪽이 좋으세요?",
                            new Choice("peach", "복숭앗빛", "Peach",
                                    "A sheer peach catches the morning light.", "맑은 복숭앗빛은 아침 햇살을 머금은 듯해요.", null),
                            new Choice("plum", "자두빛", "Plum",
                                    "Plum brings such depth to a soft look.", "자두빛이 부드러운 화장에 깊이를 더해 줘요.", null)),
                    new Prompt("celine_case", "A clasp or a zip for a little makeup bag?",
                            "작은 화장품 가방에는 똑딱이랑 지퍼 중 뭐가 편하세요?",
                            new Choice("clasp", "똑딱이", "A clasp",
                                    "I love that tiny click when it shuts.", "닫힐 때 작게 딸깍하는 소리가 좋아요.", null),
                            new Choice("zip", "지퍼", "A zip",
                                    "A wide zip makes every pencil easy to spot.", "지퍼가 넓게 열리면 펜슬이 한눈에 보여요.", null)),
                    new Prompt("celine_swatch", "Swatches in rows or in a fan on a sample card?",
                            "색상표의 견본은 줄지어 놓을까요, 부채꼴로 펼칠까요?",
                            new Choice("rows", "줄지어 놓기", "In rows",
                                    "Side by side, the warm tones really stand out.", "나란히 놓으니 따뜻한 색이 또렷이 보여요.", null),
                            new Choice("fan", "부채꼴로 펼치기", "In a fan",
                                    "They look like petals around a flower.", "빛깔이 모이니 꽃잎을 펼쳐 놓은 것 같아요.", null)),
                    new Prompt("celine_name", "Would you name this pale pink Seashell or First Light?",
                            "이 연분홍빛에 조개껍데기와 첫 햇살 중 어떤 이름이 어울릴까요?",
                            new Choice("shell", "조개껍데기", "Seashell",
                                    "It does have that pearly glow inside a shell.", "조개 안쪽처럼 진주 빛이 은은하게 돌아요.", null),
                            new Choice("light", "첫 햇살", "First Light",
                                    "I can picture a pink line across a pale sky.", "옅은 하늘에 분홍빛이 한 줄 번지는 모습이 떠올라요.", null))),
            NpcMissionCatalog.BRUNO, List.of(
                    new Prompt("bruno_taste", "A wide porch or a cosy alcove?", "넓은 현관과 아늑한 벽감 중 어디가 더 좋으세요?",
                            new Choice("porch", "넓은 현관", "Wide porch",
                                    "A broad entrance leaves room for a bench.", "현관이 넓으면 벤치 하나 놓을 자리가 생겨요.", null),
                            new Choice("alcove", "아늑한 벽감", "Cosy alcove",
                                    "A recessed seat makes a snug reading spot.", "벽을 따라 자리를 내면 아늑한 독서 공간이 돼요.", null)),
                    new Prompt("bruno_roof", "Slate or red tiles for a cottage roof?",
                            "작은 집 지붕은 회색 돌기와와 붉은 기와 중 뭐가 좋으세요?",
                            new Choice("slate", "회색 돌기와", "Slate",
                                    "Slate turns a deep grey in the rain.", "돌기와는 비에 젖으면 짙은 회색이 돼요.", null),
                            new Choice("tiles", "붉은 기와", "Red tiles",
                                    "Red tiles look warm even on a cloudy day.", "붉은 기와는 흐린 날에도 따뜻해 보여요.", null)),
                    new Prompt("bruno_path", "Should a garden path curve or run straight?",
                            "정원 길은 굽이진 게 좋으세요, 곧게 뻗은 게 좋으세요?",
                            new Choice("curve", "굽이진 길", "A winding path",
                                    "A bend can hide a whole patch of flowers.", "모퉁이 뒤에 꽃밭이 숨어 있을 수도 있어요.", null),
                            new Choice("straight", "곧게 뻗은 길", "A straight path",
                                    "You can see the gate from the very first step.", "첫걸음부터 저 끝 대문이 보이겠어요.", null)),
                    new Prompt("bruno_model", "Cardboard or clay for a tiny model house?",
                            "작은 집 모형은 두꺼운 종이와 찰흙 중 뭘로 만들면 좋을까요?",
                            new Choice("card", "두꺼운 종이", "Cardboard",
                                    "A neat fold makes a surprisingly sturdy wall.", "반듯하게 접으면 제법 튼튼한 벽이 돼요.", null),
                            new Choice("clay", "찰흙", "Clay",
                                    "I like the thumbprints on little clay chimneys.", "찰흙 굴뚝에 남는 작은 손자국이 좋아요.", null))));

    static StoryletSelector.Condition condition(String key) {
        var any = StoryletSelector.Condition.ANY;
        return switch (key) {
            case "luna_stars" -> any.with(LOCATIONS, "VILLAGE").with(WEATHER, "CLEAR").with(TIME_SLOTS, "NIGHT");
            case "oliver_cloud_shape" -> any.with(PLACE_TAGS, "MAILBOX").with(WEATHER, "CLOUDY")
                    .with(TIME_SLOTS, "MORNING", "DAY");
            case "oliver_morning_drink" -> any.with(TIME_SLOTS, "MORNING");
            case "luna_record" -> any.with(LOCATIONS, "HOME").with(TIME_SLOTS, "EVENING", "NIGHT");
            case "hazel_snail" -> any.with(ACTIVITIES, "WATER");
            case "hazel_pot", "milo_bun" -> any.with(LOCATIONS, "HOME");
            case "kyle_break" -> any.with(PLACE_TAGS, "WATERFRONT");
            // Shop NPCs only speak in shops, so all their prompts share the same LRU rotation.
            // Preferences, remembered scenes and seasonal DB additions have no required scene.
            default -> any;
        };
    }

    static Prompt neutral(NpcMissionCatalog npc) {
        String key = switch (npc) {
            case OLIVER -> "oliver_postcard";
            case HAZEL -> "hazel_flowers";
            case MILO -> "milo_toast";
            case LUNA -> "luna_guitar";
            case KYLE -> "kyle_souvenir";
            default -> npc.id + "_taste";
        };
        return findByPromptKey(key).orElseThrow();
    }

    static Prompt resolve(NpcMissionCatalog npc, LocalDate date, String savedKey) {
        var prompts = PROMPTS.get(npc);
        if (savedKey == null) return prompts.get(Math.floorMod(date.toEpochDay(), prompts.size()));
        return prompts.stream().filter(prompt -> prompt.key().equals(savedKey)).findFirst().orElseThrow();
    }

    static Optional<Prompt> findByPromptKey(String key) {
        return PROMPTS.values().stream().flatMap(List::stream).filter(p -> p.key().equals(key)).findFirst();
    }

    record PublicChoice(Fact fact, String gossipKey, String newsKo) {}

    // Only these authored prompt/choice pairs may cross a resident boundary.
    static Optional<PublicChoice> publicChoice(NpcMissionCatalog npc, String gossipKey, Fact input) {
        if (gossipKey == null || input == null || npc.isShop()) return Optional.empty();
        var tags = switch (gossipKey) {
            case "oliver_morning_drink/coffee", "oliver_morning_drink/tea" -> List.of("morning", "food");
            case "oliver_postcard/sketch", "oliver_postcard/photo" -> List.of("mail", "craft");
            case "hazel_herbs/mint", "hazel_herbs/rosemary", "hazel_flowers/sunflower",
                    "hazel_flowers/violet" -> List.of("nature", "gardening");
            case "milo_toast/jam", "milo_toast/butter", "milo_cookies/soft", "milo_cookies/crisp" -> List.of("food", "baking");
            case "luna_record/jazz", "luna_record/folk" -> List.of("evening", "music");
            case "luna_cinema/comedy", "luna_cinema/mystery" -> List.of("film");
            case "kyle_trail/woods", "kyle_trail/ridge" -> List.of("outdoors", "nature", "walk");
            case "kyle_souvenir/maps", "kyle_souvenir/photos" -> List.of("travel");
            default -> List.<String>of();
        };
        if (tags.isEmpty()) return Optional.empty();
        var keys = gossipKey.split("/");
        var actual = Fact.normalized(input.category(), input.factKey(), input.factText());
        return PROMPTS.get(npc).stream().filter(prompt -> prompt.key().equals(keys[0]))
                .map(prompt -> prompt.choice(keys[1])).filter(choice -> choice.fact().equals(actual))
                .map(choice -> new PublicChoice(new Fact(actual.category(), actual.factKey(), actual.factText(),
                        actual.importance(), tags), gossipKey, "네 취향을 들려줬어. “" + choice.fact().factText() + "”"))
                .findFirst();
    }

    private NpcSmalltalkCatalog() {}
}
