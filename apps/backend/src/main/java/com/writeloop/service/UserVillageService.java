package com.writeloop.service;

import com.writeloop.dto.VillageLayoutDto;
import com.writeloop.persistence.UserVillageEntity;
import com.writeloop.persistence.UserVillageRepository;
import java.security.SecureRandom;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class UserVillageService {

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final int INITIAL_LAYOUT_VERSION = 1;
    private final UserVillageRepository villages;

    // 동시 INSERT에서 먼저 커밋된 행을 두 번째 SELECT가 볼 수 있어야 한다.
    @Transactional(isolation = Isolation.READ_COMMITTED)
    public VillageLayoutDto getLayout(long userId) {
        UserVillageEntity village = villages.findById(userId).orElseGet(() -> {
            long seed = RANDOM.nextLong(1L, 1L << 32);
            villages.insertIfAbsent(userId, seed, INITIAL_LAYOUT_VERSION);
            return villages.findById(userId).orElseThrow();
        });
        return new VillageLayoutDto(village.getVillageSeed(), village.getLayoutVersion());
    }
}
