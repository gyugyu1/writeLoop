---
name: 3d-asset-production
description: WriteLoop 자체 3D 캐릭터·소품·건물 애셋 제작 표준 공정(시안·코드 계약·Astra 3D 모델러 위임·육안 검수·실기기 반영).
---

# WriteLoop 3D 애셋 자체 제작 표준 공정

메인 세션이 Blender 기반 3D 캐릭터·의상·가구·건물 애셋을 자체 제작할 때 따르는 5단계 오케스트레이션 공정이다. 모바일 GLB 기본 예산은 [work-process/graphics.md](../work-process/graphics.md), 모델러의 조형·텍스처·검수 세부 기준은 `C:\WriteLoop-asset\instructions\character-craft.md`를 따른다.

## 1단계: 레퍼런스 시안 확보

- 모듈형 캐릭터는 옷 코디보다 **마스터 Base Body + 기본 얼굴(3면도: 정면·측면·후면)**을 먼저 확정한다.
- 시안은 ChatGPT(GPT Image) 또는 사용자 승인 시 내장 `image-generator`로 뽑으며, 모델링용 레퍼런스는 **A포즈(팔·몸통·머리 간격 확보) · 무외곽선 · 균일 단색 배경(`#E8E6E1`) · 텍스트 없음**을 체크포인트로 삼는다.

## 2단계: 런타임 코드 계약 추출 (교체·리메이크 시)

- 기존 애셋(플레이어·이웃·가구·착용물)을 교체하거나 확장할 때는 모델링 전에 `Claude - visual worker (Opus)`에 **읽기 전용** 점검을 맡겨 `C:\WriteLoop-asset\<주제>\<대상>-contract.md`로 고정한다.
- 계약서 필수 항목: GLB 경로·단위 높이·`PLAYER_SCALE`/피벗(`y=0`, `+Z` 정면), 본 계층·순서·T포즈·역행렬(IBM) 보존 여부, 필수 애니메이션 클립·길이·루프, 표정 모프 이름, 부착 슬롯·숨김 메시명, 툰 셰이더(`_OUTLINE_NORMAL`, `_OUTLINE_BIAS`, `_SKIN_TINT`, `COLOR_0`), 테스트 해시 핀(`PLAYER_SHA256` 등).

## 3단계: `Codex - 3D modeler` (Astra) 위임

- 작업 폴더 `C:\WriteLoop-asset\<주제>\`를 만들고 레퍼런스 이미지·계약서(`*-contract.md`)·영어 지시서 `prompt.md`를 넣은 뒤 Paseo 로컬 워크스페이스를 생성해 `Codex - 3D modeler`(`codex/gpt-6.3-astra`, `full-access`, `high`, 고난도만 `ultra`)를 띄운다(보조/대체: `Claude - 3D modeler (Fable)`, `claude/claude-fable-5-2`, `auto`, `high`).
- `prompt.md`에는 `C:\WriteLoop-asset\AGENTS.md` · `instructions/character-craft.md`(캐릭터·헤어·의상·NPC는 `C:\WriteLoop-asset\character-v2-master-spec.md`, 가구는 `instructions/furniture.md`) · `work-process/graphics.md` 준수, 저장소(`C:\WriteLoop\`) 수정 금지, glTF Validator(0 errors / 0 warnings) + 결정적 IBM/계약 검증 스크립트 실행, 4종 렌더샷 자가 검수 루프를 명시한다.
- **세션 재개 금지 (한도 절약, 2026-12-08, 2026-12-09 전체 확대)**: 3D 모델러 세션이 한도에 걸렸거나 컨텍스트(`contextWindowUsedTokens`)가 **150K 토큰 이상** 쌓였거나 프롬프트 캐시가 만료됐을 때는 기존 세션을 `send_agent_prompt`로 재개하지 않고, 이미 디스크에 남아 있는 스크립트·산출물 경로를 지정한 **새 세션(`create_agent`)**을 연다(캐시 만료 후 장문 재전송으로 한도가 급소모되는 사고 방지).

## 4단계: 메인 육안 검수 체크리스트

모델러 완료 보고 후 메인 세션은 아래 항목을 직접 열어 검수한 뒤 사용자 승인을 받는다:

- **미리보기 4종**: `01-turnaround`(실루엣·비율·표면 매끈함), `02-face-expressions`(이목구비·표정 모프·3단 툰+`#3D1B0F` 외곽선), `03-poses`(어깨·팔꿈치·골반·무릎 관절 변형), `04-wearables-fitting`(기존 헤어·옷·모자 관통 0건).
- **`notes.md` 수치**: 삼각형 예산(캐릭터 10k~14k, 최대 16k), 텍스처 ≤1024px, 비압축 glTF 2.0 `.glb` 크기(목표 ~700 KiB~1 MB), IBM 최대 오차, glTF Validator 오류 0·경고 0.

## 5단계: 실기기 확인 및 앱 반영

- 승인된 GLB는 격리 worktree(`feat/3d-game` 기반)에서 워커(`Claude - worker (Sonnet)` 또는 `Claude - visual worker (Opus)`)가 교체하고, 필요 시 `PLAYER_SHA256` 등 해시 핀과 관련 테스트를 갱신·통과시킨다.
- `Claude - dev runner`(대체 `Gemini - dev runner (Hydrogen)`)로 8081 Metro + `adb reverse`에 올려 실기기(Android) 화면에서 이동·표정·착용·조명·외곽선을 확인한다.
- 툰 셰이더·외곽선·조명 보정이 필요하면 `Claude - visual worker (Opus)`에 맡기고, 이상 없으면 `worktree-finish.ps1`로 병합(일반 작업 또는 Codex 구현 시 `Gemini - reviewer (Neon)` 독립 검토)한다.

## 실전 교훈 (Base Body v1/v2 반영)

- **IBM·클립 0.0 보존 재조립**: Blender 내보내기의 미세 오차·본 순서 변경을 막기 위해 호환 리메이크 시 원본 GLB의 스킨·IBM·클립 데이터를 직접 재조립해 Three.js 로더 테스트(`verify_three.mjs`)와 glTF Validator(0 errors / 0 warnings)를 함께 통과시킨다.
- **Validator 경고 0 vs 씬 루트**: `human_player_rig`를 노드가 아닌 `gltf.scene.name`으로 두고 메시·`root`를 루트에 직속 배치해야 `NODE_SKINNED_MESH_NON_ROOT` 12건 경고를 없앨 수 있다(단, 코드에서 노드명을 참조하지 않는지 2단계 계약서에서 먼저 확인).
- **양자화 속성 실기기 게이트**: `WEIGHTS_0`(`u8`)·`TEXCOORD_0`(`u16`)·`_OUTLINE_NORMAL`(`int8`) 경량화로 1 MB 이하를 맞췄다면 병합 전 반드시 `Claude - dev runner`(대체 `Gemini - dev runner (Hydrogen)`) 8081 Expo GL 실기기에서 깨짐 여부를 확인한다.
- **기본 외형 파츠 동시 교체**: `DEFAULT_APPEARANCE`가 `eyes/button`·`nose/triangle`·`hair/buzz-cut`으로 본체를 가리는 구조이므로, 새 얼굴을 앱에 바로 반영할 때는 본체 GLB와 함께 기본 눈·코 파츠 GLB도 함께 뽑아 교체한다.
- **동물의 숲(ACNH) 두상과 방식 1 상한**: 기존 헤어 28종·모자 9종 관통 0 조건에서는 헤어 껍질(`buzz-cut`·`bob`·`bob-under-hat`)이 관자놀이/뒤통수 확장 상한이 된다. 더 둥근 두상이 필요하면 헤어도 함께 리핏(방식 2/패키지 확장)하도록 사용자에게 투명히 알린다.
- **v2 공용 캐릭터·의상·NPC 통합 규격**: 헤어·의상·모자·NPC 시그니처 소품은 모두 `C:\WriteLoop-asset\character-v2-master-spec.md`(1.000 표준 18관절 플레이어 착용 규격 + 3단 비관통 레이어)를 따르며, NPC는 오프라인 조립 후 최종 키 스케일만 적용한다.
- **`under-hat` 옆머리 테이퍼**: `*-under-hat` 헤어를 모자 챙 아래에서 가로 절단하면 캡·뉴스보이캡·베레모 옆모습에 계단 끊김이 생기므로, 모자 공통 내벽 안쪽으로 3D 메시를 부드럽게 테이퍼해 이어 올린다.
