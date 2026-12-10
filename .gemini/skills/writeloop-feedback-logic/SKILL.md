---
name: writeloop-feedback-logic
description: WriteLoop 문장 피드백 계약·품질·스토어 빌드 규칙(관련 작업 워커에 경로 전달).
---

# WriteLoop Feedback Logic

Use this skill to modify, debug, or evaluate the WriteLoop question-answer feedback system.

## Core Principle

Treat `topicAssessment.status` as the sole topic-relevance authority and the backend-confirmed canonical `targetSlot` as the source of truth for content feedback. The LLM returns a `slotAssessments` array containing one `{slot, evidence, verdict}` item (`SATISFIED`, `GENERIC`, `MISSING`) for every configured canonical slot, plus a top-level `missionSupport` with teaching support for at most one slot. It does not choose the mission, the target, or completion: it writes support only for the slot the published selection order picks, and the backend recomputes the decision and rejects support for any other slot. Only `SATISFIED` slots count as present. Never encode off-topic state again in `answerBand`, `taskCompletion`, or a separate `onTopic` field.

Judge each slot from the original question plus `questionContract.slotContracts`: the shared `definition`, question-specific `semanticRole`, and question-specific `satisfiedWhen`. The English question-specific metadata is authoritative. Never fall back to only the shared definition when a question-specific contract is missing.

Every visible section must support that one mission:
- `coachMission`: one immediate action assembled by the backend for the confirmed target.
- `coachMove`: mobile/web top mission card derived from `coachMission`.
- `coachMove.languageCorrections`: all validated explained changes for a `LANGUAGE_FIX`, capped at 25.
- `refinementExpressions`: 2 to 3 generated expression add-ons on `COMPLETE` answers only (empty on incomplete answers), remaining optional for the learner.
- `rewriteWorkspace`: rewrite input seeded from the mission.
- `modelAnswer`: quiet reference only, not the teaching plan.
- `completion.enrichment`: on complete answers only, one optional "더 풍부하게 써 보기" suggestion for an unresolved depth slot.
  It never blocks completion and an invalid suggestion is dropped without a retry.
- `visibleFeedback`: the exact exposed snapshot retained for answer history.

## First Files To Inspect

Read these before changing behavior:
- `apps/backend/src/main/java/com/writeloop/service/CanonicalFeedbackContract.java`
- `apps/backend/src/main/java/com/writeloop/service/FeedbackLearningContractPolicy.java`
- `apps/backend/src/main/java/com/writeloop/service/CanonicalFeedbackAssembler.java`
- `apps/backend/src/main/java/com/writeloop/service/OpenAiFeedbackClient.java`
- `apps/backend/src/main/java/com/writeloop/dto/FeedbackCoachMissionDto.java`
- `apps/backend/src/main/java/com/writeloop/dto/FeedbackCoachMoveDto.java`
- `apps/backend/src/main/java/com/writeloop/dto/FeedbackLanguageCorrectionDto.java`
- `apps/backend/src/main/java/com/writeloop/dto/FeedbackUiDto.java`
- `apps/mobile/src/app/practice/feedback.tsx`
- `apps/mobile/src/lib/types.ts`

Use `references/file-map.md` for a fuller map.

## Current Schema

Use `references/feedback-schema.md` when touching DTOs, OpenAI schema, parsers, or UI types.

Legacy schema guardrail: do not reintroduce these OpenAI output fields unless the feedback contract is intentionally redesigned:
- `score`
- `answerBand`
- `taskCompletion`
- `finishable`
- `meaningClarity`
- `grammarSeverity`
- `grammarImpact`
- `utteranceForm` as a standalone top-level field
- `correctedAnswer` as a standalone LLM diagnosis field
- `structureIssues`
- `correctionSupport`
- `missionDecision`
- `chosenType`
- `actionType`
- `fixPoints`
- `secondaryLearningPoints`
- `modelAnswerVariants`
- `nextStepPractice`

Current replacements:
- Use `languageAssessment.revisionSteps` as the LLM's sole language-revision authority.
- Each step carries `kind`, a shortest unique `before` phrase occurring once in the current cumulative answer, its replacement `after`, `reasonKo`, and an internal `errorTag` (`LearningTag` 12 language codes or `null`). The backend applies each step sequentially to derive the final `revisedAnswer` and positioned correction rows.
- Use `coachMove.languageCorrections` for all validated structure/grammar changes, capped at 25.
- Use `coachMission` / `coachMove` for the one-action rewrite mission.
- Use `refinementExpressions` for optional expression add-ons (2 to 3 on complete answers).
- Use `answerKo` for the natural Korean translation of the untouched learner answer (generated last for every answer).

## Editing Rules

When changing feedback logic:
1. Update the canonical schema and parser together. OpenAI is the only provider (ADR-0017).
2. Keep LLM authority limited to topic relevance, `structureAssessment.status`, unique-phrase `languageAssessment.revisionSteps` (`before`/`after` + `reasonKo` + `errorTag`),
   canonical `slotAssessments`, and reference content.
3. Keep the backend decision, `coachMission`, `coachMove`, `languageCorrections`, `revisedAnswer`, and rewrite UI aligned.
4. For content missions, require complete `missionSupport` for the exact target slot: English/Korean skeletons and at least two phrase choices.
   Never ask the LLM for support on slots the learner will not see; support for every unresolved slot was about 60% of output tokens.
5. Validate that each revision step's `before` matches the current cumulative answer exactly once (`occurrenceCount == 1`), does not overlap or revert any earlier corrected range (`ProtectedRevisionRange`), and diff each applied step to produce positioned correction rows.
6. Require steps in structure, blocking grammar, then local grammar order. Prefer left-to-right order within the same kind, but treat preservation of earlier corrections as the safety invariant. Validate individual diff ranges rather than rejecting a safe applied answer solely for same-kind position order.
7. Allow at most 25 validated correction spans. Store all of them, show the first four by default, and place the remainder behind an expand/collapse control.
8. The public `revisedAnswer` may apply only changes represented by those correction rows. Do not silently fix additional errors.
9. Do not invent fallback teaching content when the LLM contract is incomplete. Retryable whole-response diagnosis, language-step, or slot-contract violations may be retried once. When a verified `COMPLETE` answer is only missing `modelAnswer` or enough `refinementExpressions`, run at most one lightweight reference-only supplement instead of retrying the full diagnosis (preserving the verified `COMPLETE` decision even if the supplement fails or exceeds budget).
10. Return 2 to 3 reusable, non-duplicative `refinementExpressions` on complete answers only (empty array on incomplete answers): include a
    vocabulary/collocation option and a sentence-frame/connector option, plus an optional third genuinely distinct option.
    All must preserve the learner's facts and meaning. They remain optional for the learner.
    Grammar issues are reserved for actual `LOCAL` or `BLOCKING` errors; route optional naturalness alternatives exclusively to `refinementExpressions`.
11. Do not hide or rewrite `modelAnswer`; expose it as a quiet reference and evaluate quality through regression tests.
12. Treat schema field order as behavior. Structured Outputs generate keys in schema order, so keep the documented
    order in `references/feedback-schema.md`, build schemas and prompt payloads with `OrderedMaps`/`LinkedHashMap`
    (never `Map.of`, `Map.ofEntries`, `Map.copyOf`, or `Set.of`), and change the order only together with a regression run.

## Quality Rubric

Use `references/mission-quality-rubric.md` when judging whether feedback is good.

The short version:
- Derive exactly one `missionKind`: `TASK_RESET`, `LANGUAGE_FIX`, `SLOT`, or `COMPLETE`.
- Apply priority in this order: off-topic, fragment structure, blocking grammar, required slot, local grammar, depth slot, complete. Fragment and either grammar level are exposed as `LANGUAGE_FIX`.
- Treat `structureAssessment.status=FRAGMENT` as a structure problem only; complete but short or content-thin sentences stay `COMPLETE` and use slot feedback.
- Treat backend-derived `GENERIC` as unresolved and teach the same slot instead of selecting another detail slot.
- Keep the backend selection order and the `missionSupport` selection order in the developer prompt identical; a mismatch is a retryable contract violation.
- Never classify grammatically acceptable wording as a grammar issue merely because another expression is more idiomatic, common, concise, or specific.
- Use `TASK_RESET` for non-English, romanized Korean, meaningless, or off-topic answers.
- Always provide an example, bilingual skeleton, and at least two phrases when the learner is asked to add content.

## Question Prompt Quality Guardrail

When creating or revising WriteLoop question prompts:
- Do not make questions overly microscopic, such as repeatedly asking only for a color, shape, flavor, or tiny object preference.
- Prefer a learner-relevant situation, routine, choice, or reason that can produce a meaningful sentence in daily life.
- It is okay to keep beginner questions simple, but avoid templates where only one noun changes across many cards.
- If several prompts share a category, vary the communicative goal: habit, situation, reason, comparison, planning, memory, comfort, or problem-solving.
- Korean translations must match the English question directly and should not fall back to broad generic text.

## Mobile Store Build Guardrail

When preparing a WriteLoop mobile build, App Store upload, or Play Store AAB:
1. Bump the app version unless the user explicitly says not to.
2. Update `apps/mobile/app.json` `expo.version` for the user-facing version.
3. Increment iOS `expo.ios.buildNumber` for every App Store build.
4. Increment Android `versionCode` in `apps/mobile/android/app/build.gradle` for every Play Store upload.
5. Confirm the build command/profile is production (`eas build --profile production` or an equivalent release Gradle task), not a debug/dev run.
6. Confirm release builds point to production API, not local API. For EAS, check `apps/mobile/eas.json` `production.env`.
7. Confirm Android release uses `applicationId 'kr.writeloop'` without the debug-only `.dev` suffix from `applicationIdSuffix ".dev"`.
8. Before any production build, revert or disable dev/test-only flags and shortcuts, especially hardcoded test toggles such as `USE_TODAY_FOR_REFLECTION_TEST = true`.
9. After the store version is actually available to users, update server env `APP_VERSION_IOS_LATEST` or `APP_VERSION_ANDROID_LATEST` to the same user-facing version.
10. Raise `APP_VERSION_IOS_MINIMUM_SUPPORTED` or `APP_VERSION_ANDROID_MINIMUM_SUPPORTED` only when a forced update is intentional.
11. Report the final version, build number/versionCode, artifact path or EAS build ID, and whether the latest-version server env still needs deployment.

## Verification

For code changes, run:

```powershell
scripts/run-feedback-checks.ps1 -RepoRoot C:\WriteLoop
```

If the script is not available or needs manual execution, run:

```powershell
cd apps/backend
.\gradlew.bat compileJava
.\gradlew.bat test --tests com.writeloop.dto.FeedbackResponseContractTest --tests com.writeloop.service.CanonicalFeedbackContractTest --tests com.writeloop.service.CanonicalFeedbackAssemblerTest --tests com.writeloop.service.FeedbackLearningContractPolicyTest

cd ..\mobile
npm.cmd run typecheck

cd ..\..
npm.cmd run build --workspace @english-learning/frontend
```

For LLM quality changes, also follow `references/regression-workflow.md`.
