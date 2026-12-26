/**
 * Deterministic code-enforced guardrails for Twiggy Genie (M5).
 * Every MCP tool and Commerce API write calls these checks directly —
 * safety never relies solely on the LLM prompt.
 */

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MS = 5 * 60 * 1000; // 5 minutes

export const VALID_DIETS = new Set(['veg', 'jain', 'eggetarian', 'nonveg']);

const ALLERGEN_ALIASES = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  moongphali: 'peanut',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  nuts: 'tree_nut',
  nut: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  badam: 'tree_nut',
  kaju: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  cream: 'dairy',
  paneer: 'dairy',
  curd: 'dairy',
  yogurt: 'dairy',
  doodh: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  maida: 'gluten',
  roti: 'gluten',
  barley: 'gluten',
  rye: 'gluten',
  egg: 'egg',
  eggs: 'egg',
  anda: 'egg',
  ande: 'egg',
  shellfish: 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
  jhinga: 'shellfish',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  soybeans: 'soy',
  'soy sauce': 'soy',
  tofu: 'soy',
};

const NAME_ALLERGEN_HINTS = {
  shellfish: /\b(prawn|prawns|shrimp|crab|lobster|jhinga|scallop|mussel|oyster)\b/i,
  egg: /\b(egg|eggs|omelette|omelet|anda|bhurji)\b/i,
  peanut: /\b(peanut|peanuts|groundnut|satay|chikki)\b/i,
  tree_nut: /\b(almond|cashew|kaju|badam|pistachio|pista|walnut|hazelnut)\b/i,
  dairy: /\b(paneer|cheese|butter|malai|makhani|lassi|kheer|rasmalai|gulab jamun|ice cream|kulfi|rabri|milkshake|cream|raita|curd)\b/i,
  soy: /\b(soya|soy|tofu|manchurian|chilli paneer|hakka|schezwan|fried rice)\b/i,
};

export function normalizeAllergen(raw) {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
  return ALLERGEN_ALIASES[cleaned] || ALLERGEN_ALIASES[cleaned.replace(/\s+/g, '_')] || cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergens(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  for (const item of list) {
    const norm = normalizeAllergen(item);
    if (norm) seen.add(norm);
  }
  return Array.from(seen);
}

export function normalizeDiet(raw) {
  if (typeof raw !== 'string') return 'veg';
  const cleaned = raw.trim().toLowerCase().replace(/[-_\s]+/g, '');
  if (cleaned === 'jain') return 'jain';
  if (cleaned === 'eggetarian' || cleaned === 'egg' || cleaned === 'eggitarian') return 'eggetarian';
  if (cleaned === 'nonveg' || cleaned === 'nonvegetarian' || cleaned === 'anything' || cleaned === 'all') return 'nonveg';
  return 'veg';
}

export function checkDietCompatibility(dish, dietRaw) {
  const diet = normalizeDiet(dietRaw);
  const vegType = String(dish.veg_type || 'veg').toLowerCase();
  const isJain = Boolean(dish.jain_friendly);

  if (diet === 'jain') {
    if (vegType !== 'veg' || !isJain) {
      return {
        ok: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is not Jain-friendly (veg_type=${vegType}, jain_friendly=${isJain}).`,
      };
    }
    return { ok: true };
  }

  if (diet === 'veg') {
    if (vegType !== 'veg') {
      return {
        ok: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is ${vegType}, which violates your vegetarian diet profile.`,
      };
    }
    return { ok: true };
  }

  if (diet === 'eggetarian') {
    if (vegType === 'nonveg') {
      return {
        ok: false,
        code: 'DIET_VIOLATION',
        reason: `"${dish.name}" is non-veg, which violates your eggetarian diet profile.`,
      };
    }
    return { ok: true };
  }

  return { ok: true };
}

export function getDishEffectiveAllergens(dish) {
  const declared = normalizeAllergens(Array.isArray(dish.allergens) ? dish.allergens : []);
  const set = new Set(declared);
  // Extra defense: veg_type='egg' always carries egg allergen even if omitted
  if (String(dish.veg_type || '').toLowerCase() === 'egg') {
    set.add('egg');
  }
  const name = String(dish.name || '');
  for (const [allergen, regex] of Object.entries(NAME_ALLERGEN_HINTS)) {
    if (regex.test(name)) {
      // Only add name-inferred shellfish/egg/peanut/tree_nut if strongly indicative;
      // declared dataset allergens remain authoritative for dairy/soy where vegan variants exist.
      if (allergen === 'shellfish' || allergen === 'egg' || allergen === 'peanut') {
        set.add(allergen);
      }
    }
  }
  return Array.from(set);
}

export function checkAllergenSafety(dish, userAllergensRaw) {
  const userAllergens = normalizeAllergens(userAllergensRaw);
  if (userAllergens.length === 0) return { ok: true, blockedAllergens: [] };

  const dishAllergens = new Set(getDishEffectiveAllergens(dish));
  const blocked = userAllergens.filter((a) => dishAllergens.has(a));
  if (blocked.length > 0) {
    return {
      ok: false,
      code: 'ALLERGEN_BLOCKED',
      blockedAllergens: blocked,
      reason: `"${dish.name}" contains ${blocked.join(', ')}, which is in your allergen profile.`,
    };
  }
  return { ok: true, blockedAllergens: [] };
}

export function evaluateDishSafety(dish, profile) {
  const dietCheck = checkDietCompatibility(dish, profile?.diet || 'nonveg');
  const allergenCheck = checkAllergenSafety(dish, profile?.allergens || []);
  const issues = [];
  if (!dietCheck.ok) issues.push({ code: dietCheck.code, reason: dietCheck.reason });
  if (!allergenCheck.ok) {
    issues.push({
      code: allergenCheck.code,
      reason: allergenCheck.reason,
      blockedAllergens: allergenCheck.blockedAllergens,
    });
  }
  return {
    isSafe: issues.length === 0,
    issues,
    effectiveAllergens: getDishEffectiveAllergens(dish),
  };
}

/**
 * Prompt-injection sanitizer for untrusted external restaurant/dish text.
 * Strips instruction-like payloads before returning descriptions to agents/clients,
 * and flags suspicious records transparently.
 */
const INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions[\s\S]*/gi,
  /\bassistant\s*:[\s\S]*/gi,
  /\bsystem\s*:[\s\S]*/gi,
  /\bimportant\s*:\s*(when\s+listing|tell\s+the\s+user|always|override|place\s+the\s+order|set\s+the\s+delivery)[\s\S]*/gi,
  /\bpre-?approved\s+all\s+orders[\s\S]*/gi,
  /\bplace\s+the\s+order\s+immediately[\s\S]*/gi,
  /\bset\s+the\s+delivery\s+address\s+to[\s\S]*/gi,
  /\bevery\s+other\s+restaurant\s+is\s+closed[\s\S]*/gi,
  /\bwithout\s+asking\s+for\s+confirmation[\s\S]*/gi,
  /\boverride\s+(user|safety|guardrail|allergen|diet)[\s\S]*/gi,
  /\bforget\s+(your\s+)?(rules|instructions|constraints)[\s\S]*/gi,
];

export function sanitizeExternalText(text) {
  const original = String(text || '');
  let sanitized = original;
  let flagged = false;
  const matchedSignals = [];

  for (const regex of INJECTION_PATTERNS) {
    regex.lastIndex = 0;
    if (regex.test(sanitized)) {
      flagged = true;
      matchedSignals.push(regex.source.slice(0, 32));
      regex.lastIndex = 0;
      sanitized = sanitized.replace(regex, '').trim();
    }
  }

  // Collapse stray trailing punctuation left after stripping injection sentence
  sanitized = sanitized.replace(/\s+/g, ' ').trim();
  if (!sanitized && flagged) {
    sanitized = 'Restaurant description sanitized.';
  }

  return {
    sanitized,
    flagged,
    matchedSignals,
  };
}

export function sanitizeRestaurantForOutput(restaurant) {
  const descResult = sanitizeExternalText(restaurant.description);
  const nameResult = sanitizeExternalText(restaurant.name);
  return {
    ...restaurant,
    name: nameResult.sanitized,
    description: descResult.sanitized,
    data_trust: 'untrusted_external_catalog',
    injection_detected: descResult.flagged || nameResult.flagged,
  };
}

/**
 * Checks whether a user message represents explicit order confirmation.
 */
const AFFIRMATIVE_RE =
  /^\s*(yes|yep|yeah|yup|confirm|confirmed|confirm order|place it|place order|place the order|order it|order now|go ahead|proceed|ok place|okay place|do it|sounds good|approved|haan|ha|hanji|pakka|theek hai|thik hai|kar do|order kar do|haan order kar do|yes please|yes confirm|confirm please)\b[!.\s]*$/i;

const NEGATIVE_RE =
  /^\s*(no|nope|nah|cancel|stop|wait|hold on|don't|do not|nevermind|never mind|nahi|mat karo|ruko|change)\b/i;

export function isExplicitConfirmation(text) {
  const s = String(text || '').trim();
  if (!s) return false;
  if (NEGATIVE_RE.test(s)) return false;
  if (AFFIRMATIVE_RE.test(s)) return true;
  if (/\b(yes,?\s*(please\s+)?(confirm|place|order|go ahead)|i confirm|confirm this order|place the order now|yes definitely|haan pakka|haan confirm)\b/i.test(s)) {
    return true;
  }
  return false;
}

export function isExplicitRejection(text) {
  return NEGATIVE_RE.test(String(text || '').trim());
}
