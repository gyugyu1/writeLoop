package com.writeloop.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpServer;
import com.writeloop.dto.LaroopDialogueDto.Line;
import com.writeloop.dto.LaroopDialogueDto.Scene;
import org.junit.jupiter.api.Test;

import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class OpenAiLaroopDialogueClientTest {
    private final ObjectMapper json = new ObjectMapper();
    private final Line template = new Line("common-1", "scanner", "neighbor", "near_oliver",
            "올리버랑 얘기할까?", null, null, null, 80, 1);

    @Test
    void sendsOneStrictLunaRequestWithLearningAndSceneAndParsesNullableExpressions() throws Exception {
        var received = new AtomicReference<JsonNode>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/responses", exchange -> {
            try (exchange) {
                received.set(json.readTree(exchange.getRequestBody()));
                var bytes = json.writeValueAsBytes(Map.of("output_text", sample().toString()));
                exchange.sendResponseHeaders(200, bytes.length);
                exchange.getResponseBody().write(bytes);
            }
        });
        server.start();
        try {
            var client = new OpenAiLaroopDialogueClient(OpenAiHttpExecutor.standalone(), HttpClient.newHttpClient(), json, "test-key", "gpt-6-luna",
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/responses");
            var material = new NpcLearningContext.Material(List.of("hang out"), List.of("Let's hang out."), List.of("I wrote a letter."));
            var pack = client.generate(material, List.of(new LaroopDialogueService.Neighbor("oliver", "편지", null)),
                    new Scene("작은 방", "파란 후드", "눈"), List.of(template), () -> {});
            assertThat(pack).hasSize(6);
            assertThat(pack.getFirst().expression()).isEqualTo("hang out");
            assertThat(pack.getLast().expression()).isNull();
            var request = received.get();
            assertThat(request.path("model").asText()).isEqualTo("gpt-6-luna");
            var format = request.at("/text/format");
            assertThat(format.path("strict").asBoolean()).isTrue();
            assertThat(format.at("/schema/properties/lines/items/required").toString())
                    .isEqualTo("[\"triggerKey\",\"messageKo\",\"expression\",\"meaningKo\",\"exampleEn\"]");
            var data = json.readTree(request.at("/input/1/content/0/text").asText());
            assertThat(data.path("learning")).isEqualTo(json.valueToTree(material));
            assertThat(data.at("/neighbors/0/memory").asText()).isEqualTo("편지");
            assertThat(data.at("/scene/weather").asText()).isEqualTo("눈");
        } finally {
            server.stop(0);
        }
    }

    @Test
    void rejectsPartialExpressionsUnknownTriggersAndShortPacks() {
        var triggers = Map.of(template.triggerKey(), template);
        var partial = sample();
        ((ObjectNode) partial.at("/lines/0")).putNull("exampleEn");
        assertThatThrownBy(() -> OpenAiLaroopDialogueClient.parse(partial, triggers)).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> OpenAiLaroopDialogueClient.parse(sample(), Map.of())).isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> OpenAiLaroopDialogueClient.parse(json.createObjectNode(), triggers)).isInstanceOf(IllegalStateException.class);
    }

    private ObjectNode sample() {
        var output = json.createObjectNode();
        var lines = output.putArray("lines");
        for (int i = 0; i < 6; i++) {
            var line = lines.addObject().put("triggerKey", template.triggerKey()).put("messageKo", "단짝 여기 있었네!");
            if (i == 0) {
                line.put("expression", "hang out").put("meaningKo", "어울려 놀다").put("exampleEn", "Let's hang out.");
            } else {
                line.putNull("expression").putNull("meaningKo").putNull("exampleEn");
            }
        }
        return output;
    }
}
