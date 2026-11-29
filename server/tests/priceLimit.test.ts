// D-130 (FR-AST-01): the price limit a customer writes to the assistant ("under 30", "أقل من ٣٠ جنيه"), read so the
// offer cards under an answer never cost more than the customer asked for. Distances, times and numbers of bags are
// not prices.
import { priceLimitIn } from '../src/domain/priceLimit.js';

describe('FR-AST-01 D-130 the price limit in a message', () => {
  test.each([
    ['Food under 30 pounds', 30],
    ['anything below 15 EGP?', 15],
    ['less than 25', 25],
    ['cheaper than 40.5 LE', 40.5],
    ['max 50', 50],
    ['up to 60 egp please', 60],
    ['no more than 20', 20],
    ['30 EGP or less', 30],
    ['my budget is 45', 45],
    ['عايز أكل أقل من ٣٠ جنيه', 30],
    ['حاجة تحت 50', 50],
    ['اقل من ٢٠', 20],
    ['ارخص من 35 جنيه', 35],
    ['في حدود ٤٠ جنيه', 40],
    ['بحد أقصى 25', 25],
    ['مش أكتر من 15 جنيه', 15],
    ['٣٠ جنيه أو أقل', 30],
  ])('FR-AST-01 D-130 "%s" asks for at most %d EGP', (text, limit) => {
    expect(priceLimitIn(text)).toBe(limit);
  });

  test.each([
    'Food near me',
    'within 3 km',
    'under 5 km away',
    'food I can pick up by 8:30',
    'less than 30 minutes away',
    'I want 2 bags',
    'أقل من ٣ كيلو',
    'قبل الساعة ٨',
    'what is my pickup code?',
  ])('FR-AST-01 D-130 "%s" has no price limit', (text) => {
    expect(priceLimitIn(text)).toBeNull();
  });
});
