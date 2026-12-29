import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildInstagramUrl,
  buildSellerInquiryMessage,
  buildWhatsAppUrl,
  extractApiBaseFromScriptUrl,
  formatAmountInput,
  formatTzs,
  getCategoryAccent,
  getColorHex,
  getInitials,
  getTotalPriceTzs,
  parseAmountInput,
} from '../src/utils/format.ts';

describe('ITAFUTE Mobile Utilities', () => {
  it('formats TZS amounts and computes total with delivery', () => {
    assert.equal(formatTzs(82000), 'TZS 82,000');
    assert.equal(formatTzs(-50), 'TZS 0');
    assert.equal(getTotalPriceTzs(82000, 5000), 87000);
    assert.equal(getTotalPriceTzs(82000), 82000);
  });

  it('formats and parses comma-separated numeric amount inputs', () => {
    assert.equal(formatAmountInput('150000'), '150,000');
    assert.equal(formatAmountInput('TZS 25,000'), '25,000');
    assert.equal(formatAmountInput('0004500'), '4,500');
    assert.equal(formatAmountInput(''), '');
    assert.equal(formatAmountInput(undefined), '');
    assert.equal(parseAmountInput('150,000'), 150000);
    assert.equal(parseAmountInput('TZS 25,000'), 25000);
    assert.equal(parseAmountInput(''), 0);
  });

  it('builds WhatsApp and Instagram seller contact URLs', () => {
    const msgEn = buildSellerInquiryMessage('en', 'Classic Brown Leather Handbag', 82000);
    assert.match(msgEn, /Classic Brown Leather Handbag/);
    assert.match(msgEn, /TZS 82,000/);

    const msgSw = buildSellerInquiryMessage('sw', 'Classic Brown Leather Handbag', 82000);
    assert.match(msgSw, /Habari/);

    const waUrl = buildWhatsAppUrl('+255 712-000-101', msgEn);
    assert.equal(waUrl.startsWith('https://wa.me/255712000101?text='), true);

    assert.equal(buildInstagramUrl('@zuribagstz'), 'https://instagram.com/zuribagstz');
    assert.equal(buildInstagramUrl(''), null);
    assert.equal(buildInstagramUrl(undefined), null);
  });

  it('returns distinct category accents for supported categories', () => {
    assert.equal(getCategoryAccent('bags').icon, 'bag-handle-outline');
    assert.equal(getCategoryAccent('shoes').icon, 'footsteps-outline');
    assert.equal(getCategoryAccent('unknown').icon, 'pricetag-outline');
  });

  it('extracts LAN API base URL from Expo Go scriptURL/hostUri and ignores tunnel URLs', () => {
    assert.equal(
      extractApiBaseFromScriptUrl('http://192.168.1.42:8081/apps/mobile/index.bundle?platform=ios'),
      'http://192.168.1.42:4000',
    );
    assert.equal(
      extractApiBaseFromScriptUrl('192.168.1.135:8081'),
      'http://192.168.1.135:4000',
    );
    assert.equal(
      extractApiBaseFromScriptUrl('exp://192.168.1.135:8081'),
      'http://192.168.1.135:4000',
    );
    assert.equal(
      extractApiBaseFromScriptUrl('https://abc-123.exp.direct/index.bundle'),
      null,
    );
    assert.equal(getInitials('Zuri Bags TZ'), 'ZB');
    assert.equal(getColorHex('brown'), '#8B5A2B');
  });
});
