// D-130 (FR-AST-01): the price limit a customer writes to the assistant, in English or Arabic ("under 30",
// "30 EGP or less", "أقل من ٣٠ جنيه", "في حدود ٤٠"), so the offer cards under an answer never cost more than they
// asked for, whatever the language model says. A number followed by a distance, time or bag word is not a price.
// Pure function, no database calls.

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const NUMBER = '(\\d+(?:\\.\\d+)?)';
/** After the number: a unit that makes it a distance, a time or a count, not a price. */
const NOT_A_PRICE =
  '(?!\\d|\\s*(?:km\\b|kilo|k\\b|m\\b|meter|metre|min|minute|hour|hr|h\\b|am\\b|pm\\b|[:.]\\d|o\\W?clock|bag|people|person|كيلو|كم\\b|كم$|متر|دقيق|دقايق|ساع|شنط|كيس|أكياس|اكياس|فرد|أفراد|افراد))';

const PATTERNS = [
  // English: under 30, below 15 EGP, less than 25, cheaper than 40, max 50, up to 60, at most, no more than, budget 45
  new RegExp(
    `\\b(?:under|below|less than|cheaper than|max(?:imum)?|up to|at most|no more than|not more than|budget(?: is| of)?)\\s*(?:egp|le|l\\.e\\.?|£)?\\s*${NUMBER}${NOT_A_PRICE}`,
    'i',
  ),
  // English: 30 EGP or less
  new RegExp(`${NUMBER}\\s*(?:egp|le|l\\.e\\.?|pounds?|£)?\\s*(?:or less|or under|or cheaper|tops|max\\b)`, 'i'),
  // Arabic: أقل من ٣٠، أرخص من، تحت، بحد أقصى، في حدود، مش أكتر من، ما يزيدش عن
  new RegExp(
    `(?:أقل من|اقل من|أرخص من|ارخص من|تحت|بحد أقصى|بحد اقصى|في حدود|فى حدود|مش أكتر من|مش اكتر من|ما يزيدش عن|ميزيدش عن|لا يزيد عن)\\s*${NUMBER}${NOT_A_PRICE}`,
  ),
  // Arabic: ٣٠ جنيه أو أقل
  new RegExp(`${NUMBER}\\s*(?:جنيه|ج)?\\s*(?:أو أقل|او اقل|أو اقل|او أقل|وأقل|واقل|بالكتير)`),
];

function westernDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/(\d)٫(\d)/g, '$1.$2');
}

/** The most the customer will pay for a bag, in EGP, from their message; null when it names no price limit. */
export function priceLimitIn(text: string): number | null {
  const plain = westernDigits(text);
  for (const pattern of PATTERNS) {
    const match = pattern.exec(plain);
    const value = match?.[1] === undefined ? Number.NaN : Number(match[1]);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}
