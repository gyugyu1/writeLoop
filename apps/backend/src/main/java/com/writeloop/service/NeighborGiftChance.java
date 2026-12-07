package com.writeloop.service;

import org.springframework.stereotype.Component;

import java.util.concurrent.ThreadLocalRandom;

@Component
public class NeighborGiftChance {
    public boolean draw() {
        return ThreadLocalRandom.current().nextInt(3) == 0;
    }
}
