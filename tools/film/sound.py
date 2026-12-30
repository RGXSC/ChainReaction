"""Chain Reaction, the players' intro film: the sound.

The voice (work/voice-<lang>, made by voice.py) over the music, and both under the picture.
The music is cut on the bar, between two blocks with the same four chords: its beginning up to JOIN,
then its last sixteen bars and its own last chord, so that the film ends when the music does. It steps back while somebody speaks (and leaves the
middle of the spectrum, where words live, a little emptier), breathes between two sentences, and
is itself at the very beginning and at the end.

  python3 sound.py en track.mp3 silent.mp4 film.mp4

The track is not in the repository: "Uplifting Corporate Challenge" (pastichio_piano_music, Pixabay),
102 beats a minute, first beat at 0.611 s. pip: soundfile scipy pyloudnorm
"""
import json, os, pathlib, subprocess, sys
import numpy as np, soundfile as sf, pyloudnorm
from scipy import signal
from scipy.ndimage import minimum_filter1d
from sheet import LANG, at

lang, TRACK, PICTURE, OUT = sys.argv[1], sys.argv[2], pathlib.Path(sys.argv[3]), pathlib.Path(sys.argv[4])
HERE = pathlib.Path(__file__).resolve().parent
JOIN, CHORD, END = (LANG[lang][k] for k in ('JOIN', 'CHORD', 'END'))
WORK = HERE / 'work' / ('sound-' + lang); WORK.mkdir(parents=True, exist_ok=True)
SR = 48000
N = int(round(round(at(END) * 30) / 30 * SR))                     # as long as the picture, to the frame
db = lambda x: 10 ** (x / 20)
meter = pyloudnorm.Meter(SR)
lufs = lambda x: meter.integrated_loudness(x)

# ---------------------------------------------------------------- the levels, in LUFS
VOICE, UNDER, BETWEEN, ALONE, MASTER = -17.0, -34.5, -30.0, -20.5, -16.0
#      the voice; the music under it; between two sentences; at the beginning and the end; the whole film

# ---------------------------------------------------------------- the music
raw = WORK / 'track.wav'
subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', TRACK, '-ar', str(SR), '-ac', '2', '-c:a', 'pcm_f32le', str(raw)], check=True)
M, _ = sf.read(raw)
BACK = 256                                                        # the beat of the track that beat JOIN of the film goes on with
assert CHORD - JOIN == 320 - BACK                                 # so that the last chord (beat 320) falls on CHORD

def onset(x):
    """where notes start: the energy that arrives, every 2 ms"""
    f, t, Z = signal.stft(x, SR, nperseg=1024, noverlap=1024 - 96)
    return np.maximum(0, np.diff(np.log1p(60 * np.abs(Z)), axis=1)).sum(0)

def exact(beat):
    """the grid is right to a few milliseconds; the note itself, to the sample: look for the attack around it"""
    a = int((at(beat) - .06) * SR); o = onset(M[a:a + int(.12 * SR)].mean(1)); return a + int(o.argmax() * 96)

a, b = exact(JOIN), exact(BACK)
print(f'join: the beat of the film at {a / SR:.4f} s goes on with {b / SR:.4f} s of the track (grid {at(JOIN):.4f} and {at(BACK):.4f})')
lead, fade = int(.012 * SR), int(.030 * SR)                       # the change is made just before the attack
music = np.zeros((N + SR, 2))
head = M[:a - lead + fade].copy(); head[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None]
tail = M[b - lead:b - lead + len(music) - (a - lead)].copy(); tail[:fade] *= np.sin(np.linspace(0, np.pi / 2, fade))[:, None]
music[:len(head)] += head; music[a - lead:a - lead + len(tail)] += tail
music = music[:N]
music *= db(-23 - lufs(music))                                    # a known level to start from

# ---------------------------------------------------------------- the voice
rows = json.load(open(HERE / 'work' / ('voice-' + lang) / 'voice.json'))
voice = np.zeros(N)
for r in rows:
    x, sr = sf.read(HERE / 'work' / ('voice-' + lang) / (r['name'] + '.wav')); x = signal.resample_poly(x, SR, sr)
    i = int(round(r['at'] * SR)); voice[i:i + len(x)] += x

def shelf(x, f, gain, q=.8, kind='peak'):
    """one band of an equaliser (the usual cookbook filters)"""
    A, w = 10 ** (gain / 40), 2 * np.pi * f / SR; al = np.sin(w) / (2 * q); c = np.cos(w)
    if kind == 'peak': B, D = [1 + al * A, -2 * c, 1 - al * A], [1 + al / A, -2 * c, 1 - al / A]
    else:                                                         # a high shelf
        s = 2 * np.sqrt(A) * al
        B = [A * ((A + 1) + (A - 1) * c + s), -2 * A * ((A - 1) + (A + 1) * c), A * ((A + 1) + (A - 1) * c - s)]
        D = [(A + 1) - (A - 1) * c + s, 2 * ((A - 1) - (A + 1) * c), (A + 1) - (A - 1) * c - s]
    return signal.lfilter(np.array(B) / D[0], np.array(D) / D[0], x, axis=0)

def smooth(level, attack, release):
    """a gain that follows quickly in one direction and slowly in the other"""
    out, y = np.empty_like(level), level[0]
    ka, kr = np.exp(-1 / (attack * 1000)), np.exp(-1 / (release * 1000))
    for i, v in enumerate(level): y = v + (y - v) * (ka if v < y else kr); out[i] = y
    return out

def compress(x, over, ratio, attack=.006, release=.14):
    """evens out the voice: what goes over the threshold is held back"""
    n = SR // 1000
    e = np.sqrt(np.convolve(x ** 2, np.ones(4 * n) / (4 * n), 'same'))[::n]
    g = smooth(np.minimum(0, (over - 20 * np.log10(e + 1e-9)) * (1 - 1 / ratio)), attack, release)
    return x * db(np.interp(np.arange(len(x)), np.arange(len(g)) * n, g))

voice = signal.sosfilt(signal.butter(2, 85, 'high', fs=SR, output='sos'), voice)
voice = shelf(voice, 260, -1.5, 1.0); voice = shelf(voice, 3200, 1.8, .8); voice = shelf(voice, 9000, 1.5, .7, 'high')
voice *= db(VOICE - lufs(np.stack([voice, voice], 1)))
voice = compress(voice, VOICE - 1, 2.5)
voice *= db(VOICE - lufs(np.stack([voice, voice], 1)))

# ---------------------------------------------------------------- the music makes room
STEP = SR // 200; k = np.arange(0, N + STEP, STEP) / SR            # a gain every 5 ms
said = [(r['from'], r['to']) for r in rows]
want = np.full(len(k), BETWEEN)
want[k < said[0][0] - .12] = ALONE; want[k > said[-1][1] + .25] = ALONE
gaps = [(e, s) for (_, e), (s, _) in zip(said, said[1:])]
for e, s in gaps:                                                 # a short breath is not worth a wave of music
    if s - e < .9: want[(k >= e - .01) & (k <= s + .01)] = UNDER
for s, e in said: want[(k >= s - .12) & (k <= e + .12)] = UNDER
def glide(x, down=.16, up=.55):
    out, y = np.empty_like(x), x[0]
    for i, v in enumerate(x): y += np.clip(v - y, -(ALONE - UNDER) * .005 / down, (ALONE - UNDER) * .005 / up); out[i] = y
    n = int(.12 / .005); return np.convolve(np.pad(out, n, 'edge'), np.hanning(2 * n + 1) / np.hanning(2 * n + 1).sum(), 'valid')
level = glide(want); level = level[:len(k)]
t = np.arange(N) / SR
duck = np.interp(t, k, level); talk = np.clip((BETWEEN - duck) / (BETWEEN - UNDER), 0, 1)        # 1 while somebody speaks
soft = shelf(shelf(music, 1800, -5.0, .6), 450, -2.5, .8)          # the music with less in the middle, for under the words
music = (music * (1 - talk)[:, None] + soft * talk[:, None]) * db(duck + 23)[:, None]
out = int(.5 * SR); music[-out:] *= np.cos(np.linspace(0, np.pi / 2, out))[:, None] ** .5            # nothing is cut short
music[:int(.01 * SR)] *= np.linspace(0, 1, int(.01 * SR))[:, None]

# ---------------------------------------------------------------- together
mix = music + voice[:, None]
mix *= db(MASTER - lufs(mix))
def limit(x, ceil=db(-1.5), look=.004, rel=.1):
    n = int(look * SR); pk = np.abs(signal.resample_poly(x, 4, 1, axis=0)).max(1).reshape(-1, 4).max(1)      # the peaks between the samples too
    need = np.minimum(1, ceil / np.maximum(pk, 1e-9))
    g = minimum_filter1d(need, 2 * n + 1); r = np.exp(-1 / (rel * SR)); o, y = np.empty_like(g), 1.0
    for i, v in enumerate(g): y = v if v < y else v + (y - v) * r; o[i] = y
    return x * np.convolve(np.pad(o, n, 'edge'), np.ones(2 * n + 1) / (2 * n + 1), 'valid')[:, None], o.min()
mix, least = limit(mix)
sf.write(WORK / 'mix.wav', mix, SR, subtype='PCM_24'); sf.write(WORK / 'voice.wav', voice, SR, subtype='PCM_24'); sf.write(WORK / 'music.wav', music, SR, subtype='PCM_24')

on = np.zeros(N, bool)
for s, e in said: on[int(s * SR):int(e * SR)] = True
rms = lambda x: 20 * np.log10(np.sqrt((x ** 2).mean()) + 1e-12)
print(f'whole film {lufs(mix):.1f} LUFS, highest peak {20 * np.log10(np.abs(signal.resample_poly(mix, 4, 1, axis=0)).max()):.1f} dB, limiter at most {20 * np.log10(least):.1f} dB')
print(f'while it speaks: voice {rms(voice[on]):.1f} dB, music {rms(music[on]):.1f} dB: {rms(voice[on]) - rms(music[on]):.1f} dB between them')

if PICTURE.exists():
    tmp = OUT.with_suffix('.part.mp4')
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', str(PICTURE), '-i', str(WORK / 'mix.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
                    '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(tmp)], check=True)
    os.replace(tmp, OUT); print('written', OUT)
