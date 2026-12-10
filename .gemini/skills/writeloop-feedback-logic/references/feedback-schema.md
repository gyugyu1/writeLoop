# Current Feedback Schema

This document describes the canonical question-answer feedback contract. OpenAI is the only provider (ADR-0017).

## Authority Boundary

The LLM diagnoses and supplies grounded teaching material. It does not decide the final mission or completion.

## Question Input Contract

The original English question is always sent together with
`questionContract.slotContracts`. Each configured slot is a fixed key whose
value contains:

- `definition`: the shared canonical slot definition.
- `semanticRole`: the meaning and relationship that slot has in this exact
  question.
- `satisfiedWhen`: a paraphrase-tolerant semantic condition for fulfillment.

On first attempts, the LLM input contains `question` (without `id`), `questionContract`, `promptHints`, and `learnerAnswer` (placed last to maximize prefix caching). On rewrite attempts, `previousAttempt` (`learnerAnswer`, `mission`, `slotAssessments`) is also included right before `learnerAnswer` so slot verdicts stay stable and unresolved previous missions can continue when the answer is not yet complete. `previousAttempt` is context only and never counts as slot evidence; only the current `learnerAnswer` is evaluated.

The English question-specific fields stored as `semantic_role_en` and
`satisfied_when_en` are authoritative. Korean counterparts are retained in the
database for human review but are not sent as decision criteria to the LLM.

The LLM must evaluate the original question, common definition, semantic role,
and satisfaction condition together. Evidence must be the smallest exact
learner-answer span that proves the full relationship, not merely a matching
keyword or entity. If any configured slot lacks complete question-specific
metadata, feedback generation is unavailable; the backend must not fall back
to the common definition alone.

The LLM output has exactly these top-level fields, in this order. With Structured Outputs the model
generates keys in schema order, so the order is part of the contract: diagnose first, then write
reference content after the decisions it depends on.

1. `topicAssessment` (`reason`, then `status`)
2. `structureAssessment` (`status`)
3. `languageAssessment` (`revisionSteps`)
4. `slotAssessments` (array of `{slot, evidence, verdict}`)
5. `missionSupport` (zero or one item, for the slot the selection order picks)
6. `enrichmentSupport` (zero or one item, only for a complete answer)
7. `modelAnswer` (completion-only; empty string otherwise)
8. `modelAnswerKo` (completion-only; empty string otherwise)
9. `refinementExpressions` (0 to 3 items; 2 to 3 on complete answers, chosen by comparing `modelAnswer` with the learner answer; empty otherwise)
10. `strengths` (0 to 1 item)
11. `answerKo` (natural Korean translation of the untouched `learnerAnswer`, written last for every answer)

Build every LLM schema and prompt payload with `OrderedMaps` or `LinkedHashMap`. Never use `Map.of`,
`Map.ofEntries`, `Map.copyOf`, or `Set.of` there: their iteration order changes on every JVM start, which
silently changes the generation order on every deploy. `LlmRequestDeterminismTest` enforces this.

Field details:

- `topicAssessment`
  - `reason`: concise English evidence (at most 20 words) for the topic judgment, written before `status` (diagnostic log only; parser retains legacy `reasonKo` fallback)
  - `status`: `ON_TOPIC` or `OFF_TOPIC`
- `structureAssessment`
  - `status` is `COMPLETE` when every answer-bearing segment forms an independent sentence, otherwise `FRAGMENT`.
  - This object does not carry repair text or an internal reason. The revision lives only in `languageAssessment`.
- `languageAssessment`
  - `revisionSteps` contains zero to 25 unique-phrase correction steps.
  - Each step contains `kind`, `before`, `after`, `reasonKo`, and `errorTag`.
  - `before` is the shortest exact phrase occurring **exactly once** in the current cumulative answer (adding 1–2 surrounding words if a word repeats, never copying a whole sentence unnecessarily); `after` is its replacement.
  - `kind` is `STRUCTURE`, `GRAMMAR_BLOCKING`, or `GRAMMAR_LOCAL`.
  - `errorTag` is one of the 12 internal `LearningTag` language codes (`enum`) or `null` (stripped from learner-facing UI and consumed by `LearningEvidence`).
  - The backend starts from the untouched learner answer, validates `occurrenceCount == 1` and `!before.equals(after)` for each step, applies each replacement sequentially to assemble the cumulative answer, and rejects any step that overlaps or reverts an earlier corrected range (`ProtectedRevisionRange`).
  - Steps are ordered by `STRUCTURE`, `GRAMMAR_BLOCKING`, and `GRAMMAR_LOCAL`. Left-to-right order within the same kind is preferred for readability but is not a validity condition when all earlier corrections remain preserved.
  - One step may contain multiple low-level diff spans only when they form one local construction with one teaching explanation. The backend validates every actual diff span independently and may expose their smallest contiguous envelope as one correction card.
  - Unrelated corrections require separate steps. Overlapping corrections are merged into the earlier, higher-priority step.
  - If more than 25 correction groups are possible, apply and explain only the first 25 and leave unselected errors unchanged.
  - If no language correction is needed, return an empty `revisionSteps` array.
  - Grammatically acceptable wording must not be revised merely because another version is more natural, common, concise, or specific.
- `slotAssessments`
  - An array containing exactly one `{slot, evidence, verdict}` item for every canonical slot in the question contract (`slot` uses the service-wide canonical slot enum so the schema stays identical across all prompts for prefix caching; backend validates exact contract membership and uniqueness).
  - Each item carries only `slot`, `evidence`, and `verdict`; it never carries teaching support or an internal reason.
  - Evidence must quote the untouched learner answer. If a language correction overlaps the evidence, keep the learner's original wording here; corrected text belongs only in `languageAssessment.revisionSteps`.
  - `SATISFIED` and `GENERIC` require non-empty learner-answer evidence; otherwise the response is rejected.
  - `MISSING` evidence is ignored: the backend clears it instead of retrying.
  - A missing or unknown verdict is rejected.
- `missionSupport`
  - Zero or one item. The learner sees support for one slot at most, so the LLM writes it only for the slot picked by this order (the same order the backend uses):
    1. `OFF_TOPIC` -> the first required slot, or the first depth slot when there is no required slot.
    2. `FRAGMENT` or any `GRAMMAR_BLOCKING` step -> no slot.
    3. When `previousAttempt` is present and steps 4–6 would not reach completion -> continue the previous unresolved `SLOT` mission (if in contract and not `SATISFIED`), or `LANGUAGE_FIX` (no slot) if `previousAttempt.mission.kind` was `LANGUAGE_FIX` and any `GRAMMAR_LOCAL` step exists.
    4. The first required slot that is not `SATISFIED`.
    5. Any `GRAMMAR_LOCAL` step -> no slot.
    6. When `minimumDepthSlots` > 0 and too few depth slots are `SATISFIED` -> the first depth slot that is not `SATISFIED`.
    7. Otherwise no slot (complete answer).
  - The item includes `slot`, `title`, `whyKo`, `instructionKo`, `skeletonEn`, `skeletonKo`, and `suggestedPhrases` (2-4 usable English phrases with Korean meanings).
  - If the backend chooses a `SLOT` or `TASK_RESET` mission and `missionSupport` is empty, incomplete, or teaches a different slot, the response is a retryable contract violation. Support returned when the backend chooses no slot mission is ignored.
- `enrichmentSupport`
  - Zero or one item with the same fields as `missionSupport`. The LLM writes it only when the selection order reaches "otherwise no slot" (a complete answer), for the first depth slot whose verdict is not `SATISFIED`.
  - It is an optional challenge ("장소를 넣어 더 풍부하게 써 보세요"): a `GENERIC` depth slot asks for specific wording, a `MISSING` one asks for one new detail, and the skeleton keeps that detail as a blank.
  - The backend exposes it as `completion.enrichment` only when the decision is `COMPLETE` and the slot is an unresolved depth slot with complete support. Anything else is dropped silently; it never causes a retry.
  - Depth slots stay in the contract even when `minimumDepthSlots` is 0 because this suggestion uses them.

The user prompt also carries:

- `question.difficulty`: `I` beginner, `A` easy, `B` intermediate, `C` challenge. The developer prompt explains the codes so modelAnswer, skeletons, phrases, and refinements match the level.
- `promptHints`: only `type`, `title`, and item `content`/`meaningKo`. They are what the learner could see while writing; they never count as slot evidence.
- `strengths`
- `refinementExpressions`
- `modelAnswer`
- `modelAnswerKo`

Do not add LLM fields for backend decisions or duplicate diagnoses:

- `score`
- `answerBand`
- `taskCompletion`
- `finishable`
- `meaningClarity`
- `grammarSeverity`
- `grammarImpact`
- `utteranceForm`
- standalone `correctedAnswer`
- `structureIssues`
- `minimalCorrection`
- `correctionSupport`
- `missionDecision`
- `chosenType`
- `actionType`
- `chosenSlot`
- `presentSlots`
- `missingSlots`
- `fixPoints`
- `slotAssessments.<slot>.support` (teaching support lives only in `missionSupport`)

## Backend Decision

The backend validates the mechanical contract, computes present/missing slots from DB metadata, and derives one `missionKind` in this order:

1. `OFF_TOPIC` -> `TASK_RESET`
2. `FRAGMENT` utterance form -> `LANGUAGE_FIX`
3. `BLOCKING` grammar -> `LANGUAGE_FIX`
4. unresolved required slot -> `SLOT`
5. `LOCAL` grammar -> `LANGUAGE_FIX`
6. unresolved required depth slot -> `SLOT`
7. otherwise -> `COMPLETE`

Optional naturalness alternatives belong only in `refinementExpressions` and do not block completion.
On complete answers, the LLM returns 2 to 3 items (`maxItems: 3`): include one
vocabulary/collocation expression and one sentence-frame/connector expression, plus an optional third
genuinely distinct useful option. All must preserve the learner's stated facts and meaning,
must not duplicate wording already used by the learner, and must not be near-duplicates of each other.
On incomplete answers, `modelAnswer`, `modelAnswerKo`, `enrichmentSupport`, and `refinementExpressions` are returned empty (and discarded if populated).

Only `SATISFIED` counts as present. `GENERIC` remains unresolved, and the backend selects that same slot rather than inventing a different target.

The backend then derives:

- `chosenSlot`
- `presentSlots` and `missingSlots`
- `coachMission`
- `coachMove` and `coachMove.targetSlot`
- `coachMove.languageCorrections`
- `revisedAnswer`
- `rewriteWorkspace`
- `loopComplete`

If slot evidence differs from the learner answer only because it quotes text from an applied revision step, the backend may walk the validated steps backward and restore it only when one unambiguous original span results. It never uses fuzzy matching or invents evidence. Diagnosis, language-step (`before`/`after` matching, ordering, overlap, preservation), and `slot`/`missionSupport` violations remain eligible for one whole-response contract retry. When a verified `COMPLETE` diagnosis is only missing `modelAnswer` or enough `refinementExpressions`, the client performs at most one lightweight reference-only supplement call (`referenceSchema`) instead of retrying the full diagnosis, and preserves the verified `COMPLETE` decision with available references if that supplement fails or runs out of budget.

## Diagnosis Persistence

`feedback_diagnosis_logs` is the single authority for both successful and failed
LLM feedback executions.

- `execution_status` is `SUCCESS` or `FAILED`.
- `input_fingerprint` identifies repeated runs of the same prompt and learner answer.
- Initial and one retry output are stored separately in
  `diagnosis_response_body_json` and `regeneration_response_body_json`.
- Contract detection, retry outcome, original error, final error, provider
  configuration, and elapsed time are stored on the same row.
- Provider-reported input, cached-input, output, reasoning, and total tokens
  are stored on the same row. When one contract retry occurs, each value is
  the sum of the initial and retry calls; unavailable provider fields stay null.
- A successful row can reference `answer_attempt_id`; a failed row has no answer
  attempt because no user-visible feedback was created.
- Failed rows are saved in an independent transaction so the calling feedback
  transaction can roll back without erasing the diagnostic evidence.
- Raw internal diagnostic output has no automatic expiration policy.

Do not recreate `feedback_contract_execution_logs` or split execution outcomes
across another authority table.

## Canonical Slots

DB task metadata, the LLM schema, and backend policy use the same codes:

- `ACTION`
- `CHOICE`
- `GOAL`
- `PROBLEM`
- `OPINION`
- `PLAN`
- `SOLUTION`
- `ADVANTAGE`
- `DISADVANTAGE`
- `BEFORE_STATE`
- `NOW_STATE`
- `CHANGE_CAUSE`
- `ADDITIONAL_ACTION`
- `SPECIFIC_TIME`
- `PLACE`
- `REASON`
- `DETAIL`
- `EXAMPLE`
- `FEELING`
- `RESULT`

Do not write new metadata with `MAIN_ANSWER`, `ACTIVITY`, `TIME_OR_PLACE`, or `SITUATION`. They remain read-only migration aliases.

## UI Contract

- `coachMove.focusType` carries backend `missionKind`, not an LLM-selected category.
- `coachMove.targetSlot` preserves the exact canonical content slot for `SLOT` and `TASK_RESET`.
- `LANGUAGE_FIX` shows the complete learner answer as `before` and the validated full `revisedAnswer` as `after`.
- `coachMove.languageCorrections` contains every validated correction row, up to 25.
- The backend applies each validated unique-phrase `before`/`after` revision step sequentially and derives one positioned correction row per step.
- When one step has several low-level diff spans, the row uses the smallest contiguous source/revised envelope covering them all.
- Mobile and web show the first four correction rows initially. Any remaining rows stay stored and are available through an expand/collapse control.
- `revisedAnswer` applies exactly the listed corrections and no hidden fixes. Errors outside the 25-item technical cap remain untouched and are diagnosed again on the learner's next submission.
- `refinementExpressions` contain 2 to 3 generated add-ons on complete answers only (empty on incomplete answers), for grammatically acceptable alternative wording.
  Their use is optional for the learner.
- `modelAnswer` and `modelAnswerKo` are visible reference content on complete answers only, not completion authorities.
- `answerKo` is the natural Korean translation of the untouched learner answer, shown under each attempt on stamp cards.
- `completion.enrichment` uses the coach-move shape (`focus`, `focusType: ENRICHMENT`, `why`, `instruction`, `skeletonEn`, `skeletonKo`, `suggestedPhrases`, `targetSlot`). Mobile and web show it as an optional "더 풍부하게 써 보기" card on the completion screen; finishing the loop never requires it.
- Question-answer feedback does not expose a numeric score.

Retired diagnosis columns were removed from the operational table. Historical
JSON payloads may still contain older fields, but new requests must not write or
publish them.
