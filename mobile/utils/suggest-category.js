/**
 * Suggests a contact category based on designation and company keywords.
 * Returns one of the fixed QuickBiz categories, or null when no rule matches.
 */
export function suggestCategory(designation = '', company = '') {
  const desig = String(designation || '').toLowerCase();
  const comp = String(company || '').toLowerCase();
  const combined = `${desig} ${comp}`.trim();

  if (!combined) {
    return null;
  }

  // 1. Recruiter / Talent / HR
  if (/\b(recruit(?:er|ing|ment)?|talent|hr|human resources|people ops|headhunter|staffing)\b/i.test(combined)) {
    return 'Recruiter';
  }

  // 2. Investor / Venture / Partner at Capital or Fund
  const hasInvestorDesig = /\b(investor|vc|venture capital|venture partner|angel investor|portfolio manager)\b/i.test(desig);
  const hasCapitalFundCompany = /\b(capital|venture|ventures|fund|funds|private equity|investments)\b/i.test(comp);
  const hasPartnerOrExecDesig = /\b(partner|managing partner|principal|director|founder|co-founder|associate|analyst|vp|vice president)\b/i.test(desig);

  if (hasInvestorDesig || (hasCapitalFundCompany && hasPartnerOrExecDesig) || /\b(venture capital|angel network|seed fund)\b/i.test(comp)) {
    return 'Investor';
  }

  // 3. Developer / Engineer / CTO
  if (/\b(developer|engineer|engineering|cto|chief technology officer|programmer|devops|software architect|solutions architect|tech lead|technical lead|data scientist|sre)\b/i.test(combined)) {
    return 'Developer';
  }

  // 4. Founder / CEO / Director / Executive Partner
  if (/\b(founder|co-founder|ceo|chief executive officer|managing director|director|president|managing partner|partner|owner|proprietor)\b/i.test(desig)) {
    return 'Business Partner';
  }

  return null;
}

export default suggestCategory;
