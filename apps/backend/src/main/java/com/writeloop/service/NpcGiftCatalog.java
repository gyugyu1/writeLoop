package com.writeloop.service;

import java.util.Set;

enum NpcGiftCatalog {
    OLIVER(Set.of("cloudDesk", "mufflerRed", "catPostDesk"), Set.of("capBlue", "books", "armchair"),
            "Oh, I'd take this on the cloud with me!", "이건 구름 위에까지 가져가고 싶군!",
            "You know, this reminds me of home.", "이걸 보니 고향 생각이 나는군.",
            "For me? How kind of you, dear neighbour.", "날 주는 건가? 고맙네, 이웃."),
    HAZEL(Set.of("smallPlant", "plant", "rainbootPlanter"), Set.of("capGreen", "vestGreen", "wear-hat-peddler-straw"),
            "Come see, Fern! Look what our friend brought us.", "고사리야, 와 봐! 우리 친구가 뭘 가져왔나 봐.",
            "Oh, there's a little bit of the garden in this.", "어머, 여기에도 정원 느낌이 살짝 나네.",
            "You thought of me? That's sweet.", "내 생각이 났어? 다정하기도 해."),
    MILO(Set.of("wear-hat-bramble-beret", "tshirtOrange"), Set.of("capOrange", "rug", "shortsRed"),
            "Oh! Those colours make me dream of jam tarts.", "와! 이 색을 보니까 잼 타르트가 떠올라.",
            "This has picnic day written all over it!", "이거 보니까 당장 소풍 가고 싶어!",
            "Thanks! Stay for a bun while it's warm?", "고마워! 따끈할 때 빵 하나 먹고 갈래?"),
    LUNA(Set.of("stargazerBed", "floorLamp"), Set.of("lamp", "frame", "necklaceGold"),
            "Oh... a little piece of my night sky.", "아… 내 밤하늘을 한 조각 떼어 온 것 같아.",
            "I was humming just now. This fits the tune.", "방금 흥얼거리던 선율이랑 잘 어울려.",
            "That's lovely of you. Sit with me a while?", "마음 써 줘서 고마워. 잠깐 같이 앉을래?"),
    KYLE(Set.of("backpackRed", "wear-hat-breakwater-bucket"), Set.of("shoesBrown", "capOrange", "shortsBrown"),
            "Ha! Now my boots are itching to hit the trail.", "하! 벌써 장화 신고 길을 나서고 싶어지는데.",
            "I know just the trip for this.", "이걸 가져가고 싶은 여행지가 딱 떠올랐어.",
            "Cheers, friend. That was good of you!", "고맙다, 친구. 덕분에 기분이 좋아졌어!");

    enum Tier {
        FAVORITE(3), LIKED(2), NORMAL(1);
        final int points;
        Tier(int points) { this.points = points; }
    }

    record Reaction(Tier tier, String en, String ko) {}

    final Set<String> favorites;
    final Set<String> likes;
    private final Reaction favorite;
    private final Reaction liked;
    private final Reaction normal;

    NpcGiftCatalog(Set<String> favorites, Set<String> likes, String favoriteEn, String favoriteKo,
                   String likedEn, String likedKo, String normalEn, String normalKo) {
        this.favorites = favorites;
        this.likes = likes;
        this.favorite = new Reaction(Tier.FAVORITE, favoriteEn, favoriteKo);
        this.liked = new Reaction(Tier.LIKED, likedEn, likedKo);
        this.normal = new Reaction(Tier.NORMAL, normalEn, normalKo);
    }

    Reaction reaction(String type) {
        if (favorites.contains(type)) return favorite;
        return likes.contains(type) ? liked : normal;
    }
}
