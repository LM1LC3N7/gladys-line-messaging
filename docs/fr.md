# LINE Messaging pour Gladys Assistant

Intégration non officielle, sans lien avec LY Corporation (LINE). Vos scènes
Gladys envoient des messages texte LINE depuis **votre propre compte LINE
Official Account**, par la LINE Messaging API officielle
(`https://api.line.me`). Les messages ne partent que vers les destinataires
listés dans la configuration.

> Jamais testé avec un vrai compte LINE : le module a été écrit d'après la
> documentation officielle et testé contre un faux serveur qui répond comme la
> documentation l'indique.

## Ce qu'il faut

1. Un compte LINE Official Account avec la Messaging API activée : créez un
   canal Messaging API dans la [LINE Developers Console](https://developers.line.biz/console/).
2. Un **jeton d'accès de canal longue durée** : onglet Messaging API du canal,
   « Channel access token », Issue.
3. Les **identifiants** des destinataires :
   - votre identifiant d'utilisateur est affiché comme « Your user ID » dans
     l'onglet Basic settings du canal (`U` suivi de 32 caractères) ;
   - l'identifiant d'une autre personne, d'un groupe (`C…`) ou d'un salon
     (`R…`) n'est donné par LINE qu'à un webhook (ce module n'en reçoit pas) :
     relevez-le avec un outil à vous, par exemple le journal de webhook de la
     console.
     La personne doit avoir ajouté le compte en ami ; le compte doit être
     membre du groupe.

## Configuration

| Champ                                    | Rôle                                                                                                                            |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| Jeton d'accès du canal                   | Gardé par Gladys dans sa base, jamais réaffiché, envoyé seulement à LINE (en-tête Authorization).                               |
| Destinataires autorisés                  | Jusqu'à 10 identifiants, séparés par des virgules. Aucun message ne part vers un autre.                                         |
| Nombre maximal de messages par 24 heures | De 1 à 200, 6 par défaut. Un par destinataire, sur 24 heures glissantes, gardé dans `/data` après un redémarrage.               |
| Longueur maximale du texte               | De 20 à 5000 caractères (le maximum de LINE ; un emoji compte pour deux). Un texte plus long est coupé et se termine par « … ». |
| Messages silencieux                      | Désactivé par défaut. Activé, les destinataires ne reçoivent pas de notification.                                               |

## Le quota mensuel

Chaque message compte dans le quota mensuel de messages de votre plan LINE.
Le quota gratuit dépend du pays du compte (par exemple 200 messages par mois
sur le plan gratuit Communication au Japon ; voyez les plans de votre pays sur
le site professionnel de LINE). Un message vers un groupe ou un salon compte
**une fois par membre** dans le quota LINE, mais une fois dans le plafond du
module. Quand le quota est épuisé, LINE refuse les messages (429 « monthly
limit ») : le module n'envoie alors plus rien pendant 6 heures et le dit dans
le statut ; « Vérifier le canal » lève cette pause dès que LINE indique des
messages restants.

Le plafond par défaut (6 par 24 heures, environ 180 par mois) reste sous le
plus petit quota gratuit connu ; montez-le si votre plan le permet.

## Action de scène « Envoyer un message LINE »

- **Texte** : le message (variables de la scène permises).
- **Destinataires** : vide, envoie à tous les destinataires autorisés ; sinon
  seulement des identifiants de la liste, séparés par des virgules. Un
  identifiant hors de la liste refuse toute l'action, rien n'est envoyé.

Sorties pour les actions suivantes : `sent` (messages acceptés par LINE),
`not_sent` (destinataires non atteints), `message_ids` (identifiants LINE,
séparés par des virgules), `truncated` (le texte a été coupé).

## Boutons

- **Vérifier le canal** : demande à LINE s'il accepte le jeton, le nom du bot
  et les messages utilisés ce mois-ci. N'envoie aucun message.
- **Envoyer un message de test** : un message (compté dans le plafond et dans
  le quota LINE) au destinataire saisi, ou au premier autorisé.

## Sécurité

- Un message ne part que de l'action de scène ou du bouton de test : rien au
  démarrage, à une reconnexion, ni quand la configuration est enregistrée.
- Une requête à la fois ; 20 en attente au plus.
- Un message qui a pu partir (pas de réponse à temps, connexion coupée, 5xx,
  409, 4xx non documenté) n'est **jamais renvoyé** : un second essai pourrait
  être un second message compté dans le quota. Le journal de la scène dit
  « envoyé sans confirmation ».
- Un message que LINE a sûrement refusé (400, 401, 403, 404, 413, 429) rend sa
  place dans le plafond.
- Un jeton refusé (401) n'est plus utilisé par les scènes tant que vous n'en
  saisissez pas un autre, ou qu'un bouton ne réussit pas avec lui. Seules deux
  empreintes de 8 bits sont gardées dans `/data`.
- Après un 429 de débit : une pause (Retry-After s'il est donné, de 60 s à
  6 heures) ; après un 5xx : 60 s, doublées à chaque répétition, 6 heures au
  plus. Gardée dans `/data`.
- Tant que `/data` ne peut être lu ou écrit, 2 messages par 24 heures au plus
  partent, car leur compte ne survivrait pas à un redémarrage.
- Le jeton, les identifiants complets et les textes ne sont jamais écrits
  dans les journaux, le statut ni `/data` (identifiants affichés `U1a2b…`).

## Non inclus

Réception de messages (webhook), images et autres types de messages, diffusion
à tous les amis, le service LINE Notify (fermé par LINE en 2025).

LINE et son logo sont des marques de LY Corporation. Cette intégration est non officielle, sans lien avec LY Corporation ni approuvée par LY Corporation.
