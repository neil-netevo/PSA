// Shared financial year utilities — loads config from AppSetting and computes date ranges.
// Default financial year: 1st March to 28th February.

export const DEFAULT_FY_CONFIG = {
  startMonth: 3,   // March (1-12)
  startDay: 1,
  endMonth: 2,     // February
  endDay: 28,
};

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December"];

/**
 * Load financial year config from AppSetting (category: "company").
 * Returns { startMonth, startDay, endMonth, endDay }.
 */
export async function loadFinancialYearConfig(base44) {
  try {
    const settings = await base44.entities.AppSetting.filter({ category: "company" });
    const map = {};
    settings.forEach(s => { map[s.key] = s.value; });
    return {
      startMonth: parseInt(map.financial_year_start_month) || DEFAULT_FY_CONFIG.startMonth,
      startDay: parseInt(map.financial_year_start_day) || DEFAULT_FY_CONFIG.startDay,
      endMonth: parseInt(map.financial_year_end_month) || DEFAULT_FY_CONFIG.endMonth,
      endDay: parseInt(map.financial_year_end_day) || DEFAULT_FY_CONFIG.endDay,
    };
  } catch {
    return { ...DEFAULT_FY_CONFIG };
  }
}

/**
 * Compute the current and previous financial year date ranges.
 * @param {Date} now - reference date (defaults to now)
 * @param {object} config - { startMonth, startDay, endMonth, endDay }
 * @returns {{ thisFY: {start, end}, lastFY: {start, end} }}
 */
export function getFinancialYearRanges(now = new Date(), config = DEFAULT_FY_CONFIG) {
  const y = now.getFullYear();
  const m = now.getMonth() + 1; // 1-12
  const d = now.getDate();

  // Determine if we're past the FY start date this calendar year
  const pastStart = (m > config.startMonth) || (m === config.startMonth && d >= config.startDay);

  // Current FY start year
  const fyStartYear = pastStart ? y : y - 1;

  const thisFYStart = new Date(fyStartYear, config.startMonth - 1, config.startDay, 0, 0, 0);
  const thisFYEnd = new Date(fyStartYear + 1, config.endMonth - 1, config.endDay, 23, 59, 59);

  const lastFYStart = new Date(fyStartYear - 1, config.startMonth - 1, config.startDay, 0, 0, 0);
  const lastFYEnd = new Date(fyStartYear, config.endMonth - 1, config.endDay, 23, 59, 59);

  return {
    thisFY: { start: thisFYStart, end: thisFYEnd },
    lastFY: { start: lastFYStart, end: lastFYEnd },
  };
}

/**
 * Human-readable label for the financial year config, e.g. "1st March to 28th February".
 */
export function formatFinancialYearLabel(config = DEFAULT_FY_CONFIG) {
  const ordinal = (n) => {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  return `${ordinal(config.startDay)} ${MONTH_NAMES[config.startMonth - 1]} to ${ordinal(config.endDay)} ${MONTH_NAMES[config.endMonth - 1]}`;
}