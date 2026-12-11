package com.writeloop.service;

import java.util.Set;

enum NpcGiftCatalog {
    OLIVER(Set.of("cloudDesk", "mufflerRed", "catPostDesk"), Set.of("capBlue", "books", "armchair"),
            "Oh, I'd take this on the cloud with me!", "이건 구름 위에서도 곁에 두고 싶어!",
            "You know, this reminds me of home.", "이걸 보니 고향 바람이 떠오르네.",
            "For me? How kind of you, dear neighbour.", "나 주려고 골랐어? 마음이 따뜻해지네."),
    HAZEL(Set.of("smallPlant", "plant", "rainbootPlanter"), Set.of("capGreen", "vestGreen", "wear-hat-peddler-straw"),
            "Come see, Fern! Look what our friend brought us.", "고사리야, 와 봐! 우리 친구가 뭘 가져왔나 봐.",
            "Oh, there's a little bit of the garden in this.", "어머, 여기에도 정원 느낌이 살짝 나네.",
            "You thought of me? That's sweet.", "내 생각이 났어? 다정하기도 해."),
    MILO(Set.of("wear-hat-bramble-beret", "tshirtOrange"), Set.of("capOrange", "rug", "shortsRed"),
            "Oh! Those colours make me dream of jam tarts.", "와! 이 색을 보니까 잼 타르트가 떠올라.",
            "This has picnic day written all over it!", "이거 보니까 당장 소풍 가고 싶어!",
            "Thanks! You made my day!", "고마워! 갓 구운 빵 냄새 맡을 때만큼 기분 좋아!"),
    LUNA(Set.of("stargazerBed", "floorLamp"), Set.of("lamp", "frame", "necklaceGold"),
            "Oh... a little piece of my night sky.", "아… 내 밤하늘을 한 조각 떼어 온 것 같아.",
            "I was humming just now. This fits the tune.", "방금 흥얼거리던 선율이랑 잘 어울려.",
            "That's lovely of you. I like your taste.", "마음 써 줘서 고마워. 네 취향, 꽤 괜찮네."),
    KYLE(Set.of("backpackRed", "wear-hat-breakwater-bucket"), Set.of("shoesBrown", "capOrange", "shortsBrown"),
            "Ha! Now my boots are itching to hit the trail.", "하! 벌써 장화 신고 길을 나서고 싶어지는데.",
            "I know just the trip for this.", "이걸 가져가고 싶은 여행지가 딱 떠올랐어.",
            "Cheers, friend. That was good of you!", "고맙다, 친구. 덕분에 기분이 좋아졌어!"),
    ARTHUR(Set.of("books"), Set.of("frame"),
            "I love the shape of this!", "모양이 참 곱네요. 한참 보고 싶어요!",
            "Fine grain on this. You chose well.", "나뭇결이 좋네요. 잘 고르셨어요.",
            "Thank you. I'll keep it by my workbench.", "고마워요. 작업대 옆에 잘 둘게요."),
    CHLOE(Set.of("mufflerRed"), Set.of("rug"),
            "Oh, that would go beautifully with my coat!", "제 코트에 꼭 맞는 느낌이에요!",
            "Ooh, this would pair nicely with a scarf!", "어머, 스카프랑 같이 두면 잘 어울리겠어요!",
            "How thoughtful! I'll find it a special spot.", "세심하시네요! 특별한 자리에 놓아 둘게요."),
    LEO(Set.of("capGreen"), Set.of("frame"),
            "What a fresh look! That's just my style.", "산뜻하네요! 딱 제 취향이에요.",
            "Nice! This has a really cool vibe.", "좋네요! 분위기가 정말 멋져요.",
            "Thanks! That just made my day at the salon.", "고마워요! 덕분에 오늘 미용실 분위기가 밝아졌어요."),
    CELINE(Set.of("necklaceGold"), Set.of("floorLamp"),
            "I love the way this catches the light.", "빛을 받으니 더 고와 보여요.",
            "What a lovely tone. It suits this room.", "빛깔이 참 고와요. 이 방에 잘 어울리네요.",
            "Thank you. It brightens my whole counter.", "고마워요. 덕분에 진열대가 한층 환해졌어요."),
    BRUNO(Set.of("frame"), Set.of("rug"),
            "That's exactly the detail my room needed.", "제 방에 꼭 필요한 장식이에요.",
            "Good proportions. This fits right in.", "비율이 좋네요. 공간에 딱 맞아요.",
            "Thank you. I'll find the right place for it.", "고마워요. 어울리는 자리를 꼭 찾아 둘게요.");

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
