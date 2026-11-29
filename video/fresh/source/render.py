#!/usr/bin/env python3
"""Render the narrated FieldNotes X demo MP4 from fresh mobile browser captures."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import subprocess
from PIL import Image, ImageDraw, ImageFont

FRESH_ROOT = Path(__file__).resolve().parents[1]
VIDEO_ROOT = FRESH_ROOT.parent
PAPER = '#f7f7f0'
FOREST = '#234f3b'
INK = '#193e31'
MUTED = '#58685f'
LINE = '#d2d9ce'
BOLD = os.environ.get('VIDEO_FONT_BOLD', '/System/Library/Fonts/Supplemental/Arial Bold.ttf')
REGULAR = os.environ.get('VIDEO_FONT_REGULAR', '/System/Library/Fonts/Supplemental/Arial.ttf')


def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REGULAR, size)


def centered(draw, text, y, f, fill=INK, spacing=12):
    box = draw.multiline_textbbox((0, 0), text, font=f, spacing=spacing, align='center')
    x = (1080 - (box[2] - box[0])) / 2
    draw.multiline_text((x, y - box[1]), text, font=f, fill=fill, spacing=spacing, align='center')


def stamp(seconds):
    ms = round(seconds * 1000)
    return f'{ms // 3600000:02}:{ms // 60000 % 60:02}:{ms // 1000 % 60:02},{ms % 1000:03}'


def write_srt(cues, target):
    body = '\n\n'.join(
        f'{i}\n{stamp(c["start"])} --> {stamp(c["end"])}\n{c["text"]}'
        for i, c in enumerate(cues, 1)
    ) + '\n'
    target.write_text(body, encoding='utf-8')


def load_srt(path):
    def seconds(value):
        h, m, s = re.split('[:,]', value)[:3]
        return int(h) * 3600 + int(m) * 60 + int(s) + int(value[-3:]) / 1000

    cues = []
    for block in re.split(r'\n\s*\n', path.read_text(encoding='utf-8').strip()):
        lines = block.splitlines()
        start, end = lines[1].split(' --> ')
        cues.append({'start': seconds(start), 'end': seconds(end), 'text': '\n'.join(lines[2:])})
    return cues


def probe(path):
    return json.loads(
        subprocess.check_output(['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(path)])
    )


def prepare_shot(shot, captures, header, header_y):
    frame = Image.new('RGB', (1080, 1350), PAPER)
    frame.paste(header, (0, header_y))
    im = captures[shot['capture']].crop(tuple(shot['crop']))
    target_w = shot.get('width', 984)
    if im.width != target_w:
        im = im.resize((target_w, round(im.height * target_w / im.width)), Image.Resampling.LANCZOS)
    frame.paste(im, (shot.get('x', (1080 - im.width) // 2), shot['y']))
    if shot.get('report'):
        d = ImageDraw.Draw(frame)
        divider_y = shot['y'] + im.height + 28
        d.line((72, divider_y, 1008, divider_y), fill=LINE, width=2)
        report_path = FRESH_ROOT / shot.get('reportFile', 'assets/entrance-check.txt')
        report_text = report_path.read_text(encoding='utf-8').strip()
        d.text((76, divider_y + 24), 'Submitted report (entrance-check.txt):', font=font(24, bold=True), fill=MUTED)
        d.multiline_text((76, divider_y + 62), f'“{report_text}”', font=font(34), fill=INK, spacing=12)
    return frame


def pointer(frame, item, t):
    duration = item['at'] - item['start']
    progress = max(0.0, min(1.0, (t - item['start']) / duration))
    ease = 1 - (1 - progress) ** 3
    x = item['from'][0] + (item['to'][0] - item['from'][0]) * ease
    y = item['from'][1] + (item['to'][1] - item['from'][1]) * ease
    d = ImageDraw.Draw(frame)
    if t >= item['at']:
        r = 17 + 30 * (t - item['at']) / max(0.01, item['end'] - item['at'])
        d.ellipse((x - r, y - r, x + r, y + r), outline=FOREST, width=3)
    points = [
        (x, y),
        (x + 3, y + 37),
        (x + 12, y + 27),
        (x + 22, y + 43),
        (x + 29, y + 39),
        (x + 20, y + 24),
        (x + 34, y + 21),
    ]
    d.polygon(points, fill=PAPER, outline=INK, width=2)


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--timeline', type=Path, default=FRESH_ROOT / 'source/timeline.json')
    p.add_argument('--captions', type=Path, default=FRESH_ROOT / 'source/captions.srt')
    p.add_argument('--voice', type=Path, default=FRESH_ROOT / 'assets/fieldnotes-voiceover.wav')
    p.add_argument('--capture-dir', type=Path, default=FRESH_ROOT / 'captures')
    p.add_argument('--output', type=Path, default=VIDEO_ROOT / 'output/fieldnotes-x-demo.mp4')
    args = p.parse_args()

    timeline = json.loads(args.timeline.read_text(encoding='utf-8'))
    if timeline.get('status', '').startswith('PREPARATION'):
        raise SystemExit('Timeline is marked PREPARATION ONLY.')

    info = probe(args.voice)
    if not any(s['codec_type'] == 'audio' for s in info['streams']):
        raise SystemExit('The voice file has no audio stream.')

    cues = load_srt(args.captions) if args.captions else timeline['captions']
    text = ' '.join(c['text'].replace('\n', ' ') for c in cues)
    if text != timeline['script']:
        raise SystemExit(f'Captions mismatch script:\n{text}\nvs\n{timeline["script"]}')
    if any(len(c['text'].splitlines()) > 2 for c in cues):
        raise SystemExit('Use at most two caption lines.')

    timeline['endCardStart'] = max(timeline['endCardStart'], max(c['end'] for c in cues) + 0.20)
    timeline['shots'][-1]['end'] = timeline['endCardStart']
    duration = max(timeline['duration'], float(info['format']['duration']) + 0.3, timeline['endCardStart'] + 2.0)

    fps = timeline['fps']
    frames = math.ceil(duration * fps)
    duration = frames / fps

    args.output.parent.mkdir(parents=True, exist_ok=True)
    write_srt(cues, args.output.with_suffix('.srt'))
    (args.output.parent / 'voiceover.txt').write_text(timeline['script'] + '\n', encoding='utf-8')

    captures = {s['capture']: Image.open(args.capture_dir / s['capture']).convert('RGB') for s in timeline['shots']}
    h_crop = tuple(timeline.get('headerCrop', [0, 0, captures['01-open.png'].width, 207]))
    header = captures['01-open.png'].crop(h_crop)
    if header.width != 1080:
        header = header.resize((1080, round(header.height * 1080 / header.width)), Image.Resampling.LANCZOS)

    header_y = timeline.get('headerY', 20)
    shots = {s['id']: prepare_shot(s, captures, header, header_y) for s in timeline['shots']}

    end = Image.new('RGB', (1080, 1350), FOREST)
    draw = ImageDraw.Draw(end)
    centered(draw, 'FieldNotes', 555, font(112, True), PAPER)
    centered(draw, 'Built for the Agent ID Hackathon', 715, font(43), PAPER)

    cmd = [
        'ffmpeg', '-y', '-hide_banner', '-loglevel', 'warning',
        '-f', 'rawvideo', '-pixel_format', 'rgb24', '-video_size', '1080x1350',
        '-framerate', str(fps), '-i', 'pipe:0',
        '-i', str(args.voice),
        '-map', '0:v:0', '-map', '1:a:0',
        '-af', 'highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=7,apad',
        '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
        '-vf', 'scale=out_color_matrix=bt709',
        '-c:v', 'libx264', '-preset', 'slow', '-crf', '18',
        '-pix_fmt', 'yuv420p',
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709',
        '-movflags', '+faststart',
        '-t', str(duration),
        '-metadata', 'title=FieldNotes | Agent ID Hackathon',
        '-metadata', 'comment=Narrated FieldNotes local demo capture',
        str(args.output),
    ]

    process = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    thumb_frames = {0, 140, 215, 225, 290, 313, 346, 360, 420}
    thumbs = []
    cap_y = timeline.get('captionY', 252)
    cap_size = timeline.get('captionSize', 52)
    try:
        for n in range(frames):
            t = n / fps
            if t >= timeline['endCardStart']:
                frame = end.copy()
            else:
                shot = next(s for s in timeline['shots'] if s['start'] <= t < s['end'])
                frame = shots[shot['id']].copy()
                for c in cues:
                    if c['start'] <= t < c['end']:
                        centered(ImageDraw.Draw(frame), c['text'], cap_y, font(cap_size, True), FOREST)
                for click in timeline['clicks']:
                    if click['start'] <= t < click['end']:
                        pointer(frame, click, t)
            if n in thumb_frames:
                thumb_dir = FRESH_ROOT / 'output'
                thumb_dir.mkdir(parents=True, exist_ok=True)
                frame.save(thumb_dir / f'frame-{n:03}.png')
                thumb = frame.copy()
                thumb.thumbnail((270, 338))
                thumbs.append((n, thumb))
            process.stdin.write(frame.tobytes())
    finally:
        process.stdin.close()

    if process.wait() != 0:
        raise SystemExit('FFmpeg render failed')

    cols = 4
    rows = math.ceil(len(thumbs) / cols)
    sheet = Image.new('RGB', (270 * cols, 376 * rows), PAPER)
    d = ImageDraw.Draw(sheet)
    for i, (n, thumb) in enumerate(thumbs):
        x = (i % cols) * 270
        y = (i // cols) * 376
        sheet.paste(thumb, (x, y))
        d.text((x + 12, y + 342), f'{n / fps:.1f}s', font=font(18), fill=INK)
    sheet.save(FRESH_ROOT / 'output/contact-sheet.png')

    actual = probe(args.output)
    video = next(s for s in actual['streams'] if s['codec_type'] == 'video')
    audio = next((s for s in actual['streams'] if s['codec_type'] == 'audio'), None)
    assert (video['width'], video['height'], video['r_frame_rate'], video['codec_name']) == (1080, 1350, '30/1', 'h264')
    assert abs(float(actual['format']['duration']) - duration) < 0.04
    assert audio and audio.get('codec_name') == 'aac'

    report = {
        'duration': duration,
        'frames': frames,
        'video': {k: video.get(k) for k in ['width', 'height', 'r_frame_rate', 'codec_name', 'pix_fmt', 'nb_frames']},
        'audio': {k: audio.get(k) for k in ['codec_name', 'sample_rate', 'channels', 'bit_rate']},
        'narration': True,
        'voiceSource': 'Local macOS AVSpeechSynthesizer neural voice (Martha, en-GB) converted to 48 kHz mono WAV',
        'captureSource': 'Fresh headless Brave mobile viewport (360x1000 @ 3x) of self-contained demo app with real Curator Tools task creation and interactions',
        'bytes': args.output.stat().st_size,
        'output': str(args.output),
    }
    (FRESH_ROOT / 'output/render-report.json').write_text(json.dumps(report, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(report, indent=2))


if __name__ == '__main__':
    main()
