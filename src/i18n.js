// -----------------------------------------------------------------------------
// Texts shown to the user (status, buttons, scene errors), English and
// French. None of them ever holds the token, a whole recipient id or what
// LINE answered word for word (the bot name of the check is cleaned and
// bounded first).
// -----------------------------------------------------------------------------

const two = (n) => String(n).padStart(2, '0');

/** "14:05 UTC": the module serves every country, so the status names UTC. */
export function utcTime(t) {
  const d = new Date(t);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`;
}

const PAUSE_WHY = {
  rate_limited: { en: 'LINE asked to slow down (429)', fr: 'LINE a demandé de ralentir (429)' },
  monthly_limit: {
    en: 'LINE says the monthly message limit of the account is reached (429)',
    fr: 'LINE dit que la limite mensuelle de messages du compte est atteinte (429)',
  },
  server: { en: 'LINE is failing (5xx)', fr: 'LINE est en panne (5xx)' },
};

export const T = {
  status: {
    no_token: {
      en: 'Type the channel access token in the configuration.',
      fr: "Saisissez le jeton d'accès du canal dans la configuration.",
    },
    bad_token: {
      en: 'The channel access token holds characters a LINE token never has (spaces, accents) or is too short: copy it again from the LINE Developers Console.',
      fr: "Le jeton d'accès du canal contient des caractères qu'un jeton LINE n'a jamais (espaces, accents) ou est trop court : copiez-le à nouveau depuis la LINE Developers Console.",
    },
    no_recipients: {
      en: 'Type the allowed recipients (LINE ids) in the configuration: messages go only to them.',
      fr: 'Saisissez les destinataires autorisés (identifiants LINE) dans la configuration : les messages ne partent que vers eux.',
    },
    bad_recipients: {
      en: 'The allowed recipients do not read (ids of 33 characters starting with U, C or R, 10 at most): nothing is sent until they are fixed.',
      fr: "Les destinataires autorisés sont illisibles (identifiants de 33 caractères commençant par U, C ou R, 10 au plus) : rien n'est envoyé tant qu'ils ne sont pas corrigés.",
    },
    config_unread: (seconds) => ({
      en: `The configuration could not be read from Gladys: new try in ${seconds} s.`,
      fr: `La configuration n'a pas pu être lue depuis Gladys : nouvel essai dans ${seconds} s.`,
    }),
    refused: {
      en: 'LINE refused the channel access token at the last send (401): no scene uses it any more. Type another one, or check it with "Send a test message" or "Check the channel".',
      fr: "LINE a refusé le jeton d'accès du canal au dernier envoi (401) : plus aucune scène ne l'utilise. Saisissez-en un autre, ou vérifiez-le avec « Envoyer un message de test » ou « Vérifier le canal ».",
    },
    paused: (time, why) => ({
      en: `${(PAUSE_WHY[why] ?? PAUSE_WHY.server).en}: nothing is sent before ${time}.`,
      fr: `${(PAUSE_WHY[why] ?? PAUSE_WHY.server).fr} : rien n'est envoyé avant ${time}.`,
    }),
    forbidden: {
      en: 'LINE refused the rights of the channel at the last send (403): check the channel in the LINE Developers Console.',
      fr: 'LINE a refusé les droits du canal au dernier envoi (403) : vérifiez le canal dans la LINE Developers Console.',
    },
    ready: (cap, count) => ({
      en: `Ready: messages leave only from a scene action or the test button, to the ${count} allowed recipient(s), ${cap} messages per 24 hours at most.`,
      fr: `Prêt : un message ne part que d'une action de scène ou du bouton de test, vers les ${count} destinataire(s) autorisé(s), ${cap} messages par 24 heures au plus.`,
    }),
    data_unwritable: {
      en: ' /data could not be written: until it is, 2 messages per 24 hours at most leave.',
      fr: " /data n'a pas pu être écrit : tant qu'il ne l'est pas, 2 messages par 24 heures au plus partent.",
    },
    data_unreadable: {
      en: ' /data is unreadable: until it is read, 2 messages per 24 hours at most leave.',
      fr: " /data est illisible : tant qu'il n'est pas lu, 2 messages par 24 heures au plus partent.",
    },
  },

  // Why a message did not leave, or may have left.
  reason: {
    no_token: { en: 'no channel access token', fr: "pas de jeton d'accès du canal" },
    bad_token: {
      en: 'the channel access token does not read',
      fr: "le jeton d'accès du canal est illisible",
    },
    data_pending: { en: '/data is not read yet', fr: "/data n'est pas encore lu" },
    data_unsafe: {
      en: '/data is unreadable or could not be written: 2 messages per 24 hours at most',
      fr: "/data est illisible ou n'a pas pu être écrit : 2 messages par 24 heures au plus",
    },
    config_unread: {
      en: 'the configuration is not read yet',
      fr: "la configuration n'est pas encore lue",
    },
    no_recipients: {
      en: 'no allowed recipient in the configuration',
      fr: 'aucun destinataire autorisé dans la configuration',
    },
    bad_recipients: {
      en: 'the allowed recipients of the configuration do not read',
      fr: 'les destinataires autorisés de la configuration sont illisibles',
    },
    bad_id: {
      en: 'a recipient does not read (an id of 33 characters starting with U, C or R)',
      fr: 'un destinataire est illisible (identifiant de 33 caractères commençant par U, C ou R)',
    },
    not_listed: {
      en: 'a recipient is not among the allowed recipients of the configuration',
      fr: "un destinataire n'est pas parmi les destinataires autorisés de la configuration",
    },
    empty_text: { en: 'the text is empty', fr: 'le texte est vide' },
    queue_full: {
      en: 'too many messages waiting for their turn',
      fr: 'trop de messages attendent leur tour',
    },
    time: { en: 'no time left for the request', fr: 'plus le temps de faire la requête' },
    stopped: { en: 'the integration stopped', fr: "l'intégration s'est arrêtée" },
    paused: { en: 'LINE asked for a pause', fr: 'LINE a demandé une pause' },
    cap: {
      en: 'the cap of messages per 24 hours is reached',
      fr: 'le plafond de messages par 24 heures est atteint',
    },
    refused: {
      en: 'the channel access token was refused (401)',
      fr: "le jeton d'accès du canal a été refusé (401)",
    },
    forbidden: { en: 'channel rights refused (403)', fr: 'droits du canal refusés (403)' },
    invalid: {
      en: 'refused by LINE (400: unknown recipient, or one that never added the account)',
      fr: "refusé par LINE (400 : destinataire inconnu, ou qui n'a jamais ajouté le compte)",
    },
    monthly_limit: {
      en: 'the monthly message limit of the LINE account is reached (429)',
      fr: 'la limite mensuelle de messages du compte LINE est atteinte (429)',
    },
    rate_limited: { en: 'LINE asked to slow down (429)', fr: 'LINE a demandé de ralentir (429)' },
    server: { en: 'LINE failed (5xx)', fr: 'LINE en panne (5xx)' },
    timeout: { en: 'LINE did not answer in time', fr: "LINE n'a pas répondu à temps" },
    network: { en: 'network error', fr: 'erreur réseau' },
    redirect: { en: 'unexpected redirect', fr: 'redirection inattendue' },
    duplicate: {
      en: 'LINE says the request was already accepted (409)',
      fr: 'LINE dit que la requête a déjà été acceptée (409)',
    },
    http: { en: 'unexpected answer', fr: 'réponse inattendue' },
    too_large: { en: 'answer too large', fr: 'réponse trop grande' },
  },

  /** The summary of a send, for the scene log and the test button. */
  summary({ accepted, uncertain, notSent, reasons, truncated }) {
    const why = (lang) => [...reasons].map((r) => T.reason[r]?.[lang] ?? r).join(', ');
    const parts = { en: [], fr: [] };
    if (accepted) {
      parts.en.push(`${accepted} message(s) accepted by LINE`);
      parts.fr.push(`${accepted} message(s) accepté(s) par LINE`);
    }
    if (uncertain) {
      parts.en.push(
        `${uncertain} sent without confirmation (may have left: not tried again, to avoid a second message counted in the quota)`,
      );
      parts.fr.push(
        `${uncertain} envoyé(s) sans confirmation (a pu partir : pas de nouvel essai, pour éviter un second message compté dans le quota)`,
      );
    }
    if (notSent) {
      parts.en.push(`${notSent} not sent`);
      parts.fr.push(`${notSent} non envoyé(s)`);
    }
    let en = parts.en.join('; ');
    let fr = parts.fr.join(' ; ');
    if (reasons.size) {
      en += ` (${why('en')})`;
      fr += ` (${why('fr')})`;
    }
    if (truncated) {
      en += '. The text was cut to the maximum length.';
      fr += '. Le texte a été coupé à la longueur maximale.';
    }
    return { en: `${en}.`.replace('..', '.'), fr: `${fr}.`.replace('..', '.') };
  },

  /** The bot name of the check: printable, 30 characters at most, else empty. */
  safeName(raw) {
    if (typeof raw !== 'string') return '';
    const clean = raw
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2064\ufeff"]/g, '')
      .trim();
    return [...clean].slice(0, 30).join('');
  },

  check: {
    ok: (name, limit, used) => {
      const bot = name ? ` (bot "${name}")` : '';
      let en = `LINE accepted the channel access token${bot}.`;
      let fr = `LINE a accepté le jeton d'accès du canal${name ? ` (bot « ${name} »)` : ''}.`;
      if (used !== undefined && typeof limit === 'number') {
        en += ` This month: ${used} of ${limit} messages used.`;
        fr += ` Ce mois-ci : ${used} messages utilisés sur ${limit}.`;
      } else if (used !== undefined) {
        en += ` This month: ${used} messages used.`;
        fr += ` Ce mois-ci : ${used} messages utilisés.`;
      } else if (typeof limit === 'number') {
        en += ` Monthly limit: ${limit} messages.`;
        fr += ` Limite mensuelle : ${limit} messages.`;
      }
      if (limit === 'none') {
        en += ' No monthly limit is set on this account.';
        fr += " Aucune limite mensuelle n'est fixée sur ce compte.";
      }
      return { en, fr };
    },
    refused: {
      en: 'LINE refused the channel access token on the bot info route (401). This alone does not block sending: the "Send a test message" button tells whether it can send.',
      fr: "LINE a refusé le jeton d'accès du canal sur la route d'informations du bot (401). Cela seul ne bloque pas l'envoi : le bouton « Envoyer un message de test » dit s'il peut envoyer.",
    },
    refused_blocked: {
      en: 'LINE refused the channel access token on the bot info route (401), and LINE had already refused it for sending: scenes still do not use it. Type another one, or check it with "Send a test message".',
      fr: "LINE a refusé le jeton d'accès du canal sur la route d'informations du bot (401), et LINE l'avait déjà refusé à l'envoi : les scènes ne l'utilisent toujours pas. Saisissez-en un autre, ou vérifiez-le avec « Envoyer un message de test ».",
    },
    no_info: {
      en: 'LINE accepted the channel access token; the channel does not allow reading the bot info (403).',
      fr: "LINE a accepté le jeton d'accès du canal ; le canal ne permet pas de lire les informations du bot (403).",
    },
  },

  testText: 'Gladys: test message from the LINE integration.',
};

/** An Error for a scene log: English first, then French. */
export function sceneError(message) {
  return new Error(`${message.en} | ${message.fr}`);
}

/** A reason alone, as a two-language message. */
export function reasonMessage(code, prefix = { en: 'Nothing sent', fr: 'Rien envoyé' }) {
  const r = T.reason[code] ?? { en: code, fr: code };
  return { en: `${prefix.en}: ${r.en}.`, fr: `${prefix.fr} : ${r.fr}.` };
}
