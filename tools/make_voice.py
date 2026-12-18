"""안내 음성 파일 만들기 (이 PC에서 한 번만 실행).

규칙: 1번 음성 = edge-tts ko-KR-SunHiNeural, 속도 +0%, 높이 +0Hz,
음색 가공 없이 앞뒤 무음 자르기와 음량 맞춤(loudnorm I=-16, TP=-1.5)만 함.
만든 파일은 audio/ 폴더에 저장되고, 앱은 인터넷 없이 이 파일을 재생합니다.

실행: py tools/make_voice.py          (이미 있는 파일은 건너뜀)
      py tools/make_voice.py --force  (모두 다시 만들기)
"""
import asyncio, json, subprocess, sys, tempfile
from pathlib import Path

import edge_tts, imageio_ffmpeg

VOICE = 'ko-KR-SunHiNeural'
ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'audio'
FF = imageio_ffmpeg.get_ffmpeg_exe()

# 키 이름은 src/voice.js의 안내 규칙과 맞춰야 합니다.
CLIPS = {}
for n in range(1, 51):
    CLIPS[f'run_{n}'] = f'{n}점'                 # 이번 차례에 연속으로 친 점수
    CLIPS[f'left_{n}'] = f'{n}점 남았습니다'      # 남은 점수
for k in range(1, 5):
    CLIPS[f'turn_{k}'] = f'{k}번 선수 차례입니다'  # 이름 안내가 꺼졌거나 실패했을 때
    CLIPS[f'win_{k}'] = f'경기 종료, {k}번 선수 승리'
CLIPS.update({
    'foul': '파울, 1점 감점',
    'finishing': '마무리 3쿠션입니다',
    'finish_ok': '마무리 성공',
    'last_inning': '마지막 이닝입니다',
    'draw': '경기 종료, 무승부입니다',
    'abandoned': '경기를 중단합니다',
    'practice_success': '목표 달성',
    'practice_innings_over': '목표 이닝이 끝났습니다',
    'practice_end': '연습을 마칩니다',
    'next_inning': '다음 이닝',
    'undo': '취소',
    'test': '안내 음성 시험입니다',
    'shot_20': '20초 남았습니다',  # 이닝 제한시간 남은 시간
    'shot_10': '10초 남았습니다',
    'shot_over': '시간 초과',      # 이닝 제한시간 끝남
})


async def make(key, text, force):
    mp3 = OUT / f'{key}.mp3'
    if mp3.exists() and not force:
        return False
    with tempfile.TemporaryDirectory() as tmp:
        raw = Path(tmp) / 'raw.mp3'
        await edge_tts.Communicate(text, VOICE, rate='+0%', pitch='+0Hz').save(str(raw))
        subprocess.run(
            [FF, '-y', '-loglevel', 'error', '-i', str(raw),
             # 앞뒤 무음만 잘라냄(빠른 연속 득점 때 안내가 밀리지 않게) → 끝에 0.12초 여유 → 음량 맞춤
             '-af', 'silenceremove=start_periods=1:start_threshold=-45dB,areverse,'
                    'silenceremove=start_periods=1:start_threshold=-45dB,areverse,'
                    'apad=pad_dur=0.12,loudnorm=I=-16:TP=-1.5', '-ar', '24000', '-ac', '1', '-b:a', '48k', str(mp3)],
            check=True,
        )
    return True


async def main():
    force = '--force' in sys.argv
    OUT.mkdir(exist_ok=True)
    made = 0
    for key, text in CLIPS.items():
        if await make(key, text, force):
            made += 1
            print(f'만듦 {key}: {text}')
    (OUT / 'clips.json').write_text(json.dumps(CLIPS, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'완료: 새로 {made}개, 전체 {len(CLIPS)}개')


asyncio.run(main())
