package com.writeloop.service;

enum VillageStampTier {
    SIX(6, 50, "six-neighbors"),
    NINE(9, 80, "nine-neighbors"),
    TEN(10, 50, "ten-neighbors");

    final int count;
    final int points;
    final String sourceKey;

    VillageStampTier(int count, int points, String sourceKey) {
        this.count = count;
        this.points = points;
        this.sourceKey = sourceKey;
    }
}
