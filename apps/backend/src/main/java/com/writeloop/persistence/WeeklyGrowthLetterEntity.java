package com.writeloop.persistence;

import com.writeloop.dto.WeeklyGrowthLetterDto.Content;
import jakarta.persistence.*;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDate;
import java.time.LocalDateTime;

@Entity
@Table(name = "weekly_growth_letters", uniqueConstraints = @UniqueConstraint(columnNames = {"user_id", "week_start_date"}))
@Getter
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class WeeklyGrowthLetterEntity {
    @Id @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "user_id", nullable = false)
    private Long userId;
    @Column(name = "week_start_date", nullable = false)
    private LocalDate weekStartDate;
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "content_json")
    private Content content;
    @Column(length = 36)
    private String generationToken;
    private LocalDateTime leaseUntil;
    @Column(nullable = false)
    private boolean opened;

    public void open() {
        opened = true;
    }
}
