package com.writeloop.service;

import com.writeloop.service.CoachQueryAnalyzer.IntentCategory;

import java.util.Arrays;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

import static com.writeloop.service.CoachTextMatcher.containsAny;
import static com.writeloop.service.CoachTextMatcher.normalizeText;

final class CoachQueryPatterns {

    private CoachQueryPatterns() {
    }

    static final Pattern ENGLISH_PHRASE_PATTERN = Pattern.compile("[A-Za-z][A-Za-z0-9' -]{2,}");
    static final Pattern QUOTED_PHRASE_PATTERN = Pattern.compile("\"([^\"]+)\"");
    private static final Pattern LEARN_FAMILY_PATTERN = Pattern.compile(
            "(?:\\uBC30\\uC6B0\\S*|\\uBC30\\uC6CC\\S*|\\uC775\\uD788\\S*|\\uC775\\uD600\\S*|\\uC5F0\\uC2B5\\S*|learn\\S*)"
    );

    static final Map<String, String> LEARN_TARGET_TRANSLATIONS = longestKeyFirst(
            Map.entry("\uC720\uB3C4", "judo"),
            Map.entry("\uD0DC\uAD8C\uB3C4", "taekwondo"),
            Map.entry("\uAC80\uB3C4", "kendo"),
            Map.entry("\uC218\uC601", "swimming"),
            Map.entry("\uD53C\uC544\uB178", "piano"),
            Map.entry("\uAE30\uD0C0", "guitar"),
            Map.entry("\uCF54\uB529", "coding"),
            Map.entry("\uD504\uB85C\uADF8\uB798\uBC0D", "programming"),
            Map.entry("\uC601\uC5B4", "English"),
            Map.entry("\uC77C\uBCF8\uC5B4", "Japanese"),
            Map.entry("\uC911\uAD6D\uC5B4", "Chinese"),
            Map.entry("\uC2A4\uD398\uC778\uC5B4", "Spanish"),
            Map.entry("\uD504\uB791\uC2A4\uC5B4", "French"),
            Map.entry("\uB3C5\uC77C\uC5B4", "German"),
            Map.entry("\uC694\uB9AC", "cooking"),
            Map.entry("\uCD95\uAD6C", "soccer"),
            Map.entry("\uB18D\uAD6C", "basketball"),
            Map.entry("\uD14C\uB2C8\uC2A4", "tennis")
    );

    static final Map<String, String> VISIT_TARGET_TRANSLATIONS = longestKeyFirst(
            Map.entry("\uBA54\uC774\uB4DC\uCE74\uD398", "maid cafe"),
            Map.entry("\uBC15\uBB3C\uAD00", "museum"),
            Map.entry("\uCD95\uC81C", "festival"),
            Map.entry("\uC804\uC2DC", "exhibition"),
            Map.entry("\uBB38\uD654", "culture"),
            Map.entry("\uC2A4\uD398\uC778", "Spain"),
            Map.entry("\uC77C\uBCF8", "Japan"),
            Map.entry("\uD55C\uAD6D", "Korea"),
            Map.entry("\uB3C4\uC2DC", "city"),
            Map.entry("\uC7A5\uC18C", "place"),
            Map.entry("\uACF3", "place")
    );

    static final Map<String, String> GROWTH_TARGET_TRANSLATIONS = longestKeyFirst(
            Map.entry("근력", "strength"),
            Map.entry("체력", "stamina"),
            Map.entry("지구력", "endurance"),
            Map.entry("유연성", "flexibility"),
            Map.entry("자신감", "confidence"),
            Map.entry("집중력", "focus"),
            Map.entry("영향력", "influence"),
            Map.entry("면역력", "immunity"),
            Map.entry("근육", "muscle"),
            Map.entry("실력", "skills"),
            Map.entry("영어 실력", "English skills"),
            Map.entry("말하기 실력", "speaking skills"),
            Map.entry("발음", "pronunciation")
    );

    static final Map<String, String> REDUCE_TARGET_TRANSLATIONS = longestKeyFirst(
            Map.entry("스트레스", "stress"),
            Map.entry("불안", "anxiety"),
            Map.entry("걱정", "worry"),
            Map.entry("지출", "spending"),
            Map.entry("소비", "spending"),
            Map.entry("스크린 타임", "screen time"),
            Map.entry("체지방", "body fat"),
            Map.entry("체중", "weight"),
            Map.entry("피로", "fatigue"),
            Map.entry("압박감", "pressure")
    );

    // 표에서 질문에 들어 있는 첫 키를 고른다. 키가 겹치면(실력, 영어 실력) 긴 키가 먼저 맞아야 하고,
    // Map.ofEntries는 JVM을 시작할 때마다 순서가 바뀌어 배포마다 결과가 달라졌다.
    @SafeVarargs
    private static Map<String, String> longestKeyFirst(Map.Entry<String, String>... entries) {
        Map<String, String> ordered = new LinkedHashMap<>();
        Arrays.stream(entries)
                .sorted(Comparator.comparingInt((Map.Entry<String, String> entry) -> entry.getKey().length()).reversed())
                .forEach(entry -> ordered.put(entry.getKey(), entry.getValue()));
        return java.util.Collections.unmodifiableMap(ordered);
    }

    static EnumSet<IntentCategory> inferIntentCategories(String text) {
        String normalized = normalizeText(text);
        String compact = compactText(text);
        EnumSet<IntentCategory> categories = EnumSet.noneOf(IntentCategory.class);

        if (containsAny(normalized,
                "\uCCAB \uBB38\uC7A5", "\uCCAB \uBB38\uB2E8", "\uC2DC\uC791 \uBB38\uC7A5", "\uBB38\uC7A5 \uC2DC\uC791", "\uB3C4\uC785",
                "\uB3C4\uC785\uBD80", "\uC2A4\uD0C0\uD130", "\uC624\uD504\uB2DD", "\uC5B4\uB5BB\uAC8C \uC2DC\uC791",
                "\uBB50\uB77C \uC2DC\uC791", "\uBB50\uB85C \uC2DC\uC791", "\uCCAB \uC904", "\uCCAB\uC904",
                "\uCCAB \uBB38\uC7A5 \uBB50\uB77C", "\uCCAB \uBB38\uC7A5 \uBB50\uB85C",
                "\uB3C4\uC785 \uBB50\uB77C", "\uB3C4\uC785 \uC5B4\uB5BB\uAC8C",
                "starter", "first sentence", "opening sentence", "open with", "how should i start", "start with")
                || containsAny(compact,
                "\uBB50\uB77C\uC2DC\uC791", "\uBB50\uB85C\uC2DC\uC791", "\uBB50\uB77C\uC2DC\uC791\uD574", "\uBB50\uB85C\uC2DC\uC791\uD574",
                "\uCCAB\uC904", "\uCCAB\uC904\uBB50\uB77C", "\uCCAB\uC904\uBB50\uB85C",
                "\uCCAB\uBB38\uC7A5\uBB50\uB77C", "\uCCAB\uBB38\uC7A5\uBB50\uB85C",
                "\uB3C4\uC785\uBB50\uB77C", "\uB3C4\uC785\uC5B4\uB5BB\uAC8C")) {
            categories.add(IntentCategory.STARTER);
        }
        if (containsAny(normalized,
                "\uC65C", "\uC774\uC720", "\uB54C\uBB38", "\uADF8\uB798\uC11C",
                "why", "reason", "because", "one reason is that")) {
            categories.add(IntentCategory.REASON);
        }
        if (containsAny(normalized,
                "\uC608\uC2DC", "\uC608\uB97C \uB4E4\uC5B4", "\uC0AC\uB840", "\uC0D8\uD50C",
                "example", "for example", "for instance", "case", "sample")) {
            categories.add(IntentCategory.EXAMPLE);
        }
        if (containsAny(normalized,
                "\uAC1C\uC778\uC801\uC73C\uB85C", "\uB0B4 \uC0DD\uAC01", "\uB0B4\uC0DD\uAC01", "\uC81C \uC0DD\uAC01", "\uC81C\uC0DD\uAC01", "\uC758\uACAC", "\uC785\uC7A5",
                "personally", "from my perspective", "in my opinion", "i think", "opinion")) {
            categories.add(IntentCategory.OPINION);
        }
        if (containsAny(normalized,
                "\uBE44\uAD50", "\uCC28\uC774", "\uBC18\uBA74", "\uBC18\uB300\uB85C", "\uBC18\uB300 \uC758\uACAC", "\uB2E4\uB978 \uD55C\uD3B8", "\uC7A5\uB2E8\uC810",
                "compare", "difference", "similar", "on the other hand", "whereas")) {
            categories.add(IntentCategory.COMPARISON);
        }
        if (containsAny(normalized,
                "\uC2B5\uAD00", "\uB8E8\uD2F4", "\uC77C\uC0C1", "\uB9E4\uC77C", "\uC790\uC8FC",
                "habit", "routine", "usually", "every day", "often")) {
            categories.add(IntentCategory.HABIT);
        }
        if (containsAny(normalized,
                "\uACC4\uD68D", "\uBAA9\uD45C", "\uC55E\uC73C\uB85C", "\uC62C\uD574", "\uC7A5\uAE30\uC801",
                "future", "plan", "goal", "long run", "in the long run", "this year")) {
            categories.add(IntentCategory.FUTURE);
        }
        if (containsAny(normalized,
                "\uAD6C\uCCB4", "\uC790\uC138\uD788", "\uC124\uBA85", "\uD55C \uBC88 \uB354", "\uB354 \uAD6C\uCCB4",
                "detail", "specific", "specifically", "more clearly", "explain")) {
            categories.add(IntentCategory.DETAIL);
        }
        if (containsAny(normalized,
                "\uAD6C\uC870", "\uD750\uB984", "\uC815\uB9AC", "\uBB50\uBD80\uD130", "\uC21C\uC11C",
                "structure", "flow", "organize", "order", "guide", "what to write first")) {
            categories.add(IntentCategory.STRUCTURE);
        }
        if (containsAny(normalized,
                "\uC7A5\uB2E8\uC810", "\uCC2C\uBC18", "\uD55C\uD3B8", "\uB2E4\uB978 \uD55C\uD3B8",
                "pros and cons", "advantage", "disadvantage", "on the one hand", "overall")) {
            categories.add(IntentCategory.BALANCE);
        }

        return categories;
    }

    static boolean looksLikeSocializeMeaning(String normalizedText) {
        boolean hasPerson = containsAny(
                normalizedText,
                "\uCE5C\uAD6C", "\uCE5C\uAD6C\uB4E4", "\uC0AC\uB78C", "\uC0AC\uB78C\uB4E4", "\uB3D9\uB8CC", "\uC9C0\uC778",
                "friend", "friends", "people", "person", "coworker", "coworkers", "classmate", "classmates"
        );
        boolean hasSocialAction = containsAny(
                normalizedText,
                "\uB9CC\uB098", "\uB9CC\uB0A0", "\uB9CC\uB09C", "\uB9CC\uB0A8", "\uC5B4\uC6B8", "\uC5B4\uC6B8\uB9B0",
                "\uB180", "\uB17C", "\uB17C\uB2E4", "\uB17C\uB2E4\uACE0", "\uBCF4\uB2E4", "\uBCF4\uB0B4", "\uBCF4\uB0B8",
                "\uC2DC\uAC04", "\uC2DC\uAC04\uC744 \uBCF4\uB0B4", "\uC2DC\uAC04 \uBCF4\uB0B4", "\uC5F0\uB77D",
                "\uC5F0\uB77D\uD55C", "\uB300\uD654", "\uB300\uD654\uD55C", "\uC5F0\uACB0", "\uC5F0\uACB0\uB41C", "\uCE5C\uD574",
                "\uCE5C\uD574\uC9C0",
                "meet", "meeting", "see", "hang out", "catch up", "get together",
                "spend time", "stay in touch", "keep in touch", "talk with", "talk to", "connect with"
        );
        return hasPerson && hasSocialAction;
    }

    static boolean looksLikeExpandedSocializeMeaning(String normalizedText) {
        boolean hasPerson = containsAny(
                normalizedText,
                "친구", "친구들", "사람", "사람들", "동료", "지인", "상대", "누군가",
                "friend", "friends", "people", "person", "coworker", "coworkers", "classmate", "classmates"
        );
        boolean hasClosenessAction = containsAny(
                normalizedText,
                "가까워", "가까워지", "친밀", "친해지", "말 걸", "사귀",
                "get closer", "become closer", "get close"
        );
        return hasPerson && hasClosenessAction;
    }

    static boolean looksLikeLearningMeaning(String normalizedText) {
        return LEARN_FAMILY_PATTERN.matcher(normalizedText).find()
                || containsAny(
                normalizedText,
                "\uBC30\uC6B0\uACE0 \uC2F6", "\uBC30\uC6B0\uACE0", "\uBC30\uC6B0\uB2E4", "\uBC30\uC6B0\uB824",
                "\uBC30\uC6CC\uC57C", "\uBC30\uC6B0\uB824\uACE0", "\uBC30\uC6B0\uAC8C", "\uC775\uD788",
                "want to learn", "start learning", "learning", "learn"
        );
    }

    static boolean looksLikeGrowthMeaning(String normalizedText) {
        if (containsAny(normalizedText, "좋게 만들", "더 좋게", "좋아지게")
                && containsAny(normalizedText, "발음", "pronunciation")) {
            return true;
        }
        boolean hasGrowthVerb = containsAny(
                normalizedText,
                "키우", "늘리", "높이", "기르", "강화", "향상", "개선", "발전", "발달", "boost", "build up", "increase", "improve", "develop"
        );
        boolean hasGrowthTarget = containsAny(
                normalizedText,
                "근력", "체력", "지구력", "유연성", "자신감", "집중력", "영향력", "면역력", "근육", "실력", "발음",
                "strength", "stamina", "endurance", "flexibility", "confidence", "focus", "influence", "immunity", "muscle", "skills", "skill", "pronunciation"
        );
        return hasGrowthVerb && (hasGrowthTarget || normalizedText.contains("싶"));
    }

    static boolean looksLikeReduceManageMeaning(String normalizedText) {
        boolean hasReduceVerb = containsAny(
                normalizedText,
                "줄이", "낮추", "완화", "관리", "조절", "통제", "억제", "cut down", "reduce", "lower", "manage", "control"
        );
        boolean hasReduceTarget = containsAny(
                normalizedText,
                "스트레스", "불안", "걱정", "지출", "소비", "스크린 타임", "체지방", "체중", "피로", "압박감",
                "stress", "anxiety", "worry", "spending", "screen time", "body fat", "weight", "fatigue", "pressure"
        );
        return hasReduceVerb && (hasReduceTarget || normalizedText.contains("싶"));
    }

    static boolean looksLikeSleepMeaning(String normalizedText) {
        return containsAny(
                normalizedText,
                "\uC7A0", "\uC218\uBA74", "\uC790\uACE0", "\uC790\uB2E4", "\uC790\uB7EC", "\uC7A0\uB4E4", "\uC794\uB2E4", "\uC790\uB294", "\uCE68\uB300",
                "sleep", "asleep", "bed", "go to bed"
        );
    }

    static boolean looksLikeStudyMeaning(String normalizedText) {
        return containsAny(
                normalizedText,
                "\uACF5\uBD80", "\uC5F0\uC2B5", "\uBC30\uC6B0", "\uC775\uD788",
                "study", "learning", "learn", "practice"
        );
    }

    static boolean looksLikeRestMeaning(String normalizedText) {
        return containsAny(
                normalizedText,
                "\uC26C\uB2E4", "\uC26C\uACE0", "\uC277", "\uD734\uC2DD", "\uD55C\uC228 \uB3CC", "\uB9C8\uC74C \uB193",
                "rest", "relax", "break", "unwind"
        );
    }

    private static boolean looksLikeOnlineRelationshipStateChange(String normalizedText) {
        boolean hasOnline = containsAny(normalizedText, "\uC778\uD130\uB137", "\uC628\uB77C\uC778", "internet", "online");
        boolean hasRelationship = containsAny(
                normalizedText,
                "\uB9CC\uB0A8", "\uB9CC\uB098", "\uAD00\uACC4", "\uC5F0\uACB0", "\uC5F0\uB77D", "\uB300\uD654",
                "\uCE5C\uD574", "\uB9FA", "\uB9CC\uB4E4", "meet", "meeting", "relationship", "relationships",
                "connect", "contact", "talk"
        );
        boolean hasQualifier = containsAny(
                normalizedText,
                "\uC790\uC5F0\uC2A4\uB7FD", "\uC790\uC5F0\uC2A4\uB7EC", "\uC790\uC5F0\uC2A4\uB7EC\uC6CC", "\uC775\uC219", "\uC775\uC219\uD574", "\uD3B8\uD574",
                "\uD3B8\uC548", "\uD754\uD574", "\uB2F9\uC5F0", "\uC26C\uC6CC", "\uC26C\uC6CC\uC84C", "\uB354 \uC26C\uC6CC",
                "\uB35C \uC5B4\uC0C9", "\uC5B4\uC0C9\uD558\uC9C0 \uC54A", "\uBD80\uB2F4\uC5C6", "\uC775\uC219\uD574\uC84C",
                "\uD3B8\uD574\uC84C", "\uC790\uC5F0\uC2A4\uB7EC\uC6CC\uC84C",
                "natural", "normal", "comfortable", "common", "easier"
        );
        return hasOnline && hasRelationship && hasQualifier;
    }

    static boolean looksLikeStateChangeMeaning(String normalizedText, String promptContext) {
        return looksLikeOnlineRelationshipStateChange(normalizedText)
                || looksLikeExpandedOnlineRelationshipStateChange(normalizedText)
                || looksLikePromptScopedOnlineRelationshipStateChange(normalizedText, promptContext);
    }

    private static boolean looksLikeExpandedOnlineRelationshipStateChange(String normalizedText) {
        boolean hasOnline = containsAny(normalizedText, "인터넷", "온라인", "internet", "online");
        boolean hasRelationship = containsAny(
                normalizedText,
                "만남", "만나", "관계", "연결", "연락", "대화",
                "친해", "가까워", "말 걸", "말 거", "맺", "만들",
                "meet", "meeting", "relationship", "relationships", "connect", "contact", "talk"
        );
        boolean hasQualifier = containsAny(
                normalizedText,
                "자연스럽", "익숙", "편해", "편하다", "편안", "쉬워",
                "덜 어색", "어색하지 않", "어색해", "부담없",
                "natural", "normal", "comfortable", "common", "easier", "less awkward", "awkward"
        );
        return hasOnline && hasRelationship && hasQualifier;
    }

    private static boolean looksLikePromptScopedOnlineRelationshipStateChange(String normalizedQuestion, String promptContext) {
        boolean promptSignalsRelationshipChange = containsAny(
                promptContext,
                "technology", "online", "internet", "relationship", "relationships", "stay in touch",
                "technology changed", "온라인", "인터넷", "관계", "연락", "대화", "만남"
        );
        if (!promptSignalsRelationshipChange) {
            return false;
        }

        boolean hasRelationship = containsAny(
                normalizedQuestion,
                "사람", "사람들", "친구", "친구들", "연락", "대화", "만남", "만나",
                "친해", "친해지", "가까워", "가까워지", "말 걸", "말 거", "멀리 사는",
                "relationship", "people", "friends", "contact", "talk", "meet", "closer"
        );
        boolean hasQualifier = containsAny(
                normalizedQuestion,
                "자연스럽", "익숙", "편해", "편하다", "편안", "쉬워",
                "덜 어색", "어색하지 않", "어색해", "부담없",
                "natural", "comfortable", "normal", "easier", "less awkward", "awkward"
        );
        return hasRelationship && hasQualifier;
    }

    static boolean looksLikeVisitInterestMeaning(String normalizedText) {
        boolean hasVisitOrInterestAction = containsAny(
                normalizedText,
                "\uAC00\uBCF4", "\uAC00\uACE0 \uC2F6", "\uBC29\uBB38", "\uACBD\uD5D8", "\uCCB4\uD5D8", "\uB458\uB7EC\uBCF4",
                "\uD0D0\uD5D8", "\uAD81\uAE08", "\uAD00\uC2EC", "\uD765\uBBF8",
                "visit", "go to", "experience", "explore", "curious", "interested"
        );
        boolean hasTargetCue = containsAny(
                normalizedText,
                "\uCE74\uD398", "\uBC15\uBB3C\uAD00", "\uCD95\uC81C", "\uC804\uC2DC", "\uBB38\uD654", "\uB3C4\uC2DC",
                "\uC7A5\uC18C", "\uACF3", "\uAD6D\uAC00", "\uC2A4\uD398\uC778", "\uC77C\uBCF8", "\uD55C\uAD6D",
                "cafe", "museum", "festival", "exhibition", "culture", "city", "place"
        );
        return hasVisitOrInterestAction && hasTargetCue;
    }

    private static boolean hasStructureCue(String normalizedQuestion, String compactQuestion) {
        return containsAny(
                normalizedQuestion,
                "\uAD6C\uC870", "\uD750\uB984", "\uC21C\uC11C", "\uBB50\uBD80\uD130", "\uC2DC\uC791", "\uAC00\uC774\uB4DC",
                "structure", "flow", "order", "guide", "how should i start", "what to write first"
        ) || containsAny(compactQuestion, "\uBB50\uBD80\uD130", "\uC5B4\uB5BB\uAC8C\uC2DC\uC791");
    }

    static boolean hasLookupSayCue(String normalizedQuestion, String compactQuestion) {
        return containsAny(
                normalizedQuestion,
                "\uC601\uC5B4\uB85C", "\uC5B4\uB5BB\uAC8C \uB9D0", "\uBB50\uB77C\uACE0 \uB9D0",
                "\uB77C\uACE0 \uB9D0", "\uB9D0\uD558\uACE0 \uC2F6", "\uC5B4\uB5BB\uAC8C \uD45C\uD604",
                "\uD45C\uD604\uD558\uACE0 \uC2F6", "\uC601\uC5B4 \uD45C\uD604", "\uC5B4\uB5BB\uAC8C \uD45C\uD604\uD574",
                "\uC5B4\uB5BB\uAC8C \uD45C\uD604\uD558\uC9C0", "\uC5B4\uB5BB\uAC8C \uB9D0\uD574",
                "how do i say", "want to say", "how should i say"
        ) || containsAny(
                compactQuestion,
                "\uB9D0\uD558\uACE0\uC2F6", "\uB9D0\uD558\uACE0\uC2F6\uC5B4", "\uB9D0\uD558\uACE0\uC2F6\uB2E4",
                "\uB77C\uACE0\uD558\uACE0\uC2F6", "\uB77C\uACE0\uD558\uACE0\uC2F6\uC5B4", "\uB77C\uACE0\uD558\uACE0\uC2F6\uB2E4",
                "\uB2E4\uACE0\uD558\uACE0\uC2F6", "\uB2E4\uACE0\uD558\uACE0\uC2F6\uC5B4", "\uB2E4\uACE0\uD558\uACE0\uC2F6\uB2E4",
                "\uB9D0\uD574", "\uC5B4\uB5BB\uAC8C\uB9D0", "\uC5B4\uCF00\uB9D0\uD574", "\uC5B4\uB5BB\uAC8C\uD45C\uD604",
                "\uD45C\uD604\uD574", "\uC601\uC5B4\uD45C\uD604", "\uBB50\uB77C\uACE0", "\uC601\uC5B4\uB85C",
                "\uC5B4\uB5BB\uAC8C\uD45C\uD604\uD574", "\uC5B4\uB5BB\uAC8C\uD45C\uD604\uD558\uC9C0", "\uC5B4\uCF00\uD45C\uD604\uD574"
        );
    }

    static boolean hasMeaningKeywordCue(String normalizedQuestion, String compactQuestion) {
        return containsAny(
                normalizedQuestion,
                "\uB73B", "\uC758\uBBF8", "\uBB34\uC2A8 \uB73B", "\uB73B\uC774 \uBB50\uC57C", "\uB73B\uC774 \uBB54\uC9C0",
                "meaning", "what does", "means", "mean"
        ) || containsAny(
                compactQuestion,
                "\uB73B", "\uC758\uBBF8", "\uBB34\uC2A8\uB73B", "\uB73B\uC774\uBB50\uC57C", "\uB73B\uC774\uBB54\uC9C0"
        );
    }

    static boolean hasMeaningExpressionCue(
            String normalizedQuestion,
            String compactQuestion,
            EnumSet<IntentCategory> intents
    ) {
        if (hasSupportStyleIntent(intents)) {
            return false;
        }

        if (containsAny(normalizedQuestion, "\uADF8\uAC70", "\uC774\uAC70", "\uC800\uAC70", "that thing", "this thing")) {
            return false;
        }

        boolean hasExpressionWord = containsAny(
                normalizedQuestion,
                "\uD45C\uD604", "\uB2E8\uC5B4", "\uBB38\uC7A5", "\uC774 \uB9D0", "\uC774 \uBB38\uC7A5",
                "expression", "phrase", "word", "sentence"
        );
        boolean asksNaturalLookup = containsAny(
                normalizedQuestion,
                "\uC790\uC5F0\uC2A4\uB7EC", "\uC5B4\uB5A4", "\uBB34\uC2A8", "\uCD94\uCC9C", "\uC54C\uB824",
                "natural", "recommend", "which expression", "what expression"
        ) || containsAny(
                compactQuestion,
                "\uD45C\uD604\uBB50", "\uD45C\uD604\uC790\uC5F0", "\uC790\uC5F0\uC2A4\uB7EC", "\uC5B4\uB5A4\uD45C\uD604"
        );
        return hasExpressionWord && asksNaturalLookup;
    }

    static boolean hasSupportStyleIntent(EnumSet<IntentCategory> intents) {
        return !intents.isEmpty();
    }

    static boolean hasSupportMetaCue(String normalizedQuestion, String compactQuestion) {
        return containsAny(
                normalizedQuestion,
                "\uC774 \uC9C8\uBB38\uC5D0\uC11C", "\uB9D0\uD560 \uB54C", "\uC4F8 \uB54C", "\uC4F8 \uC218 \uC788\uB294",
                "\uBD99\uC77C \uB54C", "\uB123\uC744 \uB54C", "\uCCAB \uBB38\uC7A5", "\uB2F5 \uAD6C\uC870",
                "in this question", "when i say", "when i write", "that i can use", "first sentence"
        ) || containsAny(
                compactQuestion,
                "\uC774\uC9C8\uBB38\uC5D0\uC11C", "\uB9D0\uD560\uB54C", "\uC4F8\uB54C", "\uC4F8\uC218\uC788\uB294",
                "\uBD99\uC77C\uB54C", "\uCCAB\uBB38\uC7A5", "\uB2F5\uAD6C\uC870"
        );
    }

    private static boolean hasHybridCompanionCue(String normalizedQuestion, String compactQuestion) {
        return containsAny(
                normalizedQuestion,
                "같이", "함께", "도 같이", "도 알려", "도 추천", "도 필요", "도 보고 싶", "도 궁금",
                "필요해", "있으면 좋겠", "한 줄", "도 원해",
                "also", "as well", "together", "along with"
        ) || containsAny(
                compactQuestion,
                "같이", "함께", "도같이", "도알려", "도추천", "도필요", "도보고싶",
                "필요해", "있으면좋겠", "한줄", "도원해"
        );
    }

    static boolean hasExpandedStructureCue(String normalizedQuestion, String compactQuestion) {
        return hasStructureCue(normalizedQuestion, compactQuestion)
                || containsAny(
                        normalizedQuestion,
                        "\uAD6C\uC131", "\uD2C0", "\uC5B4\uB5A4 \uC21C\uC11C", "\uBB34\uC5C7\uBD80\uD130",
                        "framework", "outline", "what should come first"
                )
                || containsAny(
                        compactQuestion,
                        "\uAD6C\uC131", "\uD2C0", "\uC21C\uC11C\uC54C\uB824", "\uAC00\uC774\uB4DC\uC918", "\uAD6C\uC870\uC54C\uB824"
                );
    }

    static boolean hasExpandedIdeaSupportCue(String normalizedQuestion, String compactQuestion) {
        boolean hasIdeaNoun = containsAny(
                normalizedQuestion,
                "\uC774\uC720", "\uADFC\uAC70", "\uC608\uC2DC", "\uC0AC\uB840", "\uC544\uC774\uB514\uC5B4", "\uD3EC\uC778\uD2B8",
                "\uC18C\uC7AC", "\uB0B4\uC6A9", "reason", "reasons", "example", "examples", "case", "cases",
                "idea", "ideas", "point", "points", "content"
        );
        boolean hasIdeaQuestionForm = containsAny(
                normalizedQuestion,
                "\uBB50\uAC00 \uC788\uC744\uAE4C", "\uBB50\uAC00 \uC788\uC744\uC9C0", "\uBB50\uAC00 \uC88B\uC744\uAE4C",
                "\uBB50 \uB123\uC9C0", "\uBB50 \uB123\uC744\uAE4C", "\uBB54 \uB123\uC9C0", "\uBB54 \uB123\uC744\uAE4C",
                "\uBB34\uC2A8 \uC774\uC720", "\uC5B4\uB5A4 \uC774\uC720", "\uBB34\uC2A8 \uC608\uC2DC", "\uC5B4\uB5A4 \uC608\uC2DC",
                "\uBB34\uC2A8 \uC0AC\uB840", "\uC5B4\uB5A4 \uC0AC\uB840", "\uC0AC\uB840\uAC00 \uBB50", "\uC608\uC2DC\uAC00 \uBB50",
                "\uADFC\uAC70\uAC00 \uBB50", "\uC774\uC720\uAC00 \uBB50", "\uD3EC\uC778\uD2B8\uAC00 \uBB50",
                "\uB2F5\uC73C\uB85C \uC4F8 \uB9CC\uD55C", "\uC4F8 \uC218 \uC788\uB294", "\uB4E4 \uC218 \uC788\uC744\uAE4C",
                "what reasons", "what ideas", "what points", "what examples", "what cases",
                "what should i add", "what could i include", "ideas for this question"
        ) || containsAny(
                compactQuestion,
                "\uBB50\uAC00\uC788\uC744\uAE4C", "\uBB50\uAC00\uC88B\uC744\uAE4C", "\uBB50\uB123\uC9C0", "\uBB50\uB123\uC744\uAE4C",
                "\uBB54\uB123\uC9C0", "\uBB54\uB123\uC744\uAE4C", "\uC774\uC720\uAC00\uBB50", "\uC608\uC2DC\uAC00\uBB50",
                "\uC0AC\uB840\uAC00\uBB50", "\uADFC\uAC70\uAC00\uBB50", "\uD3EC\uC778\uD2B8\uAC00\uBB50",
                "\uC0AC\uB840\uBB50", "\uC608\uC2DC\uBB50", "\uADFC\uAC70\uBB50", "\uC774\uC720\uBB50"
        );
        boolean hasIdeaContextCue = containsAny(
                normalizedQuestion,
                "\uC774 \uC9C8\uBB38", "\uB2F5\uC5D0", "\uB2F5\uBCC0\uC5D0", "\uB123\uC744", "\uB123\uC73C\uBA74", "\uBD99\uC77C",
                "\uC4F8 \uB9CC\uD55C", "\uC4F8\uB9CC\uD55C", "\uB4E4 \uC218", "\uC544\uC774\uB514\uC5B4", "\uD3EC\uC778\uD2B8",
                "\uC0AC\uB840", "\uC608\uC2DC", "\uADFC\uAC70", "\uC774\uC720"
        ) || containsAny(
                compactQuestion,
                "\uC774\uC9C8\uBB38", "\uB2F5\uC5D0", "\uB2F5\uBCC0\uC5D0", "\uB123\uC744", "\uB123\uC73C\uBA74", "\uBD99\uC77C",
                "\uC4F8\uB9CC\uD55C"
        );
        boolean hasIdeaRequestVerb = containsAny(
                normalizedQuestion,
                "\uC54C\uB824\uC918", "\uC54C\uB824\uC8FC", "\uCD94\uCC9C", "\uC815\uB9AC", "\uBF51\uC544", "\uB5A0\uC62C\uB824",
                "\uC0DD\uAC01\uD574", "\uBE0C\uB808\uC778\uC2A4\uD1A0\uBC0D", "show me", "give me", "suggest", "brainstorm"
        ) || containsAny(
                compactQuestion,
                "\uC54C\uB824\uC918", "\uC54C\uB824\uC8FC", "\uCD94\uCC9C", "\uC815\uB9AC", "\uBF51\uC544\uC918"
        );

        return hasIdeaNoun
                && (hasIdeaQuestionForm || hasIdeaContextCue || hasIdeaRequestVerb)
                && !looksLikeExpandedPhraseSupportRequest(normalizedQuestion, compactQuestion)
                && !looksLikeSupportActionQuestion(normalizedQuestion, compactQuestion)
                && !hasExpandedStructureCue(normalizedQuestion, compactQuestion);
    }

    private static boolean looksLikeExpandedPhraseSupportRequest(String normalizedQuestion, String compactQuestion) {
        return containsAny(
                normalizedQuestion,
                "\uD45C\uD604", "\uBB38\uC7A5", "\uC601\uC5B4\uB85C", "\uC5B4\uB5BB\uAC8C \uB9D0", "\uC5B4\uB5BB\uAC8C \uD45C\uD604",
                "\uC2A4\uD0C0\uD130", "\uCCAB \uBB38\uC7A5", "\uC5F0\uACB0 \uD45C\uD604",
                "expression", "phrase", "sentence", "how do i say", "how to say", "starter"
        ) || containsAny(
                compactQuestion,
                "\uD45C\uD604", "\uBB38\uC7A5", "\uC601\uC5B4\uB85C", "\uC5B4\uB5BB\uAC8C\uB9D0", "\uC5B4\uB5BB\uAC8C\uD45C\uD604",
                "\uCCAB\uBB38\uC7A5", "\uC5F0\uACB0\uD45C\uD604"
        );
    }

    private static boolean looksLikeSupportActionQuestion(String normalizedQuestion, String compactQuestion) {
        return containsAny(
                normalizedQuestion,
                "\uBD99\uC77C \uB54C", "\uC4F8 \uB54C", "\uB9D0\uD560 \uB54C", "\uC2DC\uC791\uD560 \uB54C",
                "\uC774\uC5B4\uC8FC\uB294", "\uC5F0\uACB0 \uD45C\uD604", "\uCCAB \uBB38\uC7A5", "\uC4F0\uB294 \uD45C\uD604",
                "\uC4F8 \uD45C\uD604", "when i write", "when i say", "what can i use", "how should i start"
        ) || containsAny(
                compactQuestion,
                "\uBD99\uC77C\uB54C", "\uC4F8\uB54C", "\uB9D0\uD560\uB54C", "\uC2DC\uC791\uD560\uB54C",
                "\uC774\uC5B4\uC8FC\uB294", "\uC5F0\uACB0\uD45C\uD604", "\uCCAB\uBB38\uC7A5", "\uC4F0\uB294\uD45C\uD604",
                "\uC4F8\uD45C\uD604"
        );
    }

    static boolean hasExpandedHybridCompanionCue(String normalizedQuestion, String compactQuestion) {
        return hasHybridCompanionCue(normalizedQuestion, compactQuestion)
                || containsAny(
                        normalizedQuestion,
                        "\uC608\uC2DC\uB3C4", "\uC774\uC720\uB3C4", "\uAD6C\uC870\uB3C4", "\uCCAB \uBB38\uC7A5\uB3C4",
                        "\uBC18\uB300 \uC758\uACAC", "\uC5F0\uACB0 \uD45C\uD604", "\uD55C \uC904", "\uD558\uB098 \uBD99\uC774\uACE0",
                        "\uD544\uC694\uD574", "\uC788\uC73C\uBA74 \uC88B\uACA0", "\uD568\uAED8", "\uAC19\uC774",
                        "also", "as well", "along with", "one more", "first sentence too"
                )
                || containsAny(
                        compactQuestion,
                        "\uC608\uC2DC\uB3C4", "\uC774\uC720\uB3C4", "\uAD6C\uC870\uB3C4", "\uCCAB\uBB38\uC7A5\uB3C4",
                        "\uBC18\uB300\uC758\uACAC", "\uC5F0\uACB0\uD45C\uD604", "\uD55C\uC904", "\uD544\uC694\uD574",
                        "\uC788\uC73C\uBA74\uC88B\uACA0"
                );
    }

    static boolean looksLikeImplicitMeaningLookup(
            String normalizedQuestion,
            String compactQuestion,
            String promptContext,
            EnumSet<IntentCategory> intents
    ) {
        if (hasSupportStyleIntent(intents) || hasSupportMetaCue(normalizedQuestion, compactQuestion)) {
            return false;
        }

        if (!normalizedQuestion.matches(".*[\\uAC00-\\uD7A3].*")) {
            return false;
        }

        if (normalizedQuestion.split("\\s+").length > 8) {
            return false;
        }

        return looksLikeLearningMeaning(normalizedQuestion)
                || looksLikeGrowthMeaning(normalizedQuestion)
                || looksLikeReduceManageMeaning(normalizedQuestion)
                || looksLikeSleepMeaning(normalizedQuestion)
                || looksLikeStudyMeaning(normalizedQuestion)
                || looksLikeRestMeaning(normalizedQuestion)
                || looksLikeStateChangeMeaning(normalizedQuestion, promptContext)
                || looksLikeSocializeMeaning(normalizedQuestion)
                || looksLikeExpandedSocializeMeaning(normalizedQuestion)
                || looksLikeVisitInterestMeaning(normalizedQuestion)
                || looksLikeGenericDesireStateMeaning(normalizedQuestion, compactQuestion);
    }

    private static boolean looksLikeGenericDesireStateMeaning(String normalizedQuestion, String compactQuestion) {
        boolean hasDesireEnding = containsAny(
                normalizedQuestion,
                "고 싶다", "고 싶어", "고 싶", "싶다", "싶어", "되고 싶", "보이고 싶", "느껴지고 싶",
                "want to", "would like to"
        ) || containsAny(
                compactQuestion,
                "고싶다", "고싶어", "되고싶", "보이고싶", "느껴지고싶"
        );

        boolean hasMeaningContent = containsAny(
                normalizedQuestion,
                "보이", "되", "느껴지", "같아 보이", "매력적", "자연스러", "편안", "건강해", "성숙해", "professional",
                "confident", "attractive", "natural", "comfortable", "healthy", "mature"
        );

        return hasDesireEnding && hasMeaningContent;
    }

    static String compactText(String value) {
        return normalizeText(value).replace(" ", "");
    }
}
