# 그래픽·3D 작업(Blender 애셋 전용 vs 코드 기반 시각 효과)

`.claude/CLAUDE.md`의 "작업 규칙"에서 옮긴 부분이다. 3D·그림·시각 효과 작업을 맡길 때 읽는다.

- **코드로 시각적 효과를 구현하는 3D/시각 작업**(Three.js·React Three Fiber·`expo-gl` 장면, 셰이더, 파티클, 조명, 안개, 하늘, 날씨, 모션 효과 등)은 **Codex를 쓰지 않고** Paseo의 `Claude - visual worker (Opus)`(`claude/claude-opus-5-5`) 프로필로 일반 작업 사본(`worker.md`, `code-rules/client.md`)에서 구현한다(2026-12-04 사용자 결정).
- **Blender를 이용한 3D 모델·애셋(GLB/GLTF)과 그림 작업에만** Codex(`Codex - 3D modeler`)를 쓴다(2026-11-18, 2026-12-04 사용자 결정). 2026-11-23부터는 Paseo의 Blender 3D 전용 프로필(`Codex - 3D modeler`)을 우선 쓴다.
  - 저장소 밖 결과 폴더 `C:\WriteLoop-asset\<주제>\`에 영어 지시서 `prompt.md`를 쓰고, `create_agent`의 `initialPrompt`에서 그 폴더와 지시서를 읽고 따르라고 넘긴다. 결과 폴더 밖에 쓰지 말라는 것도 지시서에 적는다.
  - Paseo를 쓸 수 없을 때만 그 폴더에서 직접 실행한다: `codex exec --skip-git-repo-check -s workspace-write -m gpt-6.2-astra -c model_reasoning_effort=ultra -o codex-last-message.txt < prompt.md > codex-run.log`
  - Claude 하위 에이전트가 아니라 사용자의 ChatGPT 요금제로 도는 별도 프로그램이다. 실행할 때마다 새 맥락이라, 지시서에 배경·판정 기준·이미 해 본 것을 모두 적는다.
  - 결과(파일, `notes.md`, 미리 보기)를 메인 세션이 확인한 뒤 저장소 반영은 작업 공정대로 한다.
