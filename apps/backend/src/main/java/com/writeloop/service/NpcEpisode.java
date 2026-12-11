package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Episode;
import com.writeloop.dto.NpcMissionDto.SuggestedPhraseHint;
import com.writeloop.dto.VillageNotebookDto.EpisodeEntry;
import com.writeloop.service.NpcMissionCatalog.Mission;

import java.util.List;

enum NpcEpisode {
    LOST_LETTER(NpcMissionCatalog.OLIVER, "lost-letter", "달빛 우체통의 편지",
            new Day("주소가 번진 봉투에 별 그림 하나가 남았대.", "번진 주소", "봉투에 그려진 별과 비슷한 곳을 추천해 줄래?",
                    "I found a smudged envelope with a little star on it. Where have you seen a star like this?", "편지를 정리하다 주소가 번지고 별 하나만 남은 봉투를 찾았어. 이런 별을 어디서 본 적 있어?",
                    new SuggestedPhraseHint("I've seen one at ___", "___에서 그런 별을 본 적 있어."), new SuggestedPhraseHint("It might be near ___", "___ 근처일지도 몰라."), "별 그림을 따라가면 누가 기다릴까?"),
            new Day("봉투에서 본 별이 어느 집 문패에도 그려져 있더래.", "별 모양 문패", "별 문패가 달린 집에서 편지 주인을 찾는 질문을 해 봐.",
                    "Remember the little star on that smudged envelope? I spotted it on someone's door. What could I ask the person who lives there?", "지난번 봉투에 그려진 작은 별 기억나? 어느 집 문에서 똑같은 별을 봤어. 거기 사는 분께 내가 뭐라고 물어보면 좋을까?",
                    new SuggestedPhraseHint("Is this your ___", "이거 혹시 당신의 ___인가요?"), new SuggestedPhraseHint("Are you waiting for ___", "___을 기다리고 계세요?"), "마침내 봉투 속 달빛 초대장이 열려."),
            new Day("편지를 열어 보니 달맞이 초대장이 들어 있었대.", "달맞이 초대장", "달맞이 초대에 답장을 써 줘.",
                    "The neighbour with the star on their door opened our letter. Inside was a moon-watching invitation. What shall our reply say?", "별 문패 얘기했었지? 그 집 이웃이 봉투를 열었더니 달맞이 초대장이 나왔어. 뭐라고 답할까?",
                    new SuggestedPhraseHint("I'd love to ___", "꼭 ___하고 싶어요"), new SuggestedPhraseHint("Thank you for ___", "___해 주셔서 고마워요."), null)),
    CLOUD_ROUTE(NpcMissionCatalog.OLIVER, "cloud-route", "구름길의 첫 배달",
            new Day("새 구름길을 따라 배달을 떠날 채비를 한대.", "새 구름길", "첫 배달을 떠날 때 챙길 물건을 골라 줘.",
                    "I'm planning my first trip on a new cloud route. What would you pack?", "새 구름길로 첫 배달을 나갈 생각이야. 너라면 뭘 챙기고 싶어?",
                    new SuggestedPhraseHint("Take a ___", "___을 챙겨 가."), new SuggestedPhraseHint("You might need ___", "___이 필요할지도 몰라."), "안개 낀 구름길에서 길을 찾아."),
            new Day("안개 낀 구름길 저편에 탑 하나가 보인대.", "안개 속 길잡이", "길을 잃은 올리버에게 방향을 알려 줘.",
                    "I tried that new cloud route we talked about. I spotted a tower through the mist. Which way would you turn?", "지난번에 얘기한 새 구름길로 가 봤어. 안개 너머에 탑이 보이더라. 너라면 어느 쪽으로 갈 것 같아?",
                    new SuggestedPhraseHint("Turn left at ___", "___에서 왼쪽으로 돌아."), new SuggestedPhraseHint("Go straight to ___", "___까지 쭉 가."), "탑 꼭대기에서 첫 배달을 기다리는 이웃을 만나."),
            new Day("탑까지 소포를 무사히 가져갔대.", "첫 배달 완료", "탑에서 첫 소포를 건네며 인사해 줘.",
                    "I reached that tower in the mist, parcel and all. How would you greet the neighbour at the door?", "안개 사이로 보이던 그 탑 있잖아. 소포를 들고 무사히 도착했어. 문 앞에 나온 이웃에게 어떻게 인사할까?",
                    new SuggestedPhraseHint("Here's your ___", "여기 받으실 ___이에요."), new SuggestedPhraseHint("Have a lovely ___", "즐거운 ___ 보내세요."), null)),
    MOON_SEED(NpcMissionCatalog.HAZEL, "moon-seed", "달빛을 먹는 씨앗",
            new Day("어두워지면 은빛으로 빛나는 씨앗이 있대.", "은빛 씨앗", "은빛 씨앗을 심을 장소를 골라 줘.",
                    "I found a little seed that glows in the dark. Where would you plant it?", "어두우면 반짝이는 작은 씨앗을 찾았어. 어디에 심으면 좋을까?",
                    new SuggestedPhraseHint("Let's plant it by ___", "___ 옆에 심어 보자."), new SuggestedPhraseHint("It could grow near ___", "___ 근처라면 자랄 수 있겠어."), "새싹이 돋으면 어떤 빛을 낼까?"),
            new Day("작은 새싹이 고개를 숙여서 걱정이래.", "고개 숙인 새싹", "시든 새싹을 돌볼 방법을 알려 줘.",
                    "Remember the glowing seed we talked about? It sprouted, but its little stem is drooping. What do you think it needs?", "지난번에 얘기한 반짝이는 씨앗 기억나? 싹이 났는데 줄기가 축 처졌어. 뭐가 필요할까?",
                    new SuggestedPhraseHint("It needs more ___", "___이 더 필요해."), new SuggestedPhraseHint("Let's give it ___", "새싹에 ___을 주자."), "새싹이 달빛 아래 첫 꽃을 피워."),
            new Day("달꽃이 피었는데 꽃잎이 은빛이래.", "달꽃의 이름", "활짝 핀 달꽃에 이름을 지어 줘.",
                    "That droopy sprout we tended has grown a silver flower. What shall we call it?", "우리가 돌보던 시든 새싹이 은빛 꽃을 피웠어. 뭐라고 부를까?",
                    new SuggestedPhraseHint("Let's call it ___", "___이라고 부르자."), new SuggestedPhraseHint("It reminds me of ___", "___이 떠올라."), null)),
    GARDEN_FEAST(NpcMissionCatalog.HAZEL, "garden-feast", "온실의 작은 잔치",
            new Day("떨어진 잎으로 온실 잔치 초대장을 만들었대.", "나뭇잎 초대장", "잔치에 초대할 이웃에게 한마디 써 줘.",
                    "I picked up some fallen leaves. They'd make sweet invitations to a little feast. What shall we write?", "낙엽을 줍다가 작은 잔치 초대장으로 쓰면 좋겠다 싶었어. 뭐라고 적을까?",
                    new SuggestedPhraseHint("Please come to ___", "___에 놀러 오세요."), new SuggestedPhraseHint("Would you like to ___", "___해 보실래요?"), "손님을 위한 향긋한 메뉴를 골라."),
            new Day("온실에 올 손님들에게 뭘 대접할지 궁리한대.", "향긋한 메뉴", "온실 잔치에서 대접할 음식이나 차를 추천해 줄래?",
                    "Remember the invitations we made from leaves? The neighbours are coming to the greenhouse! What would you serve them?", "나뭇잎으로 만든 초대장 기억나? 초대장을 받은 이웃들이 온실에 온대. 뭘 대접하면 좋을까?",
                    new SuggestedPhraseHint("We could serve ___", "___을 내놓으면 좋겠다."), new SuggestedPhraseHint("How about some ___", "___을 좀 내놓는 건 어때?"), "잔칫날, 첫 손님에게 환영 인사를 건네."),
            new Day("온실 문 앞에 벌써 손님이 와 있대.", "첫 손님", "온실에 도착한 손님을 반갑게 맞아 줘.",
                    "I set the table the way we planned. Our first guest is at the greenhouse door. How shall we welcome them?", "지난번에 의논한 대로 상을 차렸어. 온실 문 앞에 첫 손님이 왔네. 어떻게 맞아 줄까?",
                    new SuggestedPhraseHint("Welcome to ___", "___에 오신 걸 환영해요."), new SuggestedPhraseHint("Please help yourself to ___", "___을 마음껏 드세요."), null)),
    PICNIC_LOAF(NpcMissionCatalog.MILO, "picnic-loaf", "소풍 가는 빵",
            new Day("소풍에 가져갈 빵 반죽이 준비됐대.", "빵 반죽", "소풍 빵에 섞을 재료를 골라 줘.",
                    "My picnic dough is ready for a handful of something. What should go in?", "소풍 빵 반죽에 뭔가 한 줌 넣고 싶어. 뭘 넣을까?",
                    new SuggestedPhraseHint("Mix in some ___", "___을 조금 섞어 봐."), new SuggestedPhraseHint("I'd add ___", "나라면 ___을 넣겠어."), "부푼 반죽이 오븐에 들어가."),
            new Day("수건 아래서 소풍 빵 반죽이 한껏 부풀었대.", "빵의 모양", "소풍에서 나눠 먹기 좋은 빵 모양을 제안해 줘.",
                    "Remember that picnic loaf we dreamed up? The dough puffed right up under the towel! What shape should we bake it in?", "지난번에 얘기한 소풍 빵 있지? 수건 아래서 반죽이 한껏 부풀었어! 어떤 모양으로 구울까?",
                    new SuggestedPhraseHint("Let's shape it like ___", "___ 모양으로 빚자."), new SuggestedPhraseHint("Small rolls would be ___", "작은 모닝빵이라면 ___할 거야."), "구워 낸 빵을 바구니에 담아."),
            new Day("소풍 빵이 한 조각 잘라 맛보기 좋게 식었대.", "첫 시식", "좋아하는 빵 껍질의 맛이나 식감을 들려줘.",
                    "The picnic bread we talked about has a crisp crust! What kind of crust do you like?", "지난번에 얘기한 소풍 빵, 껍질이 바삭하게 구워졌어! 넌 어떤 빵 껍질을 좋아해?",
                    new SuggestedPhraseHint("It tastes a little ___", "맛이 조금 ___해."), new SuggestedPhraseHint("The crust is ___", "빵 껍질은 ___해."), null)),
    PLUM_JAM(NpcMissionCatalog.MILO, "plum-jam", "자두 한 바구니",
            new Day("잼을 만들려고 자두를 한 바구니 모았대.", "잘 익은 자두", "잘 익은 자두를 고르는 방법을 알려 줘.",
                    "My basket's full of plums. Which ones look ripe enough for jam?", "바구니에 자두가 가득해. 어떤 게 잼을 만들 만큼 익어 보여?",
                    new SuggestedPhraseHint("Pick the ones that ___", "___한 자두를 골라."), new SuggestedPhraseHint("These feel ___", "이것들은 만져 보니 ___해."), "잘 고른 자두를 냄비에 넣어."),
            new Day("냄비에서 새콤한 자두 잼이 보글거린대.", "보글보글 냄비", "자두 잼의 맛을 조절할 방법을 제안해 줘.",
                    "Those ripe plums we picked have bubbled down to a tart jam. What would sweeten it?", "우리가 고른 잘 익은 자두가 새콤한 잼이 됐어. 뭘 넣으면 달콤해질까?",
                    new SuggestedPhraseHint("Stir in a little ___", "___을 조금 넣고 저어 봐."), new SuggestedPhraseHint("Try a spoonful of ___", "___을 한 숟갈 넣어 봐."), "잼을 한 병 가득 담고 꼬리표에 적을 말을 생각해."),
            new Day("선물할 잼 병에 작은 꼬리표를 달 참이래.", "잼 병의 쪽지", "잼을 선물하며 건넬 말을 골라 줘.",
                    "The jam we sweetened filled a whole jar! What shall we write on the gift tag?", "우리가 단맛을 더한 잼이 한 병 가득 찼어! 선물 꼬리표에 뭐라고 쓸까?",
                    new SuggestedPhraseHint("I made this for ___", "___에게 주려고 만들었어."), new SuggestedPhraseHint("Enjoy it with ___", "___과 함께 맛있게 먹어."), null)),
    WINDOW_SONG(NpcMissionCatalog.LUNA, "window-song", "창가에서 만든 노래",
            new Day("창틀을 두드리는 빗방울 소리가 꼭 박자 같대.", "빗소리의 박자", "빗소리에 어울리는 박자를 묘사해 줘.",
                    "I heard rain tapping on my windowsill the other day. What beat would go with that?", "얼마 전에 비가 창틀을 두드리는 소리를 들었어. 어떤 박자가 어울릴까?",
                    new SuggestedPhraseHint("Try a slow ___", "느린 ___을 시도해 봐."), new SuggestedPhraseHint("It sounds like ___", "___ 같은 소리야."), "빗방울 박자에 기타를 얹어."),
            new Day("빗방울 박자에 기타 소리를 얹어 본대.", "기타의 선율", "빗소리 곡에 어울리는 분위기를 골라 줘.",
                    "I kept the rain rhythm we tapped on the sill. How should the guitar sound over it?", "지난번 창틀에서 두드린 빗방울 박자를 기억해 뒀어. 그 위에 어떤 기타 소리를 얹을까?",
                    new SuggestedPhraseHint("soft and mellow", "부드럽고 감미로운"), new SuggestedPhraseHint("Make it feel ___", "___한 느낌을 내 봐."), "완성된 곡에 이름을 붙여."),
            new Day("기타 곡 사이로 아직 빗방울 박자가 들린대.", "곡의 이름", "함께 만든 곡에 이름을 지어 줘.",
                    "Our guitar tune still has that little rain beat underneath. What name would fit it?", "우리 기타 곡 밑에 아직 그 빗방울 박자가 들려. 어떤 이름이 어울릴까?",
                    new SuggestedPhraseHint("Let's call it ___", "___이라고 부르자."), new SuggestedPhraseHint("It makes me think of ___", "___이 떠올라."), null)),
    MOON_CINEMA(NpcMissionCatalog.LUNA, "moon-cinema", "달빛 아래 영화관",
            new Day("영화 스크린으로 쓸 하얀 천을 구했대.", "하얀 천", "야외 영화를 볼 장소를 추천해 줄래?",
                    "I found a white sheet for a movie screen. Where could we hang it?", "영화 스크린으로 쓸 흰 천을 찾았어. 어디에 걸면 좋을까?",
                    new SuggestedPhraseHint("Hang it between ___", "___ 사이에 걸어 봐."), new SuggestedPhraseHint("There's room by ___", "___ 옆에 자리가 있어."), "하얀 스크린에 비출 영화를 골라."),
            new Day("밖에 내건 하얀 천이 빛을 곱게 받는대.", "첫 상영작", "야외 상영에 어울리는 영화를 추천해 줄래?",
                    "I hung up that white sheet we talked about. It catches the light nicely. What film should open the show?", "지난번에 얘기한 흰 천을 걸어 봤어. 빛을 잘 받더라. 첫 상영작으로 뭐가 좋을까?",
                    new SuggestedPhraseHint("How about a film about ___", "___을 다룬 영화는 어때?"), new SuggestedPhraseHint("I'd recommend ___", "나라면 ___을 추천할게."), "영화가 끝나도 이야기는 이어져."),
            new Day("별빛 아래서 본 영화 이야기가 아직도 이어진대.", "엔딩 크레디트", "영화가 끝난 뒤의 감상을 말해 줘.",
                    "I keep thinking of the film we picked. Which scene stayed with you?", "지난번에 고른 영화가 자꾸 떠오르네. 넌 어떤 장면이 기억에 남아?",
                    new SuggestedPhraseHint("I loved the scene where ___", "___하는 장면이 정말 좋았어."), new SuggestedPhraseHint("I'll remember ___", "___이 기억에 남을 거야."), null)),
    RIDGE_MAP(NpcMissionCatalog.KYLE, "ridge-map", "능선 위 작은 지도",
            new Day("전망대로 가는 갈림길에서 지도를 펼쳤대.", "갈림길", "전망대로 갈 길을 골라 줘.",
                    "Two trails lead to the lookout! Which one shall we mark on the map?", "전망대로 가는 길이 두 개야! 어느 길을 지도에 표시할까?",
                    new SuggestedPhraseHint("Let's follow ___", "___을 따라가자."), new SuggestedPhraseHint("The shorter path looks ___", "더 짧은 길은 ___해 보여."), "표시한 길에서 이정표를 찾아."),
            new Day("전망대에 올라 돌아갈 길의 표식을 그려 둔대.", "길잡이 그림", "돌아갈 길을 알아볼 표식을 묘사해 줘.",
                    "The trail we marked took me right to the lookout! What landmark should we sketch for the way back?", "우리가 표시한 길을 따라 전망대에 도착했어! 돌아갈 때 보게 어떤 표식을 그려 둘까?",
                    new SuggestedPhraseHint("Draw the ___", "___을 그려 봐."), new SuggestedPhraseHint("Look for a ___", "___을 찾아봐."), "그린 표식을 따라 돌아와 지도를 나눠."),
            new Day("지도에 그려 둔 표식을 따라 야영지로 돌아왔대.", "다음 등산객", "다음 등산객에게 길을 안내해 줘.",
                    "That landmark on our map guided me back to camp. What directions should we leave for the next hiker?", "지도에 그린 표식 덕에 야영지로 돌아왔어. 다음 등산객에게 어떤 길 안내를 남길까?",
                    new SuggestedPhraseHint("Turn when you see ___", "___이 보이면 방향을 틀어."), new SuggestedPhraseHint("Stay on the ___", "계속 ___을 따라가."), null)),
    LAKE_CAMP(NpcMissionCatalog.KYLE, "lake-camp", "호숫가의 하룻밤",
            new Day("텐트를 들고 호숫가에 도착했대.", "호숫가 자리", "호수 근처에서 텐트 칠 자리를 제안해 줘.",
                    "I packed my tent for a night down by the lake. Where would you set it up?", "호숫가에서 하룻밤 보내려고 텐트를 챙겼어. 넌 어디에 치고 싶어?",
                    new SuggestedPhraseHint("Let's set up by ___", "___ 옆에 텐트를 치자."), new SuggestedPhraseHint("That spot looks ___", "저 자리는 ___해 보여."), "텐트 앞에서 저녁을 준비해."),
            new Day("호숫가에 텐트를 치고 저녁거리를 궁리한대.", "야영지 저녁", "야영지에서 해 먹을 저녁을 제안해 줘.",
                    "My tent is up in that spot by the lake we talked about. What would you cook out there?", "지난번에 얘기한 호숫가 자리에 텐트를 쳤어. 캠핑 저녁 메뉴로 뭐가 최고야?",
                    new SuggestedPhraseHint("We could cook ___", "___을 만들어 먹어도 좋겠다."), new SuggestedPhraseHint("Let's heat up ___", "___을 데우자."), "해가 뜨면 야영지를 정리해."),
            new Day("호숫가에서 저녁을 해 먹고 나니 씻을 그릇이 한가득이래.", "아침 철수", "떠나기 전 야영지에서 정리할 일을 말해 줘.",
                    "Remember the lakeside supper we planned? I had a stack of dishes to pack up afterward. What would you tidy first?", "지난번에 호숫가에서 해 먹을 저녁 얘기했잖아. 먹고 보니 챙길 그릇이 한가득이더라. 너라면 뭐부터 정리할래?",
                    new SuggestedPhraseHint("Let's wash the ___", "___을 씻자."), new SuggestedPhraseHint("Pack away the ___", "___을 챙겨 넣자."), null)),
    // 시즌 2: 첫 두 이야기를 마친 주민이 이어 겪는다.
    WIND_CHIME(NpcMissionCatalog.OLIVER, "wind-chime", "소리 나는 소포",
            new Day("보낸 사람 없는 소포에서 딸랑 소리가 났대.", "딸랑이는 소포", "소포 안에 뭐가 들었을지 짐작해 줘.",
                    "A parcel with no sender jingles when I shake it. What do you think is inside?", "보낸 사람이 없는 소포가 흔들면 딸랑거려. 안에 뭐가 들었을까?",
                    new SuggestedPhraseHint("Maybe it's a ___", "어쩌면 ___일지도 몰라."), new SuggestedPhraseHint("It sounds like ___", "___ 같은 소리야."), "소포를 열어 보니 반짝이는 게 나와."),
            new Day("소포에서 작은 풍경이 나왔대.", "풍경을 걸 자리", "풍경을 걸기 좋은 자리를 골라 줘.",
                    "Remember that jingling parcel? A little wind chime was inside! Where should I hang it?", "딸랑거리던 그 소포 기억나? 안에 작은 풍경이 들어 있었어! 어디에 걸면 좋을까?",
                    new SuggestedPhraseHint("Hang it near ___", "___ 근처에 걸어 봐."), new SuggestedPhraseHint("It would ring nicely by ___", "___ 옆이면 예쁘게 울릴 거야."), "바람이 불 때마다 풍경이 편지 소식을 알려 줘."),
            new Day("창가에 건 풍경이 편지가 올 때마다 울린대.", "고마운 마음", "이름 모를 보낸 이에게 고마움을 전하는 말을 골라 줘.",
                    "The chime we hung by the window rings whenever a letter arrives. What thank-you note should I leave for the sender?", "우리가 창가에 건 풍경이 편지가 올 때마다 울려. 보낸 분께 어떤 고마움의 쪽지를 남길까?",
                    new SuggestedPhraseHint("Thank you for ___", "___ 고마워요."), new SuggestedPhraseHint("It makes me ___", "덕분에 ___해요."), null)),
    MUSHROOM_RING(NpcMissionCatalog.HAZEL, "mushroom-ring", "버섯 동그라미",
            new Day("하룻밤 새 작은 버섯들이 동그랗게 돋았대.", "버섯 동그라미", "버섯이 동그랗게 자란 까닭을 상상해 줘.",
                    "A ring of tiny mushrooms popped up overnight! What do you think made it?", "하룻밤 새 작은 버섯들이 동그랗게 돋았어! 뭐 때문에 이렇게 됐을까?",
                    new SuggestedPhraseHint("Maybe it was ___", "어쩌면 ___ 때문일 거야."), new SuggestedPhraseHint("It looks like ___", "꼭 ___ 같아."), "해 질 녘 버섯 동그라미에 불빛이 들어와."),
            new Day("버섯 동그라미가 해 질 녘에 은은하게 빛났대.", "빛나는 버섯", "빛나는 버섯을 어디에 쓰면 좋을지 제안해 줘.",
                    "That mushroom ring we wondered about glows softly at dusk! What could we use its light for?", "우리가 궁금해하던 그 버섯 동그라미가 해 질 녘에 은은하게 빛나! 이 빛을 어디에 쓰면 좋을까?",
                    new SuggestedPhraseHint("We could use it to ___", "___하는 데 쓰면 좋겠어."), new SuggestedPhraseHint("It would light up ___", "___을 밝혀 줄 거야."), "버섯 불빛으로 온실 길을 밝혀."),
            new Day("버섯 불빛으로 밝힌 온실 길을 이웃들이 걸어갔대.", "불빛 산책길", "불빛 길을 걷는 이웃에게 건넬 한마디를 골라 줘.",
                    "The glowing mushrooms we talked about now light the greenhouse path. What would you say to neighbours walking by?", "지난번에 얘기한 빛나는 버섯이 이제 온실 길을 밝혀. 지나가는 이웃에게 뭐라고 말해 줄까?",
                    new SuggestedPhraseHint("Enjoy the ___", "___ 즐겨요."), new SuggestedPhraseHint("Watch your step near ___", "___ 근처에선 발밑 조심해요."), null)),
    LUNCH_BASKET(NpcMissionCatalog.MILO, "lunch-basket", "도시락 바구니",
            new Day("오래 걷는 날 먹을 도시락을 싸기로 했대.", "도시락 메뉴", "도시락에 넣을 음식을 골라 줘.",
                    "I'm packing lunch baskets for a long walk. What should go inside?", "오래 걷는 날 먹을 도시락 바구니를 싸려고 해. 뭘 넣을까?",
                    new SuggestedPhraseHint("Pack some ___", "___을 좀 챙겨."), new SuggestedPhraseHint("Don't forget ___", "___ 잊지 마."), "바구니가 너무 무거워져."),
            new Day("도시락 바구니가 너무 무거워 고민이래.", "무거운 바구니", "바구니에서 뺄 것을 골라 줘.",
                    "Remember the lunch baskets we planned? They got too heavy to carry! What should I leave out?", "우리가 계획한 도시락 바구니 기억나? 너무 무거워서 들 수가 없어! 뭘 빼면 좋을까?",
                    new SuggestedPhraseHint("Leave out the ___", "___은 빼."), new SuggestedPhraseHint("You could swap ___", "___을 바꿔 넣어도 돼."), "가벼워진 바구니에 쪽지를 넣어."),
            new Day("가벼워진 도시락 바구니에 쪽지를 끼울 참이래.", "도시락 쪽지", "도시락에 끼울 짧은 쪽지를 써 줘.",
                    "The baskets are light now, just like we planned. What little note should I tuck inside?", "우리가 의논한 대로 바구니가 가벼워졌어. 안에 어떤 쪽지를 끼워 둘까?",
                    new SuggestedPhraseHint("Enjoy your ___", "___ 맛있게 먹어."), new SuggestedPhraseHint("Made with ___", "___을 담아 만들었어."), null)),
    STAR_DIARY(NpcMissionCatalog.LUNA, "star-diary", "별자리 일기",
            new Day("밤하늘에서 처음 보는 별 무리를 찾았대.", "새 별 무리", "별 무리가 무슨 모양 같은지 말해 줘.",
                    "I spotted a cluster of stars I've never noticed before. What shape does it look like to you?", "처음 보는 별 무리를 찾았어. 넌 무슨 모양 같아 보여?",
                    new SuggestedPhraseHint("It looks like a ___", "___ 모양 같아."), new SuggestedPhraseHint("I can see ___", "___이 보여."), "별 무리에 어울리는 이야기를 지어."),
            new Day("새로 찾은 별 무리에 이야기를 붙여 본대.", "별 무리의 이야기", "별 무리에 얽힌 짧은 이야기를 지어 줘.",
                    "Remember that new cluster of stars? I want to give it a little story. How would it begin?", "지난번 처음 보는 별 무리 기억나? 거기에 작은 이야기를 붙이고 싶어. 어떻게 시작하면 좋을까?",
                    new SuggestedPhraseHint("Once upon a time, ___", "옛날 옛적에 ___"), new SuggestedPhraseHint("It started when ___", "___했을 때 시작됐어."), "별 이야기를 일기 첫 장에 적어."),
            new Day("별 이야기를 별자리 일기 첫 장에 적는대.", "일기 첫 장", "별자리 일기 첫 장에 쓸 제목을 지어 줘.",
                    "Our star story is ready for the first page of my diary. What title should go at the top?", "우리가 지은 별 이야기를 일기 첫 장에 적으려고 해. 맨 위에 어떤 제목을 쓸까?",
                    new SuggestedPhraseHint("Let's title it ___", "제목은 ___로 하자."), new SuggestedPhraseHint("How about ___", "___은 어때?"), null)),
    RIVER_RAFT(NpcMissionCatalog.KYLE, "river-raft", "작은 뗏목 여행",
            new Day("냇물에 띄울 작은 뗏목을 만들기 시작했대.", "뗏목 재료", "뗏목에 쓸 재료를 골라 줘.",
                    "I'm building a small raft for the stream! What should I make it from?", "냇물에 띄울 작은 뗏목을 만들 거야! 뭘로 만들면 좋을까?",
                    new SuggestedPhraseHint("You could use ___", "___을 쓰면 돼."), new SuggestedPhraseHint("Tie it with ___", "___으로 묶어."), "뗏목이 물에 떴는데 자꾸 흔들려."),
            new Day("뗏목이 물에 뜨긴 하는데 자꾸 기우뚱한대.", "흔들리는 뗏목", "뗏목이 흔들리지 않게 할 방법을 알려 줘.",
                    "The raft we talked about floats, but it keeps wobbling! How can I keep it steady?", "지난번에 얘기한 뗏목이 뜨긴 하는데 자꾸 흔들려! 어떻게 하면 안 흔들릴까?",
                    new SuggestedPhraseHint("Try adding ___", "___을 더해 봐."), new SuggestedPhraseHint("Keep the weight ___", "무게를 ___ 둬."), "균형 잡힌 뗏목으로 풀밭까지 떠내려가."),
            new Day("균형 잡힌 뗏목을 타고 풀밭까지 떠내려갔대.", "냇물 끝 풀밭", "뗏목 여행에서 가장 기억에 남을 장면을 골라 줘.",
                    "That steady raft carried me all the way down to the meadow! What would you sketch first from the trip?", "균형을 잡은 그 뗏목을 타고 풀밭까지 내려갔어! 넌 이 여행에서 뭘 먼저 그려 두고 싶어?",
                    new SuggestedPhraseHint("I'd sketch the ___", "나라면 ___을 그릴래."), new SuggestedPhraseHint("The best part was ___", "제일 좋았던 건 ___이야."), null)),
    // 상점 이웃의 이틀짜리 짧은 이야기. 손님 응대 말투(해요체)를 지킨다.
    ROCKING_CHAIR(NpcMissionCatalog.ARTHUR, "rocking-chair", "흔들의자 손보기",
            new Day("이웃의 낡은 흔들의자가 삐걱거려 손보기로 했대요.", "삐걱이는 흔들의자", "흔들의자에서 먼저 살펴볼 곳을 골라 주세요.",
                    "A neighbour's old rocking chair creaks with every rock. Where would you look first?", "이웃의 낡은 흔들의자가 흔들 때마다 삐걱거려요. 어디부터 살펴보시겠어요?",
                    new SuggestedPhraseHint("I'd check the ___", "저라면 ___을 살펴볼게요."), new SuggestedPhraseHint("Maybe the ___ is loose", "___이 헐거운 것 같아요."), "조용해진 흔들의자에 마무리 칠을 해요."),
            new Day("흔들의자가 조용해져 마무리 칠만 남았대요.", "마무리 칠", "흔들의자에 어울리는 마무리 색을 골라 주세요.",
                    "The creaky rocking chair we looked at rocks quietly now. Which finish would suit it best?", "지난번에 살펴본 삐걱이던 흔들의자가 이제 조용히 흔들려요. 어떤 마무리 칠이 제일 어울릴까요?",
                    new SuggestedPhraseHint("A ___ finish would suit it", "___ 마감이 어울릴 것 같아요."), new SuggestedPhraseHint("honey oak", "꿀빛 참나무색"), null)),
    BUTTON_BOX(NpcMissionCatalog.CHLOE, "button-box", "단추 상자",
            new Day("가게 안쪽에서 오래된 단추 상자를 찾았대요.", "오래된 단추", "오래된 단추로 만들 수 있는 것을 제안해 주세요.",
                    "I found a box of old buttons in the back of the shop. What could I make with them?", "가게 안쪽에서 오래된 단추 상자를 찾았어요. 이걸로 뭘 만들 수 있을까요?",
                    new SuggestedPhraseHint("You could sew them on ___", "___에 달아 보세요."), new SuggestedPhraseHint("They'd look cute on ___", "___에 달면 귀여울 거예요."), "단추를 단 카디건이 완성돼요."),
            new Day("오래된 단추를 달아 카디건을 완성했대요.", "단추 카디건", "단추 카디건에 어울리는 옷차림을 골라 주세요.",
                    "Those old buttons I showed you are now on a cosy cardigan. What would you wear it with?", "지난번에 보여 드린 오래된 단추를 포근한 카디건에 달았어요. 어떤 옷이랑 입으면 좋을까요?",
                    new SuggestedPhraseHint("I'd wear it with ___", "저라면 ___이랑 입을래요."), new SuggestedPhraseHint("a long skirt", "긴 치마"), null)),
    RAINY_HAIR(NpcMissionCatalog.LEO, "rainy-hair", "비 오는 날의 머리",
            new Day("비 오는 날 머리가 부스스해지는 게 고민이래요.", "부스스한 머리", "비 오는 날 머리를 단정하게 하는 방법을 알려 주세요.",
                    "Rainy days make hair so frizzy. How do you keep yours neat?", "비 오는 날엔 머리가 정말 부스스해져요. 손님은 어떻게 단정하게 하세요?",
                    new SuggestedPhraseHint("I usually ___", "저는 보통 ___해요."), new SuggestedPhraseHint("tie it back", "뒤로 묶다"), "습기에도 끄떡없는 땋은 머리를 연습해요."),
            new Day("비 오는 날에도 단정한 땋은 머리를 새로 만들었대요.", "비에도 단정한 머리", "새로 만든 머리 모양에 이름을 붙여 주세요.",
                    "Remember our chat about rainy-day hair? I tried a braid that stays neat in the damp. What would you call it?", "비 오는 날 머리 이야기 기억나세요? 눅눅해도 단정한 땋은 머리를 해 봤어요. 뭐라고 부르면 좋을까요?",
                    new SuggestedPhraseHint("Let's call it ___", "___이라고 불러요."), new SuggestedPhraseHint("It looks like ___", "___ 같아 보여요."), null)),
    SUNSET_PALETTE(NpcMissionCatalog.CELINE, "sunset-palette", "노을 팔레트",
            new Day("노을빛을 닮은 팔레트를 만들고 싶대요.", "노을빛 색", "노을 팔레트에 넣을 색을 골라 주세요.",
                    "I want to make a palette inspired by the sunset. Which colours would you put in it?", "노을을 닮은 팔레트를 만들고 싶어요. 어떤 색을 넣으면 좋을까요?",
                    new SuggestedPhraseHint("I'd add a soft ___", "부드러운 ___을 넣을래요."), new SuggestedPhraseHint("warm peach", "따뜻한 복숭아색"), "완성된 노을 팔레트를 처음 써 봐요."),
            new Day("노을 팔레트를 완성해 처음 써 보려 한대요.", "노을 팔레트 첫 화장", "노을 팔레트가 어울리는 자리를 골라 주세요.",
                    "The sunset palette we planned is finished! Where would you wear these colours?", "지난번에 함께 고른 노을 팔레트가 완성됐어요! 이 색은 어디에 갈 때 하면 좋을까요?",
                    new SuggestedPhraseHint("I'd wear it to ___", "___에 갈 때 하고 싶어요."), new SuggestedPhraseHint("an evening picnic", "저녁 소풍"), null)),
    TREE_HOUSE(NpcMissionCatalog.BRUNO, "tree-house", "나무 위 작은 집",
            new Day("작은 나무 위 집 설계도를 그리고 있대요.", "나무 위 설계도", "나무 위 집에 꼭 있어야 할 것을 골라 주세요.",
                    "I'm sketching a tiny treehouse. What must it have?", "작은 나무 위 집을 그려 보고 있어요. 꼭 있어야 할 게 뭘까요?",
                    new SuggestedPhraseHint("It needs a ___", "___이 꼭 있어야 해요."), new SuggestedPhraseHint("a rope ladder", "줄사다리"), "사다리와 둥근 창을 그려 넣어요."),
            new Day("나무 위 집 설계도에 줄사다리와 둥근 창을 그려 넣었대요.", "둥근 창 너머", "나무 위 집에 올라가면 가장 먼저 할 일을 골라 주세요.",
                    "Remember the treehouse sketch? I added a ladder and a round window. What would you do up there first?", "나무 위 집 설계도 기억나세요? 사다리랑 둥근 창을 그려 넣었어요. 올라가면 뭐부터 하실래요?",
                    new SuggestedPhraseHint("I'd love to ___", "___하고 싶어요."), new SuggestedPhraseHint("watch the clouds", "구름 구경하기"), null));

    final NpcMissionCatalog npc;
    final String key;
    final String titleKo;
    private final List<Day> days;

    private record Day(String newsKo, String title, String guide, String english, String korean,
                       SuggestedPhraseHint phrase1, SuggestedPhraseHint phrase2, String preview) {}

    NpcEpisode(NpcMissionCatalog npc, String key, String titleKo, Day... days) {
        this.npc = npc;
        this.key = key;
        this.titleKo = titleKo;
        this.days = List.of(days);
    }

    /** 이 이야기가 이어지는 날 수. 주민 이야기는 3일, 상점 이웃의 짧은 이야기는 2일이다. */
    int dayCount() {
        return days.size();
    }

    /** 이 날이 이야기의 마지막 날인지. 모르는 이야기·날이면 false다. */
    static boolean finalDay(String key, Integer day) {
        var episode = forDay(key, day);
        return episode != null && day == episode.dayCount();
    }

    Mission seed(int day) {
        Day seed = days.get(day - 1);
        return new Mission(key + "-" + day, seed.title(), seed.guide(), seed.english(), seed.korean(),
                seed.phrase1(), seed.phrase2());
    }

    Mission opening(int day, NpcStoryletContext context) {
        Mission chapter = seed(day);
        // 장면 변형 인사는 주민 반말이다. 상점 이웃은 정해진 손님 응대 인사를 그대로 쓴다.
        if (npc.isShop()) return chapter;
        var any = StoryletSelector.Condition.ANY;
        var fallback = new StoryletSelector.Candidate<>(chapter.key(), chapter, any);
        var rain = day == 1
                ? new NpcVisitGreeting("Let's chat a bit while it rains.", "비가 오는 동안 잠깐 이야기할까?")
                : new NpcVisitGreeting("Let's keep talking while it rains.", "비가 오는 동안 이야기 좀 더 하자.");
        var bench = new NpcVisitGreeting("There's room on this bench for us both.", "이 벤치에 우리 둘 다 앉을 자리가 있네.");
        var variants = List.of(
                new StoryletSelector.Candidate<>(chapter.key() + "-rain", chapter.greetedBy(rain),
                        any.with(StoryletSelector.Field.WEATHER, "RAIN", "THUNDERSTORM")),
                new StoryletSelector.Candidate<>(chapter.key() + "-bench", chapter.greetedBy(bench),
                        any.with(StoryletSelector.Field.PLACE_TAGS, "BENCH").with(StoryletSelector.Field.WEATHER, "CLEAR")));
        return StoryletSelector.select(context.facts(), variants, fallback, java.util.Map.of(),
                context.seed(), context.eventNo()).payload();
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

    static NpcEpisode forDay(String key, Integer day) {
        if (key == null || day == null) return null;
        for (var episode : values()) {
            if (episode.key.equals(key)) {
                return day >= 1 && day <= episode.days.size() ? episode : null;
            }
        }
        return null;
    }
}
