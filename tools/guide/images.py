"""The guide's pictures, from the screenshots of shots.py: cropped, resized, lighter.
  python3 tools/guide/images.py tools/guide/shots tools/guide/img
"""
import os, sys
from PIL import Image
src, dst = sys.argv[1], sys.argv[2]
os.makedirs(dst, exist_ok=True)
def save(name, out, box=None, maxw=1900, q=84):
    im = Image.open(f'{src}/{name}.jpg').convert('RGB')
    if box: im = im.crop(box)
    if im.width > maxw: im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
    im.save(f'{dst}/{out}.jpg', quality=q, optimize=True)
save('03-new-match', 'new-match', maxw=900)
save('05-params-demand', 'params-demand', box=(418, 95, 2582, 1800))
save('06b-chains-card', 'chains-lobby')
save('18-seat-card', 'seat-card', maxw=686)
save('07-briefing', 'briefing')
save('08-tour', 'tour')
save('08-board-week1', 'board')
save('10a-match-card', 'match-card-running')
save('10b-chains-card', 'chains-running')
save('12-live', 'live')
save('15-live-waves', 'waves')
save('17-debrief-2', 'debrief-2')
save('17-debrief-5', 'debrief-5')
