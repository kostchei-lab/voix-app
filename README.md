# Voix

Appli web d'entraînement vocal, pensée pour l'iPhone (Safari, ajoutée à l'écran d'accueil).
Tout se passe sur l'appareil : aucun son ne part sur Internet.

Ce dépôt est la seule source du code (Voix, Poésies, Souffleur, page de test) ; il est publié par GitHub Pages depuis `main`.
Les notes de projet et les recherches sont ailleurs, dans un dépôt privé.

## Nouveau dans la version 0.4

- **Parole → Zone calme** : parler debout avec la voix du calme. Une courbe de hauteur défile sur fond de bande verte
  (125 à 145 Hz) ; au-dessus, le chiffre de « centre » (médiane de la dernière seconde de voix) et un message dès que
  ce centre sort de la bande, avec un cadre rouge. Cinq étapes : assis, debout, deux phrases, parole libre (20 à 30 s,
  bouton « J'ai fini »), puis « sans regarder ». Verdict par phrase : centre, part du temps dans la zone, étendue de la
  mélodie (alerte si la voix devient plate). Score : centre de la voix debout, temps dans la zone, écart assis → debout,
  avec historique, courbe d'évolution et export JSON.

## Version 0.3

- **Parole** : exercices de prise de parole. Premier exercice : l'**échelle de projection**.
  Une phrase de référence à voix normale, puis des paliers à +2, +4 et +6 dB, avec deux jauges en direct
  (volume par rapport à la référence, hauteur avec une limite à +2 demi-tons), un verdict après chaque phrase,
  et un dernier passage « sans regarder » (jauges masquées). Score de séance : montée de hauteur estimée pour +6 dB
  et pente en cents par dB, gardés sur l'appareil, avec l'historique, une courbe d'évolution et un export JSON.

## Ce que fait la version 0.2

- **Miroir** : la hauteur de ta voix en direct sur une portée (do ré mi, la3 = 440 Hz), le volume en dessous,
  la note et l'écart en cents, et sur les 30 dernières secondes : hauteur médiane, étendue d'intonation, volume.
- **Bilan** : le bilan vocal guidé, étape par étape (consignes et textes à l'écran), chaque prise nommée
  automatiquement, possibilité de refaire ou de passer, questionnaire intégré, envoi de tout en un seul partage.
- **Prises** : enregistrement en WAV 16 bits avec les mesures (toutes les 20 ms), écoute, partage du `.wav` et du `.json`.
- **Micro** : choix de l'entrée, vérification que les traitements automatiques sont coupés, niveaux, crête,
  saturations, bruit de fond.

## Autres applis du dépôt (prototypes, 22 novembre 2026)

- **`poesies/`, Mes poésies** (iPad, enfants de 7 à 10 ans) : apprendre une poésie en trois étapes (je lis, avec des trous,
  par cœur). L'iPad suit le texte mot à mot (reconnaissance vocale de Safari), souffle une lettre puis le mot quand on
  bloque, marque les mots sautés et donne des étoiles. Poésies ajoutées par le parent, gardées sur l'iPad.
  Version 0.2.0 (4 décembre 2026) : suivi de la voix repris de Répétition (mots de même son, nombres, élisions, « euh »,
  doublons de Safari ; mot « presque » juste en violet, sans pénalité ; un vers oublié est retrouvé plus loin) ; un profil
  par enfant (« Qui récite ? ») ; mode avion demandé avant chaque séance (la page vérifie qu'elle n'atteint plus le site,
  `ping.txt`, jamais servi par la copie hors connexion) ; import PDF, Word, texte (pdf.js de `repetition/lib/`), strophes
  gardées ; page « Pour les parents » avec un rapport d'essai à copier (des nombres seulement).
  **Version 0.2.1 (5 décembre 2026)**, après le premier essai sur iPhone en mode avion (après « J'arrête » et un changement
  d'étape, micro ouvert mais plus aucun mot reconnu ; mots bien dits marqués en orange ou en violet) :
  - une seule écoute, ouverte au premier « Je commence » et gardée d'une séance à l'autre (autre étape, « Recommencer »,
    « Je continue ») ; fermée écran éteint, Internet revenu, ou après 3 minutes sans séance ; avant de la rouvrir, la page
    attend la fin de la précédente ; une écoute rouverte qui ne reçoit rien est signalée, avec « Réveiller l'écoute »
    (la page se recharge sur la même poésie et la même étape) ;
  - mots jugés moins sévèrement : clé « à l'oreille » plus complète (maître / mètre, tint / teint, en / an, un / hein,
    renard / renards, vers / ver / vert, hé / eh), petit mot seul que la dictée a avalé compté dit, marque orange ou violette
    des derniers mots montrée une fois la dictée posée, plus de recollage « renard s' » = « renards ». Sur des récitations
    justes simulées avec une dictée imparfaite (4 poèmes du domaine public, `tests/mesure-poesies.cjs`) : récitations sans
    rien d'orange 11,8 % → 95,6 %, mots marqués sautés à tort 2,27 → 0,06 pour 100 mots ; vrais mots sautés trouvés
    98,1 % → 97,0 %, vrais mots remplacés 97,5 % → 97,5 % ;
  - rapport : écoute gardée ou rouverte, résultats reçus par ouverture, petits mots accordés ; option « Mots du Corbeau »
    (l'exemple du domaine public seulement) : mots marqués et ce que l'iPad a entendu.
  **Version 0.3.0 (31 décembre 2026)** : ajout d'une poésie **par photo** (prise ou choisie, plusieurs à la suite). La lecture se fait
  dans la page (`poesies/photo.js` ; tesseract.js et modèle français dans `poesies/lecture/`, environ 8 Mo gardés à la première
  utilisation) : la photo n'est ni envoyée ni gardée. Quatre coins à placer (biais corrigé), quarts de tour, ombres et inclinaison
  corrigées, photo couchée relue dans l'autre sens, strophes retrouvées, mots douteux (ou absents d'une liste de mots français)
  encadrés et listés, encre non lue encadrée en pointillé, relecture à cocher photo par photo avant d'enregistrer. Texte commencé gardé si
  l'iPad recharge la page ; poésie enregistrée corrigeable (page des parents). Pour du texte imprimé, pas pour l'écriture à la main. Tests : `node tests/e2e-poesies-photo.cjs . <captures>`,
  mesure sur photos simulées : `node tests/mesure-photo.cjs`.
  Aussi dans la 0.3.0 : **trous qui changent** à chaque tour (tous les mots cachés en trois tours, mots ratés remis) ; **un passage** au
  choix (strophe, ou premier et dernier vers) aux trois étapes, sans compter dans les étoiles ; **mode « pas à pas »**
  (`poesies/guide.js`) : morceaux de 2 à 6 vers, lecture à voix haute, sens, trous, première lettre, par cœur différé, enchaînement,
  rappels après 1, 3, 7, 14, 30 jours, date de récitation. Corrigé : redire deux fois de suite le même texte n'est plus pris pour un
  doublon de Safari. Tests : `node tests/guide.test.cjs`, `node tests/e2e-poesies-guide.cjs . <captures>`.
- **`souffleur/`, Souffleur** (iPhone, théâtre), phase « travailler le jeu » : la lecture de Claude (mots à appuyer,
  respirations, intention, conseil) à côté de chaque réplique, et pour chaque prise le débit, les pauses, la mélodie
  (étendue, fin montante ou descendante) et le volume, avec réécoute et rappel de la prise précédente. Réutilise le micro
  et la mesure de hauteur de Voix (`js/`).
- **`repetition/`, Répétition** (iPhone, 27 novembre 2026) : réviser un rôle. Texte importé d'un PDF, d'un Word (.docx),
  d'un fichier texte ou collé ; personnages repérés (« NOM : texte », « NOM. — texte », nom seul sur une ligne ; sans
  personnages, tout le texte est à soi, paragraphe par paragraphe). Séance : le signal s'affiche, une seule écoute pour
  toute la séance (pas d'ouverture par réplique), mots allumés au fil de la voix, souffleur à l'écran après 3 s de blanc
  (première lettre, moitié du mot, mot), mots sautés et approchés signalés sans bloquer, bilan et rapport technique sans
  le texte. Le texte reste dans la mémoire de la page ; lecture des PDF par pdf.js 4.10.38 (licence Apache 2.0, `repetition/lib/`).
  **Version 0.3 (30 novembre 2026, essai)** : option « Signal à voix haute » : la voix française de l'iPhone (synthèse,
  voix au choix, réglage gardé) lit la dernière réplique avant la sienne ; pendant la voix, ni chrono ni aide, et ce que le
  micro capte n'est pas compté ; la page reprend seule si la voix ne finit pas. Le rapport dit si l'écoute a tenu après la voix.
  **Version 0.2 (28 novembre 2026)**, éprouvée sur 13 vraies pièces du domaine public (corpus DraCor) mises en texte, Word et PDF
  de huit façons, et sur 15 000 répliques dictées avec des erreurs de dictée simulées :
  - formats reconnus en plus : « NOM (didascalie) : texte », « NOM<tabulation>texte » (colonnes de Word), nom en colonne dans
    un PDF, liste des personnages (« Personnages », « Distribution ») jamais dite, personnages numérotés (« FEMME 1 »),
    « 1ER GARDE », « M. PERRIN », « Mme Aubry », « A » et « B », monologue (un seul personnage) ;
  - Word et PDF : l'italique devient didascalie (ligne entière, ou passage de deux mots ou plus ; un mot seul en italique reste
    dit) ; en-têtes et pieds de page répétés retirés ; mots coupés en fin de ligne recollés ; texte en UTF-16 ;
  - suivi de la voix par alignement global (au lieu de règles mot à mot) : homophones (« se » pour « ce »), nom coupé en deux par
    la dictée (« jus tice »), chiffres et « 2e » du texte, « M. » dit « monsieur », « t’es » dit « tu es », « euh » ignorés,
    petit mot oublié avant le dernier mot. Répliques reconnues finies, dictée bruitée : 98,0 % (contre 92,3 %) ; mots marqués
    sautés à tort : 0,29 par réplique (contre 1,14) ;
  - séance : une poésie récitée d'un trait n'est plus perdue d'un morceau à l'autre ; réplique muette (« … ») ; le souffleur vient
    même si l'iPhone coupe l'écoute pendant un blanc ; plus de faux doublon (« Là » puis « Laissez-moi ») ; pdf.js sur les iOS
    d'avant 17.4.
- **`souffleur-test/`** : page de test de la reconnaissance vocale sur iPhone (v5.1 : appli fermée entre deux essais ;
  M sur huit échanges, page rechargée, lecteur ordinaire puis lecteur de la page, micro de la page seul sans la
  reconnaissance d'Apple, écouteurs, mode avion pour savoir si la reconnaissance se fait sur l'iPhone).

Tests : `npm test` (dont les mesures de Souffleur), `node tests/e2e-poesies.cjs . <captures>` (dont une écoute qui devient sourde
quand on la rouvre), `node tests/mesure-poesies.cjs poesies/index.html [<autre version>] [--exemples]` (suivi de Poésies sur des récitations simulées),
`node tests/e2e-souffleur-test.cjs . <captures>` (page de test v5.1), `node tests/e2e-repetition.cjs . <captures>` (Répétition, scène inventée seulement),
`node tests/e2e-repetition-textes.cjs . <captures>` (Répétition 0.2 : formats de textes, dictée imparfaite, Word, PDF, séances ; textes inventés seulement),
`node tests/e2e-repetition-voix.cjs . <captures>` (Répétition 0.3 : signal à voix haute, synthèse simulée),
mesure sur de vraies pièces : voir `tests/corpus/README.md`,
`python3 tests/make-test-replique.py <replique.wav>` puis `node tests/e2e-souffleur-jeu.cjs . <replique.wav> <captures>`.

## Technique

- Capture : `getUserMedia` avec annulation d'écho, réduction de bruit et gain automatique désactivés, AudioWorklet.
- Hauteur : décimation à environ 16 kHz puis méthode de McLeod (NSDF), une analyse toutes les 20 ms sur 64 ms.
  Erreur inférieure à 1 cent sur des voyelles synthétiques de 65 à 784 Hz (`npm test`).
- Hors connexion : service worker, réseau d'abord puis copie locale.

## Tests

- `npm test` : détection de hauteur sur signaux synthétiques, calculs de l'échelle de projection et de la zone calme (Node).
- `node tests/e2e-parole.cjs <silence.wav> <dossier>` : séance complète d'échelle de projection, phrases injectées.
- `node tests/e2e-calme.cjs <silence.wav> <dossier>` : séance complète de zone calme (390 px clair et sombre, 1280 px),
  phrases injectées, rechargement de la page pour vérifier l'historique.
- `node tests/e2e.cjs <voix.wav> <dossier>` et `node tests/e2e-bilan.cjs <voix.wav> <dossier>` : tests de bout en bout
  dans Chromium avec un faux micro
  (fichier créé par `python3 tests/make-test-voice.py <voix.wav>`).

## Mise en ligne (GitHub Pages)

Settings → Pages → Build and deployment → Source : « Deploy from a branch », choisir la branche et le dossier racine, Save.
L'adresse de l'appli s'affiche ensuite en haut de cette page de réglages.
