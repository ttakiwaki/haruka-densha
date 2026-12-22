"""Install edge-tts and ffmpeg, then run this file. Resume by content hash."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/audio/voices'


def generate(key, text, voice, target):
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        raw = Path(tmp) / 'voice.mp3'
        opus = Path(tmp) / 'voice.opus'
        for attempt in range(4):
            try:
                subprocess.run(['edge-tts', '--voice', voice, '--text', text,
                                '--write-media', raw], check=True, timeout=55)
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-ac', '1',
                                '-c:a', 'libopus', '-b:a', '40k', '-application', 'voip',
                                opus], check=True)
                opus.replace(target)
                print(key, flush=True)
                return
            except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
                if attempt == 3:
                    raise
                time.sleep(2 ** (attempt + 1))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--check', action='store_true', help='offline cache validation')
    parser.add_argument('--force', action='store_true')
    args = parser.parse_args()
    scripts = json.loads((ROOT / 'data/announcements.json').read_text('utf-8'))
    OUT.mkdir(parents=True, exist_ok=True)
    index = OUT / 'manifest.json'
    cache = json.loads(index.read_text()) if index.exists() else {}
    count = 0
    for code, lines in scripts.items():
        for kind, text in lines.items():
            count += 1
            voice = 'ja-JP-' + ('Keita' if kind in ('platform', 'inner') else 'Nanami') + 'Neural'
            key = f'{code}-{kind}'
            target = OUT / (key + '.opus')
            digest = hashlib.sha256((voice + text).encode()).hexdigest()
            if target.exists() and cache.get(key) == digest and (args.check or not args.force):
                if b'OpusHead' in target.read_bytes()[:100]:
                    continue
            if args.check:
                raise SystemExit(f'Missing, stale or invalid clip {key}')
            generate(key, text, voice, target)
            cache[key] = digest
            staging = index.with_suffix('.tmp')
            staging.write_text(json.dumps(cache, indent=2, sort_keys=True) + '\n')
            staging.replace(index)
    print(f'{count} clips ready')


if __name__ == '__main__':
    main()
