package com.writeloop.service;

import com.writeloop.dto.CoachExpressionDto;
import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptHintDto;
import com.writeloop.dto.PromptHintItemDto;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

import static com.writeloop.service.CoachTextMatcher.containsAny;
import static com.writeloop.service.CoachTextMatcher.inferCategories;
import static com.writeloop.service.CoachTextMatcher.normalizeKey;
import static com.writeloop.service.CoachTextMatcher.normalizeText;

@Service
@RequiredArgsConstructor
class CoachExpressionCatalog {

    private static final List<ExpressionTopicBundle> EXPRESSION_TOPIC_BUNDLES = List.of(
            new ExpressionTopicBundle(
                    "sleep",
                    "잠",
                    Set.of("잠", "자다", "잔다", "잠들", "취침", "수면", "sleep", "asleep", "bed"),
                    List.of(
                            new CoachExpressionDto("go to bed", "잠자리에 들 때 가장 기본적으로 쓸 수 있는 표현이에요.", "몇 시에 자러 가는지 말할 때 제일 무난하게 쓸 수 있어요.", "I usually go to bed around eleven.", "COACH"),
                            new CoachExpressionDto("go to sleep", "자러 가거나 잠이 들기 직전 상황을 말할 때 좋아요.", "go to bed보다 실제로 잠드는 느낌이 더 가까워요.", "I go to sleep right after reading.", "COACH"),
                            new CoachExpressionDto("fall asleep", "잠이 드는 순간이나 과정 자체를 말할 때 쓰는 표현이에요.", "쉽게 잠드는지, 늦게 잠드는지 말할 때 특히 잘 맞아요.", "I fall asleep quickly after a shower.", "COACH"),
                            new CoachExpressionDto("get some sleep", "잠을 좀 자야 한다는 느낌으로 말할 때 유용해요.", "조언하거나 피곤한 상황을 말할 때 자연스럽게 들려요.", "I need to get some sleep tonight.", "COACH"),
                            new CoachExpressionDto("sleep well", "푹 자다, 잠을 잘 자다를 말할 때 쓰는 표현이에요.", "잠의 질이나 컨디션과 연결해서 말하기 좋아요.", "I sleep well when the room is quiet.", "COACH")
                    )
            ),
            new ExpressionTopicBundle(
                    "study",
                    "공부",
                    Set.of("공부", "공부하다", "배우다", "학습", "study", "learn", "practice"),
                    List.of(
                            new CoachExpressionDto("study for", "무엇을 위해 공부하는지 말할 때 좋아요.", "시험, 목표, 과목과 함께 붙이면 자연스러워요.", "I study for my English test every night.", "COACH"),
                            new CoachExpressionDto("work on", "어떤 부분을 집중해서 연습하거나 다듬는다는 뜻으로 좋아요.", "skills, pronunciation, writing 같은 말과 잘 어울려요.", "I work on my pronunciation every day.", "COACH"),
                            new CoachExpressionDto("practice by ...ing", "어떤 방식으로 연습하는지 구체적으로 말할 때 유용해요.", "공부 방법을 함께 말하고 싶을 때 자연스러워요.", "I practice by rewriting my answers.", "COACH"),
                            new CoachExpressionDto("review", "복습하다를 짧고 자연스럽게 말할 때 쓰는 표현이에요.", "notes, words, mistakes와 함께 쓰면 좋아요.", "I review new words before bed.", "COACH"),
                            new CoachExpressionDto("keep studying", "계속 공부한다는 흐름을 말할 때 좋아요.", "습관이나 꾸준함을 강조할 때 잘 맞아요.", "I want to keep studying every day.", "COACH")
                    )
            ),
            new ExpressionTopicBundle(
                    "rest",
                    "쉬다",
                    Set.of("쉬다", "휴식", "휴가", "rest", "relax", "break"),
                    List.of(
                            new CoachExpressionDto("take a break", "잠깐 쉬다를 가장 자연스럽게 말할 때 쓰는 표현이에요.", "공부나 일 사이에 쉬는 상황에 특히 잘 맞아요.", "I take a short break after lunch.", "COACH"),
                            new CoachExpressionDto("get some rest", "충분히 쉬다, 좀 쉬다를 말할 때 좋아요.", "피곤한 상황이나 건강과 연결해 말하기 좋아요.", "I need to get some rest this weekend.", "COACH"),
                            new CoachExpressionDto("relax at home", "집에서 편하게 쉰다는 느낌을 줄 때 쓰는 표현이에요.", "주말 루틴을 말할 때 잘 어울려요.", "I usually relax at home on Sundays.", "COACH"),
                            new CoachExpressionDto("rest for a while", "잠깐 쉬고 있다는 흐름을 말할 때 자연스러워요.", "짧은 휴식을 설명할 때 부담 없이 쓸 수 있어요.", "I rest for a while before dinner.", "COACH"),
                            new CoachExpressionDto("unwind", "긴장을 풀고 쉬다를 조금 더 자연스럽게 말할 때 좋아요.", "하루를 마무리하며 쉬는 장면에 잘 맞아요.", "I unwind by listening to music.", "COACH")
                    )
            )
    );

    private final CoachQueryAnalyzer coachQueryAnalyzer;

    List<CoachExpressionDto> buildHybridExpressions(
            PromptDto prompt,
            String userQuestion,
            List<PromptHintDto> hints,
            Set<String> intentCategories,
            List<CoachExpressionDto> baseExpressions
    ) {
        List<CoachExpressionDto> supportExpressions = buildFocusedHybridSupportExpressions(
                prompt,
                userQuestion,
                hints,
                intentCategories
        );
        List<CoachExpressionDto> merged = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();
        appendExpressionsUpTo(merged, seen, baseExpressions, 3);
        appendExpressionsUpTo(merged, seen, supportExpressions, 2);
        appendExpressions(merged, seen, baseExpressions);
        appendExpressions(merged, seen, supportExpressions);
        return limitExpressions(merged);
    }

    private void appendExpressionsUpTo(
            List<CoachExpressionDto> target,
            Set<String> seen,
            List<CoachExpressionDto> candidates,
            int limit
    ) {
        int appended = 0;
        for (CoachExpressionDto candidate : candidates) {
            if (candidate == null) {
                continue;
            }
            String key = normalizeKey(candidate.expression());
            if (key.isBlank() || !seen.add(key)) {
                continue;
            }
            target.add(candidate);
            appended += 1;
            if (appended >= limit) {
                return;
            }
        }
    }

    private List<CoachExpressionDto> buildFocusedHybridSupportExpressions(
            PromptDto prompt,
            String userQuestion,
            List<PromptHintDto> hints,
            Set<String> intentCategories
    ) {
        List<CoachExpressionDto> expressions = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        for (String category : resolveHybridSupportPriority(userQuestion, intentCategories)) {
            appendExpressionsUpTo(expressions, seen, fallbackExpressionsForIntent(Set.of(category)), 1);
            if (expressions.size() >= 3) {
                break;
            }
        }

        appendHintExpressions(expressions, seen, hints, intentCategories);
        appendExpressions(expressions, seen, filterExpressionsByIntent(buildGenericExpressions(prompt, userQuestion), intentCategories));
        appendExpressions(expressions, seen, buildLocalExpressions(prompt, userQuestion, hints, intentCategories));
        return limitExpressions(expressions);
    }

    private List<String> resolveHybridSupportPriority(String userQuestion, Set<String> intentCategories) {
        String normalizedQuestion = normalizeKey(userQuestion);
        List<String> priorities = new ArrayList<>();

        if (containsAny(normalizedQuestion, "예시", "example", "for example", "한 줄")) {
            priorities.add("example");
        }
        if (containsAny(normalizedQuestion, "구조", "순서", "가이드", "첫 문장", "structure", "order", "guide", "starter")) {
            priorities.add("structure");
        }
        if (containsAny(normalizedQuestion, "반대", "찬반", "장단점", "균형", "balance", "however", "on the other hand")) {
            priorities.add("balance");
            priorities.add("comparison");
        }
        if (containsAny(normalizedQuestion, "비교", "comparison", "compare", "contrast")) {
            priorities.add("comparison");
        }
        if (containsAny(normalizedQuestion, "연결", "이어", "자연스럽게 이어", "link", "transition")) {
            priorities.add("detail");
            priorities.add("structure");
        }
        if (containsAny(normalizedQuestion, "이유", "reason", "because")) {
            priorities.add("reason");
        }
        if (containsAny(normalizedQuestion, "의견", "opinion", "i think", "입장")) {
            priorities.add("opinion");
        }
        if (containsAny(normalizedQuestion, "더 구체", "구체적", "detail", "specifically")) {
            priorities.add("detail");
        }

        for (String category : intentCategories) {
            if (!priorities.contains(category)) {
                priorities.add(category);
            }
        }

        return priorities;
    }

    List<CoachExpressionDto> topUpStarterExpressions(
            PromptDto prompt,
            String userQuestion,
            List<PromptHintDto> hints,
            List<CoachExpressionDto> expressions
    ) {
        List<CoachExpressionDto> merged = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        for (CoachExpressionDto expression : expressions) {
            if (isStarterExpression(expression) && seen.add(normalizeKey(expression.expression()))) {
                merged.add(expression);
            }
        }

        if (merged.size() >= 3) {
            return limitExpressions(merged);
        }

        for (CoachExpressionDto expression : buildLocalExpressions(prompt, userQuestion, hints, Set.of("starter"))) {
            if (seen.add(normalizeKey(expression.expression()))) {
                merged.add(expression);
            }
            if (merged.size() >= 5) {
                break;
            }
        }

        return limitExpressions(merged);
    }

    private String withMyPrefix(String target) {
        if (target == null || target.isBlank()) {
            return "";
        }

        String trimmed = target.trim();
        if (trimmed.startsWith("my ")) {
            return trimmed;
        }
        return "my " + trimmed;
    }

    List<CoachExpressionDto> buildLocalExpressions(
            PromptDto prompt,
            String userQuestion,
            List<PromptHintDto> hints,
            Set<String> intentCategories
    ) {
        List<CoachExpressionDto> expressions = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        if (intentCategories.isEmpty()) {
            appendHintExpressions(expressions, seen, hints, intentCategories);
        } else {
            appendExpressions(expressions, seen, buildGenericExpressions(prompt, userQuestion));
            appendHintExpressions(expressions, seen, hints, intentCategories);
        }

        if (expressions.size() < 3) {
            appendExpressions(
                    expressions,
                    seen,
                    intentCategories.isEmpty() ? fallbackExpressions() : fallbackExpressionsForIntent(intentCategories)
            );
        }

        return limitExpressions(expressions);
    }

    List<CoachExpressionDto> buildIdeaSupportExpressions(
            PromptDto prompt,
            String userQuestion,
            Set<String> intentCategories
    ) {
        String promptText = normalizeKey(
                prompt.topic() + " " + prompt.questionEn() + " " + prompt.questionKo() + " " + prompt.tip()
        );
        String normalizedQuestion = normalizeKey(userQuestion);
        boolean reasonFocus = normalizedQuestion.contains("이유")
                || normalizedQuestion.contains("근거")
                || normalizedQuestion.contains("reason")
                || normalizedQuestion.contains("why")
                || intentCategories.contains("reason");
        boolean exampleFocus = normalizedQuestion.contains("예시")
                || normalizedQuestion.contains("사례")
                || normalizedQuestion.contains("example")
                || intentCategories.contains("example");

        if (containsAny(promptText, "social responsibility", "successful companies", "low income", "modern society")) {
            return limitExpressions(List.of(
                    ideaExpression(
                            "companies can provide educational opportunities",
                            "교육 기회를 제공한다는 이유나 포인트로 바로 쓸 수 있어요.",
                            "사회적 책임을 구체적으로 설명할 때 붙이기 좋아요.",
                            "For example, companies can provide educational opportunities for low-income students."
                    ),
                    ideaExpression(
                            "companies can create job opportunities in local communities",
                            "지역 사회에 일자리를 만든다는 방향으로 답을 풀 때 잘 맞아요.",
                            "성공한 기업이 사회에 직접 기여하는 방식을 보여주기 좋아요.",
                            "They can create job opportunities in local communities."
                    ),
                    ideaExpression(
                            "companies should protect the environment through sustainable policies",
                            "환경 보호를 사회적 책임의 한 부분으로 말할 때 유용해요.",
                            "현대 사회에서 기업의 책임 범위를 넓게 보여줄 수 있어요.",
                            "Companies should protect the environment through sustainable policies."
                    ),
                    ideaExpression(
                            "successful companies can support public services and local programs",
                            "공공 서비스나 지역 프로그램을 지원한다는 이유로 이어가기 좋아요.",
                            "교육, 복지, 커뮤니티 지원 쪽으로 예시를 확장하기 쉽습니다.",
                            "Successful companies can support public services and local programs."
                    ),
                    ideaExpression(
                            "they should treat workers fairly and invest in long-term well-being",
                            "직원과 노동 환경까지 포함해서 책임을 말하고 싶을 때 자연스러워요.",
                            "단순 기부가 아니라 내부 책임까지 말할 수 있어요.",
                            "They should treat workers fairly and invest in long-term well-being."
                    )
            ));
        }

        if (containsAny(promptText, "technology", "relationships", "stay in touch", "build relationships")) {
            return limitExpressions(List.of(
                    ideaExpression(
                            "technology makes it easier to stay in touch with people",
                            "연락을 더 쉽게 이어 준다는 변화로 답을 열기 좋아요.",
                            "가장 무난하고 넓게 쓸 수 있는 핵심 아이디어예요.",
                            "Technology makes it easier to stay in touch with people who live far away."
                    ),
                    ideaExpression(
                            "people can meet others online beyond their local area",
                            "온라인에서 새로운 사람을 만날 수 있다는 점을 말할 때 잘 맞아요.",
                            "관계 범위가 넓어졌다는 방향으로 이어가기 좋습니다.",
                            "People can meet others online beyond their local area."
                    ),
                    ideaExpression(
                            "long-distance relationships are easier to maintain now",
                            "멀리 사는 사람과의 관계를 유지하기 쉬워졌다는 이유로 쓸 수 있어요.",
                            "기술 변화의 긍정적인 면을 보여 주기 좋습니다.",
                            "Long-distance relationships are easier to maintain now."
                    ),
                    ideaExpression(
                            "online communication is faster, but it can feel less personal",
                            "긍정과 부정을 같이 말하고 싶을 때 균형 잡힌 포인트예요.",
                            "질문 끝의 mostly positive 여부까지 자연스럽게 연결할 수 있어요.",
                            "Online communication is faster, but it can feel less personal."
                    ),
                    ideaExpression(
                            "people can build communities around shared interests online",
                            "취향이나 관심사 기반 관계를 말할 때 활용하기 좋아요.",
                            "단순 연락을 넘어서 커뮤니티 형성까지 확장할 수 있어요.",
                            "People can build communities around shared interests online."
                    )
            ));
        }

        if (containsAny(promptText, "skill you want to improve", "habit you want to build", "this year", "goal")) {
            List<CoachExpressionDto> ideas = new ArrayList<>(List.of(
                    ideaExpression(
                            "it can help me feel more confident over time",
                            "꾸준히 하면 자신감이 생긴다는 이유로 자주 쓰기 좋아요.",
                            "성장형 질문에서 가장 무난하게 연결되는 이유예요.",
                            "It can help me feel more confident over time."
                    ),
                    ideaExpression(
                            "it will be useful in my daily life",
                            "일상에서 직접 도움이 된다는 이유로 붙이기 좋아요.",
                            "너무 추상적이지 않아서 초안에 바로 넣기 쉽습니다.",
                            "It will be useful in my daily life and future work."
                    ),
                    ideaExpression(
                            "small daily practice can lead to steady progress",
                            "실천 계획과 이유를 한 번에 묶고 싶을 때 잘 맞아요.",
                            "어떻게 연습할지까지 자연스럽게 이어질 수 있어요.",
                            "Small daily practice can lead to steady progress."
                    ),
                    ideaExpression(
                            "it can improve the way I communicate with other people",
                            "언어, 발표, 자신감 같은 질문에 넓게 쓸 수 있는 이유예요.",
                            "대인관계나 실용성을 강조할 때 유용합니다.",
                            "It can improve the way I communicate with other people."
                    ),
                    ideaExpression(
                            "building this habit can make my routine more organized",
                            "습관 질문이라면 정리된 루틴을 만든다는 방향으로 쓰기 좋아요.",
                            "habit 질문일 때 특히 잘 맞습니다.",
                            "Building this habit can make my routine more organized."
                    )
            ));
            if (exampleFocus) {
                ideas.add(0, ideaExpression(
                        "for example, I can practice a little every morning",
                        "예시 한 줄을 바로 붙이고 싶을 때 참고하기 좋아요.",
                        "아이디어를 실제 실천 예시로 바꾸는 데 도움이 됩니다.",
                        "For example, I can practice a little every morning before school."
                ));
            }
            return limitExpressions(ideas);
        }

        if (containsAny(promptText, "place you want to visit", "travel", "want to do there", "city you want to visit")) {
            return limitExpressions(List.of(
                    ideaExpression(
                            "I want to experience a different culture in person",
                            "여행 이유를 가장 자연스럽게 설명할 수 있는 아이디어예요.",
                            "장소와 활동을 함께 붙이기 쉬워요.",
                            "I want to experience a different culture in person."
                    ),
                    ideaExpression(
                            "I would like to try local food and explore new places",
                            "활동과 이유를 함께 넣고 싶을 때 잘 맞아요.",
                            "travel 질문에서 매우 자주 쓸 수 있는 포인트예요.",
                            "I would like to try local food and explore new places."
                    ),
                    ideaExpression(
                            "it looks like a good place to make special memories",
                            "가 보고 싶은 감정을 부드럽게 설명하기 좋습니다.",
                            "친구, 가족, 혼자 여행 모두에 넓게 쓸 수 있어요.",
                            "It looks like a good place to make special memories."
                    ),
                    ideaExpression(
                            "I want to see the atmosphere with my own eyes",
                            "사진으로만 본 곳을 직접 보고 싶다는 흐름에 잘 맞아요.",
                            "가 보고 싶다는 감정을 조금 더 생생하게 만들어 줍니다.",
                            "I want to see the atmosphere with my own eyes."
                    ),
                    ideaExpression(
                            "visiting there would be a refreshing break from my routine",
                            "일상에서 벗어나고 싶다는 이유로 답을 풀 때 좋아요.",
                            "여행의 감정적 이유를 넣을 때 유용합니다.",
                            "Visiting there would be a refreshing break from my routine."
                    )
            ));
        }

        if (containsAny(promptText, "challenge", "work or school", "deal with it")) {
            return limitExpressions(List.of(
                    ideaExpression(
                            "I try to break the problem into smaller steps",
                            "문제를 해결하는 방법을 차분하게 설명할 때 좋아요.",
                            "challenge 질문에서 가장 무난한 대응 방식입니다.",
                            "I try to break the problem into smaller steps."
                    ),
                    ideaExpression(
                            "I make a simple plan so I do not feel overwhelmed",
                            "계획을 세워서 해결한다는 방향으로 답을 만들기 쉬워요.",
                            "문제 해결과 감정 관리가 함께 드러납니다.",
                            "I make a simple plan so I do not feel overwhelmed."
                    ),
                    ideaExpression(
                            "I ask for help when I need a different perspective",
                            "혼자 해결하기보다 도움을 요청한다는 포인트로 좋아요.",
                            "직장과 학교 둘 다에 쓸 수 있는 아이디어입니다.",
                            "I ask for help when I need a different perspective."
                    ),
                    ideaExpression(
                            "I practice a little every day instead of waiting too long",
                            "꾸준함을 해결책으로 잡고 싶을 때 잘 맞아요.",
                            "특히 공부나 기술 관련 challenge에 유용합니다.",
                            "I practice a little every day instead of waiting too long."
                    ),
                    ideaExpression(
                            "I review my mistakes and try not to repeat them",
                            "실수를 돌아보며 개선한다는 흐름으로 답을 마무리하기 좋아요.",
                            "자기 관리와 성장 포인트를 함께 보여줄 수 있어요.",
                            "I review my mistakes and try not to repeat them."
                    )
            ));
        }

        if (containsAny(promptText, "weekend", "daily life", "usually spend your weekend", "rest well", "busy day")) {
            return limitExpressions(List.of(
                    ideaExpression(
                            "I want to relax after a busy week",
                            "주말이나 휴식 질문에서 가장 기본적인 이유로 쓰기 좋아요.",
                            "daily-life 답변을 자연스럽게 시작할 수 있습니다.",
                            "I want to relax after a busy week."
                    ),
                    ideaExpression(
                            "I like spending quiet time at home to recharge",
                            "집에서 쉬는 흐름을 조금 더 자연스럽게 풀어줍니다.",
                            "rest와 routine 둘 다에 잘 맞아요.",
                            "I like spending quiet time at home to recharge."
                    ),
                    ideaExpression(
                            "meeting my friends helps me feel refreshed",
                            "사람을 만나며 에너지를 얻는다는 방향으로 이어가기 좋아요.",
                            "주말 활동과 감정을 함께 넣을 수 있어요.",
                            "Meeting my friends helps me feel refreshed."
                    ),
                    ideaExpression(
                            "I try to clear my mind and reduce stress",
                            "휴식의 목적을 설명할 때 바로 쓰기 좋은 포인트예요.",
                            "busy day 이후 휴식을 설명할 때 특히 잘 맞습니다.",
                            "I try to clear my mind and reduce stress."
                    ),
                    ideaExpression(
                            "taking time for my hobbies makes my routine feel balanced",
                            "취미와 균형을 연결해서 말하고 싶을 때 자연스러워요.",
                            "weekend 질문을 조금 더 풍부하게 만들어 줍니다.",
                            "Taking time for my hobbies makes my routine feel balanced."
                    )
            ));
        }

        List<CoachExpressionDto> fallbackIdeas = List.of(
                ideaExpression(
                        "it can make daily life easier and more comfortable",
                        "일상적인 장점을 말할 때 두루 쓸 수 있는 아이디어예요.",
                        "구체적인 이유가 바로 떠오르지 않을 때 무난하게 시작할 수 있습니다.",
                        "It can make daily life easier and more comfortable."
                ),
                ideaExpression(
                        "it can help me grow little by little",
                        "성장과 변화의 흐름을 부드럽게 넣고 싶을 때 좋아요.",
                        "목표, 습관, 기술 질문에 넓게 적용할 수 있어요.",
                        "It can help me grow little by little."
                ),
                ideaExpression(
                        "it gives me a clear reason to keep going",
                        "꾸준함이나 동기를 이유로 말하고 싶을 때 잘 맞아요.",
                        "why 질문에도 자연스럽게 이어집니다.",
                        "It gives me a clear reason to keep going."
                ),
                ideaExpression(
                        "it can have a positive effect in the long run",
                        "장기적인 장점을 말할 때 무난하게 쓸 수 있어요.",
                        "결론 문장으로 연결하기도 좋습니다.",
                        "It can have a positive effect in the long run."
                ),
                ideaExpression(
                        "it can make my routine feel more meaningful",
                        "조금 더 감정적인 이유를 넣고 싶을 때 활용하기 좋아요.",
                        "습관, 일상, 목표 질문에 넓게 적용할 수 있습니다.",
                        "It can make my routine feel more meaningful."
                )
        );

        return reasonFocus || exampleFocus ? fallbackIdeas : limitExpressions(fallbackIdeas);
    }

    private CoachExpressionDto ideaExpression(
            String expression,
            String meaningKo,
            String usageTip,
            String example
    ) {
        return new CoachExpressionDto(expression, meaningKo, usageTip, example, "COACH");
    }

    private void appendHintExpressions(
            List<CoachExpressionDto> expressions,
            Set<String> seen,
            List<PromptHintDto> hints,
            Set<String> intentCategories
    ) {
        for (PromptHintDto hint : hints) {
            for (CoachExpressionDto expression : buildExpressionsFromHint(hint)) {
                if (!intentCategories.isEmpty() && !matchesIntent(expression, intentCategories)) {
                    continue;
                }
                if (seen.add(normalizeKey(expression.expression()))) {
                    expressions.add(expression);
                }
                if (expressions.size() >= 5) {
                    return;
                }
            }
        }
    }

    private void appendExpressions(
            List<CoachExpressionDto> expressions,
            Set<String> seen,
            List<CoachExpressionDto> candidates
    ) {
        for (CoachExpressionDto expression : candidates) {
            if (seen.add(normalizeKey(expression.expression()))) {
                expressions.add(expression);
            }
            if (expressions.size() >= 5) {
                return;
            }
        }
    }

    private List<CoachExpressionDto> buildExpressionsFromHint(PromptHintDto hint) {
        List<String> phrases = new ArrayList<>();
        String hintType = hint.hintType() == null ? "COACH" : hint.hintType().trim().toUpperCase(Locale.ROOT);
        List<CoachExpressionDto> itemExpressions = buildExpressionsFromHintItems(hint, hintType);
        if (!itemExpressions.isEmpty()) {
            return itemExpressions;
        }

        List<CoachExpressionDto> expressions = new ArrayList<>();

        if (expressions.isEmpty() && (hintType.contains("STARTER") || hintType.contains("STRUCTURE") || hintType.contains("DETAIL"))) {
            String generic = genericExpressionForHintType(hintType, hint);
            if (!generic.isBlank()) {
                expressions.add(new CoachExpressionDto(
                        generic,
                        buildMeaningForHintType(hintType),
                        buildUsageTipForHintType(hintType),
                        buildExampleForPhrase(generic),
                        hintType
                ));
            }
        }

        return expressions;
    }

    private List<CoachExpressionDto> buildExpressionsFromHintItems(PromptHintDto hint, String hintType) {
        if (hint.items() == null || hint.items().isEmpty()) {
            return List.of();
        }

        List<CoachExpressionDto> expressions = new ArrayList<>();
        for (PromptHintItemDto item : hint.items()) {
            if (item == null) {
                continue;
            }

            String phrase = normalizeText(item.content());
            if (phrase.isBlank() || phrase.length() < 3) {
                continue;
            }

            expressions.add(new CoachExpressionDto(
                    phrase,
                    firstNonBlank(item.meaningKo(), buildMeaningForHintType(hintType)),
                    firstNonBlank(item.usageTipKo(), buildUsageTipForHintType(hintType)),
                    firstNonBlank(item.exampleEn(), buildExampleForPhrase(phrase)),
                    hintType
            ));
        }
        return expressions;
    }

    private String firstNonBlank(String preferred, String fallback) {
        if (preferred != null && !preferred.isBlank()) {
            return preferred.trim();
        }
        return fallback;
    }

    private List<CoachExpressionDto> buildGenericExpressions(PromptDto prompt, String userQuestion) {
        Set<String> categories = new LinkedHashSet<>();
        categories.addAll(resolveIntentCategories(prompt, userQuestion));

        List<CoachExpressionDto> expressions = new ArrayList<>();
        for (String category : categories) {
            CoachExpressionDto expression = switch (category) {
                case "starter" -> new CoachExpressionDto(
                        "These days, ...",
                        "첫 문장을 부담 없이 자연스럽게 열 때 쓰기 좋은 표현이에요.",
                        "질문 주제로 바로 들어가기 전에 배경을 짧게 깔아 주고 싶을 때 좋아요.",
                        "These days, technology plays a big role in how people connect.",
                        "COACH"
                );
                case "reason" -> new CoachExpressionDto(
                        "One reason is that ...",
                        "이유를 자연스럽게 말할 때 쓰는 표현이에요.",
                        "내 생각의 이유를 이어서 설명할 때 좋아요.",
                        "One reason is that it helps me stay focused.",
                        "COACH"
                );
                case "example" -> new CoachExpressionDto(
                        "For example, ...",
                        "구체적인 예시를 붙일 때 쓰는 표현이에요.",
                        "짧은 예시를 하나 붙이면 답변이 더 설득력 있어져요.",
                        "For example, I usually study after dinner.",
                        "COACH"
                );
                case "opinion" -> new CoachExpressionDto(
                        "I think ...",
                        "의견을 분명하게 말할 때 쓰는 표현이에요.",
                        "내 입장을 먼저 말하고 싶을 때 가장 기본적으로 좋아요.",
                        "I think this habit is important.",
                        "COACH"
                );
                case "comparison" -> new CoachExpressionDto(
                        "On the other hand, ...",
                        "반대되는 점이나 비교를 이어갈 때 쓰는 표현이에요.",
                        "장단점을 비교하는 질문에서 특히 잘 맞아요.",
                        "On the other hand, it can be tiring sometimes.",
                        "COACH"
                );
                case "habit" -> new CoachExpressionDto(
                        "I usually ...",
                        "습관이나 반복 행동을 말할 때 쓰는 표현이에요.",
                        "일상 습관이나 루틴을 설명할 때 잘 어울려요.",
                        "I usually answer one question every day.",
                        "COACH"
                );
                case "future" -> new CoachExpressionDto(
                        "In the long run, ...",
                        "장기적인 결과를 말할 때 쓰는 표현이에요.",
                        "지금 행동이 나중에 어떤 효과를 줄지 말할 때 좋아요.",
                        "In the long run, this will help me improve.",
                        "COACH"
                );
                case "detail" -> new CoachExpressionDto(
                        "Specifically, ...",
                        "더 구체적으로 설명할 때 쓰는 표현이에요.",
                        "추상적인 말을 한 번 더 풀어줄 때 자연스러워요.",
                        "Specifically, I practice by rewriting my answer.",
                        "COACH"
                );
                case "structure" -> new CoachExpressionDto(
                        "First, ...",
                        "답변 흐름을 차례대로 열 때 쓰기 좋은 표현이에요.",
                        "생각을 정리해서 하나씩 이어 말하고 싶을 때 가장 무난해요.",
                        "First, I want to explain my main reason.",
                        "COACH"
                );
                default -> null;
            };

            if (expression != null) {
                expressions.add(expression);
            }
        }

        return expressions;
    }

    List<CoachExpressionDto> fallbackExpressions() {
        return List.of(
                new CoachExpressionDto(
                        "One reason is that ...",
                        "이유를 자연스럽게 말할 때 쓰는 표현이에요.",
                        "가장 기본적인 이유 연결 표현으로 편하게 써 보세요.",
                        "One reason is that it makes me more confident.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "For example, ...",
                        "예시를 덧붙일 때 쓰는 표현이에요.",
                        "짧은 예시 하나만 붙여도 답변이 훨씬 구체적이 됩니다.",
                        "For example, I study while listening to music.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I think ...",
                        "의견을 분명하게 말할 때 쓰는 표현이에요.",
                        "답변의 시작을 잡아주기 좋은 기본 표현이에요.",
                        "I think this is a good habit.",
                        "COACH"
                )
        );
    }

    private List<CoachExpressionDto> fallbackExpressionsForIntent(Set<String> intentCategories) {
        List<CoachExpressionDto> expressions = new ArrayList<>();

        if (intentCategories.contains("starter")) {
            expressions.add(new CoachExpressionDto(
                    "These days, ...",
                    "첫 문장을 가볍게 열면서 주제로 자연스럽게 들어갈 때 좋은 표현이에요.",
                    "질문의 배경이나 현재 상황을 짧게 소개하고 싶을 때 바로 써 보세요.",
                    "These days, technology has a big influence on relationships.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "In modern society, ...",
                    "조금 더 정리된 톤으로 첫 문장을 시작하고 싶을 때 잘 맞아요.",
                    "사회 변화나 일반적인 현상을 다루는 질문에서 특히 무난하게 쓸 수 있어요.",
                    "In modern society, people often build relationships online.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "I think ...",
                    "의견형 질문에서 첫 문장을 바로 시작할 때 가장 기본적으로 쓰기 좋아요.",
                    "입장을 먼저 또렷하게 보여 주고 싶을 때 부담 없이 열 수 있어요.",
                    "I think technology has changed relationships in both good and bad ways.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("reason")) {
            expressions.add(new CoachExpressionDto(
                    "This is because ...",
                    "이유를 바로 이어서 설명할 때 쓰는 표현이에요.",
                    "짧고 직접적으로 이유를 붙일 때 좋아요.",
                    "This is because it helps me focus better.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "The main reason is that ...",
                    "핵심 이유를 먼저 말할 때 쓰는 표현이에요.",
                    "한 가지 이유를 더 강조하고 싶을 때 좋아요.",
                    "The main reason is that it saves time.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("example")) {
            expressions.add(new CoachExpressionDto(
                    "For instance, ...",
                    "예시를 자연스럽게 덧붙일 때 쓰는 표현이에요.",
                    "For example 대신 조금 더 다양하게 바꿀 때 좋아요.",
                    "For instance, I study with a friend.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "A good example is ...",
                    "예시를 하나 들어 설명할 때 쓰는 표현이에요.",
                    "짧은 예시를 앞에 두고 말하고 싶을 때 좋아요.",
                    "A good example is my weekend routine.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("opinion")) {
            expressions.add(new CoachExpressionDto(
                    "I believe ...",
                    "내 생각을 조금 더 분명하게 말할 때 쓰는 표현이에요.",
                    "I think보다 살짝 더 자신 있게 들릴 수 있어요.",
                    "I believe this habit is important.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "In my opinion, ...",
                    "의견을 자연스럽게 시작할 때 쓰는 표현이에요.",
                    "질문의 답을 부드럽게 열고 싶을 때 좋아요.",
                    "In my opinion, it is a useful habit.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("comparison")) {
            expressions.add(new CoachExpressionDto(
                    "In contrast, ...",
                    "비교할 때 반대되는 점을 말하는 표현이에요.",
                    "On the other hand와 비슷하게 쓸 수 있어요.",
                    "In contrast, some people prefer quiet places.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "Compared with that, ...",
                    "앞의 내용과 비교해서 말할 때 쓰는 표현이에요.",
                    "두 가지를 나란히 비교할 때 좋아요.",
                    "Compared with that, this option is easier.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("habit")) {
            expressions.add(new CoachExpressionDto(
                    "I often ...",
                    "자주 하는 습관을 말할 때 쓰는 표현이에요.",
                    "usually와 비슷하게 조금 더 다양하게 말할 수 있어요.",
                    "I often study after dinner.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "My routine is to ...",
                    "일상적인 패턴을 설명할 때 쓰는 표현이에요.",
                    "습관을 한 번에 정리해서 말하고 싶을 때 좋아요.",
                    "My routine is to read before sleeping.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("future")) {
            expressions.add(new CoachExpressionDto(
                    "In the future, ...",
                    "앞으로의 계획을 말할 때 쓰는 표현이에요.",
                    "미래 계획을 더 직접적으로 말하고 싶을 때 좋아요.",
                    "In the future, I want to travel more.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "My goal is to ...",
                    "앞으로 이루고 싶은 목표를 말할 때 쓰는 표현이에요.",
                    "계획과 목표를 선명하게 만들고 싶을 때 좋아요.",
                    "My goal is to speak more confidently.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("detail")) {
            expressions.add(new CoachExpressionDto(
                    "To be more specific, ...",
                    "조금 더 자세히 설명할 때 쓰는 표현이에요.",
                    "구체적인 예를 바로 이어서 붙이기 좋아요.",
                    "To be more specific, I review my notes every night.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "For more detail, ...",
                    "설명을 더 덧붙일 때 쓰는 표현이에요.",
                    "상대가 더 알고 싶어 할 때 이어서 말하기 좋아요.",
                    "For more detail, I usually explain my routine.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("structure")) {
            expressions.add(new CoachExpressionDto(
                    "First, ...",
                    "답변 흐름을 차례대로 열 때 쓰기 좋은 표현이에요.",
                    "생각을 정리해서 첫 포인트를 꺼낼 때 자연스럽습니다.",
                    "First, I want to explain my main idea.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "Another point is that ...",
                    "다음 포인트를 이어서 말할 때 쓰기 좋아요.",
                    "한 가지를 말한 뒤 다음 이유나 포인트를 덧붙일 때 잘 맞아요.",
                    "Another point is that it helps me stay focused.",
                    "COACH"
            ));
        }

        if (intentCategories.contains("balance")) {
            expressions.add(new CoachExpressionDto(
                    "On the one hand, ...",
                    "균형 있게 말할 때 앞부분을 여는 표현이에요.",
                    "반대 의견을 함께 보여 주고 싶을 때 좋아요.",
                    "On the one hand, it saves time.",
                    "COACH"
            ));
            expressions.add(new CoachExpressionDto(
                    "Overall, ...",
                    "전체적으로 정리해서 말할 때 쓰는 표현이에요.",
                    "마무리 느낌을 만들고 싶을 때 좋아요.",
                    "Overall, it is a useful habit.",
                    "COACH"
            ));
        }

        return expressions;
    }

    private String buildMeaningForHintType(String hintType) {
        String normalizedMeaning = cleanHintMeaning(hintType);
        if (normalizedMeaning != null) {
            return normalizedMeaning;
        }
        return switch (hintType) {
            case "STARTER" -> "답변을 자연스럽게 시작할 때 쓰기 좋아요.";
            case "VOCAB_WORD" -> "이 주제에서 바로 가져다 쓸 수 있는 단어예요.";
            case "VOCAB_PHRASE" -> "이 주제에서 바로 가져다 쓸 수 있는 표현이에요.";
            case "STRUCTURE" -> "답변의 틀을 잡아주는 표현이에요.";
            case "DETAIL" -> "내용을 더 구체적으로 만들 때 좋아요.";
            case "LINKER" -> "문장을 매끄럽게 이어주는 표현이에요.";
            case "BALANCE" -> "의견을 균형 있게 펼칠 때 좋아요.";
            default -> "답변을 더 자연스럽게 만드는 표현이에요.";
        };
    }

    private String buildUsageTipForHintType(String hintType) {
        String normalizedUsageTip = cleanHintUsageTip(hintType);
        if (normalizedUsageTip != null) {
            return normalizedUsageTip;
        }
        return switch (hintType) {
            case "STARTER" -> "첫 문장을 시작할 때 바로 써 보세요.";
            case "VOCAB_WORD" -> "문장 안에 자연스럽게 끼워 넣어 보세요.";
            case "VOCAB_PHRASE" -> "표현 덩어리째로 가져와 문장에 붙여 보세요.";
            case "STRUCTURE" -> "이유와 예시를 붙이는 흐름에 잘 맞아요.";
            case "DETAIL" -> "짧은 답변에 구체성을 더하고 싶을 때 쓰세요.";
            case "LINKER" -> "이유, 예시, 추가 설명을 연결할 때 좋아요.";
            case "BALANCE" -> "장단점을 함께 말해야 할 때 잘 맞아요.";
            default -> "다음 답변에서 다시 써 보기 좋은 표현이에요.";
        };
    }

    private String cleanHintMeaning(String hintType) {
        String normalizedHintType = hintType == null ? "" : hintType.trim().toUpperCase(Locale.ROOT);
        return switch (normalizedHintType) {
            case "STARTER" -> "답변을 자연스럽게 시작하게 도와주는 표현이에요.";
            case "VOCAB_WORD" -> "주제와 바로 연결해 쓸 수 있는 핵심 단어예요.";
            case "VOCAB_PHRASE" -> "주제와 바로 연결해 쓸 수 있는 표현이에요.";
            case "STRUCTURE" -> "답변 구조를 잡아주는 표현 틀이에요.";
            case "DETAIL" -> "내용을 더 구체적으로 만들어 주는 표현이에요.";
            case "LINKER" -> "문장과 문장을 자연스럽게 이어 주는 표현이에요.";
            case "BALANCE" -> "균형 잡힌 의견을 보여 줄 때 도움이 되는 표현이에요.";
            default -> "답변을 더 자연스럽게 만들어 주는 표현이에요.";
        };
    }

    private String cleanHintUsageTip(String hintType) {
        String normalizedHintType = hintType == null ? "" : hintType.trim().toUpperCase(Locale.ROOT);
        return switch (normalizedHintType) {
            case "STARTER" -> "첫 문장의 시작 부분에 바로 붙여 써 보세요.";
            case "VOCAB_WORD" -> "문장 안에 자연스럽게 넣어 써 보세요.";
            case "VOCAB_PHRASE" -> "표현 전체를 문장 안에 그대로 넣어 써 보세요.";
            case "STRUCTURE" -> "이 틀에 이유나 예시를 붙이면 더 자연스럽게 들려요.";
            case "DETAIL" -> "더 구체적인 정보나 예시를 덧붙일 때 써 보세요.";
            case "LINKER" -> "이유, 예시, 추가 설명을 이어 줄 때 유용해요.";
            case "BALANCE" -> "의견의 다른 면을 덧붙이고 싶을 때 써 보세요.";
            default -> "다음 답변에서 다시 써 보기 좋은 표현이에요.";
        };
    }

    private String genericExpressionForHintType(String hintType, PromptHintDto hint) {
        return switch (hintType) {
            case "STARTER" -> hint.items() == null || hint.items().isEmpty()
                    ? ""
                    : normalizeText(hint.items().getFirst().content());
            case "STRUCTURE" -> "One reason is that ...";
            case "DETAIL" -> "For example, ...";
            case "BALANCE" -> "On the other hand, ...";
            default -> "";
        };
    }

    private String buildExampleForPhrase(String expression) {
        String cleanExpression = expression.replace("...", "").trim();
        if (cleanExpression.isBlank()) {
            cleanExpression = "I think";
        }
        if (cleanExpression.endsWith(",")) {
            cleanExpression = cleanExpression.substring(0, cleanExpression.length() - 1);
        }
        return cleanExpression + " it helps me speak more clearly.";
    }

    List<CoachExpressionDto> normalizeHelpExpressions(List<CoachExpressionDto> expressions) {
        Set<String> seen = new LinkedHashSet<>();
        List<CoachExpressionDto> normalized = new ArrayList<>();
        for (CoachExpressionDto expression : expressions == null ? List.<CoachExpressionDto>of() : expressions) {
            String key = normalizeKey(expression.expression());
            if (!key.isBlank() && seen.add(key)) {
                normalized.add(expression);
            }
        }
        return normalized;
    }

    List<CoachExpressionDto> limitExpressions(List<CoachExpressionDto> expressions) {
        if (expressions.size() <= 5) {
            return expressions;
        }
        return new ArrayList<>(expressions.subList(0, 5));
    }

    String buildCoachReply(
            PromptDto prompt,
            String userQuestion,
            List<CoachExpressionDto> expressions,
            CoachQueryAnalyzer.QueryMode queryMode
    ) {
        List<String> categories = new ArrayList<>(resolveIntentCategories(prompt, userQuestion));

        if (categories.contains("starter")) {
            return "첫 문장을 자연스럽게 열 수 있는 표현부터 골랐어요. 도입 한 줄로 바로 시작해 보세요.";
        }

        if (queryMode == CoachQueryAnalyzer.QueryMode.IDEA_SUPPORT) {
            if (categories.contains("reason")) {
                return "이 질문에 넣을 만한 이유 아이디어를 먼저 골랐어요. 내 답에 맞는 포인트를 골라 한두 줄로 풀어 써 보세요.";
            }
            if (categories.contains("example")) {
                return "이 질문에 붙일 만한 예시 아이디어를 먼저 골랐어요. 내 답에 바로 넣기 쉬운 흐름으로 골라 봤어요.";
            }
            return "이 질문에 넣기 좋은 답 아이디어를 먼저 골랐어요. 아래 포인트를 참고해서 내 문장으로 바꿔 써 보세요.";
        }

        if (queryMode == CoachQueryAnalyzer.QueryMode.MEANING_LOOKUP) {
            return "표현하고 싶은 뜻에 바로 가까운 표현을 먼저 골랐어요. 예문을 같이 보면서 내 문장에 맞는 걸 골라보세요.";
        }

        if (categories.contains("reason") || categories.contains("opinion")) {
            return "이 질문에서는 이유와 내 의견을 같이 말하면 자연스러워요. 아래 표현을 그대로 참고해서 답을 만들어 보세요.";
        }
        if (categories.contains("comparison") || categories.contains("balance")) {
            return "이 질문에서는 비교나 균형 잡힌 의견을 말하는 표현이 잘 어울려요.";
        }
        if (categories.contains("habit") || categories.contains("future")) {
            return "일상 습관이나 앞으로의 계획을 말하는 표현을 중심으로 준비했어요.";
        }
        if (expressions.stream().anyMatch(expression -> "STARTER".equalsIgnoreCase(expression.sourceHintType()))) {
            return "질문에 바로 붙여 쓸 수 있는 시작 표현을 먼저 골라뒀어요.";
        }
        return "지금 질문에 바로 써 볼 수 있는 표현을 골라봤어요. 하나만 골라도 충분히 도움이 될 거예요.";
    }

    List<CoachExpressionDto> filterExpressionsByIntent(
            List<CoachExpressionDto> expressions,
            Set<String> intentCategories
    ) {
        if (intentCategories.isEmpty()) {
            return expressions;
        }

        Set<String> seen = new LinkedHashSet<>();
        List<CoachExpressionDto> filtered = new ArrayList<>();
        for (CoachExpressionDto expression : expressions) {
            if (!matchesIntent(expression, intentCategories)) {
                continue;
            }
            if (seen.add(normalizeKey(expression.expression()))) {
                filtered.add(expression);
            }
        }
        return filtered;
    }

    private boolean matchesIntent(CoachExpressionDto expression, Set<String> intentCategories) {
        if (intentCategories.isEmpty()) {
            return true;
        }

        if (intentCategories.contains("starter")) {
            return isStarterExpression(expression);
        }

        Set<String> expressionCategories = inferCategories(expression.expression() + " " + expression.example());
        for (String category : expressionCategories) {
            if (intentCategories.contains(category)) {
                return true;
            }
        }
        return false;
    }

    private boolean isStarterExpression(CoachExpressionDto expression) {
        if ("STARTER".equalsIgnoreCase(expression.sourceHintType())) {
            return true;
        }

        String normalized = normalizeKey(expression.expression());
        if (normalized.isBlank()) {
            return false;
        }

        if (normalized.startsWith("one reason is that")
                || normalized.startsWith("this is because")
                || normalized.startsWith("for example")
                || normalized.startsWith("for instance")
                || normalized.startsWith("specifically")
                || normalized.startsWith("to be more specific")
                || normalized.startsWith("for more detail")
                || normalized.startsWith("overall")
                || normalized.startsWith("on the one hand")
                || normalized.startsWith("on one hand")
                || normalized.startsWith("on the other hand")
                || normalized.startsWith("in contrast")
                || normalized.startsWith("compared with")
                || normalized.startsWith("as a result")
                || normalized.startsWith("another point is that")
                || normalized.startsWith("first")) {
            return false;
        }

        if (normalized.startsWith("i think")
                || normalized.startsWith("in my opinion")
                || normalized.startsWith("from my perspective")
                || normalized.startsWith("these days")
                || normalized.startsWith("nowadays")
                || normalized.startsWith("today")
                || normalized.startsWith("in modern society")
                || normalized.startsWith("technology has")
                || normalized.startsWith("technology plays")
                || normalized.startsWith("many people")
                || normalized.startsWith("more and more people")
                || normalized.startsWith("it is true that")
                || normalized.startsWith("when it comes to")) {
            return true;
        }

        int tokenCount = normalized.split("\\s+").length;
        return tokenCount >= 5 && tokenCount <= 16;
    }

    private Set<String> resolveIntentCategories(PromptDto prompt, String userQuestion) {
        return coachQueryAnalyzer.resolveIntentCategories(prompt, userQuestion).stream()
                .map(CoachQueryAnalyzer.IntentCategory::key)
                .collect(Collectors.toCollection(java.util.LinkedHashSet::new));
    }

    List<CoachExpressionDto> buildMeaningLookupExpressions(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        List<CoachExpressionDto> expressions = new ArrayList<>();
        Set<String> seen = new LinkedHashSet<>();

        switch (lookupSpec.frame().family()) {
            case SOCIALIZE -> appendExpressions(expressions, seen, buildSocializeExpressions());
            case LEARN -> appendExpressions(expressions, seen, buildLearnTargetExpressions(lookupSpec));
            case SLEEP -> appendExpressions(expressions, seen, expressionsForTopicKey("sleep"));
            case STUDY -> appendExpressions(expressions, seen, expressionsForTopicKey("study"));
            case REST -> appendExpressions(expressions, seen, expressionsForTopicKey("rest"));
            case GROWTH_CAPABILITY -> appendExpressions(expressions, seen, buildGrowthCapabilityExpressions(lookupSpec));
            case REDUCE_MANAGE -> appendExpressions(expressions, seen, buildReduceManageExpressions(lookupSpec));
            case STATE_CHANGE -> appendExpressions(expressions, seen, buildStateChangeExpressions(lookupSpec));
            case VISIT_INTEREST -> appendExpressions(expressions, seen, buildVisitInterestExpressions(lookupSpec));
            case UNKNOWN -> {
            }
        }

        return limitExpressions(expressions);
    }

    private List<CoachExpressionDto> buildLearnTargetExpressions(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        CoachQueryAnalyzer.TranslationResult targetTranslation = lookupSpec.translations()
                .get(CoachQueryAnalyzer.MeaningSlot.TARGET);
        if (targetTranslation == null || !targetTranslation.resolved() || targetTranslation.englishText().isBlank()) {
            return List.of();
        }

        String translatedTarget = targetTranslation.englishText();

        return List.of(
                new CoachExpressionDto(
                        "I want to learn " + translatedTarget + ".",
                        "'~\uB97C \uBC30\uC6B0\uACE0 \uC2F6\uB2E4'\uB97C \uAC00\uC7A5 \uC9C1\uC811\uC801\uC73C\uB85C \uB9D0\uD560 \uB54C \uC4F0\uAE30 \uC88B\uC544\uC694.",
                        "\uC62C\uD574 \uC0C8\ub85c \uBC30\uC6B0\uACE0 \uC2F6\uC740 \uAE30\uC220\uC774\uB098 \uCDE8\uBBF8\uB97C \uB9D0\uD560 \uB54C \uBC14\uB85C \uC4F0\uAE30 \uC88B\uC2B5\uB2C8\uB2E4.",
                        "I want to learn " + translatedTarget + " this year.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to start learning " + translatedTarget + ".",
                        "\uC9C0\uAE08\uBD80\uD130 \uBC30\uC6B0\uAE30 \uC2DC\uC791\uD558\uACE0 \uC2F6\uB2E4\uB294 \uB290\uB08C\uC744 \uC8FC\uAE30 \uC88B\uC544\uC694.",
                        "\uCC98\uC74C \uC2DC\uC791\uD558\uB294 \uBAA9\uD45C\uB098 \uACC4\uD68D\uC744 \uB9D0\uD560 \uB54C \uC790\uC5F0\uC2A4\uB7FD\uC2B5\uB2C8\uB2E4.",
                        "I want to start learning " + translatedTarget + " after work.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        translatedTarget,
                        "\uD575\uC2EC \uB2E8\uC5B4 \uC790\uCCB4\uB97C \uC544\uB294 \uAC8C \uBA3C\uC800 \uD544\uC694\uD560 \uB54C \uD655\uC778\uD558\uAE30 \uC88B\uC544\uC694.",
                        "\uC774 \uB2E8\uC5B4\uB97C \uC4F0\uACE0 \uC55E\uC5D0 want to learn, practice, improve \uAC19\uC740 \uD45C\uD604\uC744 \uBD99\uC5EC \uBCF4\uC138\uC694.",
                        translatedTarget.substring(0, 1).toUpperCase(Locale.ROOT) + translatedTarget.substring(1) + " is a skill I want to learn.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "practice " + translatedTarget,
                        "\uBC30\uC6B4 \uAC83\uC744 \uC5F0\uC2B5\uD558\uACE0 \uC788\uB2E4\uB294 \uD750\uB984\uC73C\uB85C \uC774\uC5B4 \uB9D0\uD560 \uB54C \uC88B\uC544\uC694.",
                        "\uBC30\uC6B0\uACE0 \uC2F6\uB2E4\uB294 \uB9D0 \uB2E4\uC74C\uC5D0 \uC5B4\uB5BB\uAC8C \uC2E4\uCC9C\uD560\uC9C0 \uBD99\uC77C \uB54C \uC798 \uB9DE\uC2B5\uB2C8\uB2E4.",
                        "I plan to practice " + translatedTarget + " every weekend.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "get better at " + translatedTarget,
                        "\uC2E4\uB825\uC744 \uB298\uB9AC\uACE0 \uC2F6\uB2E4\uB294 \uB290\uB08C\uAE4C\uC9C0 \uD568\uAED8 \uB2F4\uACE0 \uC2F6\uC744 \uB54C \uC720\uC6A9\uD574\uC694.",
                        "\uB2E8\uC21C\uD788 \uBC30\uC6B0\uB294 \uAC83\uC744 \uB118\uC5B4 \uB298\uACE0 \uC2F6\uB2E4\uB294 \uBAA9\uD45C\uB97C \uB9D0\uD558\uAE30 \uC88B\uC2B5\uB2C8\uB2E4.",
                        "I want to get better at " + translatedTarget + " this year.",
                        "COACH"
                )
        );
    }

    private List<CoachExpressionDto> buildVisitInterestExpressions(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        CoachQueryAnalyzer.TranslationResult targetTranslation = lookupSpec.translations()
                .get(CoachQueryAnalyzer.MeaningSlot.TARGET);
        if (targetTranslation == null || !targetTranslation.resolved() || targetTranslation.englishText().isBlank()) {
            return List.of();
        }

        String translatedTarget = targetTranslation.englishText();

        return List.of(
                new CoachExpressionDto(
                        "I want to visit " + translatedTarget + ".",
                        "'~\uC5D0 \uAC00 \uBCF4\uACE0 \uC2F6\uB2E4'\uB97C \uC9C1\uC811\uC801\uC73C\uB85C \uB9D0\uD560 \uB54C \uC4F0\uAE30 \uC88B\uC544\uC694.",
                        "\uAC00 \uBCF4\uACE0 \uC2F6\uC740 \uC7A5\uC18C\uB098 \uBAA9\uC801\uC9C0\uB97C \uBC14\uB85C \uB9D0\uD558\uAE30 \uC88B\uC2B5\uB2C8\uB2E4.",
                        "I want to visit " + translatedTarget + " someday.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I'd like to visit " + translatedTarget + ".",
                        "\uC870\uAE08 \uB354 \uBD80\uB4DC\uB7FD\uACE0 \uC815\uC911\uD55C \uB290\uB08C\uC73C\uB85C \uB9D0\uD560 \uB54C \uC798 \uB9DE\uC544\uC694.",
                        "\uC5EC\uD589\uC9C0\uB098 \uAC00 \uBCF4\uACE0 \uC2F6\uC740 \uACF3\uC744 \uC790\uC5F0\uC2A4\uB7FD\uAC8C \uB3C4\uC785\uD560 \uC218 \uC788\uC5B4\uC694.",
                        "I'd like to visit " + translatedTarget + " next year.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I'm curious about " + translatedTarget + ".",
                        "'~\uAC00 \uAD81\uAE08\uD558\uB2E4'\uB294 \uB290\uB08C\uC744 \uC9C1\uC811 \uBCF4\uC5EC\uC8FC\uAE30 \uC88B\uC544\uC694.",
                        "\uC544\uC9C1 \uAC00 \uBCF4\uC9C0 \uC54A\uC558\uC9C0\uB9CC \uAD00\uC2EC\uC774 \uAC00\uB294 \uC0C1\uD0DC\uB97C \uB9D0\uD558\uAE30 \uC88B\uC2B5\uB2C8\uB2E4.",
                        "I'm curious about " + translatedTarget + " because it looks unique.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I'm interested in " + translatedTarget + ".",
                        "'~\uC5D0 \uAD00\uC2EC\uC774 \uC788\uB2E4'\uB97C \uD06C\uAC8C \uBB34\uB9AC \uC5C6\uC774 \uB9D0\uD560 \uB54C \uC720\uC6A9\uD574\uC694.",
                        "\uC9C1\uC811 \uAC00\uACE0 \uC2F6\uB2E4\uB294 \uB9D0 \uC804\uC5D0 \uD765\uBBF8\uB97C \uC774\uC57C\uAE30\uD560 \uB54C \uC798 \uC5B4\uC6B8\uB824\uC694.",
                        "I'm interested in " + translatedTarget + " these days.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to experience " + translatedTarget + ".",
                        "\uB2E8\uC21C\uD788 \uBC29\uBB38\uD558\uB294 \uAC83\uBCF4\uB2E4 \uCCB4\uD5D8\uD558\uACE0 \uC2F6\uB2E4\uB294 \uB290\uB08C\uC744 \uC904 \uB54C \uC88B\uC544\uC694.",
                        "\uCD95\uC81C, \uBB38\uD654, \uD65C\uB3D9 \uAC19\uC774 \uBB34\uC5B8\uAC00\uB97C \uACAA\uC5B4 \uBCF4\uACE0 \uC2F6\uB2E4\uB294 \uD750\uB984\uC5D0 \uB9DE\uC2B5\uB2C8\uB2E4.",
                        "I want to experience " + translatedTarget + " in person.",
                        "COACH"
                )
        );
    }

    private List<CoachExpressionDto> buildGrowthCapabilityExpressions(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        CoachQueryAnalyzer.TranslationResult targetTranslation = lookupSpec.translations()
                .get(CoachQueryAnalyzer.MeaningSlot.TARGET);
        if (targetTranslation == null || !targetTranslation.resolved() || targetTranslation.englishText().isBlank()) {
            return List.of();
        }

        String translatedTarget = targetTranslation.englishText();
        String possessiveTarget = withMyPrefix(translatedTarget);
        String capitalizedTarget = translatedTarget.substring(0, 1).toUpperCase(Locale.ROOT) + translatedTarget.substring(1);

        return List.of(
                new CoachExpressionDto(
                        "I want to improve " + possessiveTarget + ".",
                        "'~을 더 키우고 싶다'를 가장 무난하게 말할 때 쓰기 좋아요.",
                        "근력, 체력, 자신감, 실력처럼 더 좋아지고 싶은 능력이나 상태를 말할 때 잘 맞습니다.",
                        "I want to improve " + possessiveTarget + " this year.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to work on " + possessiveTarget + ".",
                        "조금씩 다듬고 키워 가고 있다는 느낌을 줄 때 자연스러워요.",
                        "당장 완벽해지기보다 꾸준히 관리하고 키워 가는 흐름을 말할 때 유용합니다.",
                        "I want to work on " + possessiveTarget + " every week.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to develop " + possessiveTarget + ".",
                        "조금 더 성장과 발전의 느낌을 강조하고 싶을 때 쓰기 좋아요.",
                        "실력이나 자신감처럼 시간이 지나면서 더 단단해지는 대상을 말할 때 잘 어울립니다.",
                        "I want to develop " + possessiveTarget + " through regular practice.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to build up " + possessiveTarget + ".",
                        "기초부터 차근차근 쌓아 올리고 싶다는 느낌을 줄 때 좋아요.",
                        "근력, 체력, 집중력처럼 꾸준히 쌓아 가는 느낌의 목표와 특히 잘 맞습니다.",
                        "I want to build up " + possessiveTarget + " little by little.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        capitalizedTarget,
                        "핵심 단어 자체를 먼저 확인해 두고 싶을 때 보기 좋은 표현이에요.",
                        "이 단어를 기억해 두면 improve, build up, work on 같은 표현과 자연스럽게 이어 쓸 수 있어요.",
                        capitalizedTarget + " is something I want to improve.",
                        "COACH"
                )
        );
    }

    private List<CoachExpressionDto> buildReduceManageExpressions(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        CoachQueryAnalyzer.TranslationResult targetTranslation = lookupSpec.translations()
                .get(CoachQueryAnalyzer.MeaningSlot.TARGET);
        if (targetTranslation == null || !targetTranslation.resolved() || targetTranslation.englishText().isBlank()) {
            return List.of();
        }

        String translatedTarget = targetTranslation.englishText();
        String possessiveTarget = withMyPrefix(translatedTarget);

        return List.of(
                new CoachExpressionDto(
                        "I want to reduce " + possessiveTarget + ".",
                        "'~을 줄이고 싶다'를 가장 직접적으로 말할 때 쓰기 좋아요.",
                        "스트레스, 지출, 스크린 타임처럼 줄이고 싶은 대상을 간단하게 말할 수 있어요.",
                        "I want to reduce " + possessiveTarget + " this year.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to manage " + possessiveTarget + " better.",
                        "단순히 줄이는 것보다 더 잘 다루고 싶다는 느낌을 줄 때 자연스러워요.",
                        "스트레스나 불안처럼 완전히 없애기보다 조절하고 싶은 대상을 말할 때 특히 잘 맞습니다.",
                        "I want to manage " + possessiveTarget + " better in my daily life.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to work on lowering " + possessiveTarget + ".",
                        "꾸준히 줄여 가는 과정에 초점을 둘 때 쓰기 좋아요.",
                        "습관이나 생활 패턴을 조금씩 바꾸면서 낮추고 싶은 목표와 잘 어울립니다.",
                        "I want to work on lowering " + possessiveTarget + " little by little.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "I want to cut down on " + possessiveTarget + ".",
                        "일상에서 소비하거나 너무 많이 하는 것을 줄이고 싶을 때 자연스러워요.",
                        "지출, 사용 시간, 간식처럼 생활 습관과 연결된 대상을 말할 때 특히 많이 씁니다.",
                        "I want to cut down on " + possessiveTarget + " after work.",
                        "COACH"
                )
        );
    }

    private List<CoachExpressionDto> buildStateChangeExpressions(CoachQueryAnalyzer.MeaningLookupSpec lookupSpec) {
        CoachQueryAnalyzer.TranslationResult topicTranslation = lookupSpec.translations()
                .get(CoachQueryAnalyzer.MeaningSlot.TOPIC);
        CoachQueryAnalyzer.TranslationResult qualifierTranslation = lookupSpec.translations()
                .get(CoachQueryAnalyzer.MeaningSlot.QUALIFIER);

        if (topicTranslation == null || !topicTranslation.resolved() || topicTranslation.englishText().isBlank()) {
            return List.of();
        }

        String topic = topicTranslation.englishText();
        String qualifier = qualifierTranslation == null || qualifierTranslation.englishText().isBlank()
                ? "natural"
                : qualifierTranslation.englishText();

        return List.of(
                new CoachExpressionDto(
                        topic.substring(0, 1).toUpperCase(Locale.ROOT) + topic.substring(1) + " has become more " + qualifier + ".",
                        "'~가 더 자연스러워졌다'처럼 변화된 상태를 말할 때 쓰기 좋아요.",
                        "지금은 예전보다 더 익숙하거나 자연스럽다는 흐름을 바로 보여줄 수 있습니다.",
                        topic.substring(0, 1).toUpperCase(Locale.ROOT) + topic.substring(1) + " has become more " + qualifier + " these days.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "It has become more " + qualifier + " to " + toInfinitiveTopic(topic) + ".",
                        "'~하는 게 더 자연스러워졌다'를 조금 더 직접적으로 말할 때 유용해요.",
                        "행동 자체가 이제는 더 익숙하다고 말하고 싶을 때 자연스럽습니다.",
                        "It has become more " + qualifier + " to " + toInfinitiveTopic(topic) + ".",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "People have become more comfortable with " + topic + ".",
                        "사람들의 인식이 바뀌었다는 느낌까지 함께 주고 싶을 때 좋아요.",
                        "개인 경험보다 사회적 변화나 분위기를 설명할 때 잘 맞습니다.",
                        "People have become more comfortable with " + topic + ".",
                        "COACH"
                ),
                new CoachExpressionDto(
                        topic.substring(0, 1).toUpperCase(Locale.ROOT) + topic.substring(1) + " feels more " + qualifier + " now.",
                        "요즘은 그렇게 하는 게 더 자연스럽다는 인상을 부드럽게 전할 수 있어요.",
                        "조금 더 말하듯이 가볍게 쓰고 싶을 때 잘 어울립니다.",
                        topic.substring(0, 1).toUpperCase(Locale.ROOT) + topic.substring(1) + " feels more " + qualifier + " now.",
                        "COACH"
                )
        );
    }

    private List<CoachExpressionDto> expressionsForTopicKey(String key) {
        return EXPRESSION_TOPIC_BUNDLES.stream()
                .filter(bundle -> bundle.key().equals(key))
                .findFirst()
                .map(ExpressionTopicBundle::expressions)
                .orElse(List.of());
    }

    private String toInfinitiveTopic(String topic) {
        if ("meeting people online".equalsIgnoreCase(topic)) {
            return "meet people online";
        }
        if ("building relationships online".equalsIgnoreCase(topic)) {
            return "build relationships online";
        }
        if ("talking to people online".equalsIgnoreCase(topic)) {
            return "talk to people online";
        }
        if ("keeping in touch online".equalsIgnoreCase(topic)) {
            return "keep in touch online";
        }
        return topic;
    }

    private List<CoachExpressionDto> buildSocializeExpressions() {
        return List.of(
                new CoachExpressionDto(
                        "meet my friends",
                        "친구들을 만난다고 가장 기본적으로 말할 때 쓰기 좋아요.",
                        "일정이나 평소 루틴을 담백하게 말할 때 자연스럽습니다.",
                        "I usually meet my friends after work.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "hang out with my friends",
                        "친구들과 어울리거나 같이 시간을 보낸다고 말할 때 잘 맞아요.",
                        "조금 더 편하고 일상적인 분위기로 말하고 싶을 때 써 보세요.",
                        "I like to hang out with my friends on weekends.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "catch up with my friends",
                        "오랜만에 친구들과 만나 근황을 나눈다는 느낌이 있을 때 좋아요.",
                        "그냥 만나는 것보다 대화와 근황 공유를 강조할 때 자연스럽습니다.",
                        "I catch up with my friends over coffee.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "get together with my friends",
                        "친구들과 한자리에 모인다고 말할 때 쓰기 좋아요.",
                        "약속을 잡거나 같이 모이는 상황을 설명할 때 잘 어울립니다.",
                        "I get together with my friends once or twice a month.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "spend time with my friends",
                        "친구들과 시간을 보낸다는 의미를 가장 넓게 담을 수 있어요.",
                        "꼭 만나기뿐 아니라 같이 놀고 이야기하는 느낌까지 폭넓게 담습니다.",
                        "I spend time with my friends after class.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "keep in touch with my friends",
                        "'\uCE5C\uAD6C\uB4E4\uACFC \uACC4\uC18D \uC5F0\uB77D\uD558\uB2E4'\uB294 \uB9D0\uC744 \uD560 \uB54C \uC4F0\uAE30 \uC88B\uC544\uC694.",
                        "\uC9C1\uC811 \uB9CC\uB098\uC9C0 \uBABB\uD574\uB3C4 \uAD00\uACC4\uB97C \uC774\uC5B4 \uAC00\uB294 \uB290\uB08C\uC744 \uC8FC\uAE30 \uC88B\uC2B5\uB2C8\uB2E4.",
                        "I keep in touch with my friends by texting them often.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "talk with my friends",
                        "\uCE5C\uAD6C\uC640 \uC774\uC57C\uAE30\uD558\uB294 \uAC83 \uC790\uCCB4\uB97C \uC27D\uAC8C \uB9D0\uD560 \uB54C \uC720\uC6A9\uD574\uC694.",
                        "\uB300\uD654\uD558\uAC70\uB098 \uC18C\uD1B5\uD55C\uB2E4\uB294 \uB9D0\uC744 \uC9E7\uACE0 \uB2F4\uBC31\uD558\uAC8C \uB123\uC744 \uC218 \uC788\uC5B4\uC694.",
                        "I like to talk with my friends after dinner.",
                        "COACH"
                ),
                new CoachExpressionDto(
                        "get closer to my friends",
                        "친구들과 더 가까워지고 싶다는 느낌을 직접 보여줄 때 잘 맞아요.",
                        "관계를 더 깊게 만들고 싶다는 뉘앙스를 담고 싶을 때 자연스럽습니다.",
                        "I want to get closer to my friends by spending more time with them.",
                        "COACH"
                )
        );
    }

    private record ExpressionTopicBundle(
            String key,
            String labelKo,
            Set<String> keywords,
            List<CoachExpressionDto> expressions
    ) {
    }
}
