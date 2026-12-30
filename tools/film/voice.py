"""Chain Reaction, the players' intro film: the voice.

Every sentence of sheet.py is said in one breath, so that it keeps its melody, then cut at the "|"
where the voice pauses. Each piece has to end before the next one starts, and a speech recogniser
writes down what it hears: a piece it does not understand is a piece to write again.

  python3 voice.py en MODELS        -> work/voice-en/*.wav and voice.json

MODELS is a folder with what is too big for the repository, all of it open and run on this machine:
  kokoro-v1.0.onnx, voices-v1.0.bin   github.com/thewh1teagle/kokoro-onnx, release model-files-v1.0 (Apache 2.0)
  sherpa-onnx-whisper-base.en/        github.com/k2-fsa/sherpa-onnx, release asr-models (the check; optional)
pip: kokoro-onnx sherpa-onnx soundfile scipy
"""
import itertools, json, pathlib, re, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
from sheet import LANG, CUES, SCENES, END, at

lang, MODELS = sys.argv[1], pathlib.Path(sys.argv[2])
L = LANG[lang]
OUT = pathlib.Path(__file__).resolve().parent / 'work' / ('voice-' + lang); OUT.mkdir(parents=True, exist_ok=True)
SR, PRE, POST = 24000, .04, .12
K = Kokoro(str(MODELS / 'kokoro-v1.0.onnx'), str(MODELS / 'voices-v1.0.bin'))

def pauses(a, floor=-34):
    """the silences of a recording, in seconds; the whole length too"""
    n = SR // 200
    q = np.array([np.sqrt((a[i:i + n] ** 2).mean()) for i in range(0, len(a) - n, n)])
    quiet = 20 * np.log10(q / np.percentile(q, 95) + 1e-9) < floor
    out, i = [], 0
    while i < len(quiet):
        j = i
        while j < len(quiet) and quiet[j]: j += 1
        if j > i: out.append((i * n / SR, j * n / SR))
        i = max(j, i + 1)
    return out, len(quiet) * n / SR

def say(text):
    """one sentence, and where its pieces start and end in it"""
    parts = [p.strip() for p in text.split('|')]
    a, _ = K.create(' '.join(parts), voice=L['voice'], speed=L['speed'], lang=L['phonemes'], trim=False)
    a = np.asarray(a, float); gaps, whole = pauses(a)
    first = gaps[0][1] if gaps and gaps[0][0] == 0 else 0
    last = gaps[-1][0] if gaps and gaps[-1][1] > whole - .02 else whole
    inner = [g for g in gaps if g[0] > first + .1 and g[1] < last - .1 and g[1] - g[0] > .09]
    size = [len(re.sub(r'[ˈˌ ]', '', K.tokenizer.phonemize(p, L['phonemes']))) for p in parts]
    want = first + np.cumsum(size)[:-1] / sum(size) * (last - first)                 # where the cuts should be, by the number of sounds
    cost = lambda c: sum(abs(sum(g) / 2 - w) for g, w in zip(c, want)) - .8 * sum(g[1] - g[0] for g in c)
    cut = min(itertools.combinations(inner, len(parts) - 1), key=cost) if len(parts) > 1 else ()
    edges = [first] + [t for g in cut for t in g] + [last]
    return a, [(p, edges[2 * i], edges[2 * i + 1]) for i, p in enumerate(parts)]

def ear():
    """a speech recogniser, if it is there"""
    d = MODELS / 'sherpa-onnx-whisper-base.en'
    if lang != 'en' or not d.exists(): return None
    import sherpa_onnx
    from scipy.signal import resample_poly
    r = sherpa_onnx.OfflineRecognizer.from_whisper(encoder=str(d / 'base.en-encoder.int8.onnx'), decoder=str(d / 'base.en-decoder.int8.onnx'),
        tokens=str(d / 'base.en-tokens.txt'), language='en', task='transcribe', num_threads=2)
    def hear(a):
        x = resample_poly(a, 16000, SR); x = x / (np.abs(x).max() + 1e-9) * .9
        s = r.create_stream(); s.accept_waveform(16000, np.concatenate([np.zeros(4000), x, np.zeros(8000)]).astype('float32')); r.decode_stream(s)
        return s.result.text.strip()
    return hear

hear, rows = ear(), []
starts = sorted([(at(b), k) for k, c in CUES.items() for b in c] + [(at(b), 'scene ' + n) for n, b in SCENES if b is not None] + [(at(END), 'end')])
tight = 0
for key, text in L['SAY'].items():
    a, pieces = say(text)
    assert len(pieces) == len(CUES[key]), f'{key}: {len(pieces)} pieces for {len(CUES[key])} moments'
    for i, ((words, s, e), beat) in enumerate(zip(pieces, CUES[key])):
        x = a[max(0, int((s - PRE) * SR)):int((e + POST) * SR)].copy(); f, g = int(.02 * SR), int(.09 * SR)      # nothing is cut short: the breath after a word goes on under the music
        x[:f] *= np.linspace(0, 1, f); x[-g:] *= np.linspace(1, 0, g)
        name = f'{key}-{i + 1}'; sf.write(OUT / f'{name}.wav', x, SR, subtype='FLOAT')
        t0, t1 = at(beat), at(beat) + e - s
        room = min(t for t, _ in starts if t > t0 + .001) - t1                        # before the next piece, or the next scene
        tight += room < .1
        rows.append({ 'name': name, 'text': words, 'at': round(t0 - PRE, 4), 'from': round(t0, 3), 'to': round(t1, 3) })
        print(f"{'!!' if room < .1 else '  '} {t0:6.2f} -> {t1:6.2f}  room {room:5.2f}  {words}" + (f'   [{hear(x)}]' if hear else ''))
json.dump(rows, open(OUT / 'voice.json', 'w'), indent=1, ensure_ascii=False)
print(sum(len(r['text'].split()) for r in rows), 'words,', round(sum(r['to'] - r['from'] for r in rows), 1), 's of voice in', round(at(END), 1), 's of film;', tight, 'too tight')
