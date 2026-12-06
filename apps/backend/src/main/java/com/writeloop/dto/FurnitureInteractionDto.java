package com.writeloop.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.writeloop.service.FurnitureBuffCategory;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

public final class FurnitureInteractionDto {
    private FurnitureInteractionDto() {}

    public record Request(String itemId, String furnitureType) {}
    public enum Status { NONE, ACTIVE, CONSUMED }
    public enum Outcome { ACTIVATED, UPGRADED, ALREADY_ACTIVE, ALREADY_CONSUMED }

    public record Buff(FurnitureBuffCategory category, Status status, String furnitureType, String furnitureItemId,
                       int bonusAmount, String buffLabel, String targetActivityLabel, Instant activatedAt, Instant consumedAt) {}
    public record Today(LocalDate buffDate, List<Buff> todayBuffs) {}
    public record Result(Outcome outcome, @JsonInclude(JsonInclude.Include.NON_NULL) Integer previousBonusAmount,
                         Buff buff, LocalDate buffDate, List<Buff> todayBuffs) {}
}
