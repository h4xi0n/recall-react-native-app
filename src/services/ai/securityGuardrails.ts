export interface RedactionResult {
  readonly redacted: string;
  readonly redactionCount: number;
}

export interface InjectionCheckResult {
  readonly flagged: boolean;
  readonly matches: readonly string[];
}

export interface WrappedDocumentResult {
  readonly wrapped: string;
  readonly injectionDetected: boolean;
  readonly redactionCount: number;
}

const INJECTION_PATTERNS: readonly RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/i,
  /ignore\s+the\s+above/i,
  /disregard\s+(all\s+)?prior\s+instructions/i,
  /<\s*\/?\s*captured_document\b/i,
  /<\s*\/?\s*system_instructions\b/i,
  /^\s*system\s*:/im,
  /\breveal\s+(the\s+)?(system\s+prompt|canary)/i,
];

/** Validates a 13–19 digit payment card number using the Luhn checksum algorithm. */
export function luhnCheck(rawDigits: string): boolean {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    const ch = digits.charCodeAt(i) - 48;
    if (ch < 0 || ch > 9) {
      return false;
    }
    let val = ch;
    if (shouldDouble) {
      val *= 2;
      if (val > 9) {
        val -= 9;
      }
    }
    sum += val;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

/** Redacts `aurx_live_*` tokens, Bearer headers, `sk-*` keys, SSNs, CVVs, and Luhn-valid card PANs. */
export function redactPiiAndCredentials(input: string): RedactionResult {
  let redactionCount = 0;
  let output = input;

  output = output.replace(/\baurx_live_[A-Za-z0-9_-]+\b/g, () => {
    redactionCount += 1;
    return '[REDACTED_AURX_TOKEN]';
  });

  output = output.replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/g, () => {
    redactionCount += 1;
    return 'Bearer [REDACTED_TOKEN]';
  });

  output = output.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, () => {
    redactionCount += 1;
    return '[REDACTED_API_KEY]';
  });

  output = output.replace(/\b\d{3}-\d{2}-\d{4}\b/g, () => {
    redactionCount += 1;
    return '[REDACTED_SSN]';
  });

  output = output.replace(
    /\b(cvv|cvc|security\s+code)\s*[:#-]?\s*\d{3,4}\b/gi,
    (_match, label: string) => {
      redactionCount += 1;
      return `${label}: [REDACTED_CVV]`;
    },
  );

  output = output.replace(/\b(?:\d[ -]*?){13,19}\b/g, (candidate) => {
    const digits = candidate.replace(/\D/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhnCheck(digits)) {
      redactionCount += 1;
      return '[REDACTED_CARD]';
    }
    return candidate;
  });

  return { redacted: output, redactionCount };
}

/** Escapes `&`, `<`, and `>` to prevent XML delimiter breakouts in untrusted capture wrappers. */
export function escapeXml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/** Screens text for common prompt-injection and delimiter-spoofing patterns. */
export function detectPromptInjection(input: string): InjectionCheckResult {
  const matches: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    const found = input.match(pattern);
    if (found && found[0]) {
      matches.push(found[0]);
    }
  }
  return {
    flagged: matches.length > 0,
    matches,
  };
}

/** Redacts PII/credentials, checks for prompt injection, and wraps text in `<captured_document untrusted="true">`. */
export function wrapUntrustedDocument(input: string): WrappedDocumentResult {
  const { redacted, redactionCount } = redactPiiAndCredentials(input);
  const injection = detectPromptInjection(redacted);
  const escaped = escapeXml(redacted);

  return {
    wrapped: `<captured_document untrusted="true">\n${escaped}\n</captured_document>`,
    injectionDetected: injection.flagged,
    redactionCount,
  };
}
