package com.writeloop.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.MissingNode;
import com.writeloop.dto.LearningReportDto.WeaknessExample;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDate;
import java.util.*;

@Component
@RequiredArgsConstructor
class LearningReportExamples {
    private static final int PER_TAG = 3;
    private static final String GRAMMAR_FEEDBACK = "/grammarFeedback";
    private static final List<String> QUESTION_CORRECTIONS = List.of(
            "/languageCorrections", "/visibleFeedback/coachMove/languageCorrections", "/coachMove/languageCorrections",
            "/visibleFeedback/completion/minorTips", "/completion/minorTips", GRAMMAR_FEEDBACK);

    private final NamedParameterJdbcTemplate jdbc;
    private final ObjectMapper mapper;

    private record Attempt(LearningSource source, long id) {}
    private record Observation(Attempt attempt, LearningTag tag, String suggestion, LocalDate date) {}
    private record Submission(String text, String payload) {}

    Map<LearningTag, List<WeaknessExample>> read(long user, Instant since, Instant endExclusive, List<String> tags) {
        if (tags == null || tags.isEmpty()) return Map.of();
        var observations = jdbc.query("""
                select o.source,o.source_attempt_id,t.dimension_code,t.suggestion,date(o.observed_at)
                from learning_observations o join learning_observation_tags t on t.observation_id=o.id
                where o.user_id=:user and o.taxonomy_version=:version and o.source in ('QUESTION','DIARY','NOW')
                  and o.observed_at>=:since and o.observed_at<:end
                  and t.dimension_level='TAG' and t.error_count=1 and t.dimension_code in (:tags)
                order by o.observed_at desc,o.source_attempt_id desc,o.id desc
                """, Map.of("user", user, "version", LearningEvidence.VERSION, "tags", tags,
                "since", since.atZone(LearningProjection.SEOUL).toLocalDateTime(),
                "end", endExclusive.atZone(LearningProjection.SEOUL).toLocalDateTime()),
                (rs, n) -> new Observation(new Attempt(LearningSource.valueOf(rs.getString(1)), rs.getLong(2)),
                        LearningTag.valueOf(rs.getString(3)), rs.getString(4), rs.getObject(5, LocalDate.class)));

        var submissions = submissions(user, observations);
        var results = new EnumMap<LearningTag, List<WeaknessExample>>(LearningTag.class);
        for (var observation : observations) {
            var tag = observation.tag();
            var examples = results.computeIfAbsent(tag, ignored -> new ArrayList<>());
            var submission = submissions.get(observation.attempt());
            if (submission == null) continue;
            if (examples.size() == PER_TAG && examples.stream().noneMatch(e ->
                    e.before().isEmpty() && e.after().equalsIgnoreCase(excerpt(observation.suggestion(), 160)))) continue;
            var example = extract(observation.attempt().source(), tag, observation.suggestion(), observation.date(),
                    submission.text(), submission.payload());
            if (example != null) addDistinct(examples, example);
        }
        return results;
    }

    private static void addDistinct(List<WeaknessExample> examples, WeaknessExample candidate) {
        for (var it = examples.iterator(); it.hasNext();) {
            var existing = it.next();
            if (!existing.after().equalsIgnoreCase(candidate.after())) continue;
            if (candidate.before().isEmpty() || existing.before().equalsIgnoreCase(candidate.before())) return;
            if (existing.before().isEmpty()) {
                // Append the older correction at its own date in the newest-first list.
                it.remove();
                break;
            }
        }
        if (examples.size() < PER_TAG) examples.add(candidate);
    }

    private Map<Attempt, Submission> submissions(long user, List<Observation> observations) {
        var result = new HashMap<Attempt, Submission>();
        for (var source : LearningSource.values()) {
            var ids = observations.stream().map(Observation::attempt).filter(a -> a.source() == source)
                    .map(Attempt::id).distinct().toList();
            if (ids.isEmpty()) continue;
            String columns = switch (source) {
                case QUESTION -> "a.answer_text,a.feedback_payload_json";
                case DIARY -> "null,a.feedback_payload_json";
                case NOW -> "a.polished_from_text,a.entry_text";
            };
            String sql = "select a.id,%s from %s where %s=:user and a.id in (:ids)"
                    .formatted(columns, source.tables, source.owner);
            jdbc.query(sql, Map.of("user", user, "ids", ids), rs -> {
                var submission = source == LearningSource.NOW
                        ? new Submission(firstNonBlank(rs.getString(2), rs.getString(3)), null)
                        : new Submission(rs.getString(2), rs.getString(3));
                result.put(new Attempt(source, rs.getLong(1)), submission);
            });
        }
        return result;
    }

    WeaknessExample extract(LearningSource source, LearningTag tag, String suggestion, LocalDate date,
                            String text, String payload) {
        if (source == LearningSource.QUESTION && tag.group == LearningTag.Group.CONTENT_DEVELOPMENT) {
            String before = excerpt(text, 140);
            if (before.isEmpty()) return null;
            var feedback = parse(payload);
            String reason = firstNonBlank(feedback.at("/visibleFeedback/coachMove/why").asText(""),
                    feedback.at("/coachMove/why").asText(""), feedback.at("/visibleFeedback/coachMove/instruction").asText(""),
                    feedback.at("/coachMove/instruction").asText(""));
            return new WeaknessExample(source.name(), before, "", excerpt(reason, 180), date);
        }
        suggestion = clean(suggestion);
        if (suggestion.isEmpty()) return null;
        String after = excerpt(suggestion, 160);
        if (source == LearningSource.NOW) {
            String before = excerpt(text, 160);
            return before.equals(after) ? null : new WeaknessExample(source.name(), before, after, "", date);
        }
        var feedback = parse(payload);
        boolean diary = source == LearningSource.DIARY;
        for (String path : diary ? List.of("/fixPoints") : QUESTION_CORRECTIONS) {
            var corrections = feedback.at(path);
            if (!corrections.isArray()) continue;
            boolean revisedText = diary || path.equals(GRAMMAR_FEEDBACK);
            for (var item : corrections) {
                if (!suggestion.equals(clean(item.path(revisedText ? "revisedText" : "after").asText("")))) continue;
                String before = item.path(revisedText ? "originalText" : "before").asText("");
                String reason = revisedText
                        ? firstNonBlank(item.path("reasonKo").asText(""), item.path("reason").asText(""))
                        : item.path("reason").asText("");
                return new WeaknessExample(source.name(), excerpt(before, 160), after, excerpt(reason, 180), date);
            }
        }
        return new WeaknessExample(source.name(), "", after, "", date);
    }

    private JsonNode parse(String payload) {
        if (payload == null || payload.isBlank()) return MissingNode.getInstance();
        try {
            return mapper.readTree(payload);
        } catch (JsonProcessingException ignored) {
            return MissingNode.getInstance();
        }
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) if (value != null && !value.isBlank()) return value;
        return "";
    }

    private static String clean(String text) {
        return text == null ? "" : text.strip().replaceAll("\\s+", " ");
    }

    private static String excerpt(String text, int limit) {
        String value = clean(text);
        if (value.length() <= limit) return value;
        return value.substring(0, Character.isHighSurrogate(value.charAt(limit - 1)) ? limit - 1 : limit);
    }
}
