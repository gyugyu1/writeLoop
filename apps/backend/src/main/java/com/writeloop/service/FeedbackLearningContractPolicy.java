package com.writeloop.service;

import com.writeloop.dto.PromptDto;
import com.writeloop.dto.PromptSlotContractDto;
import com.writeloop.dto.PromptTaskMetaDto;
import com.writeloop.util.OrderedMaps;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

final class FeedbackLearningContractPolicy {

    private static final int MAX_LANGUAGE_CORRECTIONS = 25;

    MissionDecision resolve(
            PromptDto prompt,
            String learnerAnswer,
            FeedbackDiagnosisResult diagnosis,
            SlotAssessments assessments
    ) {
        return resolveContract(prompt, learnerAnswer, diagnosis, assessments).decision();
    }

    LearningContractResolution resolveContract(
            PromptDto prompt,
            String learnerAnswer,
            FeedbackDiagnosisResult diagnosis,
            SlotAssessments assessments
    ) {
        return resolveContract(prompt, learnerAnswer, diagnosis, assessments, null);
    }

    LearningContractResolution resolveContract(
            PromptDto prompt,
            String learnerAnswer,
            FeedbackDiagnosisResult diagnosis,
            SlotAssessments assessments,
            PreviousAttemptContext previousAttempt
    ) {
        return resolveContract(prompt, learnerAnswer, diagnosis, assessments, previousAttempt, 1, List.of());
    }

    LearningContractResolution resolveContract(
            PromptDto prompt,
            String learnerAnswer,
            FeedbackDiagnosisResult diagnosis,
            SlotAssessments assessments,
            PreviousAttemptContext previousAttempt,
            int attemptNo,
            List<String> tags
    ) {
        if (diagnosis == null) {
            throw new FeedbackContractException("The LLM response did not include a diagnosis");
        }
        ValidatedLanguageRevision languageRevision = verifyDiagnosis(learnerAnswer, diagnosis);

        PromptTaskMetaDto taskMeta = prompt == null ? null : prompt.taskMeta();
        List<String> requiredSlots = taskMeta == null
                ? List.of()
                : mappedSlots(taskMeta.requiredSlots(), taskMeta.answerMode());
        List<String> depthSlots = taskMeta == null
                ? List.of()
                : mappedSlots(taskMeta.optionalSlots(), taskMeta.answerMode()).stream()
                .filter(slot -> !requiredSlots.contains(slot))
                .toList();
        LinkedHashSet<String> allowedSlots = new LinkedHashSet<>(requiredSlots);
        allowedSlots.addAll(depthSlots);

        ContractAssessment verified = verifyAssessment(
                learnerAnswer,
                taskMeta == null ? null : taskMeta.answerMode(),
                allowedSlots,
                assessments,
                languageRevision.corrections()
        );
        if (diagnosis.topicRelevance() == TopicRelevance.OFF_TOPIC
                && verified.values().values().stream()
                .anyMatch(item -> item.status() != SlotAssessmentStatus.MISSING)) {
            throw new FeedbackContractException("OFF_TOPIC answers cannot satisfy question slots");
        }
        List<String> presentSlots = verified.values().entrySet().stream()
                .filter(entry -> entry.getValue().isSatisfied())
                .map(Map.Entry::getKey)
                .toList();
        List<String> unresolvedRequired = unresolved(requiredSlots, presentSlots);
        int minimumDepthSlots = taskMeta == null
                ? 0
                : Math.min(taskMeta.minimumDepthSlots(), depthSlots.size());
        long satisfiedDepthCount = depthSlots.stream().filter(presentSlots::contains).count();
        List<String> unresolvedDepth = satisfiedDepthCount < minimumDepthSlots
                ? unresolved(depthSlots, presentSlots)
                : List.of();
        List<String> missingSlots = new ArrayList<>(unresolvedRequired);
        missingSlots.addAll(unresolvedDepth);

        if (diagnosis.topicRelevance() == TopicRelevance.OFF_TOPIC) {
            String target = firstSlot(requiredSlots, depthSlots);
            return resolution(
                    decision(
                            MissionKind.TASK_RESET,
                            presentSlots,
                            missingSlots,
                            target,
                            verified
                    ),
                    diagnosis,
                    languageRevision
            );
        }
        if (diagnosis.structureAssessment().status() == StructureStatus.FRAGMENT) {
            return resolution(
                    decision(MissionKind.LANGUAGE_FIX, presentSlots, missingSlots, null, verified),
                    diagnosis,
                    languageRevision
            );
        }
        if (diagnosis.strongestGrammarImpact() == GrammarImpact.BLOCKING) {
            return resolution(
                    decision(MissionKind.LANGUAGE_FIX, presentSlots, missingSlots, null, verified),
                    diagnosis,
                    languageRevision
            );
        }
        boolean softPassLocalGrammar = canSoftPassLocalGrammar(
                learnerAnswer,
                diagnosis,
                languageRevision,
                verified,
                unresolvedRequired,
                unresolvedDepth,
                previousAttempt,
                attemptNo,
                tags
        );
        boolean blockingLocalGrammar = diagnosis.strongestGrammarImpact() == GrammarImpact.LOCAL
                && !softPassLocalGrammar;

        // 다시 쓴 답: 지난 미션이 아직 풀리지 않았으면 이어 간다. 아래 순서로도 미션이 있는 답에서만 바꾸고,
        // 완료가 될 답은 완료로 둔다(지난 미션이 깊이 슬롯이어도 다른 깊이 슬롯으로 최소를 채우면 끝난다).
        boolean wouldComplete = unresolvedRequired.isEmpty()
                && unresolvedDepth.isEmpty()
                && !blockingLocalGrammar;
        if (previousAttempt != null && !wouldComplete) {
            String previousSlot = previousAttempt.targetSlot();
            if (previousAttempt.missionKind() == MissionKind.SLOT
                    && previousSlot != null
                    && allowedSlots.contains(previousSlot)
                    && !presentSlots.contains(previousSlot)) {
                return resolution(
                        decision(MissionKind.SLOT, presentSlots, missingSlots, previousSlot, verified),
                        diagnosis,
                        languageRevision
                );
            }
            if (previousAttempt.missionKind() == MissionKind.LANGUAGE_FIX
                    && blockingLocalGrammar) {
                return resolution(
                        decision(MissionKind.LANGUAGE_FIX, presentSlots, missingSlots, null, verified),
                        diagnosis,
                        languageRevision
                );
            }
        }
        if (!unresolvedRequired.isEmpty()) {
            return resolution(
                    decision(MissionKind.SLOT, presentSlots, missingSlots, unresolvedRequired.get(0), verified),
                    diagnosis,
                    languageRevision
            );
        }
        if (!unresolvedDepth.isEmpty()) {
            return resolution(
                    decision(MissionKind.SLOT, presentSlots, missingSlots, unresolvedDepth.get(0), verified),
                    diagnosis,
                    languageRevision
            );
        }
        if (blockingLocalGrammar) {
            return resolution(
                    decision(MissionKind.LANGUAGE_FIX, presentSlots, missingSlots, null, verified),
                    diagnosis,
                    languageRevision
            );
        }
        return resolution(
                decision(MissionKind.COMPLETE, presentSlots, List.of(), null, verified)
                        .withEnrichment(enrichment(verified, depthSlots)),
                diagnosis,
                languageRevision
        );
    }

    private boolean canSoftPassLocalGrammar(
            String learnerAnswer,
            FeedbackDiagnosisResult diagnosis,
            ValidatedLanguageRevision languageRevision,
            ContractAssessment verified,
            List<String> unresolvedRequired,
            List<String> unresolvedDepth,
            PreviousAttemptContext previousAttempt,
            int attemptNo,
            List<String> tags
    ) {
        if (diagnosis.strongestGrammarImpact() != GrammarImpact.LOCAL) {
            return false;
        }
        if (!unresolvedRequired.isEmpty() || !unresolvedDepth.isEmpty()) {
            return false;
        }
        if (isPreviousLanguageFixUnresolved(previousAttempt, learnerAnswer, diagnosis, verified.values())) {
            return false;
        }
        boolean conditionA = (previousAttempt != null && previousAttempt.hadPriorLanguageFix()) || attemptNo >= 3;
        boolean conditionB = attemptNo >= 2 && isSingleMinorLocalGrammar(
                languageRevision.corrections(),
                tags,
                diagnosis.structureAssessment().status()
        );
        return conditionA || conditionB;
    }

    private boolean isPreviousLanguageFixUnresolved(
            PreviousAttemptContext previousAttempt,
            String learnerAnswer,
            FeedbackDiagnosisResult diagnosis,
            Map<String, SlotAssessmentValue> slotAssessments
    ) {
        if (previousAttempt == null || previousAttempt.missionKind() != MissionKind.LANGUAGE_FIX) {
            return false;
        }
        String previous = previousAttempt.answer() == null ? "" : previousAttempt.answer().trim();
        String current = learnerAnswer == null ? "" : learnerAnswer.trim();
        if (!previous.isEmpty() && previous.equals(current)) {
            return true;
        }
        if (previousAttempt.previousCoachMove() != null) {
            var evaluated = PreviousMissionEvaluator.evaluate(
                    previousAttempt.previousCoachMove(),
                    previousAttempt.answer(),
                    learnerAnswer,
                    diagnosis,
                    slotAssessments
            );
            if (evaluated != null) {
                return PreviousMissionEvaluator.UNRESOLVED.equals(evaluated.status());
            }
        }
        return false;
    }

    private boolean isSingleMinorLocalGrammar(
            List<ValidatedLanguageCorrection> corrections,
            List<String> tags,
            StructureStatus structure
    ) {
        if (corrections.size() != 1 || tags == null || tags.isEmpty()) {
            return false;
        }
        ValidatedLanguageCorrection only = corrections.get(0);
        if (only.step().kind() != LanguageIssueKind.GRAMMAR_LOCAL) {
            return false;
        }
        LearningTag tag = only.errorTag(tags, structure);
        return tag == LearningTag.ARTICLE || tag == LearningTag.NOUN_NUMBER;
    }

    // 완성된 답변에만 붙는 선택 제안이다. 형식이 맞지 않으면 재시도하지 않고 버려 본 흐름을 막지 않는다.
    private MissionSupport enrichment(ContractAssessment assessment, List<String> depthSlots) {
        MissionSupport proposed = assessment.enrichmentSupport();
        if (proposed == null || !depthSlots.contains(proposed.slot()) || !proposed.support().isComplete()) {
            return null;
        }
        SlotAssessmentValue value = assessment.values().get(proposed.slot());
        return value == null || value.isSatisfied() ? null : proposed;
    }

    Map<String, Object> promptContract(PromptDto prompt) {
        PromptTaskMetaDto taskMeta = prompt == null ? null : prompt.taskMeta();
        if (taskMeta == null) {
            if (prompt != null && prompt.id() != null && !prompt.id().isBlank()) {
                throw new FeedbackContractException(
                        "Question-specific task metadata is missing: " + prompt.id()
                );
            }
            return OrderedMaps.of(
                    "answerMode", "GENERAL_DESCRIPTION",
                    "requiredSlots", List.of(),
                    "depthSlots", List.of(),
                    "minimumDepthSlots", 0,
                    "slotContracts", OrderedMaps.of()
            );
        }

        List<String> requiredSlots = mappedSlots(taskMeta.requiredSlots(), taskMeta.answerMode());
        List<String> depthSlots = mappedSlots(taskMeta.optionalSlots(), taskMeta.answerMode()).stream()
                .filter(slot -> !requiredSlots.contains(slot))
                .toList();
        LinkedHashSet<String> contractSlots = new LinkedHashSet<>(requiredSlots);
        contractSlots.addAll(depthSlots);
        Map<String, PromptSlotContractDto> configuredContracts = mappedContracts(taskMeta);
        if (!configuredContracts.keySet().equals(contractSlots)) {
            LinkedHashSet<String> missing = new LinkedHashSet<>(contractSlots);
            missing.removeAll(configuredContracts.keySet());
            LinkedHashSet<String> unexpected = new LinkedHashSet<>(configuredContracts.keySet());
            unexpected.removeAll(contractSlots);
            throw new FeedbackContractException(
                    "Question-specific slot contracts do not match configured slots"
                            + " (missing=" + missing + ", unexpected=" + unexpected + ")"
            );
        }
        Map<String, Map<String, String>> slotContracts = new LinkedHashMap<>();
        Map<String, String> glossary = FeedbackSlotCatalog.glossary();
        for (String slot : contractSlots) {
            PromptSlotContractDto configured = configuredContracts.get(slot);
            if (configured == null || !configured.isComplete()) {
                throw new FeedbackContractException(
                        "Question-specific slot contract is incomplete: " + slot
                );
            }
            String definition = glossary.get(slot);
            if (definition == null || definition.isBlank()) {
                throw new FeedbackContractException("Common slot definition is missing: " + slot);
            }
            Map<String, String> slotContract = new LinkedHashMap<>();
            slotContract.put("definition", definition);
            slotContract.put("semanticRole", configured.semanticRoleEn());
            slotContract.put("satisfiedWhen", configured.satisfiedWhenEn());
            slotContracts.put(slot, OrderedMaps.copyOf(slotContract));
        }

        Map<String, Object> contract = new LinkedHashMap<>();
        contract.put("answerMode", taskMeta.answerMode());
        contract.put("requiredSlots", requiredSlots);
        contract.put("depthSlots", depthSlots);
        contract.put("minimumDepthSlots", taskMeta.minimumDepthSlots());
        contract.put("expectedTense", taskMeta.expectedTense());
        contract.put("expectedPov", taskMeta.expectedPov());
        contract.put("slotContracts", slotContracts);
        return OrderedMaps.copyOf(contract);
    }

    private ContractAssessment verifyAssessment(
            String learnerAnswer,
            String answerMode,
            Set<String> allowedSlots,
            SlotAssessments assessments,
            List<ValidatedLanguageCorrection> languageCorrections
    ) {
        Map<String, SlotAssessmentValue> proposed = assessments == null ? OrderedMaps.of() : assessments.values();
        MissionSupport proposedSupport = assessments == null ? null : assessments.missionSupport();
        MissionSupport proposedEnrichment = assessments == null ? null : assessments.enrichmentSupport();
        if (allowedSlots.isEmpty()) {
            if (!proposed.isEmpty() || proposedSupport != null) {
                throw new FeedbackContractException("Slot data was returned without a slot contract");
            }
            return new ContractAssessment(OrderedMaps.of(), null, null);
        }

        Map<String, SlotAssessmentValue> assessmentsBySlot = new LinkedHashMap<>();
        for (Map.Entry<String, SlotAssessmentValue> entry : proposed.entrySet()) {
            String slot = FeedbackSlotCatalog.normalizeSlot(entry.getKey(), answerMode);
            if (slot == null || !allowedSlots.contains(slot)) {
                throw new FeedbackContractException("Unexpected slot assessment: " + entry.getKey());
            }
            SlotAssessmentValue item = entry.getValue();
            if (assessmentsBySlot.putIfAbsent(slot, item) != null) {
                throw new FeedbackContractException("Duplicate normalized slot assessment: " + slot);
            }
        }
        if (!assessmentsBySlot.keySet().equals(allowedSlots)) {
            throw new FeedbackContractException("Every configured slot must be assessed exactly once");
        }

        String normalizedAnswer = normalizeText(learnerAnswer);
        for (Map.Entry<String, SlotAssessmentValue> entry : assessmentsBySlot.entrySet()) {
            String slot = entry.getKey();
            SlotAssessmentValue item = entry.getValue();
            SlotAssessmentStatus status = item.status();
            if (status == null) {
                throw new FeedbackContractException("Slot assessment must contain a verdict: " + slot);
            }
            switch (status) {
                case SATISFIED -> {
                    SlotAssessmentValue restored = restoreLanguageCorrectedEvidence(
                            item,
                            learnerAnswer,
                            normalizedAnswer,
                            languageCorrections
                    );
                    entry.setValue(restored);
                    requireQuotedEvidence(slot, normalizeText(restored.evidence()), normalizedAnswer);
                }
                case GENERIC -> {
                    SlotAssessmentValue restored = restoreLanguageCorrectedEvidence(
                            item,
                            learnerAnswer,
                            normalizedAnswer,
                            languageCorrections
                    );
                    entry.setValue(restored);
                    requireQuotedEvidence(slot, normalizeText(restored.evidence()), normalizedAnswer);
                }
                // 없음 판정의 근거는 쓰이지 않으므로, 모델이 실수로 적었더라도 재시도 없이 비운다.
                case MISSING -> entry.setValue(new SlotAssessmentValue(null, SlotAssessmentStatus.MISSING));
            }
        }
        MissionSupport missionSupport = null;
        if (proposedSupport != null) {
            String supportSlot = FeedbackSlotCatalog.normalizeSlot(proposedSupport.slot(), answerMode);
            if (supportSlot == null || !allowedSlots.contains(supportSlot)) {
                throw new FeedbackContractException("Unexpected missionSupport slot: " + proposedSupport.slot());
            }
            missionSupport = new MissionSupport(supportSlot, proposedSupport.support());
        }
        MissionSupport enrichmentSupport = null;
        if (proposedEnrichment != null) {
            String enrichmentSlot = FeedbackSlotCatalog.normalizeSlot(proposedEnrichment.slot(), answerMode);
            enrichmentSupport = enrichmentSlot == null || !allowedSlots.contains(enrichmentSlot)
                    ? null
                    : new MissionSupport(enrichmentSlot, proposedEnrichment.support());
        }
        return new ContractAssessment(
                Collections.unmodifiableMap(new LinkedHashMap<>(assessmentsBySlot)),
                missionSupport,
                enrichmentSupport
        );
    }

    private SlotAssessmentValue restoreLanguageCorrectedEvidence(
            SlotAssessmentValue assessment,
            String learnerAnswer,
            String normalizedAnswer,
            List<ValidatedLanguageCorrection> languageCorrections
    ) {
        String evidence = assessment.evidence();
        if (normalizedAnswer.contains(normalizeText(evidence))) {
            return assessment;
        }
        if (evidence == null
                || learnerAnswer == null
                || languageCorrections == null
                || languageCorrections.isEmpty()) {
            return assessment;
        }

        LinkedHashSet<String> candidates = new LinkedHashSet<>();
        candidates.add(evidence);
        for (int index = languageCorrections.size() - 1; index >= 0; index--) {
            ValidatedLanguageCorrection correction = languageCorrections.get(index);
            if (correction == null) {
                continue;
            }
            String originalText = correction.edit().displayOriginalText();
            String revisedText = correction.edit().displayRevisedText();
            if (originalText.isEmpty() || revisedText.isEmpty()) {
                continue;
            }
            LinkedHashSet<String> expanded = new LinkedHashSet<>(candidates);
            for (String candidate : candidates) {
                if (occurrenceCount(candidate, revisedText) == 1) {
                    expanded.add(replaceOnce(candidate, revisedText, originalText));
                }
            }
            candidates = expanded;
        }

        List<String> exactOriginalSpans = candidates.stream()
                .filter(candidate -> !candidate.equals(evidence))
                .filter(candidate -> occurrenceCount(learnerAnswer, candidate) == 1)
                .toList();
        if (exactOriginalSpans.size() != 1) {
            return assessment;
        }
        return new SlotAssessmentValue(exactOriginalSpans.get(0), assessment.status());
    }

    private int occurrenceCount(String value, String target) {
        if (value == null || target == null || target.isEmpty()) {
            return 0;
        }
        int count = 0;
        int fromIndex = 0;
        while (fromIndex <= value.length() - target.length()) {
            int index = value.indexOf(target, fromIndex);
            if (index < 0) {
                break;
            }
            count++;
            fromIndex = index + target.length();
        }
        return count;
    }

    private String replaceOnce(String value, String target, String replacement) {
        int index = value.indexOf(target);
        if (index < 0) {
            return value;
        }
        return value.substring(0, index) + replacement + value.substring(index + target.length());
    }

    private void requireQuotedEvidence(String slot, String evidence, String learnerAnswer) {
        if (evidence.isBlank() || !learnerAnswer.contains(evidence)) {
            throw new FeedbackContractException(
                    "SATISFIED or GENERIC requires evidence from the learner answer: " + slot
            );
        }
    }

    private MissionDecision decision(
            MissionKind kind,
            List<String> presentSlots,
            List<String> missingSlots,
            String chosenSlot,
        ContractAssessment assessment
    ) {
        SlotFeedbackSupport chosenSupport = null;
        if ((kind == MissionKind.SLOT || kind == MissionKind.TASK_RESET) && chosenSlot != null) {
            // 모델은 공개된 선택 규칙으로 지원 내용을 한 슬롯에만 쓴다. 백엔드가 고른 슬롯과 다르면 계약 위반으로 한 번 재시도한다.
            MissionSupport missionSupport = assessment.missionSupport();
            if (missionSupport == null || !chosenSlot.equals(missionSupport.slot())) {
                throw new FeedbackContractException(
                        "missionSupport must teach the chosen slot " + chosenSlot
                                + " (returned: " + (missionSupport == null ? "none" : missionSupport.slot()) + ")"
                );
            }
            if (!missionSupport.support().isComplete()) {
                throw new FeedbackContractException("Incomplete mission support: " + chosenSlot);
            }
            chosenSupport = missionSupport.support();
        }
        return new MissionDecision(
                kind,
                presentSlots,
                missingSlots,
                chosenSlot,
                assessment.values(),
                chosenSupport,
                null
        );
    }

    private LearningContractResolution resolution(
            MissionDecision decision,
            FeedbackDiagnosisResult diagnosis,
            ValidatedLanguageRevision languageRevision
    ) {
        return new LearningContractResolution(
                decision,
                diagnosis,
                languageRevision.revisedAnswer(),
                languageRevision.corrections()
        );
    }

    private ValidatedLanguageRevision verifyDiagnosis(
            String learnerAnswer,
            FeedbackDiagnosisResult diagnosis
    ) {
        if (diagnosis.topicAssessment().reasonKo() == null) {
            throw new FeedbackContractException("Topic assessment requires a reason");
        }
        String sourceAnswer = learnerAnswer == null ? "" : learnerAnswer.trim();
        StructureAssessment structure = diagnosis.structureAssessment();
        LanguageAssessment language = diagnosis.languageAssessment();
        List<LanguageRevisionStep> steps = language.revisionSteps();
        if (steps.size() > MAX_LANGUAGE_CORRECTIONS) {
            throw languageRevisionViolation(
                    "languageAssessment.revisionSteps may contain at most "
                            + MAX_LANGUAGE_CORRECTIONS
                            + " correction steps"
            );
        }
        if (steps.stream().anyMatch(step -> !step.isComplete())) {
            throw languageRevisionViolation(
                    "Every revision step requires kind, before/after, and reasonKo"
            );
        }

        if (diagnosis.topicRelevance() == TopicRelevance.OFF_TOPIC) {
            if (structure.status() != StructureStatus.COMPLETE) {
                throw languageRevisionViolation(
                        "OFF_TOPIC answers must use COMPLETE structure status"
                );
            }
            if (!steps.isEmpty()) {
                throw languageRevisionViolation(
                        "OFF_TOPIC answers cannot include language revision steps"
                );
            }
            return new ValidatedLanguageRevision(sourceAnswer, List.of());
        }

        List<ValidatedLanguageCorrection> corrections = new ArrayList<>();
        List<ProtectedRevisionRange> protectedRanges = new ArrayList<>();
        String currentAnswer = sourceAnswer;
        int previousPriority = -1;

        for (int index = 0; index < steps.size(); index++) {
            LanguageRevisionStep step = steps.get(index);
            int priority = languagePriority(step.kind());
            if (priority < previousPriority) {
                throw languageRevisionViolation(
                        "Revision steps must be ordered STRUCTURE, GRAMMAR_BLOCKING, then GRAMMAR_LOCAL"
                );
            }
            RevisionPatch patch = locatePatch(currentAnswer, step);
            String nextAnswer = patch.apply(currentAnswer);
            var validationEdits = FeedbackRevisionDiffSupport.compareForValidation(patch.before(), patch.after()).edits()
                    .stream().map(patch::position).toList();
            if (nextAnswer.isBlank() || validationEdits.isEmpty()) {
                throw languageRevisionViolation("Every revision step must change the complete answer from the previous step");
            }
            var displayDiff = FeedbackRevisionDiffSupport.compare(patch.before(), patch.after());
            LanguageRevisionEdit combinedEdit = patch.position(
                    FeedbackRevisionDiffSupport.enclosingEdit(patch.before(), patch.after(), displayDiff));
            if (protectedRanges.stream().anyMatch(range -> validationEdits.stream()
                    .anyMatch(edit -> overlaps(range, edit)))) {
                throw languageRevisionViolation(
                        "A later revision step cannot change or revert text corrected by an earlier step"
                );
            }

            protectedRanges = advanceProtectedRanges(protectedRanges, validationEdits);
            for (LanguageRevisionEdit edit : validationEdits) {
                protectedRanges.add(new ProtectedRevisionRange(
                        edit.revisedStart(),
                        edit.revisedEnd()
                ));
            }
            corrections.add(new ValidatedLanguageCorrection(step, combinedEdit, index, currentAnswer, nextAnswer, validationEdits));
            currentAnswer = nextAnswer;
            previousPriority = priority;
        }

        boolean hasStructureStep = steps.stream()
                .anyMatch(step -> step.kind() == LanguageIssueKind.STRUCTURE);
        if (structure.status() == StructureStatus.FRAGMENT && !hasStructureStep) {
            throw languageRevisionViolation(
                    "FRAGMENT structure assessment requires at least one STRUCTURE revision step"
            );
        }
        if (structure.status() == StructureStatus.COMPLETE && hasStructureStep) {
            throw languageRevisionViolation(
                    "COMPLETE structure assessment cannot include a STRUCTURE revision step"
            );
        }
        if (structure.status() == StructureStatus.FRAGMENT && corrections.isEmpty()) {
            throw languageRevisionViolation(
                    "FRAGMENT structure assessment requires at least one answer revision"
            );
        }
        return new ValidatedLanguageRevision(currentAnswer, List.copyOf(corrections));
    }

    private RevisionPatch locatePatch(String answer, LanguageRevisionStep step) {
        if (step.answerAfter() != null) {
            return new RevisionPatch(0, answer, step.answerAfter());
        }
        String before = step.before();
        String after = step.after();
        int start = answer.indexOf(before);
        if (start < 0 || answer.indexOf(before, start + 1) >= 0) {
            throw languageRevisionViolation("Revision before must match the current answer exactly once");
        }
        if (before.equals(after)) {
            throw languageRevisionViolation("Every revision step must change the complete answer from the previous step");
        }

        // Include the rest of a partially matched word for token-level diffs. Never let a diff
        // realign the patch to an identical word elsewhere in the answer.
        int end = start + before.length();
        int left = start;
        int right = end;
        if (start > 0 && (!Character.isWhitespace(before.charAt(0))
                || !after.isEmpty() && !Character.isWhitespace(after.charAt(0)))) {
            while (left > 0 && !Character.isWhitespace(answer.charAt(left - 1))) left--;
        }
        if (!Character.isWhitespace(before.charAt(before.length() - 1))
                || !after.isEmpty() && !Character.isWhitespace(after.charAt(after.length() - 1))) {
            while (right < answer.length() && !Character.isWhitespace(answer.charAt(right))) right++;
        }
        // Display diff tokens include the whitespace following each word.
        while (right < answer.length() && Character.isWhitespace(answer.charAt(right))) right++;
        return new RevisionPatch(left, answer.substring(left, right),
                answer.substring(left, start) + after + answer.substring(end, right));
    }

    private record RevisionPatch(int start, String before, String after) {
        String apply(String current) {
            return current.substring(0, start) + after + current.substring(start + before.length());
        }

        LanguageRevisionEdit position(LanguageRevisionEdit edit) {
            return new LanguageRevisionEdit(start + edit.sourceStart(), start + edit.sourceEnd(),
                    start + edit.revisedStart(), start + edit.revisedEnd(), edit.originalText(), edit.revisedText());
        }
    }

    private int languagePriority(LanguageIssueKind kind) {
        return switch (kind) {
            case STRUCTURE -> 0;
            case GRAMMAR_BLOCKING -> 1;
            case GRAMMAR_LOCAL -> 2;
        };
    }

    private boolean overlaps(ProtectedRevisionRange protectedRange, LanguageRevisionEdit edit) {
        int editStart = edit.sourceStart();
        int editEnd = edit.sourceEnd();
        if (protectedRange.start() == protectedRange.end() && editStart == editEnd) {
            return protectedRange.start() == editStart;
        }
        if (editStart == editEnd) {
            return editStart > protectedRange.start() && editStart < protectedRange.end();
        }
        if (protectedRange.start() == protectedRange.end()) {
            return protectedRange.start() > editStart && protectedRange.start() < editEnd;
        }
        return editStart < protectedRange.end() && editEnd > protectedRange.start();
    }

    private List<ProtectedRevisionRange> advanceProtectedRanges(
            List<ProtectedRevisionRange> ranges,
            List<LanguageRevisionEdit> edits
    ) {
        List<ProtectedRevisionRange> advanced = new ArrayList<>();
        for (ProtectedRevisionRange range : ranges) {
            int delta = edits.stream()
                    .filter(edit -> edit.sourceEnd() <= range.start())
                    .mapToInt(edit -> (edit.revisedEnd() - edit.revisedStart())
                            - (edit.sourceEnd() - edit.sourceStart()))
                    .sum();
            advanced.add(new ProtectedRevisionRange(
                    range.start() + delta,
                    range.end() + delta
            ));
        }
        return advanced;
    }

    // 교정 단계 위반도 다른 계약 위반처럼, 거절한 출력과 위반 내용을 넣어 한 번 다시 시도한다.
    private FeedbackContractException languageRevisionViolation(String message) {
        return new FeedbackContractException(message);
    }

    private List<String> unresolved(List<String> slots, List<String> presentSlots) {
        return slots.stream().filter(slot -> !presentSlots.contains(slot)).toList();
    }

    private String firstSlot(List<String> requiredSlots, List<String> depthSlots) {
        if (!requiredSlots.isEmpty()) {
            return requiredSlots.get(0);
        }
        return depthSlots.isEmpty() ? null : depthSlots.get(0);
    }

    static List<String> mappedSlots(List<String> taskSlots, String answerMode) {
        if (taskSlots == null || taskSlots.isEmpty()) {
            return List.of();
        }
        LinkedHashSet<String> mapped = new LinkedHashSet<>();
        for (String taskSlot : taskSlots) {
            String slot = FeedbackSlotCatalog.normalizeSlot(taskSlot, answerMode);
            if (slot != null) {
                mapped.add(slot);
            }
        }
        return List.copyOf(mapped);
    }

    private Map<String, PromptSlotContractDto> mappedContracts(PromptTaskMetaDto taskMeta) {
        Map<String, PromptSlotContractDto> mapped = new LinkedHashMap<>();
        for (Map.Entry<String, PromptSlotContractDto> entry : taskMeta.slotContracts().entrySet()) {
            String slot = FeedbackSlotCatalog.normalizeSlot(entry.getKey(), taskMeta.answerMode());
            if (slot == null) {
                throw new FeedbackContractException(
                        "Question-specific slot contract has an unknown slot: " + entry.getKey()
                );
            }
            if (mapped.putIfAbsent(slot, entry.getValue()) != null) {
                throw new FeedbackContractException(
                        "Question-specific slot contracts normalize to a duplicate slot: " + slot
                );
            }
        }
        return Collections.unmodifiableMap(mapped);
    }

    private String normalizeText(String value) {
        return value == null
                ? ""
                : value.toLowerCase(Locale.ROOT).replace('\u2019', '\'').replaceAll("\\s+", " ").trim();
    }

    private record ContractAssessment(
            Map<String, SlotAssessmentValue> values,
            MissionSupport missionSupport,
            MissionSupport enrichmentSupport
    ) {
    }

    private record ProtectedRevisionRange(
            int start,
            int end
    ) {
    }

}

record LearningContractResolution(
        MissionDecision decision,
        FeedbackDiagnosisResult diagnosis,
        String revisedAnswer,
        List<ValidatedLanguageCorrection> languageCorrections
) {
    LearningContractResolution {
        revisedAnswer = revisedAnswer == null ? null : revisedAnswer.trim();
        languageCorrections = languageCorrections == null ? List.of() : List.copyOf(languageCorrections);
    }
}

record ValidatedLanguageCorrection(
        LanguageRevisionStep step,
        LanguageRevisionEdit edit,
        int stepIndex,
        // 이 단계를 적용하기 전의 전체 답. 화면에 보낼 교정 줄에 앞뒤 낱말을 붙일 때 쓴다.
        String previousAnswer,
        String answerAfter,
        List<LanguageRevisionEdit> validationEdits
) {
    ValidatedLanguageCorrection(LanguageRevisionStep step, LanguageRevisionEdit edit, int stepIndex,
                                String previousAnswer, String answerAfter) {
        this(step, edit, stepIndex, previousAnswer, answerAfter, List.of(edit));
    }

    LearningTag errorTag(List<String> tags, StructureStatus structure) {
        var tag = stepIndex < tags.size() ? LearningTag.language(tags.get(stepIndex)) : null;
        if (tag == null || !tag.matchesEdit(previousAnswer, answerAfter)) return null;
        if (step.kind() == LanguageIssueKind.STRUCTURE && tag.group != LearningTag.Group.SENTENCE_STRUCTURE) return null;
        return tag == LearningTag.SENTENCE_CORE && structure != StructureStatus.FRAGMENT ? null : tag;
    }

    String displayBefore() {
        return FeedbackRevisionDiffSupport.displayWithSurroundingWords(previousAnswer, answerAfter, edit).before();
    }

    String displayAfter() {
        return FeedbackRevisionDiffSupport.displayWithSurroundingWords(previousAnswer, answerAfter, edit).after();
    }
}

record ValidatedLanguageRevision(
        String revisedAnswer,
        List<ValidatedLanguageCorrection> corrections
) {
    ValidatedLanguageRevision {
        revisedAnswer = revisedAnswer == null ? null : revisedAnswer.trim();
        corrections = corrections == null ? List.of() : List.copyOf(corrections);
    }
}

class FeedbackContractException extends IllegalStateException {

    private final boolean retryable;

    FeedbackContractException(String message) {
        this(message, true);
    }

    FeedbackContractException(String message, boolean retryable) {
        super(message);
        this.retryable = retryable;
    }

    boolean retryable() {
        return retryable;
    }
}
