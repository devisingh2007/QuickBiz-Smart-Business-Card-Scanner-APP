/**
 * QuickBiz OCR & Parser Accuracy Benchmark Suite
 * Tests 15 diverse, real-world business-card layouts and OCR text conditions.
 */

/**
 * The original, unoptimized baseline parser for comparative measurement.
 */
function originalBaselineParse(ocr) {
  const rawLines = (ocr.lines || []).map(l => {
    let text = (typeof l === 'string' ? l : l.text || '').trim();
    text = text.replace(/\s*@\s*/g, '@');
    text = text.replace(/\s*\.\s*(com|org|net|co|in|edu|gov|io|biz|dev)\b/gi, '.$1');
    return text;
  }).filter(Boolean);
  const emails = [];
  const phones = [];
  const websites = [];
  let name = '';
  let designation = '';
  let company = '';
  const addressLines = [];

  // 1. Email extraction
  const emailRegex = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gi;
  for (const line of rawLines) {
    const matches = line.match(emailRegex);
    if (matches) {
      for (const m of matches) {
        const cleaned = m.replace(/\s+/g, '').toLowerCase();
        if (!emails.some(e => e.value === cleaned)) {
          emails.push({ value: cleaned, type: 'work' });
        }
      }
    }
  }
  const emailList = emails.map(e => e.value);
  const emailDomains = emails.map(e => e.value.split('@')[1]);

  // 2. Website extraction
  const webRegex = /\b(?:https?:\/\/)?(?:www\.)?([a-zA-Z0-9-]+\.[a-zA-Z0-9.-]+)\b/gi;
  for (const line of rawLines) {
    let cleanLine = line;
    if (line.includes('@')) {
      for (const email of emailList) {
        cleanLine = cleanLine.replace(email, '');
      }
    }
    const matches = cleanLine.match(webRegex);
    if (matches) {
      for (const m of matches) {
        let cleaned = m.replace(/\s+/g, '').toLowerCase();
        cleaned = cleaned.replace(/^(https?:\/\/)?(www\.)?/, '').replace(/\/+$/, '');
        const isEmailDomain = emailDomains.includes(cleaned);
        const isCommonProvider = ['gmail.com', 'yahoo.com', 'hotmail.com', 'outlook.com', 'yahoo.co.in', 'icloud.com', 'mail.com'].includes(cleaned);
        const isExplicitWeb = m.toLowerCase().startsWith('www.') || m.toLowerCase().startsWith('http');
        if (cleaned.includes('.') && !cleaned.startsWith('tel') && !cleaned.startsWith('fax')) {
          if (isEmailDomain && !isExplicitWeb) continue;
          if (isCommonProvider) continue;
          if (!websites.some(w => w.value === cleaned)) {
            websites.push({ value: cleaned, type: 'work' });
          }
        }
      }
    }
  }
  const webList = websites.map(w => w.value);

  // 3. Phone extraction
  const phoneRegex = /\+?\d[\d-\s\(\)\.]{5,}\d/g;
  for (const line of rawLines) {
    const cleanedLine = line.replace(/^(?:phone|ph|tel|mob|cell|m|p|t):/i, '').trim();
    const matches = cleanedLine.match(phoneRegex);
    if (matches) {
      for (const m of matches) {
        const digitsOnly = m.replace(/[^\d]/g, '');
        if (digitsOnly.length >= 7 && digitsOnly.length <= 15) {
          const phoneVal = (m.startsWith('+') ? '+' : '') + digitsOnly;
          let type = 'mobile';
          let label = 'Mobile';
          const lower = line.toLowerCase();
          if (lower.includes('fax') || lower.includes('f:')) {
            type = 'fax';
            label = 'Fax';
          } else if (lower.includes('office') || lower.includes('work') || lower.includes('off') || lower.includes('tel') || lower.includes('ph') || lower.includes('land') || lower.includes('landline')) {
            type = 'office';
            label = 'Office';
          }
          if (!phones.some(p => p.value === phoneVal)) {
            phones.push({ value: phoneVal, type, label });
          }
        }
      }
    }
  }
  const phoneList = phones.map(p => p.value);

  // 4. Address extraction
  const nonAddressLines = [];
  const BASE_ADDRESS_KEYWORDS = ['street', 'road', 'st.', 'rd.', 'ave', 'avenue', 'highway', 'hwy', 'building', 'bldg', 'floor', 'fl', 'suite', 'ste', 'city', 'state', 'zip', 'pincode', 'post', 'box', 'phase', 'sector', 'zone', 'nagar', 'chowk', 'vihar', 'enclave', 'complex', 'tower', 'india', 'usa', 'landmark', 'opp', 'near', 'beside', 'behind', 'block', 'plot', 'district', 'cantt', 'industrial area', 'park', 'plaza', 'house', 'lane', 'villa', 'apartment'];
  for (const line of rawLines) {
    const hasEmail = emailList.some(e => line.toLowerCase().includes(e));
    const hasWeb = webList.some(w => line.toLowerCase().includes(w));
    const hasPhone = phoneList.some(p => {
      const digits = line.replace(/[^\d]/g, '');
      return digits.includes(p.replace(/[^\d]/g, ''));
    });
    if (hasEmail || hasWeb || hasPhone || line.includes('@')) {
      continue;
    }
    const hasAddressKeyword = BASE_ADDRESS_KEYWORDS.some(kw => {
      const escaped = kw.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(line);
    });
    const hasZip = /\b\d{5,6}\b/.test(line);
    if (hasAddressKeyword || hasZip) {
      addressLines.push(line);
    } else {
      nonAddressLines.push(line);
    }
  }
  const officeAddress = addressLines.join(', ');

  // 5. Designation extraction
  const BASE_DESIGNATION_KEYWORDS = ['engineer', 'developer', 'manager', 'designer', 'director', 'president', 'founder', 'ceo', 'cfo', 'cto', 'coo', 'vp', 'architect', 'specialist', 'consultant', 'analyst', 'lead', 'partner', 'executive', 'associate', 'officer', 'representative', 'owner', 'proprietor', 'head', 'vice president', 'programmer', 'chief', 'principal', 'administrator', 'strategist', 'adviser', 'advisor', 'coordinator', 'leader', 'expert'];
  let designIdx = -1;
  for (let i = 0; i < nonAddressLines.length; i++) {
    const line = nonAddressLines[i].trim();
    const lower = line.toLowerCase();
    const isDesignation = BASE_DESIGNATION_KEYWORDS.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
    if (isDesignation && line.length < 50 && !/\d/.test(line)) {
      designation = line;
      designIdx = i;
      break;
    }
  }

  // 6. Name extraction
  const BASE_COMPANY_KEYWORDS = ['ltd', 'inc', 'corp', 'co.', 'corporation', 'solutions', 'technologies', 'systems', 'startup', 'group', 'enterprises', 'industries', 'services', 'labs', 'agency', 'tech', 'software', 'digital', 'global', 'llc', 'pvt', 'incorporated', 'ventures'];
  let nameIdx = -1;
  const nameCandidates = nonAddressLines.map((line, idx) => ({ line, idx })).filter(({ line, idx }) => {
    if (idx === designIdx) return false;
    const trimmed = line.trim();
    if (!trimmed || /\d/.test(trimmed)) return false;
    const words = trimmed.split(/\s+/);
    if (words.length < 2 || words.length > 4) return false;
    const lower = trimmed.toLowerCase();
    const hasCompanyKeyword = BASE_COMPANY_KEYWORDS.some(kw => lower.includes(kw));
    const isPureText = /^[a-zA-Z\s\.\-\']+$/.test(trimmed);
    return !hasCompanyKeyword && isPureText;
  });
  if (nameCandidates.length > 0) {
    name = nameCandidates[0].line;
    nameIdx = nameCandidates[0].idx;
  }

  if (!designation && name && nameIdx !== -1 && nameIdx + 1 < nonAddressLines.length) {
    const nextLine = nonAddressLines[nameIdx + 1].trim();
    const nextLineLower = nextLine.toLowerCase();
    const strongCompanySuffixes = ['ltd', 'inc', 'corp', 'corporation', 'llc', 'pvt', 'co.'];
    const isCompany = strongCompanySuffixes.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(nextLineLower));
    if (!isCompany && !/\d/.test(nextLine) && nextLine.length > 3 && nextLine.length < 45) {
      designation = nextLine;
      designIdx = nameIdx + 1;
    }
  }

  // 7. Company extraction
  const remainingLines = nonAddressLines.filter((_, idx) => idx !== nameIdx && idx !== designIdx);
  const companyMatch = remainingLines.find(line => {
    const lower = line.toLowerCase();
    return BASE_COMPANY_KEYWORDS.some(kw => new RegExp(`\\b${kw}\\b`, 'i').test(lower));
  });
  if (companyMatch) {
    company = companyMatch;
  } else if (remainingLines.length > 0) {
    company = remainingLines[0];
  }

  let score = 0;
  if (name) score += 10;
  if (phones.length > 0) score += 10;
  if (emails.length > 0) score += 10;
  if (company) score += 5;
  if (designation) score += 5;
  if (officeAddress) score += 5;
  if (websites.length > 0) score += 5;
  const extractionQualityScore = Math.round(score / 50 * 100);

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

const TEST_DATASET = [
  {
    id: 1,
    name: 'Clean White Card — Standard Professional',
    rawText: `Apex Innovations Inc.
Robert J. Hastings
Senior Software Architect
Phone: +1 (415) 555-0198
Email: robert.hastings@apexinnovations.com
Web: www.apexinnovations.com
500 Howard Street, Suite 300
San Francisco, CA 94105 USA`,
    lines: [
      { text: 'Apex Innovations Inc.', boundingBox: { x: 50, y: 40, width: 220, height: 28 } },
      { text: 'Robert J. Hastings', boundingBox: { x: 50, y: 100, width: 200, height: 32 } },
      { text: 'Senior Software Architect', boundingBox: { x: 50, y: 140, width: 240, height: 20 } },
      { text: 'Phone: +1 (415) 555-0198', boundingBox: { x: 50, y: 220, width: 210, height: 16 } },
      { text: 'Email: robert.hastings@apexinnovations.com', boundingBox: { x: 50, y: 245, width: 310, height: 16 } },
      { text: 'Web: www.apexinnovations.com', boundingBox: { x: 50, y: 270, width: 230, height: 16 } },
      { text: '500 Howard Street, Suite 300', boundingBox: { x: 50, y: 310, width: 250, height: 15 } },
      { text: 'San Francisco, CA 94105 USA', boundingBox: { x: 50, y: 330, width: 240, height: 15 } }
    ],
    expected: {
      name: 'Robert J. Hastings',
      designation: 'Senior Software Architect',
      company: 'Apex Innovations Inc.',
      phone: '+14155550198',
      email: 'robert.hastings@apexinnovations.com',
      website: 'apexinnovations.com',
      addressContains: ['Howard Street', 'San Francisco']
    }
  },
  {
    id: 2,
    name: 'Dark Card — Inverted High Contrast',
    rawText: `NEXUS CYBER LABS
Elena Rostova
Head of Security & Research
M: +44 20 7946 0912
O: +44 20 7946 0990
elena@nexuscyber.io
https://nexuscyber.io
10 Downing Place, Westminster
London SW1A 2AA, United Kingdom`,
    lines: [
      { text: 'NEXUS CYBER LABS', boundingBox: { x: 40, y: 50, width: 260, height: 30 } },
      { text: 'Elena Rostova', boundingBox: { x: 40, y: 110, width: 180, height: 34 } },
      { text: 'Head of Security & Research', boundingBox: { x: 40, y: 150, width: 260, height: 18 } },
      { text: 'M: +44 20 7946 0912', boundingBox: { x: 40, y: 210, width: 190, height: 16 } },
      { text: 'O: +44 20 7946 0990', boundingBox: { x: 40, y: 235, width: 190, height: 16 } },
      { text: 'elena@nexuscyber.io', boundingBox: { x: 40, y: 265, width: 200, height: 16 } },
      { text: 'https://nexuscyber.io', boundingBox: { x: 40, y: 290, width: 210, height: 16 } },
      { text: '10 Downing Place, Westminster', boundingBox: { x: 40, y: 330, width: 270, height: 15 } },
      { text: 'London SW1A 2AA, United Kingdom', boundingBox: { x: 40, y: 350, width: 290, height: 15 } }
    ],
    expected: {
      name: 'Elena Rostova',
      designation: 'Head of Security & Research',
      company: 'NEXUS CYBER LABS',
      phonesCount: 2,
      email: 'elena@nexuscyber.io',
      website: 'nexuscyber.io',
      addressContains: ['Downing Place', 'London']
    }
  },
  {
    id: 3,
    name: 'Colored Card — Gradient Modern Branding',
    rawText: `Dr. Vikram Malhotra, Ph.D.
Chief Medical Director
Vanguard Health Solutions Pvt Ltd
Tel: +91 22 2876 5432
Mobile: +91 98200 12345
vikram.malhotra@vanguardhealth.in
www.vanguardhealth.in
Plot 42, Sector 18, Vashi
Navi Mumbai, Maharashtra 400703, India`,
    lines: [
      { text: 'Dr. Vikram Malhotra, Ph.D.', boundingBox: { x: 60, y: 60, width: 280, height: 32 } },
      { text: 'Chief Medical Director', boundingBox: { x: 60, y: 100, width: 220, height: 20 } },
      { text: 'Vanguard Health Solutions Pvt Ltd', boundingBox: { x: 60, y: 130, width: 320, height: 24 } },
      { text: 'Tel: +91 22 2876 5432', boundingBox: { x: 60, y: 200, width: 190, height: 16 } },
      { text: 'Mobile: +91 98200 12345', boundingBox: { x: 60, y: 225, width: 210, height: 16 } },
      { text: 'vikram.malhotra@vanguardhealth.in', boundingBox: { x: 60, y: 255, width: 290, height: 16 } },
      { text: 'www.vanguardhealth.in', boundingBox: { x: 60, y: 280, width: 210, height: 16 } },
      { text: 'Plot 42, Sector 18, Vashi', boundingBox: { x: 60, y: 320, width: 240, height: 15 } },
      { text: 'Navi Mumbai, Maharashtra 400703, India', boundingBox: { x: 60, y: 340, width: 330, height: 15 } }
    ],
    expected: {
      nameContains: 'Vikram Malhotra',
      designation: 'Chief Medical Director',
      companyContains: 'Vanguard Health Solutions',
      phonesCount: 2,
      email: 'vikram.malhotra@vanguardhealth.in',
      website: 'vanguardhealth.in',
      addressContains: ['Sector 18', 'Mumbai']
    }
  },
  {
    id: 4,
    name: 'Horizontal Card — Two Column Layout (Unordered OCR Blocks)',
    // In two-column layouts, ML Kit often outputs right-column phone/email BEFORE left-column name!
    rawText: `Call: +1-800-555-4321
info@stellarcreative.agency
www.stellarcreative.agency
Stellar Creative Agency
Marcus Thorne
Managing Partner & Creative Director
742 Evergreen Terrace
Springfield, OR 97477`,
    lines: [
      { text: 'Call: +1-800-555-4321', boundingBox: { x: 300, y: 180, width: 180, height: 16 } },
      { text: 'info@stellarcreative.agency', boundingBox: { x: 300, y: 210, width: 220, height: 16 } },
      { text: 'www.stellarcreative.agency', boundingBox: { x: 300, y: 240, width: 220, height: 16 } },
      { text: 'Stellar Creative Agency', boundingBox: { x: 40, y: 40, width: 240, height: 28 } },
      { text: 'Marcus Thorne', boundingBox: { x: 40, y: 90, width: 170, height: 32 } },
      { text: 'Managing Partner & Creative Director', boundingBox: { x: 40, y: 130, width: 320, height: 18 } },
      { text: '742 Evergreen Terrace', boundingBox: { x: 40, y: 280, width: 200, height: 15 } },
      { text: 'Springfield, OR 97477', boundingBox: { x: 40, y: 300, width: 190, height: 15 } }
    ],
    expected: {
      name: 'Marcus Thorne',
      designationContains: 'Managing Partner',
      company: 'Stellar Creative Agency',
      phone: '+18005554321',
      email: 'info@stellarcreative.agency',
      website: 'stellarcreative.agency',
      addressContains: ['Evergreen Terrace']
    }
  },
  {
    id: 5,
    name: 'Vertical Card — Centered Tall Orientation',
    rawText: `AURORA STUDIOS
Chloe Davenport
Lead Product Designer
+1 312 555 8899
chloe@aurorastudios.design
aurorastudios.design
200 East Randolph St, Fl 24
Chicago, Illinois 60601`,
    lines: [
      { text: 'AURORA STUDIOS', boundingBox: { x: 100, y: 80, width: 200, height: 26 } },
      { text: 'Chloe Davenport', boundingBox: { x: 80, y: 200, width: 240, height: 34 } },
      { text: 'Lead Product Designer', boundingBox: { x: 90, y: 245, width: 220, height: 18 } },
      { text: '+1 312 555 8899', boundingBox: { x: 110, y: 360, width: 180, height: 16 } },
      { text: 'chloe@aurorastudios.design', boundingBox: { x: 70, y: 390, width: 260, height: 16 } },
      { text: 'aurorastudios.design', boundingBox: { x: 100, y: 420, width: 200, height: 16 } },
      { text: '200 East Randolph St, Fl 24', boundingBox: { x: 70, y: 500, width: 260, height: 14 } },
      { text: 'Chicago, Illinois 60601', boundingBox: { x: 90, y: 520, width: 220, height: 14 } }
    ],
    expected: {
      name: 'Chloe Davenport',
      designation: 'Lead Product Designer',
      company: 'AURORA STUDIOS',
      phone: '+13125558899',
      email: 'chloe@aurorastudios.design',
      website: 'aurorastudios.design',
      addressContains: ['Randolph St', 'Chicago']
    }
  },
  {
    id: 6,
    name: 'Small Dense Text — Multi-Line Contacts & Fax',
    rawText: `Global Logistics & Transport Corp.
Arthur Pendelton, Esq.
General Legal Counsel
Direct: (212) 555-0144
Office: (212) 555-0100
Fax: (212) 555-0199
a.pendelton@globallogistics.com
www.globallogistics.com
World Financial Center, Tower B
New York, NY 10281 USA`,
    lines: [
      { text: 'Global Logistics & Transport Corp.', boundingBox: { x: 40, y: 30, width: 330, height: 26 } },
      { text: 'Arthur Pendelton, Esq.', boundingBox: { x: 40, y: 80, width: 230, height: 30 } },
      { text: 'General Legal Counsel', boundingBox: { x: 40, y: 115, width: 200, height: 18 } },
      { text: 'Direct: (212) 555-0144', boundingBox: { x: 40, y: 170, width: 190, height: 15 } },
      { text: 'Office: (212) 555-0100', boundingBox: { x: 40, y: 190, width: 190, height: 15 } },
      { text: 'Fax: (212) 555-0199', boundingBox: { x: 40, y: 210, width: 170, height: 15 } },
      { text: 'a.pendelton@globallogistics.com', boundingBox: { x: 40, y: 240, width: 260, height: 15 } },
      { text: 'www.globallogistics.com', boundingBox: { x: 40, y: 260, width: 210, height: 15 } },
      { text: 'World Financial Center, Tower B', boundingBox: { x: 40, y: 300, width: 280, height: 14 } },
      { text: 'New York, NY 10281 USA', boundingBox: { x: 40, y: 320, width: 210, height: 14 } }
    ],
    expected: {
      nameContains: 'Arthur Pendelton',
      designation: 'General Legal Counsel',
      company: 'Global Logistics & Transport Corp.',
      phonesCount: 3,
      email: 'a.pendelton@globallogistics.com',
      website: 'globallogistics.com',
      addressContains: ['Financial Center', 'New York']
    }
  },
  {
    id: 7,
    name: 'Minimalist Card — Name First, Small Details',
    rawText: `Liam O'Connor
Founder & CEO
Monolith Capital
liam@monolith.vc
monolith.vc
Dubai International Financial Centre, Gate Building 4
Dubai, UAE`,
    lines: [
      { text: "Liam O'Connor", boundingBox: { x: 50, y: 60, width: 210, height: 38 } },
      { text: 'Founder & CEO', boundingBox: { x: 50, y: 110, width: 160, height: 20 } },
      { text: 'Monolith Capital', boundingBox: { x: 50, y: 145, width: 180, height: 22 } },
      { text: 'liam@monolith.vc', boundingBox: { x: 50, y: 240, width: 170, height: 16 } },
      { text: 'monolith.vc', boundingBox: { x: 50, y: 265, width: 110, height: 16 } },
      { text: 'Dubai International Financial Centre, Gate Building 4', boundingBox: { x: 50, y: 310, width: 380, height: 14 } },
      { text: 'Dubai, UAE', boundingBox: { x: 50, y: 330, width: 90, height: 14 } }
    ],
    expected: {
      name: "Liam O'Connor",
      designation: 'Founder & CEO',
      company: 'Monolith Capital',
      email: 'liam@monolith.vc',
      website: 'monolith.vc',
      addressContains: ['Financial Centre', 'Dubai']
    }
  },
  {
    id: 8,
    name: 'Multiple Phone Formats on Single Line',
    rawText: `TechPulse Systems
Rajesh Iyer
VP of Engineering
Ph: +91-80-4123-4567 | Mob: +91-99887-76655
r.iyer@techpulsesystems.com
Outer Ring Road, Kadubeesanahalli
Bengaluru, Karnataka 560103`,
    lines: [
      { text: 'TechPulse Systems', boundingBox: { x: 40, y: 40, width: 210, height: 28 } },
      { text: 'Rajesh Iyer', boundingBox: { x: 40, y: 90, width: 140, height: 32 } },
      { text: 'VP of Engineering', boundingBox: { x: 40, y: 130, width: 180, height: 20 } },
      { text: 'Ph: +91-80-4123-4567 | Mob: +91-99887-76655', boundingBox: { x: 40, y: 200, width: 360, height: 16 } },
      { text: 'r.iyer@techpulsesystems.com', boundingBox: { x: 40, y: 230, width: 250, height: 16 } },
      { text: 'Outer Ring Road, Kadubeesanahalli', boundingBox: { x: 40, y: 280, width: 290, height: 14 } },
      { text: 'Bengaluru, Karnataka 560103', boundingBox: { x: 40, y: 300, width: 240, height: 14 } }
    ],
    expected: {
      name: 'Rajesh Iyer',
      designation: 'VP of Engineering',
      company: 'TechPulse Systems',
      phonesCount: 2,
      email: 'r.iyer@techpulsesystems.com',
      addressContains: ['Outer Ring Road', 'Bengaluru']
    }
  },
  {
    id: 9,
    name: 'OCR Spacing Anomaly — Broken Email and Website Spacing',
    rawText: `Silverline Media Ventures
Hannah Abbott
Senior Marketing Manager
hannah . abbott @ silverline - media . com
www . silverline - media . com
Phone: +1 617 555 0188
100 Cambridge St, Suite 1400
Boston, MA 02114`,
    lines: [
      { text: 'Silverline Media Ventures', boundingBox: { x: 50, y: 50, width: 270, height: 28 } },
      { text: 'Hannah Abbott', boundingBox: { x: 50, y: 100, width: 170, height: 32 } },
      { text: 'Senior Marketing Manager', boundingBox: { x: 50, y: 140, width: 250, height: 18 } },
      { text: 'hannah . abbott @ silverline - media . com', boundingBox: { x: 50, y: 210, width: 330, height: 16 } },
      { text: 'www . silverline - media . com', boundingBox: { x: 50, y: 235, width: 240, height: 16 } },
      { text: 'Phone: +1 617 555 0188', boundingBox: { x: 50, y: 270, width: 200, height: 16 } },
      { text: '100 Cambridge St, Suite 1400', boundingBox: { x: 50, y: 320, width: 260, height: 14 } },
      { text: 'Boston, MA 02114', boundingBox: { x: 50, y: 340, width: 160, height: 14 } }
    ],
    expected: {
      name: 'Hannah Abbott',
      designation: 'Senior Marketing Manager',
      company: 'Silverline Media Ventures',
      email: 'hannah.abbott@silverline-media.com',
      website: 'silverline-media.com',
      phone: '+16175550188',
      addressContains: ['Cambridge St', 'Boston']
    }
  },
  {
    id: 10,
    name: 'Multi-Line Address Without Explicit Keywords on Continuation Line',
    rawText: `Blue Horizon Consulting Group
David K. Miller
Managing Director
david@bluehorizon.co.uk
www.bluehorizon.co.uk
+44 161 496 0122
St. Peter's Complex
Oxford Road
Manchester M1 5AN
United Kingdom`,
    lines: [
      { text: 'Blue Horizon Consulting Group', boundingBox: { x: 40, y: 40, width: 310, height: 28 } },
      { text: 'David K. Miller', boundingBox: { x: 40, y: 90, width: 170, height: 32 } },
      { text: 'Managing Director', boundingBox: { x: 40, y: 130, width: 180, height: 20 } },
      { text: 'david@bluehorizon.co.uk', boundingBox: { x: 40, y: 190, width: 210, height: 16 } },
      { text: 'www.bluehorizon.co.uk', boundingBox: { x: 40, y: 215, width: 210, height: 16 } },
      { text: '+44 161 496 0122', boundingBox: { x: 40, y: 245, width: 170, height: 16 } },
      { text: "St. Peter's Complex", boundingBox: { x: 40, y: 290, width: 180, height: 14 } },
      { text: 'Oxford Road', boundingBox: { x: 40, y: 310, width: 120, height: 14 } },
      { text: 'Manchester M1 5AN', boundingBox: { x: 40, y: 330, width: 170, height: 14 } },
      { text: 'United Kingdom', boundingBox: { x: 40, y: 350, width: 130, height: 14 } }
    ],
    expected: {
      name: 'David K. Miller',
      designation: 'Managing Director',
      company: 'Blue Horizon Consulting Group',
      email: 'david@bluehorizon.co.uk',
      website: 'bluehorizon.co.uk',
      phone: '+441614960122',
      addressContains: ["St. Peter's Complex", 'Manchester', 'United Kingdom']
    }
  },
  {
    id: 11,
    name: '3-Word Company Mistaken as Name (Classic Trap)',
    rawText: `Summit Peak Advisory
Kavita Narang
Principal Consultant
Mobile: +91 98112 34567
knarang@summitpeak.com
Plot No 15, Udyog Vihar Phase 4
Gurugram, Haryana 122015`,
    lines: [
      { text: 'Summit Peak Advisory', boundingBox: { x: 50, y: 40, width: 240, height: 26 } },
      { text: 'Kavita Narang', boundingBox: { x: 50, y: 90, width: 160, height: 32 } },
      { text: 'Principal Consultant', boundingBox: { x: 50, y: 130, width: 210, height: 18 } },
      { text: 'Mobile: +91 98112 34567', boundingBox: { x: 50, y: 200, width: 210, height: 16 } },
      { text: 'knarang@summitpeak.com', boundingBox: { x: 50, y: 230, width: 220, height: 16 } },
      { text: 'Plot No 15, Udyog Vihar Phase 4', boundingBox: { x: 50, y: 280, width: 280, height: 14 } },
      { text: 'Gurugram, Haryana 122015', boundingBox: { x: 50, y: 300, width: 230, height: 14 } }
    ],
    expected: {
      name: 'Kavita Narang',
      designation: 'Principal Consultant',
      company: 'Summit Peak Advisory',
      phone: '+919811234567',
      email: 'knarang@summitpeak.com',
      addressContains: ['Udyog Vihar', 'Gurugram']
    }
  },
  {
    id: 12,
    name: 'Name with Honorific Prefix and Suffix',
    rawText: `St. Jude Children's Health Center
Prof. Dr. Arthur M. Vance, MD
Chief of Pediatric Oncology
Direct: +1 (212) 555-0177
a.vance@stjudehealth.org
www.stjudehealth.org
332 West 23rd Street
New York, NY 10011`,
    lines: [
      { text: "St. Jude Children's Health Center", boundingBox: { x: 40, y: 40, width: 330, height: 26 } },
      { text: 'Prof. Dr. Arthur M. Vance, MD', boundingBox: { x: 40, y: 95, width: 320, height: 30 } },
      { text: 'Chief of Pediatric Oncology', boundingBox: { x: 40, y: 135, width: 260, height: 18 } },
      { text: 'Direct: +1 (212) 555-0177', boundingBox: { x: 40, y: 200, width: 210, height: 16 } },
      { text: 'a.vance@stjudehealth.org', boundingBox: { x: 40, y: 225, width: 220, height: 16 } },
      { text: 'www.stjudehealth.org', boundingBox: { x: 40, y: 250, width: 190, height: 16 } },
      { text: '332 West 23rd Street', boundingBox: { x: 40, y: 295, width: 200, height: 14 } },
      { text: 'New York, NY 10011', boundingBox: { x: 40, y: 315, width: 170, height: 14 } }
    ],
    expected: {
      nameContains: 'Arthur M. Vance',
      designationContains: 'Pediatric Oncology',
      companyContains: 'St. Jude',
      phone: '+12125550177',
      email: 'a.vance@stjudehealth.org',
      website: 'stjudehealth.org',
      addressContains: ['23rd Street', 'New York']
    }
  },
  {
    id: 13,
    name: 'Card with Optical OCR Character Confusion (O instead of 0)',
    rawText: `Quantum Leap Labs
Sophie Chen
Product Lead
Tel: +1-555-O192-34O
s.chen@quantumleap.ai
quantumleap.ai
450 Serra Mall, Building 160
Stanford, CA 94305`,
    lines: [
      { text: 'Quantum Leap Labs', boundingBox: { x: 40, y: 40, width: 210, height: 28 } },
      { text: 'Sophie Chen', boundingBox: { x: 40, y: 90, width: 150, height: 32 } },
      { text: 'Product Lead', boundingBox: { x: 40, y: 130, width: 140, height: 18 } },
      { text: 'Tel: +1-555-O192-34O', boundingBox: { x: 40, y: 190, width: 190, height: 16 } },
      { text: 's.chen@quantumleap.ai', boundingBox: { x: 40, y: 220, width: 210, height: 16 } },
      { text: 'quantumleap.ai', boundingBox: { x: 40, y: 245, width: 150, height: 16 } },
      { text: '450 Serra Mall, Building 160', boundingBox: { x: 40, y: 290, width: 270, height: 14 } },
      { text: 'Stanford, CA 94305', boundingBox: { x: 40, y: 310, width: 170, height: 14 } }
    ],
    expected: {
      name: 'Sophie Chen',
      designation: 'Product Lead',
      company: 'Quantum Leap Labs',
      phoneContains: '5550192340',
      email: 's.chen@quantumleap.ai',
      website: 'quantumleap.ai',
      addressContains: ['Serra Mall', 'Stanford']
    }
  },
  {
    id: 14,
    name: 'Single Word Name with Honorific (Mononym)',
    rawText: `Dr. Ananya
Ayurvedic Physician
Ananya Wellness Retreat Ltd
+91 94471 23456
doctor@ananyawellness.com
www.ananyawellness.com
Beach Road, Kovalam
Thiruvananthapuram, Kerala 695527`,
    lines: [
      { text: 'Dr. Ananya', boundingBox: { x: 50, y: 50, width: 150, height: 32 } },
      { text: 'Ayurvedic Physician', boundingBox: { x: 50, y: 95, width: 190, height: 20 } },
      { text: 'Ananya Wellness Retreat Ltd', boundingBox: { x: 50, y: 135, width: 280, height: 24 } },
      { text: '+91 94471 23456', boundingBox: { x: 50, y: 200, width: 170, height: 16 } },
      { text: 'doctor@ananyawellness.com', boundingBox: { x: 50, y: 225, width: 240, height: 16 } },
      { text: 'www.ananyawellness.com', boundingBox: { x: 50, y: 250, width: 220, height: 16 } },
      { text: 'Beach Road, Kovalam', boundingBox: { x: 50, y: 290, width: 210, height: 14 } },
      { text: 'Thiruvananthapuram, Kerala 695527', boundingBox: { x: 50, y: 310, width: 310, height: 14 } }
    ],
    expected: {
      nameContains: 'Ananya',
      designation: 'Ayurvedic Physician',
      company: 'Ananya Wellness Retreat Ltd',
      phone: '+919447123456',
      email: 'doctor@ananyawellness.com',
      website: 'ananyawellness.com',
      addressContains: ['Beach Road', 'Kerala']
    }
  },
  {
    id: 15,
    name: 'Compound Designation with Multiple Domain Extensions',
    rawText: `Acme Global Ventures
Tanya S. Al-Mansoor
Co-Founder & Chief Operating Officer
Direct: +971 4 312 8900
WhatsApp: +971 50 123 4567
tanya@acmeglobal.ae
https://acmeglobal.ae
Al Saada Street, Level 15, Al Maqam Tower
Abu Dhabi Global Market Square, UAE`,
    lines: [
      { text: 'Acme Global Ventures', boundingBox: { x: 40, y: 40, width: 230, height: 26 } },
      { text: 'Tanya S. Al-Mansoor', boundingBox: { x: 40, y: 90, width: 220, height: 32 } },
      { text: 'Co-Founder & Chief Operating Officer', boundingBox: { x: 40, y: 130, width: 330, height: 20 } },
      { text: 'Direct: +971 4 312 8900', boundingBox: { x: 40, y: 195, width: 200, height: 16 } },
      { text: 'WhatsApp: +971 50 123 4567', boundingBox: { x: 40, y: 220, width: 230, height: 16 } },
      { text: 'tanya@acmeglobal.ae', boundingBox: { x: 40, y: 250, width: 190, height: 16 } },
      { text: 'https://acmeglobal.ae', boundingBox: { x: 40, y: 275, width: 190, height: 16 } },
      { text: 'Al Saada Street, Level 15, Al Maqam Tower', boundingBox: { x: 40, y: 320, width: 350, height: 14 } },
      { text: 'Abu Dhabi Global Market Square, UAE', boundingBox: { x: 40, y: 340, width: 310, height: 14 } }
    ],
    expected: {
      name: 'Tanya S. Al-Mansoor',
      designationContains: 'Chief Operating Officer',
      company: 'Acme Global Ventures',
      phonesCount: 2,
      email: 'tanya@acmeglobal.ae',
      website: 'acmeglobal.ae',
      addressContains: ['Al Saada Street', 'Abu Dhabi']
    }
  }
];

function evaluateParser(parserFn, parserName) {
  console.log(`\n======================================================`);
  console.log(`EVALUATING: ${parserName}`);
  console.log(`======================================================\n`);

  let totalCases = TEST_DATASET.length;
  let metrics = {
    nameMatches: 0,
    designationMatches: 0,
    companyMatches: 0,
    phoneMatches: 0,
    emailMatches: 0,
    websiteMatches: 0,
    addressMatches: 0
  };

  const results = [];

  for (const testCase of TEST_DATASET) {
    const ocrInput = {
      rawText: testCase.rawText,
      lines: testCase.lines,
      blocks: []
    };

    const parsed = parserFn(ocrInput);
    const exp = testCase.expected;

    const caseResult = {
      id: testCase.id,
      name: testCase.name,
      checks: {}
    };

    // 1. Name Check
    let namePass = false;
    if (exp.name) {
      namePass = (parsed.name || '').trim().toLowerCase() === exp.name.trim().toLowerCase();
    } else if (exp.nameContains) {
      namePass = (parsed.name || '').toLowerCase().includes(exp.nameContains.toLowerCase());
    }
    caseResult.checks.name = { pass: namePass, expected: exp.name || exp.nameContains, actual: parsed.name };
    if (namePass) metrics.nameMatches++;

    // 2. Designation Check
    let desigPass = false;
    if (exp.designation) {
      desigPass = (parsed.designation || '').trim().toLowerCase() === exp.designation.trim().toLowerCase();
    } else if (exp.designationContains) {
      desigPass = (parsed.designation || '').toLowerCase().includes(exp.designationContains.toLowerCase());
    }
    caseResult.checks.designation = { pass: desigPass, expected: exp.designation || exp.designationContains, actual: parsed.designation };
    if (desigPass) metrics.designationMatches++;

    // 3. Company Check
    let compPass = false;
    if (exp.company) {
      compPass = (parsed.company || '').trim().toLowerCase() === exp.company.trim().toLowerCase();
    } else if (exp.companyContains) {
      compPass = (parsed.company || '').toLowerCase().includes(exp.companyContains.toLowerCase());
    }
    caseResult.checks.company = { pass: compPass, expected: exp.company || exp.companyContains, actual: parsed.company };
    if (compPass) metrics.companyMatches++;

    // 4. Phone Check
    let phonePass = false;
    const phoneVals = (parsed.phones || []).map(p => p.value.replace(/[^\d+]/g, ''));
    if (exp.phonesCount) {
      phonePass = (parsed.phones || []).length >= exp.phonesCount;
    } else if (exp.phone) {
      phonePass = phoneVals.some(pv => pv.includes(exp.phone.replace(/[^\d+]/g, '')));
    } else if (exp.phoneContains) {
      phonePass = phoneVals.some(pv => pv.includes(exp.phoneContains));
    } else {
      phonePass = true; // Not in card expected
    }
    caseResult.checks.phone = { pass: phonePass, actualCount: (parsed.phones || []).length, phones: phoneVals };
    if (phonePass) metrics.phoneMatches++;

    // 5. Email Check
    let emailPass = false;
    if (exp.email) {
      emailPass = (parsed.emails || []).some(e => e.value.toLowerCase() === exp.email.toLowerCase());
    } else {
      emailPass = true;
    }
    caseResult.checks.email = { pass: emailPass, expected: exp.email, actual: (parsed.emails || []).map(e => e.value) };
    if (emailPass) metrics.emailMatches++;

    // 6. Website Check
    let webPass = false;
    if (exp.website) {
      webPass = (parsed.websites || []).some(w => w.value.toLowerCase().includes(exp.website.toLowerCase()));
    } else {
      webPass = true; // Not in card expected
    }
    caseResult.checks.website = { pass: webPass, expected: exp.website, actual: (parsed.websites || []).map(w => w.value) };
    if (webPass) metrics.websiteMatches++;

    // 7. Address Check
    let addrPass = false;
    if (exp.addressContains && parsed.officeAddress) {
      addrPass = exp.addressContains.every(ac => parsed.officeAddress.toLowerCase().includes(ac.toLowerCase()));
    }
    caseResult.checks.address = { pass: addrPass, expected: exp.addressContains, actual: parsed.officeAddress };
    if (addrPass) metrics.addressMatches++;

    results.push(caseResult);

    const overallPass = namePass && desigPass && compPass && phonePass && emailPass;
    const symbol = overallPass ? '✓' : '✗';
    console.log(`[${symbol}] Card #${testCase.id} (${testCase.name}):`);
    if (!namePass) console.log(`    ❌ Name: expected "${exp.name || exp.nameContains}", got "${parsed.name}"`);
    if (!desigPass) console.log(`    ❌ Designation: expected "${exp.designation || exp.designationContains}", got "${parsed.designation}"`);
    if (!compPass) console.log(`    ❌ Company: expected "${exp.company || exp.companyContains}", got "${parsed.company}"`);
    if (!phonePass) console.log(`    ❌ Phones: actual count ${(parsed.phones || []).length}, values: ${JSON.stringify(phoneVals)}`);
    if (!emailPass) console.log(`    ❌ Email: expected "${exp.email}", got ${JSON.stringify((parsed.emails || []).map(e => e.value))}`);
    if (!webPass) console.log(`    ❌ Website: expected "${exp.website}", got ${JSON.stringify((parsed.websites || []).map(w => w.value))}`);
    if (!addrPass) console.log(`    ❌ Address: expected parts ${JSON.stringify(exp.addressContains)}, got "${parsed.officeAddress}"`);
  }

  console.log(`\n---------------- SUMMARY: ${parserName} ----------------`);
  console.log(`Total Cases: ${totalCases}`);
  console.log(`Name Extraction:        ${metrics.nameMatches}/${totalCases} (${Math.round(metrics.nameMatches/totalCases*100)}%)`);
  console.log(`Designation Extraction: ${metrics.designationMatches}/${totalCases} (${Math.round(metrics.designationMatches/totalCases*100)}%)`);
  console.log(`Company Extraction:     ${metrics.companyMatches}/${totalCases} (${Math.round(metrics.companyMatches/totalCases*100)}%)`);
  console.log(`Phone Extraction:       ${metrics.phoneMatches}/${totalCases} (${Math.round(metrics.phoneMatches/totalCases*100)}%)`);
  console.log(`Email Extraction:       ${metrics.emailMatches}/${totalCases} (${Math.round(metrics.emailMatches/totalCases*100)}%)`);
  console.log(`Website Extraction:     ${metrics.websiteMatches}/${totalCases} (${Math.round(metrics.websiteMatches/totalCases*100)}%)`);
  console.log(`Address Extraction:     ${metrics.addressMatches}/${totalCases} (${Math.round(metrics.addressMatches/totalCases*100)}%)`);
  
  const overallFields = metrics.nameMatches + metrics.designationMatches + metrics.companyMatches + metrics.phoneMatches + metrics.emailMatches + metrics.websiteMatches + metrics.addressMatches;
  const maxPossible = totalCases * 7;
  console.log(`OVERALL FIELD ACCURACY: ${overallFields}/${maxPossible} (${Math.round(overallFields/maxPossible*100)}%)`);
  console.log(`--------------------------------------------------------\n`);

  return { metrics, totalCases, overallFields, maxPossible };
}

if (require.main === module) {
  console.log('>>> RUNNING COMPARATIVE OCR PARSER BENCHMARK <<<\n');
  evaluateParser(originalBaselineParse, 'ORIGINAL BASELINE PARSER');
  const { parseOcrResult } = require('../mobile/services/contact-parser.service');
  const enhancedResult = evaluateParser(parseOcrResult, 'ENHANCED QUICKBIZ PARSER (mobile/services/contact-parser.service.js)');
  if (enhancedResult.overallFields < 105 || enhancedResult.overallFields < enhancedResult.maxPossible) {
    console.error(`Benchmark gate failed: expected 105/105, got ${enhancedResult.overallFields}/${enhancedResult.maxPossible}`);
    process.exit(1);
  }
}

module.exports = { evaluateParser, TEST_DATASET };
