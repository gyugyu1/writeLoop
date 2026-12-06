package com.writeloop.dto;

import java.util.List;
import java.util.Map;

public record VillageDialoguePackDto(String version, Map<String, Map<String, List<Line>>> shopChatter,
                                    Map<String, Map<String, List<Line>>> revisitLines) {
    public record Line(String en, String ko) {}
}
