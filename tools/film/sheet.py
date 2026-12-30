"""Chain Reaction, the players' intro film, written down: what is said, what is read, and when.

One voice, in English, and three films: the captions are in English, in French or in Italian.
Everything else is the same, to the frame. (French and Italian voices were tried on 30 December
2026: Roberto found the Italian one strange, and asked to keep it simple.)

Everything is counted in BEATS of the music (102 a minute), so that a scene changes, a card
appears or a button is pressed on a beat. The music is cut in whole blocks of its own (sound.py)
and ends on its last chord, with the film. The pace: Roberto asked for a little slower on
30 December 2026 (it was 128 beats, and the voice 8 % faster), and for the music a little lower
under the voice.

In SAY, a "|" parts the pieces of a sentence that have a moment of their own (CUES): there are
as many pieces as moments.

What is read never hints at the lesson; the goal is "the lowest cost", never "for the whole
chain"; "don't exchange figures", never "don't talk". The French and Italian captions translate
what the voice says, as somebody would say it, not word for word; the player is a "tu", and in
Italian the pronoun itself is left out (Roberto, 30 December 2026).
"""
FPS = 30
T0, BEAT = 0.611, 0.58825                      # the first beat of the track, and the length of a beat (s)
at = lambda beat: T0 + beat * BEAT             # beats -> seconds of film

# the beat each scene starts on (the first one starts with the film)
SCENES = [('s-title', None), ('s-chain', 6), ('s-yours', 24), ('ui-brief', 40), ('ui-board', 48), ('s-costs', 112), ('s-goal', 125), ('s-end', 132)]
CHORD, END = 144, 150.5
JOIN = 80                                      # the music plays from its beginning up to there, then goes on with its last 64 beats (sound.py)

# the beats on which things happen in the game: a caption, a press of a button
DO = {'board': 48.5, 'step1': 55, 'unload': 59, 'step2': 64, 'ship': 72, 'next': 83, 'order': 91, 'confirm': 100}

# the beat on which each piece of a sentence starts
CUES = {
  'title': [0.7, 3.2],
  'chain': [6.5, 11.0, 14.2, 17.5],
  'yours': [24.5, 27.8, 32.2],
  'brief': [40.8],
  'board': [48.7, 51.5],
  'step1': [55.3, 59.1],
  'step2': [64.3, 67.4],
  'step3': [72.3, 75.7, 78.5],
  'step4': [83.3, 87.9],
  'order': [91.3, 96.3],
  'week2': [100.4, 104.1],
  'costs': [112.5, 116.7, 119.8],
  'goal':  [125.5, 127.3],
  'end':   [132.5, 135.1, 138.4, 141.2],
}

VOICE, PHONEMES, SPEED = 'af_heart', 'en-us', .88
SAY = {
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
  'week2': "Then a new week starts.| Orders and goods take time: every week, they move one place.",
  'costs': "Two things cost money, every week.| What you keep in stock.| And what you owe, which costs twice as much.",
  'goal':  "The goal?| The lowest cost, at the end of the game.",
  'end':   "Ready to run your link?| Sign in with your card.| Read your briefing.| Take the tour.",
}
# words that move something inside a piece, in seconds into it: "twice", "at the end", "Enter"; "the delays", "the costs", "the rules"
TWICE, ATEND, ENTER, BRIEF = 1.55, .95, 1.25, [1.4, 2.1, 2.8]

# The captions of the game's own screens, in the three languages. On the drawn scenes (film.html) the big words stay in
# English; the French and Italian films have there a caption for each piece of what is said (a list), English needs none.
CAPTIONS = {
  'en': {
    'brief': 'First, <b>your briefing</b>: the delays, the costs, and the rules.',
    'board': 'This is <b>your board</b>. Every week has <b>four steps</b>.',
    'step1': '<b>Goods in.</b> What your supplier sent arrives.',
    'step2': '<b>Order in.</b> Your customer’s order reaches you.',
    'step3': '<b>Ship.</b> You send what you can. What you cannot send, you still owe.',
    'step4': '<b>Your order</b> to your supplier. You decide how much.',
    'order': 'Set the number, press <b>Enter</b>, and <b>confirm</b>. After that, it cannot be changed.',
    'week2': 'Then <b>a new week</b> starts.',
    'travel': 'Orders and goods take time: every week, they move <b>one place</b>.',
  },
  'fr': {
    'title': ['', 'Voici comment jouer.'],
    'chain': ['Une chaîne, quatre maillons.', 'Les produits descendent.', 'Les commandes remontent.', 'Chaque maillon achète au précédent et vend au suivant.'],
    'yours': ['Un maillon est à toi.', 'Tu ne vois que le tien.', 'N’échange pas de chiffres : tout le partage se fait dans l’outil.'],
    'brief': 'D’abord, <b>ton briefing</b> : les délais, les coûts et les règles.',
    'board': 'Voici <b>ton plateau</b>. Chaque semaine a <b>quatre étapes</b>.',
    'step1': '<b>Réception.</b> Ce que ton fournisseur a expédié arrive.',
    'step2': '<b>Demande.</b> La commande de ton client arrive.',
    'step3': '<b>Expédition.</b> Envoie ce que tu peux. Ce qui manque reste à livrer.',
    'step4': '<b>Ta commande</b> au fournisseur. À toi de décider combien.',
    'order': 'Choisis le nombre, tape <b>Entrée</b> et <b>confirme</b>. Ensuite, la commande est ferme.',
    'week2': 'Puis <b>une nouvelle semaine</b> commence.',
    'travel': 'Commandes et produits mettent du temps : chaque semaine, ils avancent <b>d’une case</b>.',
    'costs': ['Deux choses coûtent de l’argent, chaque semaine.', 'Ce que tu gardes en stock.', 'Et ce qui reste à livrer, qui coûte <b>le double</b>.'],
    'goal':  ['Le but ?', 'Le but ? <b>Le coût le plus bas</b>, à la fin de la partie.'],
    'end':   ['À toi de jouer.', 'Connecte-toi avec ta carte.', 'Connecte-toi avec ta carte, lis ton briefing.', 'Connecte-toi avec ta carte, lis ton briefing, fais la visite guidée.'],
  },
  'it': {
    'title': ['', 'Ecco come si gioca.'],
    'chain': ['Una catena, quattro anelli.', 'I prodotti vanno a valle.', 'Gli ordini risalgono a monte.', 'Ogni anello compra da quello precedente e vende a quello successivo.'],
    'yours': ['Uno di questi anelli è il tuo.', 'Vedi solo il tuo.', 'Non scambiare numeri con gli altri: tutto passa dal tool.'],
    'brief': 'Prima di tutto, <b>il tuo briefing</b>: tempi, costi e regole.',
    'board': 'Questo è <b>il tuo tabellone</b>. Ogni settimana ha <b>quattro fasi</b>.',
    'step1': '<b>Entrata merci.</b> Arriva quello che ha spedito il tuo fornitore.',
    'step2': '<b>Ordine in entrata.</b> Arriva l’ordine del tuo cliente.',
    'step3': '<b>Spedizione.</b> Spedisci quello che puoi. Il resto lo devi ancora consegnare.',
    'step4': '<b>Il tuo ordine</b> al fornitore. Decidi quanto ordinare.',
    'order': 'Imposta la quantità, premi <b>Invio</b> e <b>conferma</b>. Dopo non si può più modificare.',
    'week2': 'Poi inizia <b>una nuova settimana</b>.',
    'travel': 'Ordini e merci richiedono tempo: ogni settimana avanzano <b>di una casella</b>.',
    'costs': ['Ogni settimana, due cose hanno un costo.', 'Quello che hai in magazzino.', 'E quello che devi ancora consegnare, che costa <b>il doppio</b>.'],
    'goal':  ['L’obiettivo?', 'L’obiettivo? <b>Il costo più basso</b> alla fine del gioco.'],
    'end':   ['Pronti? Si comincia.', 'Accedi con la tua card.', 'Accedi con la tua card, leggi il briefing.', 'Accedi con la tua card, leggi il briefing, segui il tour guidato.'],
  },
}

def scene_times(name):
    """start and end of a scene, in frames of the film"""
    k = [n for n, _ in SCENES].index(name); beats = [b for _, b in SCENES] + [END]
    return 0 if beats[k] is None else round(at(beats[k]) * FPS), round(at(beats[k + 1]) * FPS)
