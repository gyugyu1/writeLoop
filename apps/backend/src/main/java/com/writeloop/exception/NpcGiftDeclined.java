package com.writeloop.exception;

import org.springframework.http.HttpStatus;

public class NpcGiftDeclined extends ApiException {
    public final String replyEn;

    public NpcGiftDeclined(String en, String ko) {
        super(HttpStatus.UNPROCESSABLE_ENTITY, "NPC_GIFT_DECLINED", ko);
        this.replyEn = en;
    }
}
