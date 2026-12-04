import type { VillageNotebook, VillageNotebookNeighbor, VillageNotebookStamp } from "@/lib/types";

const shop = (id: string, nameKo: string, roleKo: string, openedPostcardCount: number): VillageNotebookNeighbor => ({
  id, nameKo, roleKo, introKo: `${nameKo}의 가게 소개`, hasDialogue: false, openedPostcardCount,
  stampCollected: openedPostcardCount > 0, friendship: null, clearedMissionCount: 0, practicedExpressionCount: 0, episodes: []
});

/** 이웃 6명 도감·우표북·보관함 샘플. 서버 고정 순서(올리버·헤이즐·아서·클로이·레오·셀린) */
export function notebook(overrides: Partial<VillageNotebook> = {}): VillageNotebook {
  return {
    neighbors: [
      {
        id: "oliver", nameKo: "올리버", roleKo: "구름 우체부", introKo: "구름 위에서 편지를 배달해요.", hasDialogue: true,
        openedPostcardCount: 3, stampCollected: true,
        friendship: { level: 2, titleKo: "단골 손님", points: 30, nextLevelPoints: 60 },
        clearedMissionCount: 4, practicedExpressionCount: 7,
        episodes: [
          { key: "oliver-lost-letter", titleKo: "사라진 편지", clearedDays: 2, completed: false },
          { key: "oliver-cloud-route", titleKo: "구름 배달길", clearedDays: 3, completed: true }
        ]
      },
      {
        id: "hazel", nameKo: "헤이즐", roleKo: "버섯 온실 원예가", introKo: "버섯을 길러요.", hasDialogue: true,
        openedPostcardCount: 0, stampCollected: false,
        friendship: { level: 5, titleKo: "마을 단짝", points: 400, nextLevelPoints: null },
        clearedMissionCount: 0, practicedExpressionCount: 0,
        episodes: [
          { key: "hazel-a", titleKo: "첫 번째 싹", clearedDays: 0, completed: false },
          { key: "hazel-b", titleKo: "두 번째 싹", clearedDays: 1, completed: false }
        ]
      },
      shop("arthur", "아서", "가구점 주인", 1),
      shop("chloe", "클로이", "옷집 점원", 0),
      shop("leo", "레오", "미용실 헤어 디자이너", 0),
      shop("celine", "셀린", "메이크업 아티스트", 0)
    ],
    stamps: {
      collectedCount: 2, totalCount: 6, completed: false, rewardPoints: 50, rewardClaimed: false,
      items: [
        stamp("oliver", "올리버", "구름 우체부", 3, "2026-11-30"),
        stamp("hazel", "헤이즐", "버섯 온실 원예가", 0, null),
        stamp("arthur", "아서", "가구점 주인", 1, "2026-12-02"),
        stamp("chloe", "클로이", "옷집 점원", 0, null),
        stamp("leo", "레오", "미용실 헤어 디자이너", 0, null),
        stamp("celine", "셀린", "메이크업 아티스트", 0, null)
      ]
    },
    postcards: [
      {
        postcardDate: "2026-12-04", senderId: "arthur", messageEn: "The new sofa is in. Come and see!", messageKo: "새 소파가 들어왔어. 와서 봐!",
        suggestedExpression: { expression: "Come and see", meaningKo: "와서 봐", exampleEn: "Come and see my room." }
      },
      {
        postcardDate: "2026-12-01", senderId: "oliver", messageEn: "Good morning from the clouds.", messageKo: "구름 위에서 좋은 아침!",
        suggestedExpression: { expression: "Good morning", meaningKo: "좋은 아침", exampleEn: "Good morning, everyone." }
      }
    ],
    ...overrides
  };
}

function stamp(senderId: string, nameKo: string, roleKo: string, openedCount: number, firstOpenedDate: string | null): VillageNotebookStamp {
  return { senderId, nameKo, roleKo, collected: openedCount > 0, openedCount, firstOpenedDate };
}

/** 6종을 모두 모은 우표북(보상을 받았는지는 rewardClaimed로 정한다) */
export function completedStamps(rewardClaimed: boolean): VillageNotebook["stamps"] {
  return {
    collectedCount: 6, totalCount: 6, completed: true, rewardPoints: 50, rewardClaimed,
    items: [
      stamp("oliver", "올리버", "구름 우체부", 3, "2026-11-30"), stamp("hazel", "헤이즐", "버섯 온실 원예가", 1, "2026-12-01"),
      stamp("arthur", "아서", "가구점 주인", 1, "2026-12-02"), stamp("chloe", "클로이", "옷집 점원", 1, "2026-12-03"),
      stamp("leo", "레오", "미용실 헤어 디자이너", 1, "2026-12-04"), stamp("celine", "셀린", "메이크업 아티스트", 2, "2026-12-05")
    ]
  };
}
