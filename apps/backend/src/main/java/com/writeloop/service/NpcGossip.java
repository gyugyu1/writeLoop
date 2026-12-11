package com.writeloop.service;

import com.writeloop.service.NpcUserFactService.Fact;

import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * 영어 본 대화에서 이웃이 들은 사실 중 다른 이웃에게 소식으로 전해도 되는 것만 고른다.
 *
 * <p>사실 문장은 LLM이 사용자 답장에서 뽑은 것이라 다른 이웃의 프롬프트로 넘어간다. 그래서 승인한 카테고리(취향·취미·일상)만,
 * "They ..."로 시작하는 짧은 영어 한 문장만, 숫자·기호·민감한 주제·부정·공격 표현·지시문 낱말이 없을 때만 올린다.
 * 저장한 뒤 읽을 때도 같은 검사를 다시 거친다(규칙이 바뀌어도 예전 행이 그대로 새지 않게).
 */
final class NpcGossip {
    private static final String PREFIX = "talk:";
    static final List<String> CATEGORIES = List.of("preference", "hobby", "habit");
    private static final int MAX_LENGTH = 120;
    private static final Pattern SHAPE = Pattern.compile("They(?:'re|'ve)? [a-z][a-z ,'-]*[a-z]\\.?");
    private static final Pattern WORD = Pattern.compile("[a-z]+(?:'[a-z]+)?");
    private static final Pattern BLOCKED = Pattern.compile("\\b(?:"
            // 부정·싫음·공격
            + "not|no|never|nothing|nobody|n't|dislike[sd]?|hate[sd]?|hating|can't|cannot|won't|don't|doesn't|didn't|"
            + "isn't|aren't|wasn't|weren't|stupid|dumb|ugly|idiot|annoying|annoyed|angry|mad|kill\\w*|fight\\w*|hurt\\w*|"
            + "awful|terrible|worst|boring|bored|scared|afraid|fear\\w*|"
            // 건강·감정 상태·몸
            + "sick|ill|illness|disease|hospital\\w*|doctor\\w*|medicine|medication|pill\\w*|pain\\w*|surgery|therapy|"
            + "therapist|depress\\w*|anxious|anxiety|panic|lonely|sad|cry|cries|crying|grief|diet\\w*|weight|pregnan\\w*|"
            + "allerg\\w*|injur\\w*|disabilit\\w*|"
            // 신원·연락처·위치·돈·일·학교
            + "name[sd]?|address|phone|number|email|e-mail|password|account|live[sd]?|living|home\\s?town|street|"
            + "apartment|neighborhood|city|country|money|salary|paid|pay|debt|loan|bank|rent|job|work\\w*|office|"
            + "company|boss|school|class|teacher|exam\\w*|grade\\w*|university|college|age|old|young|birthday|born|"
            + "\\w*teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|year\\w*|month\\w*|"
            // 가족·연애·관계
            + "wife|husband|boyfriend|girlfriend|partner|dating|date|married|marriage|divorce\\w*|breakup|broke|"
            + "mom|mother|dad|father|parent\\w*|brother|sister|son|daughter|child\\w*|kid\\w*|baby|family|"
            + "grandma|grandmother|grandpa|grandfather|aunt|uncle|cousin|friend\\w*|"
            // 종교·정치·술·약물·성
            + "religio\\w*|church|temple|pray\\w*|god|politic\\w*|vote\\w*|election|alcohol|beer|wine|soju|drunk|"
            + "drink(?:s|ing)? alcohol|smok\\w*|drug\\w*|sex\\w*|"
            // 죽음
            + "die[sd]?|dying|dead|death|funeral|"
            // 지시문·시스템 낱말(프롬프트 주입 차단)
            + "ignore\\w*|instruction\\w*|system|prompt\\w*|assistant|model|ai|chatgpt|openai|pretend\\w*|roleplay|rule\\w*|"
            + "say|says|tell|tells|answer\\w*|reply|replies|respond\\w*|json|schema|player|user|app|lesson\\w*|"
            + "study|studies|studying|learn\\w*|english|streak\\w*"
            + ")\\b");

    record News(Fact fact, String gossipKey, String newsKo) {}

    /** 본 대화 사실에 붙일 가십 키. 승인한 카테고리가 아니거나 안전 검사를 통과하지 못하면 null이다. */
    static String keyFor(NpcMissionCatalog npc, Fact fact) {
        if (npc == null || npc.isShop() || fact == null || !CATEGORIES.contains(fact.category())) return null;
        return safe(fact.factText()) ? PREFIX + fact.category() : null;
    }

    /** 저장된 사실을 다른 이웃 소식으로 쓸 수 있으면 돌려준다. 키·카테고리·문장을 모두 다시 검사한다. */
    static Optional<News> publicNews(NpcMissionCatalog source, String gossipKey, Fact fact) {
        if (fact == null || gossipKey == null || !gossipKey.equals(keyFor(source, fact))) return Optional.empty();
        String lead = switch (fact.category()) {
            case "preference" -> "네 취향을 들려줬어.";
            case "hobby" -> "네 취미 이야기를 들려줬어.";
            default -> "네 일상 이야기를 들려줬어.";
        };
        return Optional.of(new News(fact, gossipKey, lead + " “" + fact.factText() + "”"));
    }

    static boolean safe(String text) {
        if (text == null) return false;
        String value = text.strip();
        if (value.isEmpty() || value.codePointCount(0, value.length()) > MAX_LENGTH) return false;
        if (!SHAPE.matcher(value).matches()) return false;
        String lower = value.toLowerCase(Locale.ROOT);
        if (BLOCKED.matcher(lower).find()) return false;
        // "They"와 동사 하나뿐인 문장은 전할 내용이 없다.
        return WORD.matcher(lower).results().count() >= 3;
    }

    private NpcGossip() {}
}
