/**
 * Client-side guardrails for live voice transcripts. The server locks the model's instructions;
 * these checks act on what is heard and said in real time: an abusive user turn mutes that
 * reply, and personal details never reach the on-screen captions. Mirrors the server rules in
 * services/api/src/kuber_api/ai/guardrails.py (a subset: the cheap, high-precision checks).
 */

const LEET: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
};

const ABUSE_STEMS = [
  'fuck', 'motherfuck', 'shit', 'bitch', 'bastard', 'asshole', 'cunt', 'whore', 'slut',
  'nigger', 'nigga', 'faggot', 'dickhead', 'wanker',
  'chutiy', 'madarchod', 'maderchod', 'behenchod', 'bhenchod', 'bhosd', 'bhosad', 'gandu', 'harami',
]; // prettier-ignore
const ABUSE_EXACT = new Set([
  'bsdk', 'stfu', 'kys', 'fuk', 'fuking', 'retard', 'retards', 'retarded', 'lund', 'lauda', 'lawda',
  'randi', 'twat', 'twats', 'chutia',
]); // prettier-ignore
const ABUSE_ALLOW = new Set(['shitake', 'shiitake']);
// Devanagari forms of the commonest Hindi abuse, since transcripts may come back in script.
const ABUSE_SCRIPT = /(चूतिय|मादरचोद|बहनचोद|भोसड|गांडू|हरामी|रंडी)/;
const ABUSE_PHRASES = [/\bkill (?:your|ur)self\b/, /\bgo (?:and )?die\b/, /\bteri maa\b/];

function normalise(text: string): string {
  return text.toLowerCase().replace(/[013457@$]/g, (c) => LEET[c] ?? c);
}

export function isAbusive(text: string): boolean {
  const low = text.toLowerCase();
  if (ABUSE_SCRIPT.test(text) || ABUSE_PHRASES.some((p) => p.test(low))) return true;
  const plain = normalise(text);
  // "f.u.c.k" and "f u c k": join single letters split by separators.
  const joined = plain.replace(/\b\w(?:[.\-_* ]\w\b)+/g, (m) => m.replace(/[.\-_* ]/g, ''));
  for (const source of [plain, joined]) {
    for (const raw of source.match(/[a-z]+/g) ?? []) {
      const w = raw.replace(/(.)\1{2,}/g, '$1');
      if (ABUSE_ALLOW.has(w)) continue;
      if (ABUSE_EXACT.has(w) || ABUSE_STEMS.some((s) => w.startsWith(s))) return true;
    }
  }
  return false;
}

export function luhnOk(digits: string): boolean {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let n = Number(digits[digits.length - 1 - i]);
    if (i % 2) n = n * 2 > 9 ? n * 2 - 9 : n * 2;
    sum += n;
  }
  return digits.length > 0 && sum % 10 === 0;
}

// Phones before cards: "+91 98765 43210" is also 12 digits.
const PII: [RegExp, string, ((m: string) => boolean)?][] = [
  [/\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b/g, 'email'],
  [/\b[A-Z]{3}[ABCFGHLJPT][A-Z]\d{4}[A-Z]\b/g, 'PAN'],
  [/(?<![\w])\+\d{1,3}[\s-]?\(?\d{2,4}\)?(?:[\s-]?\d{3,5}){2,3}\b/g, 'phone'],
  [/(?<![\w.,])[6-9]\d{4}[\s-]?\d{5}(?![\w.,]*\d)/g, 'phone'],
  [/(?<!\d)[2-9]\d{3}[ -]\d{4}[ -]\d{4}(?!\d)/g, 'Aadhaar'],
  [/(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g, 'card number', (m) => luhnOk(m.replace(/\D/g, ''))],
];

/** Personal identifiers replaced with "[… removed]" for display. */
export function redactPii(text: string): string {
  let out = text;
  for (const [pattern, kind, check] of PII) {
    out = out.replace(pattern, (m) => (check && !check(m) ? m : `[${kind} removed]`));
  }
  return out;
}

export function safeCaption(text: string): string {
  return redactPii(text).replace(/[\p{L}\p{N}@$]+/gu, (w) =>
    isAbusive(w) ? w[0] + '*'.repeat(Math.max(0, w.length - 1)) : w,
  );
}

export const ABUSE_REPLY =
  'Let’s keep it respectful. Ask me anything about markets, money or the economy.';
