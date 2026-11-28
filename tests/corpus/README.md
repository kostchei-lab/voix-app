# Mesure de Répétition sur de vraies pièces

Outils pour mesurer, sans iPhone, ce que `repetition/` comprend de vrais textes et de vraies dictées. Aucun texte n'est gardé
dans ce dépôt : les pièces viennent du corpus DraCor (domaine public, TEI), récupéré à part.

1. Le corpus (une partie suffit) :
   `git clone --depth 1 --filter=blob:none --sparse https://github.com/dracor-org/fredracor && cd fredracor && git sparse-checkout set --no-cone 'tei/moliere-*' 'tei/racine-*' 'tei/rostand-*'`
2. Les fichiers (texte, Word, PDF en huit mises en page, avec la vérité « qui dit quoi ») ; il faut `python-docx` et LibreOffice (`soffice`) :
   `python3 -I gen.py <fredracor/tei> <gen> moliere-misanthrope racine-phedre rostand-cyrano …`
3. Le repérage dans la vraie page : `node run.cjs <racine voix-app> <gen> <res>`, puis `python3 -I score.py <gen> <res> [détail]`
   (part des mots attribués au bon personnage, mal attribués, manquants, en trop ; faux personnages).
4. Le suivi de la voix : `python3 -I noise.py <gen> <cas.json>` (répliques « dictées » avec des erreurs réalistes : homophones,
   fins de mots, mots avalés, « euh », noms propres coupés, formes anciennes, chiffres), puis `node sim.cjs <racine voix-app> <cas.json> [profil]`
   (répliques reconnues finies, mots marqués sautés ou approchés).

Résultats du 28 novembre 2026 (13 pièces, 1 500 répliques × 10 profils), version 0.1.0 → 0.2.0 :
- mots bien attribués : « NOM (didascalie) : » 87,2 % → 99,8 % ; nom + tabulation (Word) 0 % → 99,8 % ;
  PDF avec titre en en-tête 88,7 % → 99,1 % ; nom en colonne dans un PDF 0,7 % → 97,0 % ; mots en trop (didascalies en italique,
  en-têtes, numéros de page) dans Word et PDF : 7 à 10 % → 0,1 à 0,3 % ;
- dictée bruitée (« tout_ensemble ») : répliques finies 92,3 % → 98,0 %, mots sautés à tort 1,14 → 0,29 par réplique.

Limite connue : un texte copié-collé perd l'italique ; ses didascalies sans parenthèses restent à dire (6,7 % de mots en trop
sur les éditions classiques). Importer le fichier Word ou PDF plutôt que copier-coller.
