import { assertEquals, assertStringIncludes } from 'jsr:@std/assert@1';
import { dropEmptyParagraphs, nearbyLine, prospectFooter, prospectVars } from '../../base44/shared/prospectEmail.ts';

Deno.test('greeting falls back to Hello, names and towns are tidied', () => {
  const v = prospectVars({ first_name: '', company_name: 'SMITH & JONES ACCOUNTANTS LTD', city: 'NEWCASTLE UNDER LYME', distance_miles: 20 }, 'https://portal.netevo.co.uk/');
  assertEquals(v.greeting, 'Hello');
  assertEquals(v.company, 'Smith & Jones Accountants Ltd');
  assertEquals(v.town, 'Newcastle under Lyme');
  assertEquals(v.nearby_line, '');
  assertEquals(v.ce_check_link, 'https://portal.netevo.co.uk/cyber-essentials-check');
  const w = prospectVars({ first_name: 'Sam', company_name: 'Acme Ltd' }, '');
  assertEquals(w.greeting, 'Hi Sam');
  assertEquals(w.company, 'Acme Ltd');
  assertEquals(w.town, 'Staffordshire');
  assertEquals(prospectVars({ company_name: 'SMITH & CO ACCOUNTANTS LTD' }, '').company, 'Smith & Co Accountants Ltd');
});

Deno.test('nearby line: minutes for 12 miles or less, blank beyond or unknown', () => {
  assertEquals(nearbyLine(2), "I'm about 10 minutes away in Hixon.");
  assertEquals(nearbyLine(6), "I'm about 15 minutes away in Hixon.");
  assertEquals(nearbyLine(12), "I'm about 30 minutes away in Hixon.");
  assertEquals(nearbyLine(12.5), '');
  assertEquals(nearbyLine(null), '');
});

Deno.test('empty opening-line paragraph is dropped, others kept', () => {
  assertEquals(dropEmptyParagraphs('<p>Hi Sam,</p>\n<p></p>\n<p>Body</p>'), '<p>Hi Sam,</p>\n<p>Body</p>');
});

Deno.test('prospect footer has company details and an unsubscribe link, not "customer"', () => {
  const f = prospectFooter({ company_name: 'Netevo', company_trading_name: 'Netevo' }, '<b>sig</b>', 'https://x/unsub');
  assertStringIncludes(f, 'Netevo, Hixon, Stafford.');
  assertStringIncludes(f, 'href="https://x/unsub"');
  assertEquals(f.includes('customer'), false);
});
