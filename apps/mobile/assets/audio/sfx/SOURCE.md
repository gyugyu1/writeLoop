# 효과음 출처

`C:\WriteLoop-asset\소리\효과음\작업\build-lobby-sfx.mjs`로 만든다(`node build-lobby-sfx.mjs ../../발소리/pack2_footsteps ../out ../미리듣기`). 44.1kHz 16비트 모노 WAV, 앞뒤 무음을 잘랐다. 피크는 합성 파일 모두 -5dBTP 이하다.

| 파일 | 만든 방법 |
|---|---|
| `door-open.wav` (0.60초) | 발소리 팩 `woodcreak/FSPWoodCreak_Walk_02`(나무 삐걱)를 0.82배로 낮고 느리게 하고 3.2kHz 아래로 거른 뒤 부드러운 엔벨로프를 입힘 + 합성 걸쇠 딸깍 두 번(저역 통과로 부드럽게) + `woodhollow/FSPWoodHllw_Walk_03`을 낮춘 문 몸통 울림 + 낮은 바람 |
| `door-close.wav` (0.40초) | 발소리 팩 `wood/FSPWood_Run_03`(나무를 세게 디딘 소리)을 0.72배로 낮추고 4.2kHz 아래로 거름 + `woodhollow/FSPWoodHllw_Run_02` 울림(0.75배) + 78·150·430Hz 낮은 울림 + 늦게 걸리는 걸쇠 |
| `stairs-up.wav` (0.87초) | 발소리 팩 `woodstairs/FSPWoodStrs_Walk_03·06·01`을 0.25초 간격으로 이음 |
| `stairs-down.wav` (0.79초) | 같은 폴더 `Walk_04·03·06`을 0.21초 간격으로 이음. `Walk_05`는 찌걱거림(되풀이 펄스)이 재여 뺐다 |
| `curtain-close.wav`·`curtain-open.wav` (0.54·0.55초) | 발소리 팩 `carpet/FSPCarp_Scuff_03`(닫기)·`Scuff_05`(열기)의 천 스침을 350Hz~6.5kHz로 거르고 '스윽' 엔벨로프를 입힘 + 걸러 낸 잡음 쉭(닫기 2.6→1.3kHz, 열기 1.4→2.6kHz)을 낮게 섞음 + 고리가 봉을 스치는 작은 금속 소리 여섯 번(7kHz 아래로 거름) |
| `purchase.wav` (0.94초) | 합성. 계산대 종 '띵'(1760Hz, 비정수 배음 2.76·5.4·8.9배) + 동전 짤랑 셋 + 새 물건이 생긴 반짝임(E6·G6·C7 세 음이 0.26초부터 올라감) |
| `points.wav` (0.57초) | 합성. 동전을 줍는 두 음(B5 → E6) + 작은 반짝임 셋 |
| `postcard-open.wav` (0.97초) | 합성. 아침 우체통 엽서 열기: 대역을 거른 잡음을 불규칙하게 끊은 종이·봉투 바스락 + 작은 종 두 음(E6·B6, 비정수 배음) |
| `expression-save.wav` (0.54초) | 합성. 내 표현함 저장: 짧고 산뜻한 두 음(C6 → G6, 부드러운 배음) + 작은 반짝임 |
| `feedback-ready.wav` (0.69초) | 합성. 영작 피드백 도착: C5·E5·G5를 0.09초 간격으로 펼친 따뜻한 차임(3.5kHz 아래로 거름). `points`(높은 두 음 + 반짝임)와 이어 나도 거슬리지 않게 낮고 둥글다. 앱은 룹 적립 소리를 이 소리가 끝난 뒤(0.75초)에 낸다 |
| `furniture-place.wav` (0.28초) | 발소리 팩 `woodhollow/FSPWoodHllw_Walk_04`를 0.68배로 낮추고 1.5kHz 아래로 거른 '툭' + 165·310·610Hz 나무 울림 |
| `furniture-rotate.wav` (0.19초) | 합성. 짧고 가벼운 나무 '딸깍' 두 번(뒤가 조금 낮음: 1180Hz·920Hz 나무 울림 + 짧은 잡음) |
| `furniture-remove.wav` (0.37초) | 합성. 대역 잡음을 1.5→0.6kHz로 내리며 밀어 치우는 '스윽' + 끝에 작은 나무 닿는 소리(190·420Hz) |
| `makeover-hair.wav` (0.83초) | 합성. 가위 '싹둑' 두 번(고역 잡음 + 2.9·4.3·6.3kHz 금속 울림) + 올라가는 산뜻한 반짝임 세 음(C7·E7·G7) |
| `makeover-makeup.wav` (0.88초) | 합성. 파우더 퍼프 '톡톡톡'(1.7kHz 아래 잡음 + 210Hz 울림, 세 번) + 부드럽게 빛나는 두 음(D6·G6) + 작은 반짝임 |
| `outfit-change.wav` (0.71초) | 발소리 팩 `carpet/FSPCarp_Scuff_02`의 천 스침을 400Hz~5.5kHz로 거른 '스윽' + 가벼운 반짝임 두 음(A6·D7) |
| `npc-bubble.wav` (0.13초) | 합성. 아주 부드럽고 짧은 우드 '뽁': 640→900Hz로 빠르게 올라가는 음 + 작은 나무 울림. 앱은 1.5초 안에 다시 뜬 말풍선에는 내지 않는다 |

크기는 소리가 나는 부분의 RMS를 -21~-24dBFS로 맞췄다(문 닫기 -21, 가구 놓기 -22, 문 열기·계단·구매·표현 저장·가구 돌리기·가위 -23, 그 밖 -24). 앱에서 0.7을 곱한다.

라룹이 펫 탭 반응음(`pet-tap.wav`)은 합성이 아니라 Suno(`sounds-create`) 음원 `Laroop Puppy Happy Yap`을 다듬은 것이다(출처는 `../CREDITS.md`). `C:\WriteLoop-asset\소리\효과음\suno\Laroop Puppy Happy Yap.wav`(48kHz 스테레오 2초)에서 앞 0.72초만 남기고 끝 0.12초에 페이드를 넣은 뒤 `ffmpeg -af volume=-3.4dB -ac 1 -ar 44100 -c:a pcm_s16le -map_metadata -1 -fflags +bitexact`(헤더를 44바이트로 맞춤)로 만들었다. 0.72초, 소리가 나는 부분의 RMS -22.5dBFS, 피크 -8.6dBFS다. 우정 레벨업 팡파르는 4.6초로 길어 이 폴더가 아니라 `../sfx-friendship-fanfare.m4a`에 있다.
