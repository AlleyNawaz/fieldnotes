# FieldNotes · 15-second X video

`output/fieldnotes-x-demo-SILENT-DRAFT.mp4` is an older **silent draft**, using the previous script. It does not fulfill the current narrated-video request. The fresh preparation is in [fresh/README.md](fresh/README.md). It has no narration, music or audio track. It is 15.00 seconds, 1080 × 1350 (4:5), 30 fps, H.264/yuv420p, with burned-in captions. `output/fieldnotes-x-demo.srt` contains the same text and timing.

Fallback: no entrance clip or user voice recording was supplied, so the film opens on the actual entrance task and uses timed captions without narration; the connected Runway plan did not enable speech generation. No voice imitation or unconfirmed voice licence was used.

## What is real

The app and contract were inspected before capture. The source task is **Find the step-free library entrance**, task 2 in the current demo. The observed actions are **Claim sample task ↗**, file selection, **Review evidence submission →**, **Record hash · demo**, then **Awaiting review**. The original evidence is privately shared with a curator in live use; only its Keccak-256 hash is recorded on-chain. The contract checks Agent ID on the signing address for claims and evidence submissions. This video shows the local demo, not a real transaction or real Agent ID verification.

The five source images are full-page native Brave DevTools screenshots of the running self-contained build produced by `npm run review`. The original app was used without changing its source, labels, states or badges. Browser-console DOM events invoked its actual controls after native accessibility clicks proved unreliable in the emulated viewport. The file was assigned through the real file input and its change event; the app computed its hash. The edit crops and scales those screenshots, retains the original app header/demo label, and adds editorial pointer/click markers at the actual action buttons. It is a screenshot-based edit, not continuous realtime screen-recording footage. No interface was recreated as a mockup.

The sample file is `assets/entrance-check.txt`, exactly 81 bytes:

> Three steps at the main entrance. Check the side entrance for a step-free route.

Its browser digest and CLI digest matched: `0xb4e8ee981cb4326d03e991a301cd7d98679d69923cd242798d98b4a4bc890d28`. `captures/manifest.json` records the captured state and source image hashes. The on-screen report excerpt reads those same words. The final on-screen state is **Awaiting review**, not Accepted.

## Edit and render

All video work is isolated in this directory. Existing app code and root dependencies were not changed for the video.

Requirements: Python 3 with Pillow, FFmpeg and FFprobe on PATH. On this machine these were already installed. From the FieldNotes project root:

```sh
python3 video/source/render.py --silent-draft
```

For an isolated Python install:

```sh
python3 -m venv video/.venv
video/.venv/bin/python -m pip install -r video/requirements.txt
video/.venv/bin/python video/source/render.py --silent-draft
```

Edit `source/timeline.json` to change cuts, crops, cursor markers, caption times or the end-card timing. Crop coordinates are original source-image pixels. The script is kept exact and validated against the combined caption text; each caption has at most two lines. Fonts default to macOS Arial/Arial Bold and are not redistributed. For another platform, point `VIDEO_FONT_REGULAR` and `VIDEO_FONT_BOLD` at installed TrueType fonts. Rendering was actually run here, and the MP4 was decoded and played to the end in Brave.

The end card is held from 12.5 to 15 seconds and contains only:

FieldNotes  
Built for the Agent ID Hackathon

## Add your voice

Exact approved English script:

“A map can show you the entrance. But can you get in? With FieldNotes, Agent ID holders claim a task, check it in person, and record the report’s fingerprint on-chain.”

Read conversationally. Pause briefly after “entrance.” Give “can you get in?” a little emphasis. Pronounce Agent ID as “Agent eye-dee.” The supplied SRT is a timing guide for that read; because this version has no narration, those timings are **not claimed as alignment to a rendered voice**.

Record your own read or use audio you have permission to publish. If its phrasing differs from the guide, copy and retime the SRT to match your recording, retaining the exact text. Then run:

```sh
python3 video/source/render.py \
  --voice /absolute/path/to/your-recording.wav \
  --captions /absolute/path/to/retimed-captions.srt \
  --output video/output/fieldnotes-x-demo-narrated.mp4
```

If you follow the existing timings, omit `--captions`. The renderer uses the recording at its original speed, applies a gentle 70 Hz high-pass and loudness/true-peak normalization, and encodes AAC at 48 kHz / 192 kbps. If needed, it moves the end card after any retimed captions and extends the final hold to fit the full recording instead of cutting off or speeding up the voice. Review synchronization after adding any recording. This audio branch has not been tested with a human narration file because none was supplied.

## Optional browser recapture

Existing screenshots are included; Playwright is unnecessary for re-rendering the delivered film. To recapture the actual app on a machine that can launch browsers:

```sh
npm run review
npm install --prefix video
cd video
npx playwright install chromium
cd ..
node video/source/capture.mjs
python3 video/source/render.py --silent-draft
```

`capture.mjs` verifies demo mode before acting. It uses real Playwright button clicks and `setInputFiles`, never connects a wallet, and updates crop coordinates from the resulting DOM geometry. Review cursor marker locations after changing the app layout. Pass a self-contained demo file URL as the first argument if needed; `BROWSER_EXECUTABLE` can select a compatible installed Chromium browser.

This environment could not bind a localhost port (`listen EPERM`), had no downloaded Playwright browser, and blocked direct headless Brave launch. Native Brave capture was the successful recovery. The optional Playwright source passes a syntax check, but its complete run remains unverified in this sandbox. The actual screenshot edit and FFmpeg render are verified.

## Verification

- Export probed as 1080 × 1350, H.264/yuv420p, 30/1 fps, 450 frames, exactly 15.000 seconds, with no audio stream.
- Full MP4 decoded successfully with FFmpeg. No unexpected black segments were detected.
- Exact caption text is checked by the render script; SRT uses the same cues burned into the video.
- Opening, claim, evidence/review and submitted frames were inspected. Button text, filename, demo label and captions remain separate and readable at the 360 px mobile review size.
- Native Brave playback ran from the start to the 15-second end card. The player reported successful completion and the final card showed only the two approved lines.
- No narration was rendered, so voice naturalness, accent and audio-caption alignment are not verified. No audio is silently substituted or implied.
- No faces, plates, personal evidence, real wallet addresses or pairing information appear. No mainnet interaction, hosting, publishing or X upload was performed.

Open `review.html` to watch the exported MP4 locally. `output/contact-sheet.png` is a quick visual reference. The source archive contains the older silent draft MP4/SRT, exact script, native captures, sample report, timeline and render/capture source.
