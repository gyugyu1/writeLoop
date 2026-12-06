package com.writeloop.persistence;

import com.writeloop.service.HouseUpgradeCatalog.Slot;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalDate;
import java.util.Map;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Entity
@Table(name = "user_house_upgrades")
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class HouseUpgradeEntity {
    @Id
    @Column(name = "user_id")
    private Long userId;
    private int currentLevel = 1;
    private Integer pendingLevel;
    private LocalDate pendingCompleteDate;
    private int debtRemaining;
    private int debtTotal;
    private Integer debtTargetLevel;
    private String roof = "roof-basic";
    private String wall = "wall-basic";
    private String door = "door-basic";
    private String wallpaper = "wallpaper-basic";
    private String floor = "floor-basic";

    public HouseUpgradeEntity(Long userId) {
        this.userId = userId;
    }

    public int completedLevelOn(LocalDate today) {
        return pendingCompleteDate != null && !pendingCompleteDate.isAfter(today) ? pendingLevel : currentLevel;
    }

    public Integer completeIfDue(LocalDate today) {
        int completed = completedLevelOn(today);
        if (completed == currentLevel) return null;
        currentLevel = completed;
        pendingLevel = null;
        pendingCompleteDate = null;
        return completed;
    }

    public void startUpgrade(int target, LocalDate completionDate, int financed) {
        if (completionDate == null) {
            currentLevel = target;
        } else {
            pendingLevel = target;
            pendingCompleteDate = completionDate;
        }
        debtTotal = financed;
        debtRemaining = financed;
        debtTargetLevel = financed > 0 ? target : null;
    }

    public void repay(int amount) {
        debtRemaining -= amount;
        if (debtRemaining == 0) {
            debtTargetLevel = null;
            debtTotal = 0;
        }
    }

    public void equip(Slot slot, String id) {
        switch (slot) {
            case roof -> roof = id;
            case wall -> wall = id;
            case door -> door = id;
            case wallpaper -> wallpaper = id;
            case floor -> floor = id;
        }
    }

    public Map<Slot, String> equippedStyles() {
        return Map.of(Slot.roof, roof, Slot.wall, wall, Slot.door, door, Slot.wallpaper, wallpaper, Slot.floor, floor);
    }
}
