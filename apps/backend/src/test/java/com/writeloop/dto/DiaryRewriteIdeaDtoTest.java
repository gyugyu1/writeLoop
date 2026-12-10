package com.writeloop.dto;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;

class DiaryRewriteIdeaDtoTest {
    private final ObjectMapper mapper = new ObjectMapper();

    @ParameterizedTest
    @CsvSource({
            "'산책 장소',,산책 장소,산책 장소",
            "'산책 장소','  ',산책 장소,산책 장소",
            ",날씨 묘사,날씨 묘사,날씨 묘사",
            "산책 장소,걸었던 곳,산책 장소,걸었던 곳"
    })
    void preservesIdeaLabelsForCurrentAndLegacyClients(String title, String meaningKo,
                                                        String expectedTitle, String expectedMeaning) throws Exception {
        var input = mapper.createObjectNode();
        if (title != null) input.put("title", title);
        if (meaningKo != null) input.put("meaningKo", meaningKo);
        var idea = mapper.treeToValue(input, DiaryRewriteIdeaDto.class);
        var response = mapper.valueToTree(idea);
        assertThat(response.path("title").asText()).isEqualTo(expectedTitle);
        assertThat(response.path("meaningKo").asText()).isEqualTo(expectedMeaning);
    }
}
