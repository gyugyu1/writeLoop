/**
 * @jest-environment node
 */
// [spec] qa 테스트(작업 102 마을 땅 무늬 섞기, 기능 변경, 모바일): 섞을 무늬 그림 자산과 앱 크기.
// 기대값은 명세(private 작업 폴더 102-2026-11-17-마을-땅-무늬-섞기/01-main-spec.md "바뀌는 동작" 3)에서만 가져온다. 견주는 기준은 명세 첫 줄의 기준 커밋 bfbee1a다.
// 바뀔 동작(구현 전 실패): A4. 그대로 둘 동작(구현 전·뒤 통과): A5.
// "약 1MB 안"은 작업 101과 같게 1,100,000바이트 이하로 정했다(02-qa-tests.md "가정"). 그림이 어느 무늬에 쓰이는지와 크기(512 안팎)는 장면 테스트 R2가 본다.
// 작업 106(마을 가게 넣기) 명세의 "그 때문에 고칠 기존 테스트"(마을 모델 파일 크기가 두 가게 모델 약 0.6MB씩 늘어난다)로 qa가 A5를 고쳤다(106 qa 보고 02-qa-tests.md):
// 크기 증가에서 106이 키우는 마을 모델 파일(lobby-village.glb)은 뺀다. 1,100,000바이트 한도는 그대로다.
// 작업 113(새 나무 모델 넣기) 15-main-decision.md 결정 1(사용자 2026-11-18 "3MB 받아들이고 qa가 고침"): 113이 새 나무 GLB 여섯(assets/models/trees/, 약 3MB)을
// 넣어 앱이 그만큼 커지는 것을 사용자가 받아들였다. 그래서 크기 증가에서 나무 폴더(apps/mobile/assets/models/trees/)의 파일도 뺀다. 1,100,000바이트 한도는 그대로다.
// 작업 122(마을 배경음악) 명세 "고칠 기존 테스트"·08-main-decision.md 2: 오디오 M4A 셋(assets/audio/)이 더해지므로 크기 증가에서 오디오 폴더의 파일도 뺀다. 한도는 그대로다.
import { extname } from "node:path";
import { baseAssets, newImageFiles, nowAssets } from "../__fixtures__/village-splat-102";
import { VILLAGE_GLB_PATH_106 } from "../__fixtures__/village-shops-106";
import { deliveredResidentBytes } from "../__fixtures__/village-separate-buildings";

// 134 ①(사용자 결정 12): 사람형 플레이어 모델(player-human.glb 약 1.38MB)을 더하고 라룹이 파일은 남기므로 한도를 2,500,000바이트로 올린다(빼는 파일은 없다)
const LIMIT_BYTES = 2_500_000;

describe("[spec] 102 바뀔 동작: 섞을 무늬 그림 자산(명세 3)", () => {
  it("A4 섞을 무늬 그림을 앱 자산(apps/mobile/assets 아래)으로 넣었다: 기준 커밋 뒤에 새로 넣은 그림 파일(.png/.jpg/.jpeg/.webp)이 넷 이상이다(풀 무늬 넷)", () => {
    const added = newImageFiles();
    expect({ enough: added.length >= 4, added, exts: added.map((p) => extname(p).toLowerCase()) }).toEqual({
      enough: true,
      added,
      exts: added.map((p) => extname(p).toLowerCase())
    });
  });
});

describe("[spec] 102 그대로 둘 동작: 앱 크기", () => {
  // 글꼴 적용(2026-11-30, 메인 세션 요청 "전체 2MB 미만"): 앱 글꼴 다섯(assets/fonts/, 약 1.76MB)이 더해지므로 크기 증가에서 글꼴 폴더의 파일도 뺀다. 한도는 그대로다.
  // 로비 메뉴 개편(2026-11-30, 사용자 결정 "연속 칩 그림 전체 약 518KB를 앱에 복사"): 연속 칩 그림(assets/images/streak/, 약 515KB)과
  // 로비 나무 버튼 그림(assets/images/lobby-hud/, 약 50KB)도 크기 증가에서 뺀다. 한도는 그대로다.
  // 캐릭터 외모 고르기(2026-12-01, 사용자 결정 "동물의 숲처럼 피부색 머리, 눈 코 입을 고를 수 있게", 이번 출시): 외모 부품 폴더(assets/models/appearance/, 외모 v3 적용 후 약 3.27MB)도 크기 증가에서 뺀다. 한도는 그대로다.
  // 마을 미용실·메이크업 숍(2026-12-01, 사용자 결정 "따로 모델로 두는게 낫지않아?", 이번 출시): 따로 놓는 건물 폴더(assets/models/village-buildings/, 약 1.05MB)도 크기 증가에서 뺀다. 한도는 그대로다.
  // 마을 야외 소품(2026-12-13, 사용자 승인): Pack 1·2·3 야외 소품 26종 폴더(assets/models/village-props/, 약 1.49MB)도 크기 증가에서 뺀다. 한도는 그대로다.
  it("A5 앱 자산 폴더(apps/mobile/assets)의 크기 증가가 기준 커밋보다 2,500,000바이트 이하다(134 ①: 1,100,000에서 올림)(약 1MB 안. 106이 키우는 마을 모델 파일과 113이 넣는 나무 폴더와 122가 넣는 오디오 폴더와 128이 넣는 가구점 실내·아서 폴더(assets/models/shop)와 133이 넣는 옷집 실내 폴더(assets/models/clothing-shop)와 앱 글꼴 폴더(assets/fonts)는 뺀다)", () => {
    const sum = (m: Map<string, number>) =>
      [...m.entries()].filter(([path]) => path !== VILLAGE_GLB_PATH_106 && !path.startsWith("apps/mobile/assets/models/trees/") && !path.startsWith("apps/mobile/assets/audio/") && !path.startsWith("apps/mobile/assets/models/shop/") && !path.startsWith("apps/mobile/assets/models/clothing-shop/") && !path.startsWith("apps/mobile/assets/fonts/") && !path.startsWith("apps/mobile/assets/images/streak/") && !path.startsWith("apps/mobile/assets/images/lobby-hud/") && !path.startsWith("apps/mobile/assets/models/appearance/") && !path.startsWith("apps/mobile/assets/models/village-buildings/") && !path.startsWith("apps/mobile/assets/models/village-props/")).reduce((a, [, b]) => a + b, 0);
    const base = baseAssets();
    expect(base.size).toBeGreaterThan(0);
    const now = nowAssets();
    const growth = sum(now) - sum(base) - deliveredResidentBytes(now);
    expect({ growth, within: growth <= LIMIT_BYTES }).toEqual({ growth, within: true });
  });
});
