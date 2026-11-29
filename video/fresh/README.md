# Fresh FieldNotes X edit — awaiting narration and browser access

This is preparation for the latest script, not a finished video. No fresh X-ready MP4 has been produced. The older export at `../output/fieldnotes-x-demo-SILENT-DRAFT.mp4` has no speech and uses the earlier script.

## Recording to provide

Provide **fieldnotes-voiceover.wav**, mono, 44.1 or 48 kHz. An uncompressed WAV is preferred; M4A or MP3 also works. Read the exact text in `voiceover.txt`, in one take, with no music. Aim for about 12–14 seconds, but keep a natural pace. Leave about 0.2 seconds before the first word and 0.5 seconds after the last word. Say Agent ID as “Agent eye-dee.” Ask the opening question with curiosity, pause briefly, then explain conversationally. Do not say the quotation marks or add an introduction.

> Can you get inside without using stairs? With FieldNotes, people with an Agent ID can claim a task, check the entrance, and record proof of their report.

The edit must be timed to the actual recording. `source/captions-guide.srt` and `source/timeline.json` contain provisional timing only. They are not claimed to be synchronized with a voice.

## Fresh browser recording

The app source currently calls its entrance sample **Find the step-free library entrance**. To use the requested title without changing the product for a video, publish **Check an accessible entrance** through the real demo curator form. Suggested instructions: “Sample task: check the public entrance for stairs and any step-free alternative. Stay in public areas. Record what you observe. Share the original report privately with the curator.”

Run `npm run review` from the project root and open its printed **Offline demo** file URL. Use the actual app and keep its **Demo · sample board** label readable in the edit. Record the new task’s real controls in this order:

1. Show **Check an accessible entrance** with the opening question.
2. Click **Claim sample task ↗**; show **Claimed**.
3. Select `assets/entrance-check.txt`, containing “Three steps at the main entrance.”
4. Click **Review evidence submission →**, then **Record hash · demo**.
5. Hold on **Awaiting review**. No wallet or on-chain receipt is implied.
6. Hold the two-line FieldNotes end card until the narration has finished.

The current timeline retains old crop coordinates as placeholders. It is explicitly marked PREPARATION, and the renderer refuses to use it until fresh footage/crops are supplied. The existing renderer in `../source/render.py` is a screenshot-based editor; it is not a replacement for the newly requested real browser screen recording. Continuous footage must be captured and edited when browser access returns.

## Available tooling and checks

FFmpeg, FFprobe, Pillow and Playwright are present. Runway is authenticated but the current Free workspace exposes no speech models. A second voice service, HeyGen, was discovered and suggested for connection; it is not connected in this session. No user voice or entrance clip was found. No suitable licensed local neural voice/model is installed. Browser recovery failed with both `Sky Computer Use native pipe startup failed` and `The browser access host is unavailable`. Earlier direct browser launches were also blocked by the sandbox. No voice was generated, and no audio listening or fresh browser-video verification can honestly be reported.

The older renderer now requires `--voice` plus a recording-aligned `--captions` file for a narrated export. A silent render requires `--silent-draft` and a filename containing DRAFT. It verifies AAC audio is present when narration is supplied. These safeguards prevent another silent file from being handed off as a final video.

Once speech and fresh screen footage are available, finish the edit at 1080 × 1350, 30 fps, H.264/yuv420p and AAC; use no music. Listen to the entire exported MP4, verify the exact words and caption timing, inspect at 360 px display width, and probe the actual audio/video streams before delivery. This remains required work, not a passed check.
