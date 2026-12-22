# Phase 5 audio references

The Japanese scripts in announcements.json cover the clockwise service. Each station has a next-stop and approach cue for Nanami and a platform closing warning for Keita. Tokyo, Kanda and Akihabara add inner-track warnings for the short reverse service. The three share the same left door side in both directions. No other reverse trip is implemented.

These are edited simulator scripts. No complete official late-2026 transcript or platform-by-platform set of recordings was verified. The scripts omit English, general etiquette messages and rotating destination introductions. They list announced transfers selectively, so they are unsuitable as a full interchange directory.

- Checked Japanese phrasing and transfer names against the [DenDen-lab transcription](https://denden-lab.com/yamanote-line-announce/) and [E235 recording notes](https://substation.blog.fc2.com/?cat=1). [Teichiku's older JR East audio catalogue](https://www.teichiku.co.jp/JReast/cd25530.html) also illustrates the repeated name and door side pattern.
- Checked [door sides](https://origuchi.webtool-japan.com/stations/yamanote-list) against the transcript. Where sources disagree, use the platform guides for [Harajuku 2](https://www.sakunori.tokyo.jp/entry/harajuku.yamanote2), [Shinagawa 3](https://www.sakunori.tokyo.jp/entry/shinagawa2yamanote) and [Ōsaki 3](https://www.sakunori.tokyo.jp/entry/oosaki.yamanote.34), all left. See [JR East's change to Shinagawa](https://www.jreast.co.jp/press/2021/tokyo/20210914_to01.pdf).
- Platform numbers follow the compiled route and preview, with [Takanawa Gateway platform 2](https://josyaichiannai.net/2020/03/takanawagateway12.php) filling the missing OSM number. The [closing warning pattern](https://www.asahi-net.or.jp/~eg6f-tkhs/tetu/JRmelody.htm) and the requested まもなく approach cue are standardized templates. Actual variants and whether every approach uses a separate announcement are unconfirmed.
- [JRE-IKST-010 variants](https://w.atwiki.jp/traininformation/pages/140.html) and [Glorious Gateway](https://w.atwiki.jp/tanosimi/pages/71.html) provide context. The project selects one standard piano arrangement and six local cues per AGENTS.md. The synthesized scores are approximations without note-by-note verification. For an alternate recording, put JY02.ogg, for example, under public/audio/overrides and add "JY02" to the JSON array in index.json. Rebuild for production.
- The PWM carrier, switching thresholds, loudness, whistle partials, axle geometry, rail joints and impulse responses are estimates. [VVVF reference](https://vvvfdb.stars.ne.jp/vvvf_data/tokyu.html) discusses related SiC carrier settings. Covered sections approximate walls and generic bridges approximate steel spans. The three reverse preview stops use left platforms. Phase 6 clockwise platforms follow the side in the PA scripts.

## Regeneration

The game plays bundled audio locally. With ffmpeg including libopus and a Python virtual environment on PATH, run the following. Generation sends changed Japanese lines to the free Edge service. The offline check only inspects cache keys and Opus headers. Playwright tests actual browser decoding.

```sh
python3 -m pip install edge-tts
python3 scripts/generate-voices.py
python3 scripts/generate-voices.py --check
```

Click or press a key to activate sound. Hold H for the electronic horn or J for the AW-5 approximation. M toggles mute. To hear the full starting melody and warning stay at rest for about 16 seconds before powering up. Intermediate stops use the dwell countdown. Speech and music use real time, so a later cue can interrupt playback during accelerated testing.
