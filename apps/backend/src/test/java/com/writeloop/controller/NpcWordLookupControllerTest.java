package com.writeloop.controller;

import com.writeloop.dto.NpcMissionDto.WordLookupRequest;
import com.writeloop.dto.NpcMissionDto.WordLookupResponse;
import com.writeloop.service.AuthService;
import com.writeloop.service.NpcGiftService;
import com.writeloop.service.NpcLaroopChanceService;
import com.writeloop.service.NpcMissionService;
import com.writeloop.service.NpcWordLookupService;
import jakarta.servlet.http.HttpServletRequest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.server.ResponseStatusException;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class NpcWordLookupControllerTest {
    private static final String BODY = """
            {"word":"sweat","sentenceEn":"No sweat!"}
            """;
    private final AuthService auth = mock(AuthService.class);
    private final NpcWordLookupService words = mock(NpcWordLookupService.class);
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(new NpcMissionController(auth,
                    mock(NpcMissionService.class), mock(NpcGiftService.class), mock(NpcLaroopChanceService.class), words))
            .setControllerAdvice(new GlobalExceptionHandler()).build();

    private ResultActions lookup(String body) throws Exception {
        return mvc.perform(post("/api/npc-missions/word-lookup").contentType(MediaType.APPLICATION_JSON).content(body));
    }

    @Test
    void requiresLoginBeforeLookup() throws Exception {
        when(auth.getCurrentUserIdOrNull(any(HttpServletRequest.class))).thenReturn(null);
        lookup(BODY).andExpect(status().isUnauthorized());
        verifyNoInteractions(words);
    }

    @Test
    void returnsOnlyTheFiveContractFieldsWithoutHttpCaching() throws Exception {
        when(auth.getCurrentUserIdOrNull(any(HttpServletRequest.class))).thenReturn(7L);
        when(words.lookup(7L, new WordLookupRequest("sweat", "No sweat!", null))).thenReturn(
                new WordLookupResponse("no sweat", "숙어 · 구어", "문제없어", "No sweat, I can help!", "문제없어, 도와줄게!"));
        lookup(BODY).andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "private, no-store"))
                .andExpect(content().json("""
                        {"expression":"no sweat","partOfSpeechKo":"숙어 · 구어","meaningKo":"문제없어",
                         "exampleEn":"No sweat, I can help!","exampleKo":"문제없어, 도와줄게!"}
                        """, org.springframework.test.json.JsonCompareMode.STRICT));
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"word\":true,\"sentenceEn\":\"True\"}",
            "{\"word\":\"word\",\"sentenceEn\":false}",
            "{\"word\":\"word\",\"sentenceEn\":\"word\",\"sentenceKo\":1}"
    })
    void rejectsNonStringInputsBeforeLookup(String body) throws Exception {
        when(auth.getCurrentUserIdOrNull(any(HttpServletRequest.class))).thenReturn(7L);
        lookup(body).andExpect(status().isBadRequest());
        verifyNoInteractions(words);
    }

    @Test
    void preservesLimitAndUnavailableMessages() throws Exception {
        when(auth.getCurrentUserIdOrNull(any(HttpServletRequest.class))).thenReturn(7L);
        String limit = "오늘 단어 풀이는 여기까지예요. 내일 다시 물어보세요!";
        String unavailable = "잠시 단어 풀이를 불러오지 못했어요. 다시 눌러 주세요.";
        when(words.lookup(7L, new WordLookupRequest("sweat", "No sweat!", null)))
                .thenThrow(new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, limit))
                .thenThrow(new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, unavailable));
        lookup(BODY).andExpect(status().isTooManyRequests()).andExpect(jsonPath("$.message").value(limit));
        lookup(BODY).andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.message").value(unavailable));
    }
}
