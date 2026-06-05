/**
 * Validates Cloudflare Ruleset Engine expression syntax.
 * Catches common mistakes locally to improve UX and avoid API errors.
 */
export function validateRuleExpression(expr: string): { valid: boolean; error?: string } {
  const trimmed = expr.trim();
  if (!trimmed) {
    return { valid: false, error: 'Expression cannot be empty' };
  }

  // 1. Parentheses Balancing
  let parenCount = 0;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '(') parenCount++;
    if (trimmed[i] === ')') parenCount--;
    if (parenCount < 0) {
      return { valid: false, error: 'Mismatched parentheses: Found a closing ")" before an opening "("' };
    }
  }
  if (parenCount !== 0) {
    return { valid: false, error: `Mismatched parentheses: You have ${Math.abs(parenCount)} unclosed parenthesis` };
  }

  // 2. Curly Braces Balancing (sets, e.g. {"css" "js"})
  let braceCount = 0;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '{') braceCount++;
    if (trimmed[i] === '}') braceCount--;
    if (braceCount < 0) {
      return { valid: false, error: 'Mismatched curly braces: Found a closing "}" before an opening "{"' };
    }
  }
  if (braceCount !== 0) {
    return { valid: false, error: `Mismatched curly braces: You have ${Math.abs(braceCount)} unclosed curly brace(s)` };
  }

  // 3. String Quotes Balancing (must use double quotes)
  let doubleQuoteCount = 0;
  let inDoubleQuotes = false;
  for (let i = 0; i < trimmed.length; i++) {
    if (trimmed[i] === '"' && (i === 0 || trimmed[i - 1] !== '\\')) {
      doubleQuoteCount++;
      inDoubleQuotes = !inDoubleQuotes;
    }
  }
  if (inDoubleQuotes || doubleQuoteCount % 2 !== 0) {
    return { valid: false, error: 'Unclosed string quotes: You have an unclosed double quote (")' };
  }

  // 4. Single Quotes Check
  // Cloudflare Rules Engine does not support single quotes for strings (only double quotes).
  if (trimmed.includes("'")) {
    return { 
      valid: false, 
      error: "Cloudflare expressions only support double quotes for strings (e.g. \"/static\"), not single quotes ('/static')" 
    };
  }

  // 5. Assignment Operator Check (= instead of ==)
  // Search for lone '=' characters not preceded/followed by '=', '>', '<', or '!'
  const assignmentRegex = /(?<![=!><])=(?![=])/;
  if (assignmentRegex.test(trimmed)) {
    return {
      valid: false,
      error: "Invalid operator: Use double equals '==' for equality checks, not a single equals '='"
    };
  }

  // 6. Common Typos in Cloudflare Fields
  const words = trimmed.split(/[^a-zA-Z0-9_.]+/);
  const commonTypos: { [key: string]: string } = {
    'path': 'http.request.uri.path',
    'uri': 'http.request.uri',
    'query': 'http.request.uri.query',
    'host': 'http.host',
    'user_agent': 'http.user_agent',
    'ip': 'ip.src',
    'country': 'ip.geoip.country',
    'referer': 'http.referer'
  };

  for (const word of words) {
    if (commonTypos[word.toLowerCase()]) {
      return {
        valid: false,
        error: `Field typo: You wrote "${word}". Did you mean "${commonTypos[word.toLowerCase()]}"?`
      };
    }
  }

  return { valid: true };
}
