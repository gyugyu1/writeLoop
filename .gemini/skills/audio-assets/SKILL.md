---
name: audio-assets
description: WriteLoop 모바일 앱(apps/mobile/assets/audio/)에 배경음(BGM), 환경음(ambience), 효과음(SFX), 발소리 오디오 애셋을 추가하거나 교체·최적화할 때 읽는다. 종류별 포맷·비트레이트·음량 기준, ffmpeg 변환 명령, ffprobe 검증, 출처 기록(CREDITS.md)과 테스트 확인 절차를 정한다.
---

# 모바일 오디오 애셋 최적화 규칙

원본 음원은 저장소 밖(`C:\WriteLoop-asset\...`)에 보관하고, 앱 번들(`apps/mobile/assets/audio/`)에는 아래 규격으로 최적화한 파일만 넣는다. 메인 세션은 오디오 추가·교체 작업을 작업 세션에 위임할 때 이 파일 경로(`.gemini/skills/audio-assets/SKILL.md`)를 함께 넘긴다.

## 종류별 표준 규격

| 종류 | 위치 | 포맷 | 인코딩 기준 | 음량 기준 | 권장 용량 상한 |
|---|---|---|---|---|---|
| 배경음 (BGM, 루프) | `assets/audio/*.m4a` | M4A (AAC) | `64k`, `44100 Hz`, 스테레오(`2ch`), `+faststart` | `-20 LUFS`, `TP -1.5 dB` | 곡당 `1.5 MB` 이하 |
| 환경음 (Ambience, 루프) | `assets/audio/*ambience*.m4a` | M4A (AAC) | `48k`, `44100 Hz`, 모노(`1ch`), `+faststart` | `-20 LUFS`, `TP -1.5 dB` | 파일당 `600 KB` 이하 |
| 짧은 효과음 (SFX, ~1초) | `assets/audio/sfx/*.wav` | WAV (PCM 16-bit) | `pcm_s16le`, `44100 Hz`, 모노(`1ch`) | 피크 `-1 dBTP` 이하 (클리핑 금지) | 파일당 `90 KB` 이하 |
| 발소리 (Footsteps, ~0.4초) | `assets/audio/footsteps/*.wav` | WAV (PCM 16-bit) | `pcm_s16le`, `44100 Hz`, 모노(`1ch`) | 피크 `-1 dBTP` 이하 (클리핑 금지) | 파일당 `40 KB` 이하 |

- **포맷 선택 원칙**:
  - 즉시 반응이 중요한 짧은 소리(1초 내외 SFX·발소리)는 디코딩 지연을 피하려고 모노 16-bit WAV를 쓴다.
  - 1.5초를 넘는 긴 효과음이나 배경음·환경음은 앱 용량을 줄이기 위해 M4A(AAC)로 인코딩한다.
  - 루프형 배경음·환경음은 끝부분이 뚝 끊기지 않게 필요 시 크로스페이드(예: 2~3초)로 이음매를 다듬은 뒤 인코딩한다.
  - SFX·발소리는 앞뒤 불필요한 무음을 잘라내 반응 지연과 파일 크기를 줄인다.

## 변환 명령 (`ffmpeg`)

원본 파일(`<원본>`)을 직접 덮어쓰지 않고 앱 폴더의 대상 파일(`<출력>`)로 변환한다.

- **배경음 (BGM, 스테레오 64k AAC + -20 LUFS 정규화)**:
  ```powershell
  ffmpeg -y -i "<원본>" -af "loudnorm=I=-20:TP=-1.5:LRA=11" -c:a aac -b:a 64k -ar 44100 -ac 2 -movflags +faststart "<출력.m4a>"
  ```
- **환경음 (Ambience, 모노 48k AAC + -20 LUFS 정규화)**:
  ```powershell
  ffmpeg -y -i "<원본>" -af "loudnorm=I=-20:TP=-1.5:LRA=11" -c:a aac -b:a 48k -ar 44100 -ac 1 -movflags +faststart "<출력.m4a>"
  ```
- **짧은 효과음·발소리 (모노 16-bit PCM WAV)**:
  ```powershell
  ffmpeg -y -i "<원본>" -c:a pcm_s16le -ar 44100 -ac 1 "<출력.wav>"
  ```
  - 이미 음량이 다듬어진 원본을 용량만 경량화할 때는 `-af "loudnorm=..."`를 생략해 기존 볼륨 밸런스를 그대로 유지한다.

## 검증 (`ffprobe`)

변환 뒤 모든 추가·변경 파일에 대해 코덱, 샘플레이트, 채널, 길이, 바이트 크기, 비트레이트를 확인한다.

```powershell
ffprobe -v error -show_entries format=bit_rate,duration,size -show_entries stream=channels,sample_rate,codec_name -of default=nw=1:nk=1 "<출력 파일>"
```

- 확인 항목:
  1. 오류가 없고 길이(`duration`)가 원본과 일치한다.
  2. 코덱·채널·샘플레이트·비트레이트가 위 표 기준에 맞는다.
  3. 파일 크기가 권장 상한 이내이며, 기존 파일 교체 시 전/후 용량(KB 또는 MB)을 보고에 적는다.

## 함께 챙길 것

- **출처·라이선스 기록**: `apps/mobile/assets/audio/CREDITS.md`에 파일 이름, 출처, 다듬은 규격(예: `-20 LUFS, AAC 64k`), 라이선스를 적는다. `sfx/`나 `footsteps/`에 넣었으면 해당 폴더의 `SOURCE.md`도 함께 갱신한다.
- **테스트 확인**: `apps/mobile/tests/lib/audio/` 아래 테스트(예: `village-bgm.spec.test.ts`의 파일 목록·`require()`·포맷 검증)를 새 파일 목록에 맞게 확인·갱신하고 통과시킨다.
- **사람 확인 항목 보고**: 음질 열화, 루프 이음매, 배경음·효과음 간 볼륨 밸런스는 테스트로 알 수 없다. 최종 보고의 **"사용자가 직접 볼 것"**에 기기에서 들어 볼 화면·상황을 반드시 적는다.
