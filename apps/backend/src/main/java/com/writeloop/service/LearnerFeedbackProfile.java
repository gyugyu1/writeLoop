package com.writeloop.service;

import java.util.List;

record LearnerFeedbackProfile(List<LearningTag> chronicWeakTags, List<LearningTag> recentlyImprovedTags,
                              String exposureBand) {
    LearnerFeedbackProfile {
        chronicWeakTags = List.copyOf(chronicWeakTags);
        recentlyImprovedTags = List.copyOf(recentlyImprovedTags);
    }
}
