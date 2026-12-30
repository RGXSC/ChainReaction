"""Chain Reaction, the players' intro film: the voice.

Every sentence of sheet.py is said in one breath, so that it keeps its melody, then cut at the "|"
where the voice pauses. A voice that does not pause between two sentences (the French and the Italian
ones) says each piece by itself (APART), with a breath where the text has a "/". Each piece has to end
before the next one starts, and a speech recogniser writes down what it hears: a piece it does not
understand is a piece to write again.

  python3 voice.py en MODELS        -> work/voice-en/*.wav and voice.json

MODELS is a folder with what is too big for the repository, all of it open and run on this machine:
  kokoro-v1.0.onnx, voices-v1.0.bin   github.com/thewh1teagle/kokoro-onnx, release model-files-v1.0 (Apache 2.0)
  sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8/   github.com/k2-fsa/sherpa-onnx, release asr-models (the check, 25 languages; optional)
pip: kokoro-onnx sherpa-onnx soundfile scipy
"""
import itertools, json, pathlib, re, sys
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
from sheet import LANG, at

lang, MODELS = sys.argv[1], pathlib.Path(sys.argv[2])
L = LANG[lang]
OUT = pathlib.Path(__file__).resolve().parent / 'work' / ('voice-' + lang); OUT.mkdir(parents=True, exist_ok=True)
SR, PRE, POST, BREATH = 24000, .04, .12, .24
K = Kokoro(str(MODELS / 'kokoro-v1.0.onnx'), str(MODELS / 'voices-v1.0.bin'))
# a voice, or a blend of voices; it has one manner for each length of sentence, and MANNER keeps the one that ends short sentences well
VOICE = sum(w * K.get_voice_style(v) for v, w in (L['voice'] if isinstance(L['voice'], dict) else {L['voice']: 1}).items())
if L.get('MANNER'): VOICE = np.repeat(VOICE[L['MANNER']:L['MANNER'] + 1], len(VOICE), axis=0)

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

def sounds(text):
    """how it is pronounced: the language's own rules, but for the words of SOUNDS (English words in French and Italian);
    without the marks the phonemizer leaves around a foreign word, (en)...(fr), which the voice would read out"""
    out = ''
    for bit in re.split('(' + '|'.join(map(re.escape, L['SOUNDS'])) + ')', text) if L['SOUNDS'] else [text]:
        if bit in L['SOUNDS']: out += L['SOUNDS'][bit]
        elif bit.strip(): out += bit[:len(bit) - len(bit.lstrip())] + re.sub(r'\([a-z-]+\)', '', K.tokenizer.phonemize(bit.strip(), L['phonemes'])) + bit[len(bit.rstrip()):]
        else: out += bit
    return out

def speak(text):
    """the recording, its silences, and where the first sound starts and the last one ends"""
    a, _ = K.create(sounds(text), voice=VOICE, speed=L['speed'], lang=L['phonemes'], is_phonemes=True, trim=False)
    a = np.concatenate([np.zeros(int(.1 * SR)), np.asarray(a, float), np.zeros(int(.2 * SR))]); gaps, whole = pauses(a)
    return a, gaps, gaps[0][1], gaps[-1][0]

def clip(a, s, e):
    """from a little before a sound to a little after the last one: nothing is cut short, the breath after a word goes on under the music"""
    x = a[int((s - PRE) * SR):int((e + POST) * SR)].copy(); f, g = int(.02 * SR), int(.09 * SR)
    x[:f] *= np.linspace(0, 1, f); x[-g:] *= np.linspace(1, 0, g); return x

def join(bits):
    """recordings one after the other, BREATH seconds from the last sound of one to the first of the next"""
    starts, t = [], 0
    for y in bits: starts.append(int(t * SR)); t += len(y) / SR - PRE - POST + BREATH
    out = np.zeros(starts[-1] + len(bits[-1]))
    for k, y in zip(starts, bits): out[k:k + len(y)] += y
    return out

def say(text):
    """a sentence: its pieces, each with its recording (PRE before the first sound, POST after the last)"""
    parts = [p.strip() for p in text.split('|')]
    if L.get('APART'): return [(p.replace('/', ''), join([clip(a, first, last) for a, _, first, last in map(speak, p.split('/'))])) for p in parts]
    a, gaps, first, last = speak(' '.join(parts))
    inner = [g for g in gaps if g[0] > first + .1 and g[1] < last - .1 and g[1] - g[0] > .09]
    size = [len(re.sub(r'[ˈˌː ]', '', sounds(p))) for p in parts]
    want = first + np.cumsum(size)[:-1] / sum(size) * (last - first)                 # where the cuts should be, by the number of sounds
    cost = lambda c: sum(abs(sum(g) / 2 - w) for g, w in zip(c, want)) - .8 * sum(g[1] - g[0] for g in c)
    cut = min(itertools.combinations(inner, len(parts) - 1), key=cost) if len(parts) > 1 else ()
    edges = [first] + [t for g in cut for t in g] + [last]
    return [(p, clip(a, edges[2 * i], edges[2 * i + 1])) for i, p in enumerate(parts)]

def ear():
    """a speech recogniser, if it is there: what it hears, and the time of each word"""
    d = MODELS / 'sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8'
    if not d.exists(): return None
    import sherpa_onnx
    from scipy.signal import resample_poly
    r = sherpa_onnx.OfflineRecognizer.from_transducer(encoder=str(d / 'encoder.int8.onnx'), decoder=str(d / 'decoder.int8.onnx'), joiner=str(d / 'joiner.int8.onnx'),
        tokens=str(d / 'tokens.txt'), num_threads=2, model_type='nemo_transducer')
    def hear(a):
        x = resample_poly(a, 16000, SR); x = x / (np.abs(x).max() + 1e-9) * .8
        s = r.create_stream(); s.accept_waveform(16000, np.concatenate([np.zeros(6400), x, np.zeros(8000)]).astype('float32')); r.decode_stream(s)
        words = []
        for tok, t in zip(s.result.tokens, s.result.timestamps):
            if tok.startswith(('▁', ' ')) or not words: words.append([tok.strip('▁ '), max(0, t - .4 - PRE)])
            else: words[-1][0] += tok
        return ' '.join(f'{w}' + (f'@{t:.1f}' if len(words) > 5 else '') for w, t in words)
    return hear

hear, rows = ear(), []
starts = sorted([(at(b), k) for k, c in L['CUES'].items() for b in c] + [(at(b), 'scene ' + n) for n, b in L['SCENES'] if b is not None] + [(at(L['CHORD']), 'the last chord'), (at(L['END']), 'end')])
tight = 0
for key, text in L['SAY'].items():
    pieces = say(text)
    assert len(pieces) == len(L['CUES'][key]), f"{key}: {len(pieces)} pieces for {len(L['CUES'][key])} moments"
    for i, ((words, x), beat) in enumerate(zip(pieces, L['CUES'][key])):
        name = f'{key}-{i + 1}'; sf.write(OUT / f'{name}.wav', x, SR, subtype='FLOAT')
        t0 = at(beat); t1 = t0 + len(x) / SR - PRE - POST
        room = min(t for t, _ in starts if t > t0 + .001) - t1                        # before the next piece, or the next scene
        tight += room < .1
        rows.append({ 'name': name, 'text': words, 'at': round(t0 - PRE, 4), 'from': round(t0, 3), 'to': round(t1, 3) })
        print(f"{'!!' if room < .1 else '  '} {t0:6.2f} -> {t1:6.2f}  room {room:5.2f}  {words}" + (f'   [{hear(x)}]' if hear else ''))
json.dump(rows, open(OUT / 'voice.json', 'w'), indent=1, ensure_ascii=False)
print(sum(len(r['text'].split()) for r in rows), 'words,', round(sum(r['to'] - r['from'] for r in rows), 1), 's of voice in', round(at(L['END']), 1), 's of film;', tight, 'too tight')
