/**
 * QuickBiz Contact Parser Service
 * Deterministic, layout-aware business card parser with OCR artifact repair,
 * scale-invariant reading-order clustering, Unicode name support, domain matching,
 * and multi-signal scoring.
 */

const HONORIFIC_PREFIX_REGEX = /^(?:(?:dr|prof|mr|mrs|ms|miss|sir|madam|er|adv|rev|hon|capt|col|maj|gen|lt|shri|smt)\.?\s+)+/i;
const CA_PREFIX_REGEX = /^(?:c\.?a\.?)\s+(?=\p{L})/iu;
const NAME_SUFFIX_REGEX = /(?:,\s*|\s+)(?:m\.?d\.?|ph\.?\s*d\.?|esq\.?|c\.?p\.?a\.?|m\.?b\.?a\.?|jr\.?|sr\.?|ii|iii|iv)\b\.?/gi;
const HONORIFIC_HOSTS = new Set(['dr', 'prof', 'mr', 'mrs', 'ms', 'er', 'adv', 'st']);

const DESIGNATION_KEYWORDS = [
  // C-Suite & Executive Leadership
  'ceo', 'cto', 'cfo', 'coo', 'cmo', 'cio', 'ciso', 'chro', 'cpo', 'cro',
  'chief executive officer', 'chief technology officer', 'chief operating officer',
  'chief financial officer', 'chief medical officer', 'chief medical director',
  'chief marketing officer', 'chief revenue officer', 'chief product officer',
  'managing director', 'general manager', 'president', 'vice president', 'vp', 'avp', 'svp', 'evp',
  'founder', 'co-founder', 'cofounder', 'partner', 'managing partner', 'director', 'principal',
  'owner', 'proprietor', 'head of', 'head',

  // Tech, Product & Design
  'architect', 'software architect', 'solutions architect', 'lead architect', 'cloud architect',
  'software engineer', 'frontend engineer', 'backend engineer', 'full stack', 'fullstack', 'developer',
  'programmer', 'devops', 'sre', 'data scientist', 'machine learning', 'ai engineer',
  'qa engineer', 'tech lead', 'technical lead', 'engineering manager', 'systems engineer', 'network engineer',
  'product manager', 'project manager', 'program manager', 'product lead', 'scrum master',
  'product designer', 'ui designer', 'ux designer', 'ui/ux designer', 'lead product designer',
  'creative director', 'art director', 'graphic designer', 'staff engineer', 'principal engineer',

  // Medical, Legal & Professional
  'chartered accountant', 'certified public accountant', 'ca', 'cpa',
  'advocate', 'attorney', 'lawyer', 'legal counsel', 'general counsel', 'general legal counsel',
  'physician', 'surgeon', 'doctor', 'ayurvedic physician', 'oncologist', 'pediatrician', 'dentist',
  'consultant', 'principal consultant', 'senior consultant', 'analyst', 'strategist',
  'advisor', 'adviser', 'specialist', 'researcher', 'fellow', 'professor',

  // Corporate, Sales & Operations
  'business development', 'account executive', 'account manager', 'sales manager',
  'marketing manager', 'sales executive', 'marketing specialist', 'growth manager',
  'hr manager', 'human resources', 'talent acquisition', 'recruiter',
  'operations manager', 'coordinator', 'administrator', 'assistant', 'associate', 'lead'
];

const SPECIFIC_DESIGNATION_BONUS_REGEX = /\b(?:chief\s+\w+\s+officer|managing\s+director|vice\s+president|managing\s+partner|general\s+counsel|software\s+\w+|product\s+\w+|project\s+\w+|account\s+\w+|sales\s+\w+|marketing\s+\w+|business\s+development|ayurvedic\s+physician|pediatric\s+oncology|chartered\s+accountant|founder|co-founder|ceo|cto|cfo|coo|cmo|cio|vp|svp|evp|avp)\b/i;

const MARKETING_TAGLINE_WORDS_REGEX = /\b(?:your|our|we\s+build|we\s+deliver|empowering|transforming|trusted|leading|award|innovating|future|world's|simplifying|helping|building|delivering)\b/i;

const COMPANY_KEYWORDS = [
  'ltd', 'pvt', 'inc', 'corp', 'corporation', 'llc', 'llp', 'plc', 'gmbh', 'sarl', 'sas', 'bv', 'ag', 'pty', 'co.',
  'solutions', 'technologies', 'technology', 'systems', 'startup', 'group', 'enterprises', 'enterprise',
  'industries', 'services', 'labs', 'lab', 'agency', 'tech', 'software', 'digital', 'interactive',
  'global', 'ventures', 'holdings', 'consulting', 'consultancy', 'advisory', 'associates',
  'studios', 'studio', 'media', 'capital', 'logistics', 'transport', 'health',
  'healthcare', 'retreat', 'wellness', 'hospital', 'clinic', 'institute',
  'academy', 'international', 'properties', 'partners', 'foundation', 'networks', 'analytics'
];

const STRONG_COMPANY_SUFFIXES = [
  'ltd', 'pvt ltd', 'private limited', 'inc', 'corp', 'corporation', 'llc',
  'llp', 'plc', 'gmbh', 'sarl', 'pty ltd', 'holdings', 'technologies', 'solutions', 'systems', 'consulting'
];

// Strong street/building tokens that unambiguously indicate a physical address.
const STRONG_ADDRESS_KEYWORDS = [
  'street', 'st.', 'road', 'rd.', 'ave', 'avenue', 'highway', 'hwy',
  'lane', 'ln', 'drive', 'boulevard', 'blvd', 'court', 'ct',
  'place', 'pl', 'circle', 'cir', 'terrace', 'ter', 'marg', 'path',
  'building', 'bldg', 'floor', 'fl', 'suite', 'ste', 'room', 'rm', 'flat', 'unit',
  'tower', 'block', 'plot', 'sector', 'phase', 'complex',
  'estate', 'campus', 'plaza', 'industrial area', 'level',
  'pincode', 'pin code', 'zip', 'nagar', 'chowk', 'vihar',
  'enclave', 'apartment', 'apt', 'landmark', 'opp', 'opposite', 'near',
  'beside', 'behind', 'district', 'cantt', 'mall', 'p.o. box', 'po box',
  'strasse', 'straße', 'rue', 'avenida', 'calle', 'via',
  // Common regions / countries / hub cities
  'united states', 'united kingdom', 'uae', 'dubai', 'abu dhabi',
  'westminster', 'london', 'manchester', 'san francisco', 'new york',
  'chicago', 'boston', 'springfield', 'stanford', 'bengaluru', 'bangalore',
  'mumbai', 'navi mumbai', 'gurugram', 'gurgaon', 'delhi', 'new delhi', 'hyderabad',
  'pune', 'chennai', 'singapore', 'toronto', 'sydney', 'melbourne', 'berlin', 'paris'
];

// Ambiguous geographic words that frequently appear in company names ("Park Ventures", "India Tech").
const AMBIGUOUS_ADDRESS_KEYWORDS = [
  'st', 'rd', 'way', 'park', 'square', 'gate', 'house', 'villa', 'city', 'state',
  'post', 'box', 'usa', 'uk', 'india', 'canada', 'australia', 'germany'
];

const COMMON_EMAIL_PROVIDERS = new Set([
  'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'yahoo.co.in',
  'icloud.com', 'mail.com', 'protonmail.com', 'proton.me', 'aol.com',
  'zoho.com', 'yandex.com', 'live.com', 'msn.com'
]);

const KNOWN_TLDS =
  'com|org|net|edu|gov|io|ai|co|in|tech|biz|info|me|app|design|vc|agency|global|media|studio|ltd|online|dev|site|store|cloud|digital|systems|solutions|consulting|group|partners|software|network|health|care|law|legal|capital|ventures|us|uk|ca|de|fr|jp|au|ae|sg|ch|nl|es|it|br|nz|eu|se|no|dk|fi|hk|tw|kr|za|co\\.uk|co\\.in|co\\.jp|com\\.au|com\\.sg';

const KNOWN_WEB_TLD_REGEX = new RegExp(`\\b[a-zA-Z0-9][-a-zA-Z0-9]*(?:\\.[a-zA-Z0-9-]+)*\\.(?:${KNOWN_TLDS})\\b`, 'gi');

const NOISE_OR_SOCIAL_REGEX = /^(?:https?:\/\/)?(?:www\.)?(?:linkedin\.com|twitter\.com|x\.com|instagram\.com|facebook\.com|github\.com|youtube\.com)\b/i;

function escapeRegex(str) {
  return str.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
}

function hasKeywordWord(lowerText, keywords) {
  return keywords.some(kw => new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(lowerText));
}

function getMedianHeight(lines) {
  const heights = (lines || [])
    .map(l => l?.boundingBox?.height)
    .filter(h => typeof h === 'number' && Number.isFinite(h) && h > 0)
    .sort((a, b) => a - b);
  if (heights.length === 0) return 0;
  const mid = Math.floor(heights.length / 2);
  return heights.length % 2 === 0 ? (heights[mid - 1] + heights[mid]) / 2 : heights[mid];
}

function normalizePhoneOpticalChars(segment) {
  // Replace O/o -> 0 when near phone digits/symbols, and I/l/| -> 1 strictly adjacent to digits.
  let out = segment;
  out = out.replace(/(?<=[+\d\s\(\)\-\.])[Oo](?=[+\d\s\(\)\-\.]|$)/g, '0');
  out = out.replace(/(?<=[+\d\s\(\)\-\.]|^)[Oo](?=[+\d\s\(\)\-\.])/g, '0');
  out = out.replace(/(?<=\d)[Il\|](?=[\d\-\)\s]|$)|(?<=[\+\(\d\-])[Il\|](?=\d)/g, '1');
  return out;
}

/**
 * Context-aware pre-processing for optical OCR artifacts:
 * - Repairs broken URL schemes (`https : //`, `www . domain`) without corrupting colons
 * - Repairs broken email spacing (`user . name @ domain . co . uk`) & `[at]` patterns
 * - Repairs hyphen spacing inside domains (`silverline - media . com`)
 * - Context-aware phone OCR correction (O/o -> 0, digit-adjacent l/I/| -> 1)
 */
export function preprocessOcrLines(rawLines) {
  if (!Array.isArray(rawLines)) return [];

  return rawLines.map(l => {
    let text = (typeof l === 'string' ? l : l?.text || '').trim();
    if (!text) return null;

    // Normalize weird unicode spaces & zero-width artifacts from OCR/vCard text
    text = text.replace(/[\u00A0\u200B-\u200D\uFEFF]/g, ' ').replace(/\s{2,}/g, ' ').trim();

    // 1. Repair URL schemes cleanly FIRST (`https : //`, `https//`, `www . domain`)
    text = text.replace(/\b(https?)\s*:\s*\/\s*\/\s*/gi, (_, scheme) => `${scheme.toLowerCase()}://`);
    text = text.replace(/\b(https?)\s*\/\/\s*/gi, (_, scheme) => `${scheme.toLowerCase()}://`);
    text = text.replace(/\bwww\s*[.,:]\s*/gi, 'www.');

    // 2. Repair obfuscated/OCR'd email spacing
    text = text.replace(
      /\b([a-zA-Z0-9_%+-]+(?:\s*\.\s*[a-zA-Z0-9_%+-]+)*)\s*[\(\[]\s*at\s*[\)\]]\s*([a-zA-Z0-9-]+(?:\s*[.-]\s*[a-zA-Z0-9-]+)+)\b/gi,
      (_, local, dom) => `${local.replace(/\s+/g, '')}@${dom.replace(/\s+/g, '')}`
    );
    text = text.replace(/([a-zA-Z0-9_%+-]+(?:\s*\.\s*[a-zA-Z0-9_%+-]+)+)\s*@/g, (_, local) => `${local.replace(/\s+/g, '')}@`);
    text = text.replace(/\s*@\s*/g, '@');
    // Join spaced domain segments after @ (`@ domain . co . uk` -> `@domain.co.uk`)
    text = text.replace(/@([a-zA-Z0-9\-.\s]*[a-zA-Z0-9-]\s*\.\s*[a-zA-Z]{2,})/g, (match, dom) => {
      if (/\s{2,}/.test(dom)) return match;
      return '@' + dom.replace(/\s*\.\s*/g, '.').replace(/\s*-\s*/g, '-');
    });

    // Repair spaced TLDs and domain hyphens for URLs / emails
    text = text.replace(/([a-zA-Z0-9])\s*-\s*([a-zA-Z0-9])/g, '$1-$2');
    text = text.replace(new RegExp(`\\s*\\.\\s*(${KNOWN_TLDS})\\b`, 'gi'), (_, tld) => `.${tld.toLowerCase()}`);

    // 3. Context-aware phone OCR correction per delimited segment
    const segments = text.split(/(\s*[\|\/;]\s*)/);
    text = segments.map(part => {
      if (/^\s*[\|\/;]\s*$/.test(part)) return part;
      const phoneLabelMatch = part.match(/^((?:phone|ph|tel|tele|mob|mobile|cell|m|p|t|direct|d|wa|whatsapp|office|off|work|fax|f|call)\s*[:\.\-]?\s*)(.+)$/i);
      if (phoneLabelMatch) {
        const [, prefix, rest] = phoneLabelMatch;
        if (/\d/.test(rest)) {
          return prefix + normalizePhoneOpticalChars(rest);
        }
        return part;
      }
      const hasPhoneShape = /[\+\(\)]/.test(part) || /\d{3,}[-\s.]+\d{2,}/.test(part);
      if (hasPhoneShape && !/@/.test(part)) {
        return normalizePhoneOpticalChars(part);
      }
      return part;
    }).join('');

    const rawBox = typeof l === 'object' ? l?.boundingBox : null;
    const validBox = rawBox && typeof rawBox.x === 'number' && typeof rawBox.y === 'number' ? rawBox : null;

    return {
      text,
      boundingBox: validBox
    };
  }).filter(Boolean);
}

/**
 * Natural Reading Order Sorter:
 * Scale-invariant row clustering using median boundingBox height.
 * Groups lines into horizontal visual rows (transitive clustering, no unstable comparator),
 * sorts each row left-to-right by X, and orders rows top-to-bottom by Y.
 */
export function sortLinesByReadingOrder(lines) {
  if (!lines || lines.length <= 1) return lines || [];

  const hasBoxes = lines.every(
    l => l.boundingBox && typeof l.boundingBox.y === 'number' && typeof l.boundingBox.x === 'number'
  );
  if (!hasBoxes) {
    return lines;
  }

  const medianHeight = getMedianHeight(lines);
  const rowTolerance = medianHeight > 0 ? Math.max(8, Math.round(medianHeight * 0.55)) : 15;

  const ySorted = [...lines].sort((a, b) => a.boundingBox.y - b.boundingBox.y);
  const rows = [];

  for (const item of ySorted) {
    const lastRow = rows[rows.length - 1];
    if (lastRow && Math.abs(item.boundingBox.y - lastRow.anchorY) <= rowTolerance) {
      lastRow.items.push(item);
      // Keep anchor stable around row center average
      lastRow.anchorY = lastRow.items.reduce((sum, cur) => sum + cur.boundingBox.y, 0) / lastRow.items.length;
    } else {
      rows.push({
        anchorY: item.boundingBox.y,
        items: [item]
      });
    }
  }

  return rows.flatMap(row => row.items.sort((a, b) => a.boundingBox.x - b.boundingBox.x));
}

function isPurelyNonPersonToken(line) {
  return NOISE_OR_SOCIAL_REGEX.test(line) || /^[@#]/.test(line);
}

function isLikelyPersonNameLine(line) {
  if (!line || /\d{2,}/.test(line) || line.length > 50 || isPurelyNonPersonToken(line)) {
    return false;
  }
  const hasHonorific = HONORIFIC_PREFIX_REGEX.test(line) || CA_PREFIX_REGEX.test(line);
  let cleaned = line
    .replace(HONORIFIC_PREFIX_REGEX, '')
    .replace(CA_PREFIX_REGEX, '')
    .replace(NAME_SUFFIX_REGEX, '')
    .trim();
  const words = cleaned.replace(/[^\p{L}\s'\-.]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return false;
  if (words.length === 1 && !hasHonorific) return false;
  if (words.length > 4 && !hasHonorific) return false;
  return !hasKeywordWord(line.toLowerCase(), COMPANY_KEYWORDS);
}

function matchesTitleCasePerson(line) {
  const cleaned = line
    .replace(HONORIFIC_PREFIX_REGEX, '')
    .replace(CA_PREFIX_REGEX, '')
    .replace(NAME_SUFFIX_REGEX, '')
    .trim();
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;

  const isCapWord = tok => {
    // Allow initials (`J.`, `S.`, `K.`), hyphenated names (`Al-Mansoor`, `Jean-Luc`), apostrophes (`O'Connor`), particles (`de`, `van`, `von`, `la`)
    if (/^(?:de|del|la|van|von|der|bin|al)$/i.test(tok)) return true;
    return /^[\p{Lu}][\p{Ll}\p{M}'-]*(?:\.[\p{Lu}]?|\.?)$/u.test(tok) ||
      /^[\p{Lu}][\p{Ll}\p{M}']*-[\p{Lu}][\p{Ll}\p{M}']*$/u.test(tok);
  };

  const capCount = tokens.filter(isCapWord).length;
  return capCount >= 2 && capCount >= tokens.length - 1;
}

/**
 * Extracts structured contact details (name, email, phone, company, etc.) from OCR text lines.
 */
export function parseOcrResult(ocr) {
  if (!ocr) {
    return {
      name: undefined,
      phones: [],
      emails: [],
      company: undefined,
      designation: undefined,
      officeAddress: undefined,
      websites: [],
      extractionQualityScore: 0
    };
  }

  const inputLines = Array.isArray(ocr.lines) && ocr.lines.length > 0
    ? ocr.lines
    : (ocr.rawText ? String(ocr.rawText).split(/\r?\n/).map(t => ({ text: t })) : []);
  const preprocessed = preprocessOcrLines(inputLines);
  const sortedLines = sortLinesByReadingOrder(preprocessed);
  const medianHeight = getMedianHeight(sortedLines);

  const emails = [];
  const phones = [];
  const websites = [];
  let name = '';
  let designation = '';
  let company = '';
  const addressLines = [];

  // ==========================================
  // 1. EXTRACT EMAILS
  // ==========================================
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gi;
  for (const item of sortedLines) {
    const matches = item.text.match(emailRegex);
    if (matches) {
      for (const m of matches) {
        const cleaned = m.replace(/\s+/g, '').toLowerCase().replace(/^[.,:]+|[.,:]+$/g, '');
        if (!emails.some(e => e.value === cleaned)) {
          emails.push({ value: cleaned, type: 'work' });
        }
      }
    }
  }
  const emailList = emails.map(e => e.value);
  const emailDomains = emails.map(e => e.value.split('@')[1]).filter(Boolean);
  const emailBrandTokens = emailDomains
    .filter(d => !COMMON_EMAIL_PROVIDERS.has(d))
    .map(d => d.split('.')[0])
    .filter(t => t.length > 2);
  const emailUserTokens = emails
    .flatMap(e => e.value.split('@')[0].split(/[._\-+]/))
    .filter(t => t.length > 1);

  // ==========================================
  // 2. EXTRACT WEBSITES
  // ==========================================
  const explicitWebRegex = /\b(?:https?:\/\/|www\.)[a-zA-Z0-9][-a-zA-Z0-9]*\.[a-zA-Z0-9-._~:\/?#[\]@!$&'()*+,;=]+/gi;

  for (const item of sortedLines) {
    let cleanLine = item.text;
    // Strip matched emails case-insensitively so email domains aren't misread as standalone sites
    for (const email of emailList) {
      cleanLine = cleanLine.replace(new RegExp(escapeRegex(email), 'gi'), '');
    }

    // A. Explicit URLs (www. or http:// or https://)
    const explicitMatches = cleanLine.match(explicitWebRegex) || [];
    for (const m of explicitMatches) {
      let cleaned = m.replace(/\s+/g, '').toLowerCase();
      cleaned = cleaned.replace(/^(https?:\/\/)?(www\.)?/, '').replace(/[.,;:)\]]+$/, '').replace(/\/+$/, '');
      if (cleaned.includes('.') && !websites.some(w => w.value === cleaned)) {
        websites.push({ value: cleaned, type: 'work' });
      }
    }

    // B. Bare domain URLs (e.g. nexuscyber.io, monolith.vc, dropbox.com, microsoft.com)
    const domainMatches = cleanLine.match(KNOWN_WEB_TLD_REGEX) || [];
    for (const m of domainMatches) {
      let cleaned = m.replace(/\s+/g, '').toLowerCase();
      cleaned = cleaned.replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/+$/, '');
      const firstLabel = cleaned.split('.')[0] || '';
      const isHonorificDomain = HONORIFIC_HOSTS.has(firstLabel) && cleaned.split('.').length === 2;
      const isCommonEmailProvider = COMMON_EMAIL_PROVIDERS.has(cleaned);

      if (!isHonorificDomain && !isCommonEmailProvider && cleaned.includes('.')) {
        if (!websites.some(w => w.value === cleaned)) {
          websites.push({ value: cleaned, type: 'work' });
        }
      }
    }
  }
  const webList = websites.map(w => w.value);
  const webBrandTokens = webList
    .map(w => w.split('/')[0].split('.')[0])
    .filter(t => t.length > 2 && !NOISE_OR_SOCIAL_REGEX.test(t));
  const brandDomainTokens = [...new Set([...emailBrandTokens, ...webBrandTokens])];

  // ==========================================
  // 3. EXTRACT PHONE NUMBERS
  // ==========================================
  const phoneCandidateRegex = /\+?[\d\s\(\)\-\.]{7,}\d/g;
  const isoOrSlashDateRegex = /\b(?:(?:19|20)\d{2}[-\/.](?:0?[1-9]|1[0-2])[-\/.](?:0?[1-9]|[12]\d|3[01])|(?:0?[1-9]|[12]\d|3[01])[-\/.](?:0?[1-9]|1[0-2])[-\/.](?:19|20)\d{2})\b/;
  const phoneLabelPrefixRegex = /^(?:phone|ph|tel|tele|mob|mobile|cell|m|p|t|direct|d|whatsapp|wa|office|off|work|fax|f|call)\s*[:\.\-]?\s*/i;

  for (const item of sortedLines) {
    const rawLine = item.text;
    const segments = rawLine.split(/\s*[\|\/;]\s*|,\s*(?=\+?\d)/);

    for (const segment of segments) {
      const lowerSeg = segment.toLowerCase();
      const hasExplicitLabel = phoneLabelPrefixRegex.test(segment);
      const cleanedSeg = segment.replace(phoneLabelPrefixRegex, '').trim();

      // Guard against registration numbers / ISO dates / PO Box numbers without phone context
      if (!hasExplicitLabel) {
        if (isoOrSlashDateRegex.test(cleanedSeg)) continue;
        if (/\b(?:gst|gstin|cin|vat|tax|pan|reg|license|isbn|po\s*box|p\.o\.\s*box|zip|pin|suite|sector|plot)\b/i.test(lowerSeg)) {
          continue;
        }
      }

      const matches = cleanedSeg.match(phoneCandidateRegex);
      if (matches) {
        for (const m of matches) {
          const digitsOnly = m.replace(/[^\d]/g, '');
          if (digitsOnly.length >= 7 && digitsOnly.length <= 15) {
            const phoneVal = (m.trim().startsWith('+') ? '+' : '') + digitsOnly;
            let type = 'mobile';
            let label = 'Mobile';

            if (/\bfax\b|f:/i.test(lowerSeg)) {
              type = 'fax';
              label = 'Fax';
            } else if (/\bdirect\b|d:/i.test(lowerSeg)) {
              type = 'office';
              label = 'Direct';
            } else if (/\b(?:office|work|off|tel|tele|ph|land|landline)\b/i.test(lowerSeg)) {
              type = 'office';
              label = 'Office';
            } else if (/\b(?:whatsapp|wa)\b/i.test(lowerSeg)) {
              type = 'mobile';
              label = 'WhatsApp';
            }

            if (!phones.some(p => p.value === phoneVal)) {
              phones.push({ value: phoneVal, type, label });
            }
          }
        }
      }
    }
  }
  const phoneList = phones.map(p => p.value);

  // ==========================================
  // 4. SEPARATE ADDRESS LINES & CONTINUATIONS
  // ==========================================
  const nonAddressLines = [];
  const addressPrefixRegex = /^(?:address|addr|office\s+address|location)\s*:\s*/i;

  const isAddressLine = (line, index = -1, totalLines = 0) => {
    const cleanAddrCandidate = line.replace(addressPrefixRegex, '').trim();
    const hasExplicitAddrLabel = addressPrefixRegex.test(line);
    const lower = cleanAddrCandidate.toLowerCase();

    if (!cleanAddrCandidate) return false;
    if (emailList.some(e => lower.includes(e)) || webList.some(w => lower.includes(w))) {
      return false;
    }

    const hasHonorific = HONORIFIC_PREFIX_REGEX.test(cleanAddrCandidate) || CA_PREFIX_REGEX.test(cleanAddrCandidate);
    const hasNameSuffix = NAME_SUFFIX_REGEX.test(cleanAddrCandidate);
    NAME_SUFFIX_REGEX.lastIndex = 0;
    if (!hasExplicitAddrLabel && (hasHonorific || hasNameSuffix)) {
      return false;
    }

    if (!hasExplicitAddrLabel && hasKeywordWord(lower, STRONG_COMPANY_SUFFIXES)) {
      return false;
    }

    if (!hasExplicitAddrLabel && /\b(?:health|medical|children|wellness|hospital|cancer|research|foundation)\b/i.test(lower)) {
      return false;
    }

    if (hasExplicitAddrLabel) {
      return true;
    }

    const hasStrongAddressKw = hasKeywordWord(lower, STRONG_ADDRESS_KEYWORDS);
    const hasAmbiguousAddressKw = hasKeywordWord(lower, AMBIGUOUS_ADDRESS_KEYWORDS);
    const hasStreetPattern = /\b\d+[-\w\s,]*\b(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way|court|ct|terrace|ter)\b/i.test(cleanAddrCandidate);
    const hasPostalCode =
      /\b\d{5,6}\b/.test(cleanAddrCandidate) ||
      /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.test(cleanAddrCandidate) ||
      /\b[A-Z]\d[A-Z]\s*\d[A-Z]\d\b/i.test(cleanAddrCandidate);

    if (hasStrongAddressKw || hasStreetPattern || hasPostalCode) {
      // Guard strong address word against brand-only top line containing strong company words like Ventures/Studios without geo cues
      const isCompanyNoGeo =
        hasKeywordWord(lower, COMPANY_KEYWORDS) &&
        !/\d/.test(cleanAddrCandidate) &&
        !cleanAddrCandidate.includes(',') &&
        (index >= 0 && totalLines > 2 && index < Math.floor(totalLines / 2));
      return !isCompanyNoGeo;
    }

    if (hasAmbiguousAddressKw) {
      const hasGeneralCompanyKw = hasKeywordWord(lower, COMPANY_KEYWORDS);
      const hasGeoShape = /\d/.test(cleanAddrCandidate) || cleanAddrCandidate.includes(',');
      const inLowerHalf = index === -1 || index >= Math.floor(totalLines / 2);
      if (hasGeneralCompanyKw && !hasGeoShape) {
        return false;
      }
      return hasGeoShape || inLowerHalf;
    }

    return false;
  };

  for (let i = 0; i < sortedLines.length; i++) {
    const rawLine = sortedLines[i].text;
    const cleanedLine = rawLine.replace(addressPrefixRegex, '').trim();
    const lower = rawLine.toLowerCase();

    const hasEmail = emailList.some(e => lower.includes(e));
    const hasWeb = webList.some(w => lower.includes(w));
    const digits = rawLine.replace(/[^\d]/g, '');
    const hasPhone = phoneList.some(p => digits.length >= 7 && p.includes(digits));

    if (hasEmail || hasWeb || hasPhone || NOISE_OR_SOCIAL_REGEX.test(rawLine)) {
      continue;
    }

    const hasHonorific = HONORIFIC_PREFIX_REGEX.test(cleanedLine) || CA_PREFIX_REGEX.test(cleanedLine);
    const hasNameSuffix = NAME_SUFFIX_REGEX.test(cleanedLine);
    NAME_SUFFIX_REGEX.lastIndex = 0;
    const hasCompanySuffix = hasKeywordWord(cleanedLine.toLowerCase(), STRONG_COMPANY_SUFFIXES);

    if (isAddressLine(rawLine, i, sortedLines.length)) {
      addressLines.push(cleanedLine);
    } else {
      const prevIsAddress = i > 0 && isAddressLine(sortedLines[i - 1].text, i - 1, sortedLines.length);
      const nextIsAddress = i < sortedLines.length - 1 && isAddressLine(sortedLines[i + 1].text, i + 1, sortedLines.length);
      const isNearBottom = i >= Math.max(2, sortedLines.length - 4);
      const isShortGeo = cleanedLine.length < 45 && !/\d{3,}/.test(cleanedLine) && !hasKeywordWord(cleanedLine.toLowerCase(), COMPANY_KEYWORDS);

      if ((prevIsAddress || nextIsAddress) && isNearBottom && isShortGeo && !hasHonorific && !hasNameSuffix && !hasCompanySuffix) {
        addressLines.push(cleanedLine);
      } else {
        nonAddressLines.push({
          text: rawLine,
          originalIdx: i,
          boundingBox: sortedLines[i].boundingBox
        });
      }
    }
  }
  const officeAddress = addressLines.join(', ');

  // ==========================================
  // 5. EXTRACT DESIGNATION (SCORED JOB TITLE)
  // ==========================================
  let designIdx = -1;
  let bestDesignScore = -999;

  for (let i = 0; i < nonAddressLines.length; i++) {
    const line = nonAddressLines[i].text.trim();
    const lower = line.toLowerCase();

    if (line.length > 65 || /\b\d{4,}\b/.test(line) || isPurelyNonPersonToken(line)) continue;
    if (HONORIFIC_PREFIX_REGEX.test(line)) continue;

    const matchedKws = DESIGNATION_KEYWORDS.filter(kw => new RegExp(`\\b${escapeRegex(kw)}\\b`, 'i').test(lower));
    if (matchedKws.length === 0) continue;

    let score = 10 + matchedKws.length * 8;
    if (SPECIFIC_DESIGNATION_BONUS_REGEX.test(lower)) score += 20;
    if (hasKeywordWord(lower, STRONG_COMPANY_SUFFIXES)) score -= 50;
    if (hasKeywordWord(lower, COMPANY_KEYWORDS)) score -= 20;
    if (MARKETING_TAGLINE_WORDS_REGEX.test(lower)) score -= 30;
    if (line.length <= 40) score += 5;

    // Bonus if an adjacent line looks like a person name
    const prevLooksLikeName = i > 0 && isLikelyPersonNameLine(nonAddressLines[i - 1].text);
    const nextLooksLikeName = i + 1 < nonAddressLines.length && isLikelyPersonNameLine(nonAddressLines[i + 1].text);
    if (prevLooksLikeName || nextLooksLikeName) score += 15;

    if (score > bestDesignScore) {
      bestDesignScore = score;
      designation = line;
      designIdx = i;
    }
  }

  // ==========================================
  // 6. EXTRACT PERSON NAME (MULTI-SIGNAL SCORING)
  // ==========================================
  let nameIdx = -1;
  let bestNameScore = -999;

  for (let i = 0; i < nonAddressLines.length; i++) {
    if (i === designIdx) continue;
    const line = nonAddressLines[i].text.trim();
    const lower = line.toLowerCase();

    if (!line || /\d{2,}/.test(line) || line.length > 50 || isPurelyNonPersonToken(line)) continue;

    let hasHonorific = HONORIFIC_PREFIX_REGEX.test(line) || CA_PREFIX_REGEX.test(line);
    let cleanedForWords = line
      .replace(HONORIFIC_PREFIX_REGEX, '')
      .replace(CA_PREFIX_REGEX, '')
      .replace(NAME_SUFFIX_REGEX, '')
      .trim();
    NAME_SUFFIX_REGEX.lastIndex = 0;

    const words = cleanedForWords
      .replace(/[^\p{L}\s'\-]/gu, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (words.length === 0) continue;
    if (words.length === 1 && !hasHonorific) continue;
    if (words.length > 4 && !hasHonorific) continue;

    let score = 0;

    // A. Honorific prefix (+40)
    if (hasHonorific) score += 40;

    // B. Proximity to designation line (+30 / +10)
    if (designIdx !== -1) {
      const distance = Math.abs(i - designIdx);
      if (distance === 1) score += 30;
      else if (distance === 2) score += 10;
    }

    // C. Email username token match (+25)
    const matchesEmailToken = emailUserTokens.some(tok =>
      words.some(w => {
        const wl = w.toLowerCase();
        return wl.includes(tok) || tok.includes(wl);
      })
    );
    if (matchesEmailToken) score += 25;

    // D. Title-case person formatting (+15)
    if (matchesTitleCasePerson(line)) score += 15;

    // E. Optimal name word count (+10 for 2-3 words)
    if (words.length >= 2 && words.length <= 3) score += 10;

    // F. Scale-invariant relative font-size prominence (+15)
    const boxHeight = nonAddressLines[i].boundingBox?.height;
    if (typeof boxHeight === 'number' && boxHeight > 0) {
      if (medianHeight > 0) {
        if (boxHeight >= medianHeight * 1.25) score += 15;
      } else if (boxHeight >= 24) {
        score += 15;
      }
    }

    // Negative weights: company keywords, taglines, all-caps 3+ word headlines
    if (hasKeywordWord(lower, COMPANY_KEYWORDS)) score -= 45;
    if (hasKeywordWord(lower, STRONG_COMPANY_SUFFIXES)) score -= 60;
    if (MARKETING_TAGLINE_WORDS_REGEX.test(lower)) score -= 25;

    const isAllUpper = line === line.toUpperCase() && line !== line.toLowerCase() && words.length >= 3;
    if (isAllUpper && !hasHonorific) score -= 15;

    if (score > bestNameScore) {
      bestNameScore = score;
      name = line;
      nameIdx = i;
    }
  }

  // Fallback designation: check adjacent line right below name
  if (!designation && name && nameIdx !== -1 && nameIdx + 1 < nonAddressLines.length) {
    const nextLine = nonAddressLines[nameIdx + 1].text.trim();
    const nextLower = nextLine.toLowerCase();
    const isStrongComp = hasKeywordWord(nextLower, STRONG_COMPANY_SUFFIXES);
    if (!isStrongComp && !/\d/.test(nextLine) && !isPurelyNonPersonToken(nextLine) && nextLine.length > 3 && nextLine.length < 50) {
      designation = nextLine;
      designIdx = nameIdx + 1;
    }
  }

  // ==========================================
  // 7. EXTRACT COMPANY NAME (SUFFIX + DOMAIN + KEYWORD CASCADE)
  // ==========================================
  const remainingLines = nonAddressLines.filter(
    (item, idx) => idx !== nameIdx && idx !== designIdx && !isPurelyNonPersonToken(item.text.trim())
  );

  const strongCompanyMatch = remainingLines.find(item =>
    hasKeywordWord(item.text.toLowerCase(), STRONG_COMPANY_SUFFIXES)
  );

  if (strongCompanyMatch) {
    company = strongCompanyMatch.text.trim();
  } else {
    const generalCompanyMatch = remainingLines.find(item =>
      hasKeywordWord(item.text.toLowerCase(), COMPANY_KEYWORDS)
    );

    if (generalCompanyMatch) {
      company = generalCompanyMatch.text.trim();
    } else if (brandDomainTokens.length > 0) {
      const domainMatchedLine = remainingLines.find(item => {
        const compacted = item.text.toLowerCase().replace(/[^a-z0-9]/g, '');
        return compacted.length > 2 && brandDomainTokens.some(tok => compacted.includes(tok) || tok.includes(compacted));
      });
      if (domainMatchedLine) {
        company = domainMatchedLine.text.trim();
      }
    }

    if (!company && remainingLines.length > 0) {
      const nonSlogan = remainingLines.find(item => !MARKETING_TAGLINE_WORDS_REGEX.test(item.text.toLowerCase()));
      company = (nonSlogan || remainingLines[0]).text.trim();
    }
  }

  // ==========================================
  // 8. EXTRACTION QUALITY SCORE (0–100)
  // ==========================================
  let qualityPoints = 0;
  if (name) qualityPoints += 10;
  if (phones.length > 0) qualityPoints += 10;
  if (emails.length > 0) qualityPoints += 10;
  if (company) qualityPoints += 5;
  if (designation) qualityPoints += 5;
  if (officeAddress) qualityPoints += 5;
  if (websites.length > 0) qualityPoints += 5;
  const extractionQualityScore = Math.round((qualityPoints / 50) * 100);

  return {
    name: name || undefined,
    phones,
    emails,
    company: company || undefined,
    designation: designation || undefined,
    officeAddress: officeAddress || undefined,
    websites,
    extractionQualityScore
  };
}

export const contactParserService = {
  parseOcrResult,
  preprocessOcrLines,
  sortLinesByReadingOrder
};

export default contactParserService;
