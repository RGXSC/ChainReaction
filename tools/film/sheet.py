"""Chain Reaction, the players' intro film, written down: what is said, what is read, and when.

Everything is counted in BEATS of the music (102 a minute), so that a scene changes, a card
appears or a button is pressed on a beat. The music is four blocks of eight bars and a last
chord: the drawn scenes (beats 0 to 32), the real board (32 to 96), the costs, the goal and
the way in (96 to 128), then the chord.

One table of moments (CUES) for every language: a translation has to fit in it, voice.py
says by how much it does. In SAY, a "|" parts the pieces of a sentence that have a moment of
their own; there are as many pieces as moments. The words on the screen (CAP, PAGE) are the
words of the voice, or fewer.

Rules for every language: nothing that hints at the lesson; the goal is "the lowest cost",
never "for the whole chain"; "don't exchange figures", never "don't talk".
"""
FPS = 30
T0, BEAT = 0.611, 0.58825                      # the first beat of the track, and the length of a beat (s)
at = lambda beat: T0 + beat * BEAT             # beats -> seconds of film

# the scenes, and the beat each of them starts on (the first one starts with the film)
SCENES = [('s-title', None), ('s-chain', 5), ('s-yours', 20), ('ui-brief', 32), ('ui-board', 40), ('s-costs', 96), ('s-goal', 108), ('s-end', 116)]
CHORD, END = 128, 134.5

# the moments: the beat on which each piece of a sentence starts
CUES = {
  'title': [0.6, 2.6],
  'chain': [5.4, 9.0, 11.4, 14.0],
  'yours': [20.4, 22.9, 26.0],
  'brief': [32.7],
  'board': [40.8, 43.1],
  'step1': [46.3, 49.2],
  'step2': [53.3, 56.1],
  'step3': [60.3, 62.6, 64.9],
  'step4': [68.4, 72.2],
  'order': [75.2, 80.0],
  'week2': [84.4, 87.0],
  'costs': [96.4, 100.4, 103.4],
  'goal':  [108.5, 109.7],
  'end':   [116.5, 119.1, 121.6, 124.1],
}

LANG = {
  'en': {
    'voice': 'af_heart', 'phonemes': 'en-us', 'speed': .95,
    'SAY': {
      'title': "Chain Reaction.| Here's how to play.",
      'chain': "One chain. Four links.| Goods travel down.| Orders travel up.| Each link buys from the one before it, and sells to the next.",
      'yours': "One link is yours.| You see your own link only.| Don't exchange figures: all the sharing happens in the tool.",
      'brief': "First, your briefing: the delays, the costs, and the rules.",
      'board': "This is your board.| Every week has four steps.",
      'step1': "Step one: goods in.| What your supplier sent arrives.",
      'step2': "Step two: order in.| Your customer's order reaches you.",
      'step3': "Step three: ship.| You send what you can.| What you cannot send, you still owe.",
      'step4': "Step four: your order to your supplier.| You decide how much.",
      'order': "Set the number, press Enter, and confirm.| After that, it cannot be changed.",
      'week2': "Then a new week starts.| Orders and goods take time to travel: every week, they move one place.",
      'costs': "Two things cost money, every week.| What you keep in stock.| And what you owe, which costs twice as much.",
      'goal':  "The goal?| The lowest cost, at the end of the game.",
      'end':   "Ready to run your link?| Sign in with your card.| Read your briefing.| Take the tour.",
    },
    # words that move something inside a piece, in seconds into it: "twice", "at the end", "Enter"; "the delays", "the costs", "the rules"
    'TWICE': 1.55, 'ATEND': .95, 'ENTER': 1.25, 'BRIEF': [1.4, 2.1, 2.8],
    'CAP': {
      'brief': 'First, <b>your briefing</b>: the delays, the costs, and the rules.',
      'board': 'This is <b>your board</b>. Every week has <b>four steps</b>.',
      'step1': '<b>Goods in.</b> What your supplier sent arrives.',
      'step2': '<b>Order in.</b> Your customer’s order reaches you.',
      'step3': '<b>Ship.</b> You send what you can. What you cannot send, you still owe.',
      'step4': '<b>Your order</b> to your supplier. You decide how much.',
      'order': 'Set the number, press <b>Enter</b>, and <b>confirm</b>. After that, it cannot be changed.',
      'week2': 'Then <b>a new week</b> starts.',
      'travel': 'Orders and goods take time to travel: every week, they move <b>one place</b>.',
    },
    'PAGE': {},                                # film.html is written in English
  },
}

def scene_times(name):
    """start and end of a scene, in frames of the film"""
    k = [n for n, _ in SCENES].index(name)
    start = 0 if SCENES[k][1] is None else round(at(SCENES[k][1]) * FPS)
    end = round(at(SCENES[k + 1][1] if k + 1 < len(SCENES) else END) * FPS)
    return start, end
