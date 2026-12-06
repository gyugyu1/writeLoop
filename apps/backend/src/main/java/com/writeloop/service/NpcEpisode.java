package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Episode;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import com.writeloop.dto.VillageNotebookDto.EpisodeEntry;
import com.writeloop.service.NpcMissionCatalog.Mission;

import java.util.List;

enum NpcEpisode {
    LOST_LETTER(NpcMissionCatalog.OLIVER, "lost-letter", "달빛 우체통의 편지",
            new Day("주소가 번진 봉투에 별 그림 하나가 남았대.", "번진 주소", "봉투에 그려진 별과 비슷한 곳을 추천해 주세요.",
                    "The address has washed away. Where have you seen a star like this one?", "주소가 번졌네. 이런 별을 어디서 본 적 있나?",
                    new SuggestedPhraseHint("I've seen one at…", "…에서 그런 별을 본 적 있어."), new SuggestedPhraseHint("Let's try…", "…에 가 보자."), "별 그림을 따라가면 누가 기다릴까요?"),
            new Day("봉투에서 본 별이 어느 집 문패에도 그려져 있더래.", "별 모양 문패", "별 문패가 달린 집에서 편지 주인을 찾는 질문을 해 보세요.",
                    "There's our star on the door! What should we ask the person inside?", "저 문에 그 별이 있네! 안에 있는 분께 뭐라고 물을까?",
                    new SuggestedPhraseHint("Is this your…?", "이거 혹시 당신의 …인가요?"), new SuggestedPhraseHint("Are you waiting for…?", "…을 기다리고 계세요?"), "마침내 봉투 속 달빛 초대장이 열려요."),
            new Day("편지를 열어 보니 달맞이 초대장이 들어 있었대.", "달맞이 초대장", "달맞이 초대에 답장을 써 주세요.",
                    "It's an invitation to watch the moon! What shall our reply say?", "달맞이 초대장이었네! 답장을 뭐라고 쓸까?",
                    new SuggestedPhraseHint("I'd love to come.", "꼭 가고 싶어요."), new SuggestedPhraseHint("Thank you for…", "…해 주셔서 고마워요."), null)),
    CLOUD_ROUTE(NpcMissionCatalog.OLIVER, "cloud-route", "구름길의 첫 배달",
            new Day("새 구름길을 따라 배달을 떠날 채비를 한대.", "새 구름길", "첫 배달을 떠날 때 챙길 물건을 골라 주세요.",
                    "We're charting a new cloud route. What should I pack?", "새 구름길을 찾아 떠나네. 무엇을 챙길까?",
                    new SuggestedPhraseHint("Take a…", "…을 챙겨 가."), new SuggestedPhraseHint("You might need…", "…이 필요할지도 몰라."), "내일은 안개 속에서 길을 찾아요."),
            new Day("안개 낀 구름길 저편에 탑 하나가 보인대.", "안개 속 길잡이", "길을 잃은 올리버에게 방향을 알려 주세요.",
                    "I spy a tower through the mist. Which way shall I turn?", "안개 사이로 탑이 보이네. 어느 쪽으로 돌까?",
                    new SuggestedPhraseHint("Turn left at…", "…에서 왼쪽으로 돌아."), new SuggestedPhraseHint("Go straight to…", "…까지 쭉 가."), "탑 꼭대기에서 첫 배달을 기다리는 이웃을 만나요."),
            new Day("탑까지 소포를 무사히 가져갔대.", "첫 배달 완료", "탑에서 첫 소포를 건네며 인사해 주세요.",
                    "We've reached the tower! What shall we say as we hand over the parcel?", "탑에 도착했네! 소포를 건네면서 뭐라고 할까?",
                    new SuggestedPhraseHint("Here's your…", "여기 받으실 …이에요."), new SuggestedPhraseHint("Have a lovely…", "즐거운 … 보내세요."), null)),
    MOON_SEED(NpcMissionCatalog.HAZEL, "moon-seed", "달빛을 먹는 씨앗",
            new Day("어두워지면 은빛으로 빛나는 씨앗이 있대.", "은빛 씨앗", "은빛 씨앗을 심을 장소를 골라 주세요.",
                    "This seed glows in the dark. Where shall we plant it?", "어두워지면 빛나는 씨앗이야. 어디에 심을까?",
                    new SuggestedPhraseHint("Let's plant it by…", "… 옆에 심어 보자."), new SuggestedPhraseHint("It could grow near…", "… 근처라면 자랄 수 있겠어."), "새싹이 돋으면 어떤 빛을 낼까요?"),
            new Day("작은 새싹이 고개를 숙여서 걱정이래.", "고개 숙인 새싹", "시든 새싹을 돌볼 방법을 알려 주세요.",
                    "Our little sprout is drooping. How can we help it?", "우리 새싹이 고개를 숙였어. 어떻게 도와줄까?",
                    new SuggestedPhraseHint("It needs more…", "…이 더 필요해."), new SuggestedPhraseHint("Let's give it…", "새싹에 …을 주자."), "새싹이 달빛 아래 첫 꽃을 피워요."),
            new Day("달꽃이 피었는데 꽃잎이 은빛이래.", "달꽃의 이름", "활짝 핀 달꽃에 이름을 지어 주세요.",
                    "Look at those silver petals! What shall we name our flower?", "은빛 꽃잎 좀 봐! 우리 꽃 이름을 뭐라고 지을까?",
                    new SuggestedPhraseHint("Let's call it…", "…이라고 부르자."), new SuggestedPhraseHint("It reminds me of…", "…이 떠올라."), null)),
    GARDEN_FEAST(NpcMissionCatalog.HAZEL, "garden-feast", "온실의 작은 잔치",
            new Day("떨어진 잎으로 온실 잔치 초대장을 만들었대.", "나뭇잎 초대장", "잔치에 초대할 이웃에게 한마디 써 주세요.",
                    "I've cut invitations from fallen leaves. How shall we invite our neighbours?", "낙엽으로 초대장을 만들었어. 이웃에게 뭐라고 쓸까?",
                    new SuggestedPhraseHint("Please come to…", "…에 놀러 오세요."), new SuggestedPhraseHint("Would you like to…?", "…해 보실래요?"), "손님을 위한 향긋한 메뉴를 골라요."),
            new Day("온실에 올 손님들에게 뭘 대접할지 궁리한대.", "향긋한 메뉴", "온실 잔치에서 대접할 음식이나 차를 추천해 주세요.",
                    "Our guests are coming! What should we serve in the greenhouse?", "손님들이 온대! 온실에서 뭘 대접할까?",
                    new SuggestedPhraseHint("We could serve…", "…을 내놓으면 좋겠다."), new SuggestedPhraseHint("How about some…?", "…을 좀 내놓는 건 어때?"), "잔칫날, 첫 손님에게 환영 인사를 건네요."),
            new Day("온실 문 앞에 벌써 손님이 와 있대.", "첫 손님", "온실에 도착한 손님을 반갑게 맞아 주세요.",
                    "The first guest is at the greenhouse door. Will you welcome them?", "온실 문 앞에 첫 손님이 왔어. 네가 맞아 줄래?",
                    new SuggestedPhraseHint("Welcome to…", "…에 오신 걸 환영해요."), new SuggestedPhraseHint("Please help yourself to…", "…을 마음껏 드세요."), null)),
    PICNIC_LOAF(NpcMissionCatalog.MILO, "picnic-loaf", "소풍 가는 빵",
            new Day("소풍에 가져갈 빵 반죽이 준비됐대.", "빵 반죽", "소풍 빵에 섞을 재료를 골라 주세요.",
                    "My picnic dough is ready for a handful of something. What should go in?", "소풍 빵 반죽에 뭔가 한 줌 넣고 싶어. 뭘 넣을까?",
                    new SuggestedPhraseHint("Mix in some…", "…을 조금 섞어 봐."), new SuggestedPhraseHint("I'd add…", "나라면 …을 넣겠어."), "부푼 반죽이 오븐에 들어가요."),
            new Day("수건 아래서 소풍 빵 반죽이 한껏 부풀었대.", "빵의 모양", "소풍에서 나눠 먹기 좋은 빵 모양을 제안해 주세요.",
                    "Our picnic dough puffed up under the towel! What shape should we bake it in?", "우리 소풍 빵 반죽이 수건 아래서 부풀었어! 어떤 모양으로 구울까?",
                    new SuggestedPhraseHint("Let's shape it like…", "… 모양으로 빚자."), new SuggestedPhraseHint("Small rolls would be…", "작은 모닝빵이라면 …할 거야."), "구워 낸 빵을 바구니에 담아요."),
            new Day("소풍 빵이 한 조각 잘라 맛보기 좋게 식었대.", "첫 시식", "갓 구운 소풍 빵의 맛을 표현해 주세요.",
                    "The picnic bread we shaped is cool enough to slice! How does the first bite taste?", "우리가 빚은 소풍 빵이 썰기 좋게 식었어! 첫 입 맛이 어때?",
                    new SuggestedPhraseHint("It tastes a little…", "맛이 조금 …해."), new SuggestedPhraseHint("The crust is…", "빵 껍질은 …해."), null)),
    PLUM_JAM(NpcMissionCatalog.MILO, "plum-jam", "자두 한 바구니",
            new Day("잼을 만들려고 자두를 한 바구니 모았대.", "잘 익은 자두", "잘 익은 자두를 고르는 방법을 알려 주세요.",
                    "My basket's full of plums. Which ones look ripe enough for jam?", "바구니에 자두가 가득해. 어떤 게 잼을 만들 만큼 익어 보여?",
                    new SuggestedPhraseHint("Pick the ones that…", "…한 자두를 골라."), new SuggestedPhraseHint("These feel…", "이것들은 만져 보니 …해."), "잘 고른 자두를 냄비에 넣어요."),
            new Day("냄비에서 새콤한 자두 잼이 보글거린대.", "보글보글 냄비", "자두 잼의 맛을 조절할 방법을 제안해 주세요.",
                    "Those ripe plums we picked have bubbled down to a tart jam. What would sweeten it?", "우리가 고른 잘 익은 자두가 새콤한 잼이 됐어. 뭘 넣으면 달콤해질까?",
                    new SuggestedPhraseHint("Stir in a little…", "…을 조금 넣고 저어 봐."), new SuggestedPhraseHint("Try a spoonful of…", "…을 한 숟갈 넣어 봐."), "한 병 가득 잼을 담아 선물해요."),
            new Day("선물할 잼 병에 작은 꼬리표를 달 참이래.", "잼 병의 쪽지", "잼을 선물하며 건넬 말을 골라 주세요.",
                    "The jam we sweetened filled a whole jar! What shall we write on the gift tag?", "우리가 단맛을 더한 잼이 한 병 가득 찼어! 선물 꼬리표에 뭐라고 쓸까?",
                    new SuggestedPhraseHint("I made this for…", "…에게 주려고 만들었어."), new SuggestedPhraseHint("Enjoy it with…", "…과 함께 맛있게 먹어."), null)),
    WINDOW_SONG(NpcMissionCatalog.LUNA, "window-song", "창가에서 만든 노래",
            new Day("창틀을 두드리는 빗방울 소리가 꼭 박자 같대.", "빗소리의 박자", "빗소리에 어울리는 박자를 묘사해 주세요.",
                    "Rain's tapping on my windowsill. What beat would go with that?", "비가 창틀을 두드리네. 어떤 박자가 어울릴까?",
                    new SuggestedPhraseHint("Try a slow…", "느린 …을 시도해 봐."), new SuggestedPhraseHint("It sounds like…", "… 같은 소리야."), "빗방울 박자에 기타를 얹어요."),
            new Day("빗방울 박자에 기타 소리를 얹어 본대.", "기타의 선율", "빗소리 곡에 어울리는 분위기를 골라 주세요.",
                    "I kept the rain rhythm we tapped on the sill. How should the guitar sound over it?", "창틀에서 두드린 빗방울 박자를 기억해 뒀어. 그 위에 어떤 기타 소리를 얹을까?",
                    new SuggestedPhraseHint("Keep it soft.", "부드럽게 연주해 봐."), new SuggestedPhraseHint("Make it feel…", "…한 느낌을 내 봐."), "완성된 곡에 이름을 붙여요."),
            new Day("기타 곡 사이로 아직 빗방울 박자가 들린대.", "곡의 이름", "함께 만든 곡에 이름을 지어 주세요.",
                    "Our guitar tune still has that little rain beat underneath. What name would fit it?", "우리 기타 곡 밑에 아직 그 빗방울 박자가 들려. 어떤 이름이 어울릴까?",
                    new SuggestedPhraseHint("Let's call it…", "…이라고 부르자."), new SuggestedPhraseHint("It makes me think of…", "…이 떠올라."), null)),
    MOON_CINEMA(NpcMissionCatalog.LUNA, "moon-cinema", "달빛 아래 영화관",
            new Day("영화 스크린으로 쓸 하얀 천을 구했대.", "하얀 천", "야외 영화를 볼 장소를 추천해 주세요.",
                    "I found a white sheet for a movie screen. Where could we hang it?", "영화 스크린으로 쓸 흰 천을 찾았어. 어디에 걸면 좋을까?",
                    new SuggestedPhraseHint("Hang it between…", "… 사이에 걸어 봐."), new SuggestedPhraseHint("There's room by…", "… 옆에 자리가 있어."), "하얀 스크린에 비출 영화를 골라요."),
            new Day("밖에 내건 하얀 천이 빛을 곱게 받는대.", "첫 상영작", "야외 상영에 어울리는 영화를 추천해 주세요.",
                    "Our white sheet is up and it catches the light nicely. What film should open the show?", "우리가 건 흰 천이 빛을 잘 받아. 첫 상영작으로 뭐가 좋을까?",
                    new SuggestedPhraseHint("How about a film about…", "…을 다룬 영화는 어때?"), new SuggestedPhraseHint("I'd recommend…", "나라면 …을 추천할게."), "영화가 끝나도 이야기는 이어져요."),
            new Day("별빛 아래서 본 영화 이야기가 아직도 이어진대.", "엔딩 크레디트", "영화가 끝난 뒤의 감상을 말해 주세요.",
                    "The film we picked just ended under the stars. What part will you take home with you?", "우리가 고른 영화가 별빛 아래서 막 끝났어. 어떤 장면을 간직하고 싶어?",
                    new SuggestedPhraseHint("I loved the scene where…", "…하는 장면이 정말 좋았어."), new SuggestedPhraseHint("I'll remember…", "…이 기억에 남을 거야."), null)),
    RIDGE_MAP(NpcMissionCatalog.KYLE, "ridge-map", "능선 위 작은 지도",
            new Day("전망대로 가는 갈림길에서 지도를 펼쳤대.", "갈림길", "전망대로 갈 길을 골라 주세요.",
                    "Two trails lead to the lookout! Which one shall we mark on the map?", "전망대로 가는 길이 두 개야! 어느 길을 지도에 표시할까?",
                    new SuggestedPhraseHint("Let's follow…", "…을 따라가자."), new SuggestedPhraseHint("The shorter path looks…", "더 짧은 길은 …해 보여."), "표시한 길에서 이정표를 찾아요."),
            new Day("전망대에 올라 돌아갈 길의 표식을 그려 둔대.", "길잡이 그림", "돌아갈 길을 알아볼 표식을 묘사해 주세요.",
                    "The trail we marked took us right to the lookout! What landmark should we sketch for the way back?", "우리가 표시한 길을 따라 전망대에 도착했어! 돌아갈 때 보게 어떤 표식을 그려 둘까?",
                    new SuggestedPhraseHint("Draw the…", "…을 그려 봐."), new SuggestedPhraseHint("Look for a…", "…을 찾아봐."), "그린 표식을 따라 돌아와 지도를 나눠요."),
            new Day("지도에 그려 둔 표식을 따라 야영지로 돌아왔대.", "다음 등산객", "다음 등산객에게 길을 안내해 주세요.",
                    "That landmark on our map guided us back to camp. What directions should we leave for the next hiker?", "지도에 그린 표식 덕에 야영지로 돌아왔어. 다음 등산객에게 어떤 길 안내를 남길까?",
                    new SuggestedPhraseHint("Turn when you see…", "…이 보이면 방향을 틀어."), new SuggestedPhraseHint("Stay on the…", "계속 …을 따라가."), null)),
    LAKE_CAMP(NpcMissionCatalog.KYLE, "lake-camp", "호숫가의 하룻밤",
            new Day("텐트를 들고 호숫가에 도착했대.", "호숫가 자리", "호수 근처에서 텐트 칠 자리를 제안해 주세요.",
                    "Here's the lake and here's our tent! Where's a good spot for the night?", "호수도 보이고 텐트도 챙겼어! 어디서 밤을 보내면 좋을까?",
                    new SuggestedPhraseHint("Let's set up by…", "… 옆에 텐트를 치자."), new SuggestedPhraseHint("That spot looks…", "저 자리는 …해 보여."), "텐트 앞에서 저녁을 준비해요."),
            new Day("호숫가에 텐트를 치고 저녁거리를 궁리한대.", "야영지 저녁", "야영지에서 해 먹을 저녁을 제안해 주세요.",
                    "Our tent is up in the spot we chose by the lake. What's cooking for supper?", "호숫가에 우리가 고른 자리에 텐트를 쳤어. 저녁엔 뭘 해 먹을까?",
                    new SuggestedPhraseHint("We could cook…", "…을 만들어 먹어도 좋겠다."), new SuggestedPhraseHint("Let's heat up…", "…을 데우자."), "해가 뜨면 야영지를 정리해요."),
            new Day("호숫가에서 저녁을 해 먹고 나니 씻을 그릇이 한가득이래.", "아침 철수", "떠나기 전 야영지에서 정리할 일을 말해 주세요.",
                    "Last night's lakeside supper left us a stack of dishes. What should we tidy before we leave?", "어젯밤 호숫가에서 저녁 먹고 그릇이 한가득 남았어. 떠나기 전에 뭘 정리할까?",
                    new SuggestedPhraseHint("Let's wash the…", "…을 씻자."), new SuggestedPhraseHint("Pack away the…", "…을 챙겨 넣자."), null));

    final NpcMissionCatalog npc;
    final String key;
    final String titleKo;
    private final List<Day> days;

    private record Day(String newsKo, String title, String guide, String english, String korean,
                       SuggestedPhraseHint phrase1, SuggestedPhraseHint phrase2, String preview) {}

    NpcEpisode(NpcMissionCatalog npc, String key, String titleKo, Day first, Day second, Day last) {
        this.npc = npc;
        this.key = key;
        this.titleKo = titleKo;
        this.days = List.of(first, second, last);
    }

    Mission seed(int day) {
        Day seed = days.get(day - 1);
        return new Mission(key + "-" + day, seed.title(), seed.guide(), seed.english(), seed.korean(),
                seed.phrase1(), seed.phrase2());
    }

    Episode metadata(int day, boolean completed) {
        return new Episode(key, titleKo, day, days.get(day - 1).preview(), completed);
    }

    EpisodeEntry journalEntry(int day, String date, String memory) {
        Day scene = days.get(day - 1);
        return new EpisodeEntry(date, scene.title(), memory.isEmpty() ? scene.newsKo() : memory);
    }

    // 키가 없거나 더는 없는 에피소드면 null이다. 에피소드가 바뀌거나 지워져도 과거 기록 조회는 깨지지 않는다.
    static Episode metadata(String key, Integer day, boolean completed) {
        var episode = forDay(key, day);
        return episode == null ? null : episode.metadata(day, completed);
    }

    static String newsKo(String key, Integer day) {
        var episode = forDay(key, day);
        return episode == null ? "" : episode.days.get(day - 1).newsKo();
    }

    private static NpcEpisode forDay(String key, Integer day) {
        if (key == null || day == null) return null;
        for (var episode : values()) {
            if (episode.key.equals(key)) {
                return day >= 1 && day <= episode.days.size() ? episode : null;
            }
        }
        return null;
    }
}
