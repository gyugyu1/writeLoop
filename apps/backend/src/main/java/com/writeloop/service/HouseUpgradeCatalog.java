package com.writeloop.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.util.List;
import java.util.Objects;

public record HouseUpgradeCatalog(List<Level> levels, List<Style> styles) {

    public static final HouseUpgradeCatalog DEFAULT = load();

    public HouseUpgradeCatalog {
        levels = List.copyOf(levels);
        styles = List.copyOf(styles);
    }

    public enum Slot { roof, wall, door, wallpaper, floor }

    public record Style(String id, Slot slot, String name, int price) {}

    public record Level(int level, String name, int price, int capacity, int width, int depth, int constructionDays) {
        LobbyRoom room() {
            LobbyRoom basic = LobbyRoom.BASIC;
            if (level == 1) return basic;
            LobbyRoom.OutsideExit exit = basic.outsideExit();
            return new LobbyRoom("house-" + level, width, depth, basic.wallHeight(), basic.wallThickness(),
                    basic.hangWalls(), List.of(new LobbyRoom.OutsideExit(width / 2.0, exit.width(), exit.depth())));
        }
    }

    public Level level(int number) {
        return levels.get(number - 1);
    }

    private static HouseUpgradeCatalog load() {
        try (InputStream in = HouseUpgradeCatalog.class.getResourceAsStream("/catalog/house-upgrade-catalog.json")) {
            return new ObjectMapper().readValue(Objects.requireNonNull(in, "집 증축 카탈로그"), HouseUpgradeCatalog.class);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
