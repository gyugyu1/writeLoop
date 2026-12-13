package com.writeloop.service;

import com.writeloop.dto.ProductFunnelEventRequestDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class ProductFunnelEventService {
    private final JdbcTemplate jdbc;

    public void collect(ProductFunnelEventRequestDto event, Long userId) {
        String guestId = userId == null ? GuestIdentitySupport.validGuestIdOrNull(event.guestId()) : null;
        jdbc.update("""
                INSERT INTO product_funnel_events (event_type, mode, user_id, guest_id)
                VALUES (?, ?, ?, ?)
                """, event.eventType().name(), event.mode().name(), userId, guestId);
    }
}
