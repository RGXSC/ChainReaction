"""Chain Reaction, the players' intro film, written down: what is said, what is read, and when.

Everything is counted in BEATS of the music (102 a minute), so that a scene changes, a card
appears or a button is pressed on a beat. The music is cut in whole blocks of its own (sound.py)
and ends on its last chord, with the film.

Two SHEETS of moments: 144 beats before the chord for English and French, 160 for Italian, whose
words are longer. A translation has to fit in its sheet, voice.py says by how much it does. In
SAY, a "|" parts the pieces of a sentence that have a moment of their own; there are as many
pieces as moments; a "/" is a breath inside a piece. The words on the screen (CAP, PAGE) are the
words of the voice, or fewer. The game itself is in English in every film, as it is for the
players. The pace: Roberto asked for a little slower on 30 December 2026 (it was 128 beats, and
the voice 8 % faster), and for the music a little lower under the voice.

Rules for every language: nothing that hints at the lesson; the goal is "the lowest cost",
never "for the whole chain"; "don't exchange figures", never "don't talk". In French and in
Italian the player is a "tu" (Roberto, 30 December 2026), and the pronoun itself is left out:
never written in Italian, hardly ever in French. In French "cout" and "coup" sound the same:
the voice says "coutent", or the word is on the screen.
"""
FPS = 30
T0, BEAT = 0.611, 0.58825                      # the first beat of the track, and the length of a beat (s)
at = lambda beat: T0 + beat * BEAT             # beats -> seconds of film

# SCENES: the beat each scene starts on (the first one starts with the film)
# DO: the beats on which things happen in the game: a caption, a press of a button
# CUES: the beat on which each piece of a sentence starts
# JOIN: the music plays from its beginning up to there, then goes on with its last 64 beats (sound.py)
SHEETS = {
  144: {
    'SCENES': [('s-title', None), ('s-chain', 6), ('s-yours', 24), ('ui-brief', 40), ('ui-board', 48), ('s-costs', 112), ('s-goal', 125), ('s-end', 132)],
    'CHORD': 144, 'END': 150.5, 'JOIN': 80,
    'DO': {'board': 48.5, 'step1': 55, 'unload': 59, 'step2': 64, 'ship': 72, 'next': 83, 'order': 91, 'confirm': 100},
    'CUES': {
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
    },
  },
  160: {
    'SCENES': [('s-title', None), ('s-chain', 7), ('s-yours', 27), ('ui-brief', 42), ('ui-board', 50), ('s-costs', 120), ('s-goal', 135), ('s-end', 143)],
    'CHORD': 160, 'END': 166.5, 'JOIN': 96,
    'DO': {'board': 50.5, 'step1': 59, 'unload': 64, 'step2': 68, 'ship': 77, 'next': 90, 'order': 99, 'confirm': 108},
    'CUES': {
      'title': [0.6, 3.4],
      'chain': [7.5, 12.9, 16.4, 20.2],
      'yours': [27.5, 31.0, 35.5],
      'brief': [42.8],
      'board': [50.9, 54.3],
      'step1': [59.3, 64.1],
      'step2': [68.3, 72.7],
      'step3': [77.3, 81.8, 85.5],
      'step4': [90.3, 95.2],
      'order': [99.3, 104.5],
      'week2': [108.4, 113.0],
      'costs': [120.4, 124.8, 129.0],
      'goal':  [135.4, 138.0],
      'end':   [143.4, 146.6, 150.7, 154.4],
    },
  },
}

LANG = {
  'en': {
    'SHEET': 144, 'voice': 'af_heart', 'phonemes': 'en-us', 'speed': .88, 'SOUNDS': {},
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
      'week2': "Then a new week starts.| Orders and goods take time: every week, they move one place.",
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
      'travel': 'Orders and goods take time: every week, they move <b>one place</b>.',
    },
    'PAGE': {},                                # film.html is written in English
  },
  'fr': {
    'SHEET': 144, 'voice': {'ff_siwis': .8, 'af_heart': .2}, 'phonemes': 'fr-fr', 'speed': .89, 'APART': True,      # the French voice, and a little of the English one: the words come out clearer
    'SOUNDS': {'Chain Reaction': 'tʃˈeɪn ɹiˈækʃən', 'briefing': 'bʁifˈiŋ'},          # English words, as they are said in French
    'SAY': {
      'title': "Chain Reaction.| Voici comment jouer.",
      'chain': "Une chaîne./ Quatre maillons.| Les produits descendent.| Les commandes remontent.| Chaque maillon achète au précédent, et vend au suivant.",
      'yours': "Un maillon est à toi.| Les autres restent cachés.| Pas d'échange de chiffres : tout le partage se fait dans l'outil.",
      'brief': "D'abord, ton briefing : les délais, les coûts et les règles.",
      'board': "Voici ton plateau.| Chaque semaine a quatre étapes.",
      'step1': "Première étape : la réception.| La marchandise de ton fournisseur arrive.",
      'step2': "Deuxième : la demande.| La commande de ton client arrive.",
      'step3': "Troisième : l'expédition.| Envoie ce que tu peux.| Ce qui manque reste à livrer.",
      'step4': "Quatrième : ta commande au fournisseur.| À toi de décider combien.",
      'order': "Choisis le nombre, tape Entrée, et confirme.| Ensuite, la commande est ferme.",
      'week2': "Puis une nouvelle semaine commence.| Commandes et produits voyagent : chaque semaine, ils avancent d'une case.",
      'costs': "Deux choses coûtent de l'argent, chaque semaine.| Ce qui reste en stock.| Et ce qui reste à livrer, qui coûte le double.",
      'goal':  "Le but ?| Le coût le plus bas, à la fin de la partie.",
      'end':   "À toi de jouer.| Connecte-toi avec ta carte.| Lis ton briefing.| Fais la visite guidée.",
    },
    'TWICE': 2.0, 'ATEND': 1.2, 'ENTER': 1.45, 'BRIEF': [1.25, 1.8, 2.4],
    'CAP': {
      'brief': 'D’abord, <b>ton briefing</b> : les délais, les coûts et les règles.',
      'board': 'Voici <b>ton plateau</b>. Chaque semaine a <b>quatre étapes</b>.',
      'step1': '<b>La réception.</b> La marchandise de ton fournisseur arrive.',
      'step2': '<b>La demande.</b> La commande de ton client arrive.',
      'step3': '<b>L’expédition.</b> Envoie ce que tu peux. Ce qui manque reste à livrer.',
      'step4': '<b>Ta commande</b> au fournisseur. À toi de décider combien.',
      'order': 'Choisis le nombre, tape <b>Entrée</b>, et <b>confirme</b>. Ensuite, la commande est ferme.',
      'week2': 'Puis <b>une nouvelle semaine</b> commence.',
      'travel': 'Commandes et produits voyagent : chaque semaine, ils avancent <b>d’une case</b>.',
    },
    'PAGE': {
      'motto': '4 MAILLONS · 1 CLIENT · AUCUN CHIFFRE ÉCHANGÉ', 'tag': 'une expérience supply chain', 'how': 'Comment jouer',
      'game': 'Le jeu', 'four': 'Une chaîne. Quatre maillons.', 'orders': 'Les commandes remontent', 'goods': 'Les produits descendent',
      'each': 'Chaque maillon achète au précédent, et vend au suivant.',
      'link0': 'Atelier', 'link1': 'Entrepôt central', 'link2': 'Hub régional', 'link3': 'Boutique', 'link4': 'Clients', 'you': 'toi',
      'role': 'Ton rôle', 'yours': 'Un maillon est à toi.', 'own': 'Les autres <b>restent cachés</b>.',
      'share': 'Pas d’échange de chiffres : <b>tout le partage se fait dans l’outil</b>.',
      'costs': 'Les coûts', 'two': 'Deux choses coûtent, chaque semaine.', 'x1': 'COÛT × 1', 'x2': 'COÛT × 2',
      'stock': 'En stock', 'stockp': 'Chaque pièce qui reste en stock coûte, chaque semaine.',
      'owe': 'À livrer', 'owep': 'Chaque pièce pas encore livrée au client coûte aussi : c’est le backlog.',
      'goal': 'Le but', 'lowest': 'Le coût le plus bas.', 'when': 'À la <b>fin de la partie</b>.',
      'turn': 'C’est parti', 'ready': 'À toi de jouer.', 'todo1': 'Connecte-toi avec ta carte', 'todo2': 'Lis ton briefing', 'todo3': 'Fais la visite guidée',
    },
  },
  'it': {
    'SHEET': 160, 'voice': 'im_nicola', 'MANNER': 40, 'phonemes': 'it', 'speed': 1.04, 'APART': True,
    'SOUNDS': {'Chain Reaction': 'tʃˈeɪn ɹiˈækʃən', 'briefing': 'brˈifiŋɡ', 'card': 'kˈard', 'tour': 'tˈur', 'è tuo': 'e tˈuːo'},
    'SAY': {
      'title': "Chain Reaction.| Ecco come si gioca.",
      'chain': "Una catena./ Quattro anelli.| I prodotti scendono.| Gli ordini risalgono.| Ogni anello compra dal precedente e vende al successivo.",
      'yours': "Un anello è tuo.| Gli altri restano nascosti.| Niente scambi di cifre: tutto passa dallo strumento.",
      'brief': "Per prima cosa, il briefing: i tempi, i costi e le regole.",
      'board': "Ecco la plancia.| Ogni settimana ha quattro fasi.",
      'step1': "Fase uno: ricevi la merce.| Arriva dal fornitore.",
      'step2': "Fase due: ricevi l'ordine.| Arriva dal cliente.",
      'step3': "Fase tre: spedisci la merce.| Invia quello che puoi.| Il resto rimane da consegnare.",
      'step4': "Fase quattro: ordina al fornitore.| Decidi la quantità.",
      'order': "Scegli il numero, premi Invio, e conferma.| Poi non si cambia più.",
      'week2': "Poi inizia una nuova settimana.| Ordini e merci viaggiano: ogni settimana avanzano di una casella.",
      'costs': "Due cose costano, ogni settimana.| Quello che resta in magazzino.| E quello che resta da consegnare, che costa il doppio.",
      'goal':  "L'obiettivo?| Il costo più basso, a fine partita.",
      'end':   "Ora si gioca.| Accedi con la tua card.| Leggi il briefing.| Segui il tour guidato.",
    },
    'TWICE': 2.2, 'ATEND': 1.0, 'ENTER': 1.35, 'BRIEF': [1.45, 1.95, 2.5],
    'CAP': {
      'brief': 'Per prima cosa, <b>il briefing</b>: i tempi, i costi e le regole.',
      'board': 'Ecco <b>la plancia</b>. Ogni settimana ha <b>quattro fasi</b>.',
      'step1': '<b>Ricevi la merce.</b> Arriva dal fornitore.',
      'step2': '<b>Ricevi l’ordine.</b> Arriva dal cliente.',
      'step3': '<b>Spedisci la merce.</b> Invia quello che puoi. Il resto rimane da consegnare.',
      'step4': '<b>Ordina</b> al fornitore. Decidi la quantità.',
      'order': 'Scegli il numero, premi <b>Invio</b> e <b>conferma</b>. Poi non si cambia più.',
      'week2': 'Poi inizia <b>una nuova settimana</b>.',
      'travel': 'Ordini e merci viaggiano: ogni settimana avanzano <b>di una casella</b>.',
    },
    'PAGE': {
      'motto': '4 ANELLI · 1 CLIENTE · NESSUNO SCAMBIO DI CIFRE', 'tag': 'un’esperienza supply chain', 'how': 'Come si gioca',
      'game': 'Il gioco', 'four': 'Una catena. Quattro anelli.', 'orders': 'Gli ordini risalgono', 'goods': 'I prodotti scendono',
      'each': 'Ogni anello compra dal precedente e vende al successivo.',
      'link0': 'Atelier', 'link1': 'Magazzino centrale', 'link2': 'Hub regionale', 'link3': 'Boutique', 'link4': 'Clienti', 'you': 'il tuo',
      'role': 'Il tuo ruolo', 'yours': 'Un anello è tuo.', 'own': 'Gli altri <b>restano nascosti</b>.',
      'share': 'Niente scambi di cifre: <b>tutto passa dallo strumento</b>.',
      'costs': 'I costi', 'two': 'Due cose costano, ogni settimana.', 'x1': 'COSTO × 1', 'x2': 'COSTO × 2',
      'stock': 'In magazzino', 'stockp': 'Ogni pezzo che resta in magazzino costa, ogni settimana.',
      'owe': 'Da consegnare', 'owep': 'Costa anche ogni pezzo non ancora consegnato al cliente: è il backlog.',
      'goal': 'L’obiettivo', 'lowest': 'Il costo più basso.', 'when': 'A <b>fine partita</b>.',
      'turn': 'Si parte', 'ready': 'Ora si gioca.', 'todo1': 'Accedi con la tua card', 'todo2': 'Leggi il briefing', 'todo3': 'Segui il tour guidato',
    },
  },
}
for l in LANG.values(): l.update(SHEETS[l['SHEET']])

def scene_times(lang, name):
    """start and end of a scene, in frames of the film"""
    sheet = LANG[lang]; names = [n for n, _ in sheet['SCENES']]; k = names.index(name); beats = [b for _, b in sheet['SCENES']] + [sheet['END']]
    return 0 if beats[k] is None else round(at(beats[k]) * FPS), round(at(beats[k + 1]) * FPS)
