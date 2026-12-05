package com.writeloop.service;

import com.writeloop.dto.NpcMissionDto.Keepsake;
import java.time.LocalDate;

enum NpcKeepsakeCatalog {
    OLIVER("oliver", "cloud-compass", "올리버의 구름 나침반", "Oliver's Cloud Compass",
            "길을 잃은 구름과 올리버가 함께 집으로 돌아올 때 쓰던 나침반이에요."),
    HAZEL("hazel", "pressed-fern", "헤이즐의 고사리 책갈피", "Hazel's Fern Bookmark",
            "온실에서 처음 펼쳐진 고사리 잎을 헤이즐이 살며시 눌러 말렸어요."),
    MILO("milo", "biscuit-cutter", "마일로의 꽃 쿠키 틀", "Milo's Biscuit Cutter",
            "마일로가 작은 손으로 첫 쿠키를 찍던 날부터 간직한 꽃 모양 틀이에요."),
    LUNA("luna", "moon-chime", "루나의 달빛 풍경", "Luna's Moon Chime",
            "달을 보며 콧노래를 부를 때마다 루나의 창가에서 화음을 넣어 주던 풍경이에요."),
    KYLE("kyle", "trail-patch", "카일의 산길 와펜", "Kyle's Trail Patch",
            "카일이 첫 산행을 마친 저녁, 모닥불 곁에서 배낭에 손수 달았던 와펜이에요.");

    final String npcId;
    final String key;
    final String nameKo;
    final String nameEn;
    final String descriptionKo;
    final String futureFurnitureItemId = null;

    NpcKeepsakeCatalog(String npcId, String key, String nameKo, String nameEn, String descriptionKo) {
        this.npcId = npcId;
        this.key = key;
        this.nameKo = nameKo;
        this.nameEn = nameEn;
        this.descriptionKo = descriptionKo;
    }

    Keepsake received(LocalDate date, String furnitureId) {
        return new Keepsake(key, nameKo, nameEn, descriptionKo, date, furnitureId);
    }
}
