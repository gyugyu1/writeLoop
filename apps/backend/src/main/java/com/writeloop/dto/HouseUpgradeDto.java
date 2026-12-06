package com.writeloop.dto;

import com.writeloop.service.HouseUpgradeCatalog.Level;
import com.writeloop.service.HouseUpgradeCatalog.Slot;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public record HouseUpgradeDto(
        int currentLevel, Integer pendingLevel, LocalDate pendingCompleteDate, Integer justCompletedLevel,
        int debtRemaining, int debtTotal, Integer debtTargetLevel, int balance,
        Level house, Map<Slot, String> equippedStyles, List<String> ownedStyles
) {
    public enum PaymentMode { UPFRONT, INSTALLMENT }

    public record Upgrade(int targetLevel, PaymentMode paymentMode, Integer downPayment) {}
    public record Repayment(Integer amount, boolean payInFull) {}
    public record StyleSelection(String styleId) {}
}
