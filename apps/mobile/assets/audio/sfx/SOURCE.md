# 로비 효과음 출처

`C:\WriteLoop-asset\소리\효과음\작업\build-lobby-sfx.mjs`로 만든다(`node build-lobby-sfx.mjs ../../발소리/pack2_footsteps ../out`). 44.1kHz 16비트 모노 WAV.

| 파일 | 만든 방법 |
|---|---|
| `door-open.wav` (0.70초) | 합성. 걸쇠 딸깍 두 번(짧은 잡음 + 2.3·3.55·5.2kHz 금속 울림), 0.09초부터 짧은 삐걱(초당 55→125번 마찰 펄스를 나무 울림 620·1240·1950·2900Hz에 넣음), 문이 움직이는 낮은 바람 |
| `door-close.wav` (0.55초) | 발소리 팩 `wood/FSPWood_Run_03`(나무를 세게 디딘 소리)을 0.72배로 낮고 느리게 + 78·150·430Hz 낮은 울림 + 걸쇠 |
| `stairs-up.wav` (0.90초) | 발소리 팩 `woodstairs/FSPWoodStrs_Walk_03·06·01`을 0.25초 간격으로 이음 |
| `stairs-down.wav` (0.82초) | 같은 폴더 `Walk_04·03·06`을 0.21초 간격으로 이음. `Walk_05`는 찌걱거림(되풀이 펄스)이 재여 뺐다 |
| `curtain-close.wav`·`curtain-open.wav` (0.60초) | 합성. 대역을 거른 잡음의 '쉭'(닫기 2.8→1.5kHz, 열기 1.5→2.7kHz) + 고리가 봉을 스치는 작은 금속 소리 여섯 번 |

크기는 RMS 문 열기 -24, 문 닫기 -21, 계단 -23, 커튼 -27dBFS(소리가 나는 부분만 잼). 앱에서 0.7을 곱한다.
