package com.writeloop.service;

import java.util.List;

final class NpcPracticeMatch {
    private NpcPracticeMatch() {}

    static String verified(List<String> targets, String claimed, String message) {
        if (claimed == null || !targets.contains(claimed)) return null;
        return new ExpressionPracticeMatcher(message).matchingSnippet(claimed) != null ? claimed : null;
    }
}
