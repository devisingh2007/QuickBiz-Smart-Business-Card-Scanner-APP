/**
 * QuickBiz Contact Parser Service
 * Robust, deterministic, rule-based business card parser.
 * Extracts structured contact fields (Name, Designation, Company, Phones, Emails, Websites, Address).
 */

const HONORIFIC_PREFIX_REGEX = /^(?:dr|prof|mr|mrs|ms|er|adv)\.?\s+/i;
const CA_PREFIX_REGEX = /^(?:c\.?a\.?)\s+[A-Za-z]/i;
const NAME_SUFFIX_REGEX = /(?:,\s*|\s+)(?:md|ph\.?d|esq\.?|cpa|jr\.?|sr\.?|ii|iii|iv)\b/i;
const HONORIFIC_PREFIXES = ['dr.', 'dr', 'prof.', 'prof', 'mr.', 'mr', 'mrs.', 'mrs', 'ms.', 'ms', 'er.', 'er', 'adv.', 'adv'];
const NAME_SUFFIXES = ['md', 'phd', 'ph.d.', 'esq.', 'esq', 'jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv', 'cpa'];

const DESIGNATION_KEYWORDS = [
  // C-Suite & Executive Leadership
  'ceo', 'cto', 'cfo', 'coo', 'cmo', 'cio', 'ciso',
  'chief executive officer', 'chief technology officer', 'chief operating officer',
  'chief financial officer', 'chief medical officer', 'chief medical director',
  'managing director', 'general manager', 'president', 'vice president', 'vp', 'avp', 'svp', 'evp',
  'founder', 'co-founder', 'partner', 'managing partner', 'director', 'principal',
  'owner', 'proprietor', 'head',

  // Tech, Product & Design
  'architect', 'software architect', 'solutions architect', 'lead architect',
  'software engineer', 'frontend engineer', 'backend engineer', 'full stack', 'developer',
  'programmer', 'devops', 'data scientist', 'machine learning', 'ai engineer',
  'qa engineer', 'tech lead', 'technical lead', 'systems engineer', 'network engineer',
  'product manager', 'project manager', 'program manager', 'product lead', 'scrum master',
  'product designer', 'ui designer', 'ux designer', 'lead product designer', 'creative director',
  'art director', 'graphic designer',

  // Medical, Legal & Professional
  'chartered accountant', 'certified public accountant', 'ca', 'cpa',
  'advocate', 'attorney', 'lawyer', 'legal counsel', 'general counsel', 'general legal counsel',
  'physician', 'surgeon', 'doctor', 'ayurvedic physician', 'oncologist', 'pediatrician',
  'consultant', 'principal consultant', 'senior consultant', 'analyst', 'strategist',
  'advisor', 'adviser', 'specialist', 'expert',

  // Corporate, Sales & Operations
  'business development', 'account executive', 'account manager', 'sales manager',
  'marketing manager', 'sales executive', 'marketing specialist', 'hr manager',
  'human resources', 'recruiter', 'operations manager', 'coordinator', 'administrator'
];

const COMPANY_KEYWORDS = [
  'ltd', 'pvt', 'inc', 'corp', 'corporation', 'llc', 'llp', 'gmbh', 'co.', 'co',
  'solutions', 'technologies', 'systems', 'startup', 'group', 'enterprises',
  'industries', 'services', 'labs', 'agency', 'tech', 'software', 'digital',
  'global', 'ventures', 'holdings', 'consulting', 'advisory', 'associates',
  'studios', 'studio', 'media', 'capital', 'logistics', 'transport', 'health',
  'healthcare', 'retreat', 'wellness', 'hospital', 'clinic', 'institute',
  'academy', 'international', 'properties', 'partners', 'foundation'
];

const STRONG_COMPANY_SUFFIXES = [
  'ltd', 'pvt ltd', 'private limited', 'inc', 'corp', 'corporation', 'llc',
  'llp', 'gmbh', 'holdings', 'technologies', 'solutions', 'systems', 'consulting'
];

const ADDRESS_KEYWORDS = [
  'street', 'st.', 'st', 'road', 'rd.', 'rd', 'ave', 'avenue', 'highway', 'hwy',
  'lane', 'ln', 'drive', 'boulevard', 'blvd', 'way', 'court', 'ct',
  'place', 'pl', 'circle', 'cir', 'terrace', 'ter', 'marg', 'path',
  'building', 'bldg', 'floor', 'fl', 'suite', 'ste', 'room', 'rm', 'flat', 'unit',
  'tower', 'block', 'plot', 'sector', 'phase', 'complex',
  'estate', 'campus', 'square', 'plaza', 'park', 'industrial area', 'gate', 'level',
  'city', 'state', 'zip', 'pincode', 'post', 'box', 'nagar', 'chowk', 'vihar',
  'enclave', 'house', 'villa', 'apartment', 'landmark', 'opp', 'opposite', 'near',
  'beside', 'behind', 'district', 'cantt',
  // Common regional and country names
  'united states', 'usa', 'united kingdom', 'uk', 'india', 'canada', 'australia',
  'germany', 'singapore', 'uae', 'dubai', 'london', 'westminster', 'manchester',
  'san francisco', 'new york', 'chicago', 'bengaluru', 'mumbai', 'delhi', 'boston',
  'springfield', 'stanford'
];

const COMMON_EMAIL_PROVIDERS = [
  'gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'yahoo.co.in',
  'icloud.com', 'mail.com', 'protonmail.com', 'aol.com'
];

/**
 * Context-aware pre-processing for optical OCR artifacts:
 * - Fixes broken email spacing: "user . name @ domain . com" -> "user.name@domain.com"
 * - Fixes broken URL spacing: "www . domain - name . com" -> "www.domain-name.com"
 * - Context-aware phone OCR correction: replaces 'O'/'o' with '0' inside numeric phone lines
 */
export function preprocessOcrLines(rawLines) {
  return rawLines.map(l => {
    let text = (typeof l === 'string' ? l : l.text || '').trim();
    if (!text) return null;

    // 1. Repair email spacing: "user . name @ domain . com" -> "user.name@domain.com"
    text = text.replace(/([a-zA-Z0-9_\-+]+)\s*\.\s*([a-zA-Z0-9_\-+]+)\s*@/g, '$1.$2@');
    text = text.replace(/\s*@\s*/g, '@');
    text = text.replace(/@\s*([a-zA-Z0-9\-]+)\s*\.\s*([a-zA-Z0-9\-]+)/g, '@$1.$2');
    text = text.replace(/\s*\.\s*(com|org|net|co|in|edu|gov|io|biz|dev|ai|app|design|vc|agency|global|media|studio|ltd|uk|ca|de|ae)\b/gi, '.$1');

    // 2. Repair URL spacing: "www . domain - name . com" -> "www.domain-name.com"
    text = text.replace(/\b(www|https?)\s*[:\.]\s*/gi, '$1.');
    text = text.replace(/([a-zA-Z0-9])\s*-\s*([a-zA-Z0-9])/g, '$1-$2');

    // 3. Context-aware phone OCR correction:
    // If line has phone prefix or starts with + or has at least 5 digits with phone characters
    const hasPhonePrefix = /^(?:phone|ph|tel|mob|cell|m|p|t|direct|wa|whatsapp|office|fax)\s*[:\.\-]/i.test(text);
    const hasPhoneSymbols = /[\+\(\)]/.test(text);
    if (hasPhonePrefix || hasPhoneSymbols) {
      // In phone segments, replace letter O/o with 0 when surrounded by digits/symbols
      text = text.replace(/(?<=[+\d\s\(\)\-\.])[Oo](?=[+\d\s\(\)\-\.]|$)/g, '0');
      text = text.replace(/(?<=[+\d\s\(\)\-\.]|^)[Oo](?=[+\d\s\(\)\-\.])/g, '0');
    }

    return {
      text,
      boundingBox: l.boundingBox || null
    };
  }).filter(Boolean);
}

/**
 * Natural Reading Order Sorter:
 * Sorts OCR text lines by visual top-to-bottom reading order (Y coordinate bands),
 * and left-to-right (X coordinate) within the same vertical row.
 */
export function sortLinesByReadingOrder(lines) {
  if (!lines || lines.length <= 1) return lines || [];

  const hasBoxes = lines.every(l => l.boundingBox && typeof l.boundingBox.y === 'number');
  if (!hasBoxes) {
    return lines;
  }

  return [...lines].sort((a, b) => {
    const yDiff = a.boundingBox.y - b.boundingBox.y;
    // Allow a vertical tolerance band (15px) for horizontal alignment
    if (Math.abs(yDiff) > 15) {
      return yDiff;
    }
    // Same visual row: left to right
    return a.boundingBox.x - b.boundingBox.x;
  });
}

/**
 * Extracts structured contact details (name, email, phone, company, etc.) from OCR text lines.
 * Deterministic, rule-based architecture with multi-signal heuristics.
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

  const inputLines = ocr.lines || (ocr.rawText ? ocr.rawText.split('\n').map(t => ({ text: t })) : []);
  const preprocessed = preprocessOcrLines(inputLines);
  const sortedLines = sortLinesByReadingOrder(preprocessed);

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
  const emailUserTokens = emails.flatMap(e => e.value.split('@')[0].split(/[._\-+]/)).filter(t => t.length > 1);

  // ==========================================
  // 2. EXTRACT WEBSITES
  // ==========================================
  const explicitWebRegex = /\b(?:https?:\/\/|www\.)[a-zA-Z0-9][-a-zA-Z0-9]*\.[a-zA-Z0-9-._~:\/?#[\]@!$&'()*+,;=]+/gi;
  const domainWebRegex = /\b[a-zA-Z0-9][-a-zA-Z0-9]*\.(?:com|org|net|edu|gov|io|ai|co|in|tech|biz|info|me|app|design|vc|agency|global|media|studio|ltd|online|dev|site|store|cloud|us|uk|ca|de|fr|jp|au|ae|sg|co\.uk|co\.in)\b/gi;

  for (const item of sortedLines) {
    let cleanLine = item.text;
    // Strip emails from line so domain isn't parsed as website
    for (const email of emailList) {
      cleanLine = cleanLine.replace(email, '');
    }

    // A. Explicit URLs (www. or http://)
    const explicitMatches = cleanLine.match(explicitWebRegex) || [];
    for (const m of explicitMatches) {
      let cleaned = m.replace(/\s+/g, '').toLowerCase();
      cleaned = cleaned.replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/+$/, '');
      if (cleaned.includes('.') && !websites.some(w => w.value === cleaned)) {
        websites.push({ value: cleaned, type: 'work' });
      }
    }

    // B. Bare Domain URLs (e.g. company.com, nexuscyber.io, monolith.vc)
    const domainMatches = cleanLine.match(domainWebRegex) || [];
    for (const m of domainMatches) {
      let cleaned = m.replace(/\s+/g, '').toLowerCase();
      cleaned = cleaned.replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/+$/, '');

      // Exclude abbreviations and common email domains unless explicitly typed
      const isHonorific = HONORIFIC_PREFIXES.some(h => cleaned.startsWith(h.replace('.', '')));
      const isCommonEmailProvider = COMMON_EMAIL_PROVIDERS.includes(cleaned);

      if (!isHonorific && !isCommonEmailProvider && cleaned.includes('.')) {
        if (!websites.some(w => w.value === cleaned)) {
          websites.push({ value: cleaned, type: 'work' });
        }
      }
    }
  }
  const webList = websites.map(w => w.value);

  // ==========================================
  // 3. EXTRACT PHONE NUMBERS
  // ==========================================
  // Support multi-phone segments on a single line separated by |, /, ;, or commas
  const phoneCandidateRegex = /\+?[\d\s\(\)\-\.]{7,}\d/g;

  for (const item of sortedLines) {
    const rawLine = item.text;
    const segments = rawLine.split(/\s*[\|\/]\s*|,\s*(?=\+?\d)/);

    for (const segment of segments) {
      const lowerSeg = segment.toLowerCase();
      const cleanedSeg = segment.replace(/^(?:phone|ph|tel|mob|cell|m|p|t|direct|d|whatsapp|wa|office|fax)\s*[:\.\-]/i, '').trim();
      const matches = cleanedSeg.match(phoneCandidateRegex);

      if (matches) {
        for (const m of matches) {
          const digitsOnly = m.replace(/[^\d]/g, '');
          if (digitsOnly.length >= 7 && digitsOnly.length <= 15) {
            const phoneVal = (m.trim().startsWith('+') ? '+' : '') + digitsOnly;
            let type = 'mobile';
            let label = 'Mobile';

            if (lowerSeg.includes('fax') || lowerSeg.includes('f:')) {
              type = 'fax';
              label = 'Fax';
            } else if (lowerSeg.includes('direct') || lowerSeg.includes('d:')) {
              type = 'office';
              label = 'Direct';
            } else if (lowerSeg.includes('office') || lowerSeg.includes('work') || lowerSeg.includes('off') || lowerSeg.includes('tel') || lowerSeg.includes('ph') || lowerSeg.includes('land') || lowerSeg.includes('landline')) {
              type = 'office';
              label = 'Office';
            } else if (lowerSeg.includes('whatsapp') || lowerSeg.includes('wa:')) {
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
  // 4. SEPARATE ADDRESS LINES & ADDRESS CONTINUATIONS
  // ==========================================
  const nonAddressLines = [];
  const isAddressLine = (line) => {
    const lower = line.toLowerCase();
    // Exclude if contains email, website, or phone
    if (emailList.some(e => lower.includes(e)) || webList.some(w => lower.includes(w))) {
      return false;
    }
    // Exclude if line starts with an honorific prefix or ends with a name suffix
    const hasHonorific = HONORIFIC_PREFIX_REGEX.test(line) || CA_PREFIX_REGEX.test(line);
    const hasNameSuffix = NAME_SUFFIX_REGEX.test(line);
    if (hasHonorific || hasNameSuffix) {
      return false;
    }
    // Exclude if line contains strong company suffix (e.g. Ltd, LLC, Pvt Ltd, Inc)
    if (STRONG_COMPANY_SUFFIXES.some(s => new RegExp(`\\b${s}\\b`, 'i').test(lower))) {
      return false;
    }
    // Exclude healthcare/academic/foundation entities (e.g. "Health Center", "Medical Center")
    if (/\b(?:health|medical|children|wellness|hospital|cancer|research|foundation)\b/i.test(lower)) {
      return false;
    }

    const hasAddressKw = ADDRESS_KEYWORDS.some(kw => {
      const escaped = kw.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(line);
    });
    const hasStreetPattern = /\b\d+[\w\s,-]+(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|way|court|ct|terrace|ter)\b/i.test(line);
    const hasPostalCode = /\b\d{5,6}\b/.test(line) || /\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/i.test(line);
    return hasAddressKw || hasStreetPattern || hasPostalCode;
  };

  for (let i = 0; i < sortedLines.length; i++) {
    const line = sortedLines[i].text;
    const lower = line.toLowerCase();

    // Check if line contains contact info
    const hasEmail = emailList.some(e => lower.includes(e));
    const hasWeb = webList.some(w => lower.includes(w));
    const hasPhone = phoneList.some(p => {
      const digits = line.replace(/[^\d]/g, '');
      return digits.length >= 7 && p.includes(digits);
    });

    if (hasEmail || hasWeb || hasPhone) {
      continue;
    }

    const hasHonorific = HONORIFIC_PREFIX_REGEX.test(line) || CA_PREFIX_REGEX.test(line);
    const hasNameSuffix = NAME_SUFFIX_REGEX.test(line);
    const hasCompanySuffix = STRONG_COMPANY_SUFFIXES.some(s => new RegExp(`\\b${s}\\b`, 'i').test(lower));

    if (isAddressLine(line)) {
      addressLines.push(line);
    } else {
      // Check for address continuation: if adjacent to address line, near bottom, and not a person/company
      const prevIsAddress = i > 0 && isAddressLine(sortedLines[i - 1].text);
      const nextIsAddress = i < sortedLines.length - 1 && isAddressLine(sortedLines[i + 1].text);
      const isNearBottom = i >= sortedLines.length - 3;
      const isShortGeo = line.length < 40 && !/\d{3,}/.test(line);

      if ((prevIsAddress || nextIsAddress) && isNearBottom && isShortGeo && !hasHonorific && !hasNameSuffix && !hasCompanySuffix) {
        addressLines.push(line);
      } else {
        nonAddressLines.push({ text: line, originalIdx: i, boundingBox: sortedLines[i].boundingBox });
      }
    }
  }
  const officeAddress = addressLines.join(', ');

  // ==========================================
  // 5. EXTRACT DESIGNATION (JOB TITLE)
  // ==========================================
  let designIdx = -1;
  for (let i = 0; i < nonAddressLines.length; i++) {
    const line = nonAddressLines[i].text.trim();
    const lower = line.toLowerCase();

    // Must be under 65 chars, no standalone long numbers
    if (line.length > 65 || /\b\d{4,}\b/.test(line)) continue;

    // Check designation keywords
    const isDesignation = DESIGNATION_KEYWORDS.some(kw => {
      const escaped = kw.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(lower);
    });

    if (isDesignation) {
      designation = line;
      designIdx = i;
      break;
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

    // Disqualifiers
    if (!line || /\d{2,}/.test(line)) continue; // Can't have multi-digit numbers
    if (line.length > 50) continue; // Too long for a person name

    // Clean honorific prefixes and suffixes to count actual name words
    let cleanedForWords = lower;
    let hasHonorific = false;
    if (HONORIFIC_PREFIX_REGEX.test(line) || CA_PREFIX_REGEX.test(line)) {
      hasHonorific = true;
      cleanedForWords = cleanedForWords.replace(HONORIFIC_PREFIX_REGEX, '').replace(CA_PREFIX_REGEX, '');
    }
    if (NAME_SUFFIX_REGEX.test(line)) {
      cleanedForWords = cleanedForWords.replace(NAME_SUFFIX_REGEX, '');
    }

    const words = cleanedForWords.replace(/[^a-zA-Z\s]/g, '').trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    if (words.length === 1 && !hasHonorific) continue; // Mononyms allowed only with title or strong signal
    if (words.length > 4 && !hasHonorific) continue;

    // Calculate Name Score
    let score = 0;

    // A. Honorific prefix (+40)
    if (hasHonorific) score += 40;

    // B. Proximity to designation line (+30 / +10)
    if (designIdx !== -1) {
      const distance = Math.abs(i - designIdx);
      if (distance === 1) score += 30; // Directly above or below designation
      else if (distance === 2) score += 10;
    }

    // C. Email Token match (+25)
    const matchesEmailToken = emailUserTokens.some(tok => words.some(w => w.toLowerCase().includes(tok) || tok.includes(w.toLowerCase())));
    if (matchesEmailToken) score += 25;

    // D. Title-Case format (+15)
    const isTitleCase = /^[A-Z][a-z]+(\s+[A-Z][a-z]+)+/.test(line);
    if (isTitleCase) score += 15;

    // E. Optimal word count (+10 for 2 to 3 words)
    if (words.length >= 2 && words.length <= 3) score += 10;

    // F. Font size prominence (+15 for height >= 24px)
    if (nonAddressLines[i].boundingBox && typeof nonAddressLines[i].boundingBox.height === 'number') {
      const h = nonAddressLines[i].boundingBox.height;
      if (h >= 24) score += 15;
    }

    // Negative weights
    const hasCompanyKw = COMPANY_KEYWORDS.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
    if (hasCompanyKw) score -= 40;

    const isAllUpper = line === line.toUpperCase() && words.length >= 3;
    if (isAllUpper && !hasHonorific) score -= 15; // All-caps 3-word line is often a company headline

    if (score > bestNameScore) {
      bestNameScore = score;
      name = line;
      nameIdx = i;
    }
  }

  // Fallback Designation: If no designation found, check line right below name
  if (!designation && name && nameIdx !== -1 && nameIdx + 1 < nonAddressLines.length) {
    const nextLine = nonAddressLines[nameIdx + 1].text.trim();
    const nextLower = nextLine.toLowerCase();
    const isCompany = STRONG_COMPANY_SUFFIXES.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(nextLower));
    if (!isCompany && !/\d/.test(nextLine) && nextLine.length > 3 && nextLine.length < 50) {
      designation = nextLine;
      designIdx = nameIdx + 1;
    }
  }

  // ==========================================
  // 7. EXTRACT COMPANY NAME
  // ==========================================
  const remainingLines = nonAddressLines.filter((_, idx) => idx !== nameIdx && idx !== designIdx);

  // A. Check for strong company suffixes (Ltd, Inc, LLC, Pvt Ltd, etc.)
  const strongCompanyMatch = remainingLines.find(item => {
    const lower = item.text.toLowerCase();
    return STRONG_COMPANY_SUFFIXES.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
  });

  if (strongCompanyMatch) {
    company = strongCompanyMatch.text;
  } else {
    // B. Check for general company keywords (Systems, Solutions, Labs, Ventures, etc.)
    const generalCompanyMatch = remainingLines.find(item => {
      const lower = item.text.toLowerCase();
      return COMPANY_KEYWORDS.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
    });

    if (generalCompanyMatch) {
      company = generalCompanyMatch.text;
    } else if (remainingLines.length > 0) {
      // C. Fallback: Topmost remaining line is usually the company/logo text
      company = remainingLines[0].text;
    }
  }

  // ==========================================
  // 8. EXTRACTION QUALITY SCORE (0–100)
  // ==========================================
  // Transparent measure of field extraction completeness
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