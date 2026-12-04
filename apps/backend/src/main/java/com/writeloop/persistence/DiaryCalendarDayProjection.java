package com.writeloop.persistence;

import java.time.LocalDate;

public interface DiaryCalendarDayProjection {

    LocalDate getEntryDate();

    String getEntryId();

    long getEntryCount();
}
