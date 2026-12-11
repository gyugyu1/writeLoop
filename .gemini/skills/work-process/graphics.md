# 그래픽·3D 작업(Blender 애셋 전용 vs 코드 기반 시각 효과)

`GEMINI.md`의 "작업 규칙"에서 옮긴 부분이다. 3D·그림·시각 효과 작업을 맡길 때 읽는다.

- **코드로 시각적 효과를 구현하는 3D/시각 작업**(Three.js·React Three Fiber·`expo-gl` 장면, 셰이더, 파티클, 조명, 안개, 하늘, 날씨, 모션 효과 등)은 **Codex를 쓰지 않고** Paseo의 `Claude - visual worker (Opus)`(`claude-worker/claude-opus-5-5`) 프로필로 일반 작업 사본(`worker.md`, `code-rules/client.md`)에서 구현한다(2026-12-04 사용자 결정; Claude 한도·장애 시 `Antigravity - visual worker (Opus)`(`antigravity/claude-opus-5-5`)로 대체).
- **Blender를 이용한 3D 모델·애셋(GLB/GLTF)과 2D 컨셉·그림 애셋 작업**에는 Paseo의 **`Claude - 3D modeler (Fable)`**(`claude/claude-fable-5-2`, `auto`, `high`) 프로필을 기본으로 쓴다(2026-12-07 사용자 결정). 기존 `Codex - 3D modeler`(`codex/gpt-6.2-astra`, `full-access`, `high`, 고난도만 `ultra`)는 보조 대안으로 유지한다(2026-11-18, 2026-12-04).
  - 저장소 밖 결과 폴더 `C:\WriteLoop-asset\<주제>\`에 영어 지시서 `prompt.md`를 쓰고, `create_agent`의 `initialPrompt`에서 그 폴더와 지시서를 읽고 따르라고 넘긴다. 결과 폴더 밖에 쓰지 말라는 것도 지시서에 적는다.
  - Paseo를 쓸 수 없을 때만 그 폴더에서 직접 실행한다: `codex exec --skip-git-repo-check -s workspace-write -m <3D 프로필 모델> -c model_reasoning_effort=ultra -o codex-last-message.txt < prompt.md > codex-run.log`
  - Paseo 외부에서 사용자의 ChatGPT 요금제로 도는 별도 CLI 프로그램이다. 실행할 때마다 새 맥락이라, 지시서에 배경·판정 기준·이미 해 본 것을 모두 적는다.
  - 결과(파일, `notes.md`, 미리 보기)를 메인 세션이 확인한 뒤 저장소 반영은 작업 공정대로 한다.
- **자체 제작 전체 공정·조형 기준**: 시안 확보→코드 계약 추출→Fable 5.2 위임→육안 검수→실기기 반영 절차는 [3d-asset-production](../3d-asset-production/SKILL.md)을, 캐릭터·Base Body 조형/툰/외곽선 품질 기준은 `C:\WriteLoop-asset\instructions\character-craft.md`를 참조한다.

## 모바일 3D GLB 제작 기본 예산 (2026-12-04)

새 Blender 3D 모델·애셋(GLB)은 사후 경량화를 따로 거치지 않도록 처음부터 `prompt.md`에 아래 기준을 넣어 제작·검수한다.

| 분류 | 삼각형 상한 | 내장 텍스처 | 파일 크기 목표 |
|---|---:|---|---:|
| 외관 건물 | 6,000~9,000 | 불투명 ≤ 512px JPEG(4:4:4) 또는 정점 색상 | ~500 KiB 이하 |
| 실내 공간 | ~14,000 | 불투명 ≤ 512px JPEG(알파 필요 시만 PNG) | ~700 KiB~1 MB 이하 |
| 리깅 캐릭터(주민·점원) | 10,000~14,000 *(얼굴·눈·입·치마 밑단 등 시선 집중 부위 우선 보존, 불가피 시 최대 16,000)* | ≤ 1024px JPEG(4:4:4, 알파 필요 시 PNG) | ~700 KiB~1 MB 이하 |
| 가구·소품·착용품 | 1,000~3,000 | 불투명 ≤ 512px JPEG(알파 필요 시 PNG) | ~300 KiB 이하 |

- **포맷·호환**: 표준 비압축 glTF 2.0 `.glb`만 출력한다. `KHR_draco_mesh_compression`·`EXT_meshopt_compression`·KTX2/BasisU/WebP는 Expo GL 로더에서 쓰지 않는다. 미사용 버퍼·이미지를 제거하고 glTF Validator 오류 0건·경고 0건을 확인한다.
- **구조·정렬 보존**: 바닥 `y=0` 정렬, 코드가 참조하는 노드·앵커·진열 슬롯·문·유리·거울·경계 좌표(예: 건물 바닥 벽 앞면)와 캐릭터의 본 계층·애니메이션 클립·표정 모프를 보존한다.
- **검수 산출물**: 결과 폴더에 전/후 수치표(`notes.md`)와 정면·사선(캐릭터는 포즈 포함, 민감 부위 확대 포함) 비교 미리보기 PNG를 남겨 메인 세션이 눈으로 확인한 뒤 저장소에 반영한다.
