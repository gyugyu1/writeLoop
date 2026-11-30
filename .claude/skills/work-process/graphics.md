# 그래픽 작업(3D 모델·그림)

`.claude/CLAUDE.md`의 "작업 규칙"에서 옮긴 부분이다. 3D 모델·그림 같은 그래픽 작업을 맡길 때 읽는다.

- 3D 모델·그림 같은 그래픽 작업은 메인 세션이 직접 하지 않고 Codex에 맡긴다(2026-11-18 사용자 결정). 2026-11-23부터는 Paseo의 `Codex - 3D modeler` 프로필(지금은 Codex 아스트라 6.2, Thinking ultra, Mode full-access)을 우선 쓴다.
  - 저장소 밖 결과 폴더 `C:\WriteLoop-asset\<주제>\`에 영어 지시서 `prompt.md`를 쓰고, `create_agent`의 `initialPrompt`에서 그 폴더와 지시서를 읽고 따르라고 넘긴다. 결과 폴더 밖에 쓰지 말라는 것도 지시서에 적는다.
  - Paseo를 쓸 수 없을 때만 그 폴더에서 직접 실행한다: `codex exec --skip-git-repo-check -s workspace-write -m gpt-6.2-astra -c model_reasoning_effort=ultra -o codex-last-message.txt < prompt.md > codex-run.log`
  - Claude 하위 에이전트가 아니라 사용자의 ChatGPT 요금제로 도는 별도 프로그램이다. 실행할 때마다 새 맥락이라, 지시서에 배경·판정 기준·이미 해 본 것을 모두 적는다.
  - 결과(파일, `notes.md`, 미리 보기)를 메인 세션이 확인한 뒤 저장소 반영은 작업 공정대로 한다.
