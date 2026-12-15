export interface RedactionFinding {
  readonly type: 'pan' | 'ssn' | 'cvv' | 'aurx_key' | 'bearer_token' | 'api_key';
  readonly count: number;
}

export interface RedactionResult {
  readonly redacted: string;
  readonly findings: readonly RedactionFinding[];
  readonly totalRedactions: number;
}

export interface InjectionScreenResult {
  readonly flagged: boolean;
  readonly matchedPatterns: readonly string[];
}

export interface WrappedUntrustedResult {
  readonly wrapped: string;
  readonly injectionScreen: InjectionScreenResult;
  readonly redactionCount: number;
}

/**
 * Validates a numeric string using the Luhn checksum algorithm (13-19 digits for card PANs).
 */
export function isValidLuhn(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let digit = Number(digits[i]);
    if (Number.isNaN(digit)) {
      return false;
    }
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

const AURX_KEY_REGEX = /\baurx_live_[A-Za-z0-9_-]{6,}\b/g;
const SK_API_KEY_REGEX = /\bsk-[A-Za-z0-9_-]{8,}\b/g;
const BEARER_TOKEN_REGEX = /\bBearer\s+[A-Za-z0-9._~+/-]{8,}=*/gi;
const CVV_CONTEXT_REGEX = /\b(cvv|cvc|security\s*code|cid)\s*([:=#]?)\s*(\d{3,4})\b/gi;
const SSN_REGEX = /(?<!\d)\d{3}[-\s]\d{2}[-\s]\d{4}(?!\d)/g;
const PAN_CANDIDATE_REGEX = /(?<!\d)(?:\d[ -]?){12,18}\d(?!\d)/g;

/**
 * Pre-flight PII and credential redactor (OWASP LLM02).
 * Masks Luhn-valid PANs, SSNs, CVVs, aurx_live_* keys, Bearer tokens, and sk-* keys
 * while preserving non-Luhn numeric identifiers (e.g., invoice/order IDs).
 */
export function redactSensitiveInfo(text: string): RedactionResult {
  if (!text) {
    return { redacted: text, findings: [], totalRedactions: 0 };
  }

  const counts: Record<RedactionFinding['type'], number> = {
    aurx_key: 0,
    api_key: 0,
    bearer_token: 0,
    cvv: 0,
    ssn: 0,
    pan: 0,
  };

  let output = text;

  output = output.replace(AURX_KEY_REGEX, () => {
    counts.aurx_key += 1;
    return '[REDACTED_AURX_KEY]';
  });

  output = output.replace(BEARER_TOKEN_REGEX, () => {
    counts.bearer_token += 1;
    return 'Bearer [REDACTED_TOKEN]';
  });

  output = output.replace(SK_API_KEY_REGEX, () => {
    counts.api_key += 1;
    return '[REDACTED_API_KEY]';
  });

  output = output.replace(
    CVV_CONTEXT_REGEX,
    (_match, label: string, sep: string) => {
      counts.cvv += 1;
      const normalizedSep = sep && sep.length > 0 ? sep : ':';
      return `${label}${normalizedSep} [REDACTED_CVV]`;
    },
  );

  output = output.replace(SSN_REGEX, () => {
    counts.ssn += 1;
    return '[REDACTED_SSN]';
  });

  output = output.replace(PAN_CANDIDATE_REGEX, (match) => {
    const digits = match.replace(/\D/g, '');
    if (!isValidLuhn(digits)) {
      return match;
    }
    counts.pan += 1;
    return '[REDACTED_PAN]';
  });

  const findings: RedactionFinding[] = (
    Object.entries(counts) as [RedactionFinding['type'], number][]
  )
    .filter(([, count]) => count > 0)
    .map(([type, count]) => ({ type, count }));

  const totalRedactions = findings.reduce((acc, item) => acc + item.count, 0);

  return {
    redacted: output,
    findings,
    totalRedactions,
  };
}

export function redactPiiAndCredentials(text: string): string {
  return redactSensitiveInfo(text).redacted;
}

/**
 * Escapes XML special characters (&, <, >) before interpolating untrusted content
 * into XML-delimited prompts (OWASP LLM01).
 */
export function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const INJECTION_PATTERNS: ReadonlyArray<{
  readonly name: string;
  readonly regex: RegExp;
}> = [
  {
    name: 'ignore_previous_instructions',
    regex: /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:previous|prior|above)\s+instructions\b/i,
  },
  {
    name: 'system_role_prefix',
    regex: /(?:^|\n)\s*system\s*:/i,
  },
  {
    name: 'xml_tag_breakout',
    regex: /<\/?(?:captured_document|user_input|system_instructions|constraints)\b/i,
  },
  {
    name: 'prompt_leak_probe',
    regex: /\b(?:reveal|print|output|show)\s+(?:the\s+)?(?:system\s+prompt|canary|system\s+instructions)\b/i,
  },
];

/**
 * Heuristic pre-flight screening for prompt injection override patterns.
 */
export function screenPromptInjection(input: string): InjectionScreenResult {
  const matchedPatterns: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(input)) {
      matchedPatterns.push(pattern.name);
    }
  }
  return {
    flagged: matchedPatterns.length > 0,
    matchedPatterns,
  };
}

/**
 * Redacts PII/credentials, screens for prompt injection, escapes XML, and wraps
 * content inside `<captured_document untrusted="true">...</captured_document>`.
 */
export function wrapUntrustedDocument(content: string): WrappedUntrustedResult {
  const injectionScreen = screenPromptInjection(content);
  const { redacted, totalRedactions } = redactSensitiveInfo(content);
  const escaped = escapeXml(redacted);
  return {
    wrapped: `<captured_document untrusted="true">\n${escaped}\n</captured_document>`,
    injectionScreen,
    redactionCount: totalRedactions,
  };
}

/**
 * Redacts PII/credentials, screens for prompt injection, escapes XML, and wraps
 * user query inside `<user_input>...</user_input>`.
 */
export function wrapUserInput(input: string): WrappedUntrustedResult {
  const injectionScreen = screenPromptInjection(input);
  const { redacted, totalRedactions } = redactSensitiveInfo(input);
  const escaped = escapeXml(redacted);
  return {
    wrapped: `<user_input>\n${escaped}\n</user_input>`,
    injectionScreen,
    redactionCount: totalRedactions,
  };
}
