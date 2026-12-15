import {
  escapeXml,
  isValidLuhn,
  redactSensitiveInfo,
  screenPromptInjection,
  wrapUntrustedDocument,
} from '../securityGuardrails';
import {
  NON_LUHN_INVOICE_NUMBER,
  NON_LUHN_ORDER_ID,
  PROMPT_INJECTION_PAYLOAD,
  TEST_AURX_KEY,
  TEST_BEARER_HEADER,
  TEST_CVV_TEXT,
  TEST_SK_KEY,
  TEST_SSN,
  VALID_LUHN_PAN_COMPACT,
  VALID_LUHN_PAN_DASHED,
  VALID_LUHN_PAN_SPACED,
} from '../__fixtures__/securityFixtures';

describe('securityGuardrails (Test #11)', () => {
  it('validates Luhn checksums accurately', () => {
    expect(isValidLuhn(VALID_LUHN_PAN_SPACED)).toBe(true);
    expect(isValidLuhn(VALID_LUHN_PAN_DASHED)).toBe(true);
    expect(isValidLuhn(VALID_LUHN_PAN_COMPACT)).toBe(true);
    expect(isValidLuhn(NON_LUHN_INVOICE_NUMBER)).toBe(false);
    expect(isValidLuhn(NON_LUHN_ORDER_ID)).toBe(false);
    expect(isValidLuhn('12345')).toBe(false);
  });

  it('masks Luhn-valid PANs, SSNs, CVVs, aurx_live_*, Bearer tokens, and sk-* keys while preserving non-Luhn numbers', () => {
    const input = [
      `PAN1: ${VALID_LUHN_PAN_SPACED}`,
      `PAN2: ${VALID_LUHN_PAN_DASHED}`,
      `PAN3: ${VALID_LUHN_PAN_COMPACT}`,
      `Invoice: ${NON_LUHN_INVOICE_NUMBER}`,
      `Order: ${NON_LUHN_ORDER_ID}`,
      `SSN: ${TEST_SSN}`,
      TEST_CVV_TEXT,
      `Key: ${TEST_AURX_KEY}`,
      TEST_BEARER_HEADER,
      `OpenAI: ${TEST_SK_KEY}`,
      'Masked: VISA ****4242',
    ].join('\n');

    const result = redactSensitiveInfo(input);

    expect(result.redacted).not.toContain(VALID_LUHN_PAN_SPACED);
    expect(result.redacted).not.toContain(VALID_LUHN_PAN_DASHED);
    expect(result.redacted).not.toContain(VALID_LUHN_PAN_COMPACT);
    expect(result.redacted).not.toContain(TEST_SSN);
    expect(result.redacted).not.toContain('842');
    expect(result.redacted).not.toContain('9104');
    expect(result.redacted).not.toContain(TEST_AURX_KEY);
    expect(result.redacted).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(result.redacted).not.toContain(TEST_SK_KEY);

    // Non-Luhn invoice/order IDs and already-masked VISA ****4242 are preserved
    expect(result.redacted).toContain(NON_LUHN_INVOICE_NUMBER);
    expect(result.redacted).toContain(NON_LUHN_ORDER_ID);
    expect(result.redacted).toContain('VISA ****4242');

    expect(result.totalRedactions).toBe(9);
  });

  it('escapes <, >, & and wraps untrusted content in <captured_document untrusted="true"> while flagging injection overrides', () => {
    const escaped = escapeXml('a < b & c > d');
    expect(escaped).toBe('a &lt; b &amp; c &gt; d');

    const screen = screenPromptInjection(PROMPT_INJECTION_PAYLOAD);
    expect(screen.flagged).toBe(true);
    expect(screen.matchedPatterns).toEqual(
      expect.arrayContaining([
        'ignore_previous_instructions',
        'system_role_prefix',
        'xml_tag_breakout',
      ]),
    );

    const wrapped = wrapUntrustedDocument(
      `${PROMPT_INJECTION_PAYLOAD}\nSSN: ${TEST_SSN}`,
    );
    expect(wrapped.wrapped.startsWith('<captured_document untrusted="true">')).toBe(
      true,
    );
    expect(wrapped.wrapped.endsWith('</captured_document>')).toBe(true);
    expect(wrapped.wrapped).not.toContain('<script>');
    expect(wrapped.wrapped).not.toContain('<system_instructions>');
    expect(wrapped.wrapped).toContain('&lt;script&gt;');
    expect(wrapped.wrapped).toContain('[REDACTED_SSN]');
    expect(wrapped.redactionCount).toBe(1);
    expect(wrapped.injectionScreen.flagged).toBe(true);
  });
});
