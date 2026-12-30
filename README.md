# CHAIN REACTION — a supply chain experience

Le beer game (l'effet « coup de fouet », *bullwhip effect*) pour les supply chains du luxe, en multijoueur en ligne. Même architecture et même allure que **Sold Out** : site statique sur Firebase (Hosting + Authentication + Firestore), plan gratuit Spark, aucune Cloud Function.

## Le jeu

- **Une chaîne, quatre maillons** : par exemple atelier → entrepôt central → hub régional → boutique, puis les clients. Chaque maillon est joué par **une personne sur son propre ordinateur**, ou par **l'ordinateur**.
- **Chaque semaine** : la marchandise arrive, une commande arrive, on expédie ce qu'on peut, puis on **commande** au maillon précédent. C'est la seule décision.
- **Information cachée** : chacun ne voit que son maillon — ni le stock des autres, ni ce que les clients achètent (sauf la boutique). Pas de communication : le seul message est la commande.
- **Délais** : une commande met *n* semaines à atteindre le fournisseur (délai d'information), la marchandise met *n* semaines à arriver (production, transport).
- **Objectif annoncé aux joueurs** : le coût le plus bas (stock + retards, ou ventes perdues en boutique), sans préciser « pour toute la chaîne ».

## Ce que fait la version en ligne

- **Matchs, chaînes, sièges.** L'admin crée un match : nombre de chaînes, produit, durée. Chaque chaîne prend une ville, chaque siège un numéro de maillon : c'est son **login**, `lima1` (le fabricant) à `lima4` (la boutique). Il n'y a **pas de mot de passe**. Le joueur montre sa carte à la caméra du portable, ou tape son login ; un **lien** par siège existe aussi, qui connecte directement.
- **Une carte par joueur.** *Seat cards* imprime les cartes (8 par A4), **le même siège sur les deux faces** : le rôle d'abord (Atelier, Boutique…) et sa place dans la chaîne, puis le login, son code à montrer à la caméra et l'adresse du site. Dans la fenêtre d'impression : *recto verso, retourner sur le bord long*. De petites croix grises marquent les coins à couper.
- **Produits et paramètres.** Six préréglages : maroquinerie, champagne, parfum, horlogerie, joaillerie, et le beer game classique — tous avec les délais du beer game développé avec CentraleSupélec et ses proportions de coûts, calculés à partir du seul prix de l'unité (voir plus bas). Pour chaque partie, et si besoin chaîne par chaîne, tout se règle : noms des maillons, unité, devise, délais de commande, temps de production et de transport, prix de l'unité (qui fixe le coût du stock et du retard), stock de départ, flux de départ, ventes perdues ou clients qui attendent en boutique, demande des clients (pic temporaire, palier, saison, lancement, ou semaine par semaine), et l'histoire racontée au débrief. Les paramètres d'une chaîne sont **verrouillés dès qu'elle a commencé** (toutes les pages rejouent les mêmes semaines) : *Restart* pour les changer.
- **L'ordinateur.** La case *Computer* d'un siège le confie à un robot qui commande comme un joueur typique (le modèle de J. Sterman, 1989 : il lisse la demande, corrige son stock et ne compte qu'une partie de ce qui est déjà en route). Chaque robot a son tempérament. Pour un siège vide, ou un joueur qui doit partir ; décocher rend le siège à son joueur, l'historique est conservé. Une chaîne **entièrement jouée par l'ordinateur** avance au rythme de la chaîne la plus avancée : une chaîne de démonstration.
- **Rythme.** Dans une chaîne, les quatre maillons s'attendent toujours : une semaine s'ouvre quand les quatre ont commandé la précédente. Entre les chaînes, comme dans Sold Out : *Others wait* décoché (par défaut), chaque chaîne va à son rythme ; coché sur une chaîne, toute la salle l'attend. *Pause at the end of week N*, *Resume*, *Open week N+1 anyway*.
- **La commande.** Le champ part de 0 ; les flèches ↑ ↓ (ou − et +) règlent le nombre, Entrée le valide, puis le joueur confirme. Une commande confirmée ne se modifie plus.
- **Reconnexion et réseau.** Un joueur qui recharge la page, change d'ordinateur ou perd le wifi reprend où il en était. Une commande passée sans réseau reste sur l'ordinateur et part dès que le réseau revient (bandeau rouge en attendant). Deux écrans sur le même siège : la première commande de la semaine l'emporte.
- **Résultats côté admin.** Les joueurs voient leur maillon et leur coût. Le reste de la chaîne leur est montré quand l'admin clique *Show the players the whole chain* : sur leur écran de fin, ce que les clients ont vraiment acheté, ce que chaque maillon a commandé, le coût de chaque maillon.
- **Écran live.** À projeter : le coût de chaque chaîne, semaine après semaine (aux semaines closes par toutes les chaînes pour le classement). *Show the waves* : une courbe par chaîne, demande des clients et commandes des quatre maillons — la vague. Il bascule seul quand l'admin révèle la chaîne aux joueurs.
- **Débrief en 5 étapes**, chaîne par chaîne : 1. ce que les clients ont acheté (caché jusqu'à ce que la salle ait deviné), 2. ce que chaque maillon a commandé, avec l'amplification, 3. stock et retards (aux étapes 2 et 3, les courbes arrivent une par une, du client au fabricant), 4. la facture, maillon par maillon, à côté de deux références (joueurs typiques, joueurs calmes), 5. pourquoi, et les leviers rejoués par les robots (compter ce qui est en route, partager les ventes de la boutique, délais de commande courts, production et transport plus rapides). Il se déroule **comme une présentation**, page par page et courbe par courbe : deux petits boutons *Previous* / *Next* en bas à droite, ou un clic sur la page, la roue de la souris, les flèches, une télécommande. Export CSV de toutes les semaines, et un **PDF pour les joueurs** (*PDF for the players*) : une page pour le match (la facture de chaque chaîne, l'amplification des commandes, les leviers), puis une page par chaîne (commandes, stock et retards, la facture de chaque maillon).
- **Entraînement seul** : `play.html?solo`, un maillon pour soi, l'ordinateur joue les trois autres, sans compte ni réseau. `npm run build:practice` en fait un fichier unique, `dist/chain-reaction-practice.html`, qui s'ouvre d'un double-clic, hors ligne : à envoyer aux participants avant une session.

## Les pages

| Page | Pour qui | Rôle |
|---|---|---|
| `/` (`index.html`) | joueurs | accueil des joueurs, l'adresse imprimée sur les cartes : un bouton *Play* ; s'entraîner seul est en dessous, discret. Aucun lien vers la console : l'adresse des admins est `/admin` |
| `/play` | joueurs | le jeu : carte montrée à la caméra, login tapé, ou lien ; `?solo` pour s'entraîner seul. La chaîne est rappelée dans un bandeau tout en haut, le maillon du joueur en évidence ; le plateau occupe toute la largeur et les pièces s'y déplacent d'une case par semaine ; une visite guidée s'ouvre au tour 1 de chaque partie, juste après le briefing (bouton **?** pour la revoir). La case *Fast* (les trois premières étapes de la semaine défilent seules) est décochée au début de chaque partie. En bas, *Your weeks so far* donne les semaines du joueur en chiffres, sans courbe |
| `/admin` | admins | matchs, chaînes, sièges, paramètres, ordinateur, départ / pause / reprise / secours, révélation, résultats, cartes ; comptes admins pour le super admin |
| `/live?m=…` | admin → vidéoprojecteur | écran live (ouvert depuis la console) |
| `/debrief?m=…` | admin | le débrief en 5 étapes, comme une présentation (*Previous* / *Next*, clic, roue de la souris, flèches), PDF des joueurs, export CSV |

## Mise en route (une fois)

1. **Créer le projet** sur <https://console.firebase.google.com> → *Ajouter un projet* (ex. `chain-reaction-lvmh`). Le plan gratuit Spark suffit.
2. **Ajouter une application Web** (icône `</>`). Copier l'objet `firebaseConfig` dans `public/js/config.js`, et l'identifiant du projet dans `.firebaserc` (fait pour le projet `chain-reaction-rg`, site <https://chain-reaction-rg.web.app>). Ces valeurs ne sont pas secrètes : ce sont les règles de sécurité qui protègent les données. Dans le même fichier, `PUBLIC_HOST` (ex. `chain-reaction-lvmh.web.app`) et `PROJECT_HOSTS` donnent l'adresse courte imprimée sur les cartes.
3. **Authentication** → *Méthode de connexion* → activer **E-mail/Mot de passe** et **Anonyme**.
4. **Firestore Database** → *Créer une base* en mode production, dans une région européenne (ex. `eur3` ou `europe-west9` Paris). Onglet **Règles** → coller `firestore.rules` → *Publier*.
5. **Mise en ligne** :
   - **depuis GitHub (recommandé)** : il faut une clé de compte de service, gardée comme secret du dépôt. **Sans rien installer** : [console Google Cloud](https://console.cloud.google.com/iam-admin/serviceaccounts) → projet → *IAM et administration* → *Comptes de service* → *Créer* (ex. `github-deploy`), avec les rôles **Administrateur Firebase Hosting**, **Administrateur Firebase Authentication**, **Lecteur Cloud Run** et **Lecteur des clés API** ; puis *Clés* → *Ajouter une clé* → *JSON* (un fichier est téléchargé). **Avec Node** : `npx firebase-tools login` puis `npx firebase-tools init hosting:github` crée la clé et le secret ; le renommer en `FIREBASE_SERVICE_ACCOUNT`. Dans le dépôt GitHub, *Settings → Secrets and variables → Actions* : secret `FIREBASE_SERVICE_ACCOUNT` = tout le contenu du fichier JSON ; onglet *Variables* : `FIREBASE_PROJECT_ID` = l'identifiant du projet. Ensuite chaque push sur `main` publie le site (`.github/workflows/deploy.yml`) ; pour publier tout de suite : *Actions → Deploy to Firebase Hosting → Run workflow*. La clé ne se colle nulle part ailleurs, et le fichier téléchargé peut ensuite être supprimé ;
   - **à la main** : `npx firebase-tools deploy --only hosting,firestore:rules`.
6. **Premier lancement, tout de suite après la mise en ligne** : ouvrir `https://<projet>.web.app/admin`. L'écran « First-time setup » crée le compte **super admin** (un identifiant simple comme `roberto` suffit). Il n'apparaît qu'une fois : n'importe qui pourrait le faire avant vous.
7. **Vérifier les règles** avec un petit match de test : un login qui n'existe pas doit être refusé, un admin ne doit voir que ses matchs, un joueur ne doit pas pouvoir commander pour un autre maillon. Elles n'ont pas pu être testées automatiquement ici (pas d'émulateur Firestore dans l'environnement de construction). Si la console signale une erreur en publiant `firestore.rules`, me la copier.

Les règles Firestore ne sont pas publiées par l'action GitHub : après une modification de `firestore.rules`, les recoller dans la console ou lancer `firebase deploy --only firestore:rules`.

## Déroulé d'une session

1. **Avant.** `/admin` → *New match* : nom, nombre de chaînes, semaines (36 par défaut, cachées aux joueurs), produit, sièges joués par l'ordinateur dans chaque chaîne (pour un nombre de joueurs qui n'est pas un multiple de 4), admins du match. *Parameters…* sur une chaîne pour ajuster ses réglages (ou les appliquer à toutes les chaînes qui n'ont pas commencé). *Seat cards* (à imprimer, recto verso) ou *Copy all seat links* (à coller dans un mail ou un chat).
2. **Accueil.** Distribuer les cartes, une chaîne après l'autre : quatre cartes, quatre rôles. Chaque joueur va à l'adresse écrite sur sa carte, clique *Play*, montre la carte à la caméra ou tape son login, lit le briefing — son maillon, ses délais, ses coûts, la règle (on n'échange pas de chiffres : tout se partage dans l'outil) —, peut donner son prénom (vu par l'admin seulement) et joue la semaine 1 à son rythme. La console montre qui est connecté.
3. **Départ.** *Start the game* : la semaine 2 s'ouvre dans chaque chaîne dès que ses quatre maillons ont commandé la semaine 1.
4. **Pendant.** La console montre, pour chaque chaîne, la semaine et les maillons attendus (lignes surlignées). Si un siège bloque : *Play* pour commander à sa place, ou *Computer* pour le confier à l'ordinateur. *Pause at the end of week N* pour arrêter tout le monde à la fin d'une semaine (par exemple pour faire parler la salle), puis *Resume*.
5. **Écran live.** *Live screen* dans un nouvel onglet, en plein écran (⛶) : les coûts des chaînes. Garder *Show the waves* pour la fin.
6. **Fin.** Après la dernière semaine, chaque joueur voit son coût, sans savoir ce qui s'est passé ailleurs. Demander à la salle ce que les clients ont acheté, selon elle. Puis *Show the players the whole chain* (l'écran live passe aux vagues ; les joueurs voient les coûts et les commandes de chaque maillon en chiffres, les courbes restent pour le débrief) et *Debrief* pour les 5 étapes. Après la séance, envoyer aux joueurs le *PDF for the players*.

## Les préréglages

**Les mêmes délais et la même mécanique que le beer game développé avec CentraleSupélec**, pour tous les produits : une commande met 2 semaines à atteindre le fournisseur, la marchandise 2 semaines à arriver ; le fabricant reçoit sa production 4 semaines après l'avoir lancée (2 semaines avant le début de la production, 2 semaines de production). 12 unités en stock au départ, un flux de 4 par semaine et des retards (pas de vente perdue) à tous les maillons.

**La demande par défaut : un pic temporaire.** Les clients achètent 4 par semaine, puis 8 de la semaine 3 à la semaine 6 (quatre semaines), puis de nouveau 4. Les autres profils (palier, saison, lancement) démarrent eux aussi en semaine 3 ; tout se règle dans l'éditeur.

**Les proportions de coûts de CentraleSupélec, un seul paramètre : le prix.** Dans le jeu de CentraleSupélec, une caisse coûte 0,5 par semaine en stock et 1 par semaine en retard. Ici on ne donne que le prix d'une unité : le stock coûte **0,5 % du prix par semaine** (environ 26 % par an : capital, stockage, assurance, obsolescence) et une unité en retard **le double**, soit 1 % du prix par semaine. Arrondis (au demi sous 10, à l'unité sous 100, à 5 près au-delà), les mêmes aux quatre maillons. Une caisse à 100 retrouve exactement 0,5 et 1.

| Produit | Maillons | Unité | Prix | Stock / semaine | Retard / semaine |
|---|---|---|---|---|---|
| Maroquinerie | Atelier, Entrepôt central, Hub régional, Boutique | un sac | 2 000 € | 10 € | 20 € |
| Champagne | Caves, Entrepôt de la Maison, Importateur, Caviste | une caisse de 6 bouteilles | 300 € | 1,5 € | 3 € |
| Parfum | Usine, Centre de distribution, Distributeur, Parfumerie | un carton de 6 flacons | 600 € | 3 € | 6 € |
| Horlogerie | Manufacture, Entrepôt central, Hub régional, Boutique | une montre | 8 000 € | 40 € | 80 € |
| Joaillerie | Atelier, Entrepôt central, Hub régional, Boutique | un bijou | 10 000 € | 50 € | 100 € |
| Beer game classique | Brasserie, Distributeur, Grossiste, Détaillant | une caisse | 100 pts | 0,5 pt | 1 pt |

**Tout se change, partie par partie.** Dans la console : *New match* → *Change the parameters…* avant de créer ; *Parameters of the game…* pour toutes les chaînes d'une partie (et celles ajoutées ensuite) ; *Parameters…* sur une chaîne pour la mettre à part. Dans l'éditeur : le prix d'une unité recalcule les coûts des quatre maillons (0,5 % et 1 % du prix par semaine) ; *Set for the four links* règle les délais d'un coup ; le tableau maillon par maillon permet toute exception de délais, de stock de départ et de noms ; viennent ensuite les ventes perdues en boutique, l'unité, la devise, le flux de départ, la demande (pic temporaire, palier, saison, lancement, semaine par semaine) et l'histoire du débrief. Les valeurs de départ sont dans `PRODUCTS`, en tête de `public/js/engine.js`.

## Limites du plan gratuit (Spark)

Le quota qui compte : 50 000 lectures et 20 000 écritures Firestore par jour (remis à zéro vers 9 h à Paris). Une partie entière de 36 semaines, rejouée avec un compteur (`python3 tests/quota.py`), console et écran live ouverts, coûte par chaîne de quatre joueurs environ **620 lectures et 210 écritures**, soit **~80 chaînes par jour** au total, toutes sessions confondues. La documentation de Firebase compte aussi les documents que les règles de sécurité consultent (`get()`/`exists()`) : ~1 580 lectures par chaîne, soit **~30 chaînes par jour**, le chiffre prudent. Au-delà, le jeu s'arrête jusqu'à 9 h : pour plus, passer au plan **Blaze** avec une alerte de budget (quelques centimes par session).

Avec *Others wait* coché sur toutes les chaînes : ~780 lectures et 370 écritures par chaîne (~55 chaînes par jour, ~27 au chiffre prudent). Une deuxième console, sur un autre PC, ajoute ~200 lectures par chaîne.

Ce qui tient ce budget, sans rien changer au jeu :

- **Un joueur n'écoute les commandes de sa chaîne que pendant qu'il attend ses partenaires.** Tant qu'il joue sa semaine, rien de ce qu'ils commandent ne change son écran. Page laissée longtemps sur la même semaine, ou revenue au premier plan : elle regarde une fois (au cas où l'animateur aurait joué ce siège par *Play*).
- **La console, l'écran live et le débrief ouverts dans le même navigateur partagent une seule écoute** : l'un reçoit les commandes et les passe aux autres, sur le poste. Celui qui écoute est fermé ? Un autre prend le relais tout seul. D'où l'intérêt d'ouvrir l'écran live depuis la console, sur le même PC.
- **Le signe de vie d'un joueur part toutes les cinq minutes**, et non plus avec chaque commande : la console voit les commandes arriver, et en déduit qui est là.
- **Quand la salle attend** (*Others wait*), c'est la console — ou l'écran live — qui écrit dans le match la semaine ouverte à tous : une écriture par semaine, au lieu de chaque joueur qui surveille tous les autres. Garder l'une des deux ouverte. Si tout est fermé, les pages des joueurs regardent l'horloge de temps en temps et le jeu continue, avec quelques secondes de retard.
- Les règles vérifient d'abord la « claim » pour un joueur et la fiche admin pour un animateur : chacun ne paie que sa propre vérification. **Après une mise à jour de `firestore.rules`, la recoller dans la console Firebase** (Firestore → Règles → Publier) : le déploiement automatique ne publie que le site.

Autres limites : 100 créations de comptes anonymes par heure et par adresse IP (chaque onglet de joueur en crée un) ; un réseau d'entreprise qui bloque `*.googleapis.com` empêche le jeu en ligne (tester sur place avant la session).

## Mode démo local

Tant que `public/js/config.js` contient `PASTE-…`, toutes les pages tournent en **mode local** : le match vit dans le navigateur, et plusieurs onglets du même navigateur jouent ensemble (chaque onglet = un siège). Utile pour une démo sur un poste ou pour tester. Sur un site configuré, `?backend=local` force ce mode.

## Bon à savoir

- **L'état du jeu n'est jamais stocké** : seules les commandes le sont. Chaque page rejoue la chaîne à partir des commandes, avec le même moteur (`public/js/engine.js`), y compris les commandes des robots (tirées d'une graine). **Ne rien pousser sur `main` pendant une session** : chaque push publie immédiatement, et une page rechargée calculerait avec une autre version.
- **Le login suffit pour entrer.** Pour un jeu de formation, c'est voulu : le plus simple pour les joueurs. Les comptes des admins gardent leur mot de passe.
- **Le mauvais chiffre.** Les quatre logins d'une chaîne ne diffèrent que par le dernier chiffre, le rôle. Si quelqu'un joue déjà ce siège sur un autre poste, la page le dit (« The Atelier is already being played ») avant de laisser entrer. Un lien, ou *Play* dans la console, entre sans demander.
- **Un même PC pour plusieurs parties.** *Sign out*, à côté du nom de la chaîne, rend l'écran au joueur suivant ; les commandes sont gardées. En arrivant par l'adresse du site, l'écran demande toujours la carte et propose dessous de continuer la partie du jour (12 heures). Recharger la page continue tout droit.
- **100 nouveaux comptes anonymes par heure et par réseau**, limite de Firebase : un joueur = un compte, gardé quand il change de carte sur le même onglet. Pour plus de 90 joueurs qui arrivent en même temps derrière le même wifi, relever ce quota pour quelques heures dans la console Firebase (*Authentication*, gestion des inscriptions).
- **Matchs créés avant fin décembre 2026** (avec mots de passe) : ils passent au login seul la première fois qu'un admin les ouvre dans la console. D'ici là, leurs anciens liens marchent toujours.
- **Un joueur curieux** pourrait lire les commandes des autres maillons avec les outils de développement du navigateur. Pour un jeu de formation, c'est acceptable.
- **Premier compte super admin** : à créer juste après avoir publié les règles. Un identifiant sans `@` (ex. `marie`) devient `marie@chainreaction.local` pour Firebase, sans boîte mail : pas de « mot de passe oublié », le super admin retire l'accès et renomme la personne.
- **Un siège sur deux écrans** : la première commande de la semaine l'emporte ; l'autre écran l'apprend en commandant, en revenant au premier plan ou, laissé tel quel, au bout de quelques minutes.
- **Page rechargée sans réseau** : la partie continue sur la copie gardée par l'ordinateur, la commande part quand le réseau revient.

## Développement

- `public/js/engine.js` : le moteur (simulation, préréglages, demande, robots, statistiques). Pur, testable sous Node.
- `public/js/play.js` : la page du joueur (en ligne et entraînement). `public/admin.html`, `live.html`, `debrief.html` : les pages de l'animateur ; `public/js/room.js` calcule où en est chaque chaîne pour elles ; `public/js/levers.js` (références et leviers du débrief) et `public/js/results-pdf.js` (le PDF des joueurs, dessiné avec jsPDF : `public/vendor/jspdf.umd.min.js`, copié par `npm run build:vendor`).
- `public/js/scan.js` (la carte lue par la caméra : zxing-wasm, jsQR là où WebAssembly est refusé) et `public/js/qr.js` (le code imprimé), repris de Sold Out comme les polices des cartes ; tout est servi par le site, rien ne part vers l'extérieur et l'image reste sur le poste.
- `public/js/store.js` : tout accès aux données (backend Firestore ou local, même interface), repris de Sold Out. `public/js/match.js` : chemins, codes, horloge de la salle.
- **Tests** : `node tests/engine.test.mjs` (moteur, et un tableau des préréglages joués par des robots), `python3 tests/e2e.py` (Playwright, backend local : un match complet — super admin, trois chaînes dont une jouée par l'ordinateur, rythme, pause, attente de la salle, secours, siège confié à l'ordinateur puis rendu, coupure réseau, rechargement, deux écrans, révélation, écran live, débrief, CSV, redémarrage et suppression d'une chaîne, entraînement seul), `python3 tests/login.py` (1 min : login tapé, carte montrée à une fausse webcam, cartes imprimées, un même PC pour plusieurs parties, deux joueurs sur un siège, un ancien match avec mots de passe). Captures dans `tests/out/`. `python3 tests/room.py` (3 min : qui écoute quoi, qui ouvre la semaine quand la salle attend, page rechargée sans réseau, la vraie bibliothèque Firebase réseau coupé), `python3 tests/quota.py [chaînes] [wait]` (3 min : une partie entière comptée comme Firestore la facture ; échoue si une chaîne coûte plus que prévu) et `python3 tests/storm.py [graines…]` (1 min par graine : tout arrive au hasard, chaque page est comparée à ce que disent les commandes).
- **SDK Firebase** embarqué dans `public/vendor/firebase.js` (sans CDN), version fixée dans `package.json` : `npm install && npm run build:vendor`.

## Origine

Les règles sont celles du beer game classique (MIT, années 1960 ; J. Sterman, *Modeling managerial behavior*, 1989), avec les délais et la mécanique du beer game développé avec CentraleSupélec (chaire Supply Chain). Le code est construit sur la base de Sold Out.
