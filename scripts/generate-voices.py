"""Install edge-tts and ffmpeg, then run this file. Resume by content hash."""
import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import threading
import time

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/audio/voices'
EDGE_TTS = [shutil.which('edge-tts')] if shutil.which('edge-tts') else [sys.executable, '-m', 'edge_tts']
PLATFORM_KINDS = {'platform', 'inner', 'uchimawari-platform'}


def generate(key, text, voice, target):
    with tempfile.TemporaryDirectory(dir=OUT) as tmp:
        raw = Path(tmp) / 'voice.mp3'
        opus = Path(tmp) / 'voice.opus'
        for attempt in range(4):
            try:
                subprocess.run([*EDGE_TTS, '--voice', voice, '--text', text,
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
    jobs = []
    by_digest = {}
    for cached_key, cached_digest in cache.items():
        cached_path = OUT / (cached_key + '.opus')
        if cached_path.exists() and b'OpusHead' in cached_path.read_bytes()[:100]:
            by_digest.setdefault(cached_digest, cached_path)
    lock = threading.Lock()

    def save_entry(key, digest):
        with lock:
            cache[key] = digest
            staging = index.with_suffix('.tmp')
            staging.write_text(json.dumps(cache, indent=2, sort_keys=True) + '\n')
            staging.replace(index)

    for code, lines in scripts.items():
        for kind, text in lines.items():
            count += 1
            voice = 'ja-JP-' + ('Keita' if kind in PLATFORM_KINDS else 'Nanami') + 'Neural'
            key = f'{code}-{kind}'
            target = OUT / (key + '.opus')
            digest = hashlib.sha256((voice + text).encode()).hexdigest()
            if target.exists() and cache.get(key) == digest and (args.check or not args.force):
                if b'OpusHead' in target.read_bytes()[:100]:
                    continue
            if args.check:
                raise SystemExit(f'Missing, stale or invalid clip {key}')
            if not args.force and digest in by_digest:
                shutil.copy2(by_digest[digest], target)
                save_entry(key, digest)
                print(f'{key} (reused)', flush=True)
                continue
            jobs.append((key, text, voice, target, digest))

    if jobs:
        with ThreadPoolExecutor(max_workers=4) as pool:
            futures = {
                pool.submit(generate, key, text, voice, target): (key, target, digest)
                for key, text, voice, target, digest in jobs
            }
            for future in as_completed(futures):
                key, target, digest = futures[future]
                future.result()
                save_entry(key, digest)
                with lock:
                    by_digest.setdefault(digest, target)
    print(f'{count} clips ready')


if __name__ == '__main__':
    main()
