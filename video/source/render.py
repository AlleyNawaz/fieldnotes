#!/usr/bin/env python3
"""Edit real browser screenshots into the FieldNotes social master.
No app text, states or badges are reconstructed. Crop positions are source pixels.
"""
import argparse
import json
import math
import os
from pathlib import Path
import re
import subprocess
import sys
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
PAPER = '#f7f7f0'
FOREST = '#234f3b'
INK = '#193e31'
MUTED = '#58685f'
BOLD = os.environ.get('VIDEO_FONT_BOLD', '/System/Library/Fonts/Supplemental/Arial Bold.ttf')
REGULAR = os.environ.get('VIDEO_FONT_REGULAR', '/System/Library/Fonts/Supplemental/Arial.ttf')

def font(size, bold=False):
    return ImageFont.truetype(BOLD if bold else REGULAR, size)

def centered(draw, text, y, f, fill=INK, spacing=12):
    box = draw.multiline_textbbox((0, 0), text, font=f, spacing=spacing, align='center')
    x = (1080 - (box[2]-box[0])) / 2
    draw.multiline_text((x, y-box[1]), text, font=f, fill=fill, spacing=spacing, align='center')

def stamp(seconds):
    ms=round(seconds*1000)
    return f'{ms//3600000:02}:{ms//60000%60:02}:{ms//1000%60:02},{ms%1000:03}'

def write_srt(cues, target):
    target.write_text('\n\n'.join(f'{i}\n{stamp(c["start"])} --> {stamp(c["end"])}\n{c["text"]}' for i,c in enumerate(cues,1))+'\n', encoding='utf-8')

def load_srt(path):
    def seconds(value):
        h,m,s=re.split('[:,]',value)[:3]
        return int(h)*3600+int(m)*60+int(s)+int(value[-3:])/1000
    cues=[]
    for block in re.split(r'\n\s*\n',path.read_text().strip()):
        lines=block.splitlines(); start,end=lines[1].split(' --> ')
        cues.append({'start':seconds(start),'end':seconds(end),'text':'\n'.join(lines[2:])})
    return cues

def probe(path):
    return json.loads(subprocess.check_output(['ffprobe','-v','error','-show_format','-show_streams','-of','json',str(path)]))

def prepare_shot(shot, captures, header):
    frame=Image.new('RGB',(1080,1350),PAPER)
    frame.paste(header,(60,24))
    im=captures[shot['capture']].crop(tuple(shot['crop']))
    im=im.resize((960,round(im.height*960/im.width)),Image.Resampling.LANCZOS)
    frame.paste(im,(60,shot['y']))
    if shot.get('report'):
        d=ImageDraw.Draw(frame)
        d.line((85,1065,995,1065),fill='#d2d9ce',width=2)
        # The filename is already visible in the genuine app crop.
        text='Three steps at the main entrance.\nCheck the side entrance for a\nstep-free route.'
        d.multiline_text((88,1100),text,font=font(32),fill=INK,spacing=12)
    return frame

def pointer(frame, item, t):
    duration=item['at']-item['start']
    progress=max(0,min(1,(t-item['start'])/duration))
    ease=1-(1-progress)**3
    x=item['from'][0]+(item['to'][0]-item['from'][0])*ease
    y=item['from'][1]+(item['to'][1]-item['from'][1])*ease
    d=ImageDraw.Draw(frame)
    if t>=item['at']:
        r=17+30*(t-item['at'])/max(.01,item['end']-item['at'])
        d.ellipse((x-r,y-r,x+r,y+r),outline=FOREST,width=3)
    points=[(x,y),(x+3,y+37),(x+12,y+27),(x+22,y+43),(x+29,y+39),(x+20,y+24),(x+34,y+21)]
    d.polygon(points,fill=PAPER,outline=INK,width=2)

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--timeline',type=Path,default=ROOT/'source/timeline.json')
    p.add_argument('--captions',type=Path,help='Use a retimed SRT for your own narration')
    p.add_argument('--voice',type=Path,help='A recording you own or have permission to publish. Never time-stretched.')
    p.add_argument('--capture-dir',type=Path,default=ROOT/'captures')
    p.add_argument('--silent-draft',action='store_true',help='Explicitly allow a silent DRAFT export.')
    p.add_argument('--output',type=Path)
    args=p.parse_args()
    if not args.voice and not args.silent_draft:
        p.error('Narration is required. Supply --voice, or explicitly use --silent-draft.')
    if args.voice and args.silent_draft:
        p.error('Choose narration or a silent draft.')
    if args.voice and not args.captions:
        p.error('Supply --captions aligned to the actual recording; guide timings are not voice alignment.')
    args.output=args.output or ROOT/'output'/('fieldnotes-x-demo.mp4' if args.voice else 'fieldnotes-x-demo-SILENT-DRAFT.mp4')
    if not args.voice and 'draft' not in args.output.stem.lower():
        p.error('A silent export must include DRAFT in its filename.')
    timeline=json.loads(args.timeline.read_text())
    if timeline.get('status','').startswith('PREPARATION'):
        p.error('This edit awaits fresh captures. Do not render stale footage with the new script.')
    cues=load_srt(args.captions) if args.captions else timeline['captions']
    text=' '.join(c['text'].replace('\n',' ') for c in cues)
    if text!=timeline['script']:
        raise SystemExit('Captions must match the exact approved voiceover script.')
    if any(len(c['text'].splitlines())>2 for c in cues):
        raise SystemExit('Use at most two caption lines.')
    duration=timeline['duration']
    if args.voice:
        info=probe(args.voice)
        if not any(s['codec_type']=='audio' for s in info['streams']):
            raise SystemExit('The voice file has no audio stream.')
        timeline['endCardStart']=max(timeline['endCardStart'],max(c['end'] for c in cues)+.15)
        timeline['shots'][-1]['end']=timeline['endCardStart']
        duration=max(duration,float(info['format']['duration'])+.3,timeline['endCardStart']+2.5)
    fps=timeline['fps']; frames=math.ceil(duration*fps); duration=frames/fps
    args.output.parent.mkdir(parents=True,exist_ok=True)
    write_srt(cues,args.output.with_suffix('.srt'))
    (args.output.parent/'voiceover.txt').write_text(timeline['script']+'\n',encoding='utf-8')
    captures={s['capture']:Image.open(args.capture_dir/s['capture']).convert('RGB') for s in timeline['shots']}
    header=captures['01-open.png'].crop((0,0,720,136)).resize((960,181),Image.Resampling.LANCZOS)
    shots={s['id']:prepare_shot(s,captures,header) for s in timeline['shots']}
    end=Image.new('RGB',(1080,1350),FOREST)
    draw=ImageDraw.Draw(end)
    centered(draw,'FieldNotes',555,font(112,True),PAPER)
    centered(draw,'Built for the Agent ID Hackathon',715,font(43),PAPER)
    cmd=['ffmpeg','-y','-hide_banner','-loglevel','warning','-f','rawvideo','-pixel_format','rgb24','-video_size','1080x1350','-framerate',str(fps),'-i','pipe:0']
    if args.voice:
        cmd+=['-i',str(args.voice),'-map','0:v:0','-map','1:a:0','-af','highpass=f=70,loudnorm=I=-16:TP=-1.5:LRA=7,apad','-c:a','aac','-b:a','192k','-ar','48000']
    else: cmd+=['-an']
    cmd+=['-vf','scale=out_color_matrix=bt709','-c:v','libx264','-preset','slow','-crf','18','-pix_fmt','yuv420p','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-movflags','+faststart','-t',str(duration),'-metadata','title=FieldNotes | Agent ID Hackathon','-metadata','comment='+('User-supplied narration' if args.voice else 'Caption-only local demo; no narration'),str(args.output)]
    process=subprocess.Popen(cmd,stdin=subprocess.PIPE)
    thumb_frames={0,90,150,180,225,285,330,420}
    thumbs=[]
    try:
        for n in range(frames):
            t=n/fps
            if t>=timeline['endCardStart']: frame=end.copy()
            else:
                shot=next(s for s in timeline['shots'] if s['start']<=t<s['end'])
                frame=shots[shot['id']].copy()
                for c in cues:
                    if c['start']<=t<c['end']:
                        centered(ImageDraw.Draw(frame),c['text'],235,font(54,True),FOREST)
                for click in timeline['clicks']:
                    if click['start']<=t<click['end']: pointer(frame,click,t)
            if n in thumb_frames:
                frame.save(args.output.parent/f'frame-{n:03}.png')
                thumb=frame.copy();thumb.thumbnail((270,338));thumbs.append((n,thumb))
            process.stdin.write(frame.tobytes())
    finally:
        process.stdin.close()
    if process.wait()!=0: raise SystemExit('FFmpeg render failed')
    sheet=Image.new('RGB',(270*4,376*2),PAPER);d=ImageDraw.Draw(sheet)
    for i,(n,thumb) in enumerate(thumbs):
        x=(i%4)*270;y=(i//4)*376;sheet.paste(thumb,(x,y));d.text((x+12,y+342),f'{n/fps:.1f}s',font=font(18),fill=INK)
    sheet.save(args.output.parent/'contact-sheet.png')
    actual=probe(args.output)
    video=next(s for s in actual['streams'] if s['codec_type']=='video')
    assert (video['width'],video['height'],video['r_frame_rate'],video['codec_name'])==(1080,1350,'30/1','h264')
    assert abs(float(actual['format']['duration'])-duration)<.04
    if args.voice:
        assert any(s.get('codec_name')=='aac' for s in actual['streams'] if s['codec_type']=='audio'), 'Narrated export must contain AAC audio.'
    report={'duration':duration,'frames':frames,'video':{k:video.get(k) for k in ['width','height','r_frame_rate','codec_name','pix_fmt','nb_frames']},'narration':bool(args.voice),'audioStreams':[s['codec_name'] for s in actual['streams'] if s['codec_type']=='audio'],'bytes':args.output.stat().st_size,'mode':'Local demo only; no on-chain transaction','captions':'Exact approved script, manually timed guide; no rendered narration' if not args.voice else 'User-provided SRT or default timing guide'}
    (args.output.parent/'render-report.json').write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))

if __name__=='__main__': main()
