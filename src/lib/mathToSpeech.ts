const GREEK_MAP: Record<string, string> = {
  "\\alpha": "alpha",
  "\\beta": "beta",
  "\\gamma": "gamma",
  "\\delta": "delta",
  "\\Delta": "Delta",
  "\\theta": "theta",
  "\\lambda": "lambda",
  "\\mu": "mu",
  "\\sigma": "sigma",
  "\\omega": "omega",
  "\\Omega": "Omega",
  "\\pi": "pi",
  "α": "alpha",
  "β": "beta",
  "γ": "gamma",
  "δ": "delta",
  "Δ": "Delta",
  "θ": "theta",
  "λ": "lambda",
  "μ": "mu",
  "σ": "sigma",
  "ω": "omega",
  "Ω": "Omega",
  "π": "pi",
};

const NUMBER_WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
];

function numToWord(n: number): string {
  return n >= 0 && n <= 20 ? NUMBER_WORDS[n] : String(n);
}

export function mathToSpeech(input: string, convertStandaloneDigits = false): string {
  if (!input) return "";

  let s = input;

  // Strip LaTeX math delimiters
  s = s.replace(/\$\$/g, " ").replace(/\$/g, "");

  // Units (before general division/exponent rules)
  s = s.replace(/\bm\/s\^2\b/gi, "meters per second squared");
  s = s.replace(/\bm\/s²\b/gi, "meters per second squared");
  s = s.replace(/\bm\/s\b/gi, "meters per second");
  s = s.replace(/\bkm\/h\b/gi, "kilometers per hour");

  // Derivatives
  s = s.replace(/\bdy\/dx\b/g, "d y over d x");
  s = s.replace(/\bdf\/dx\b/g, "d f over d x");
  s = s.replace(/([a-zA-Z])'\(([^)]+)\)/g, "$1 prime of $2");

  // Square roots: \sqrt{x} or sqrt(x) -> square root of x (run before \frac so nested braces are resolved)
  s = s.replace(/\\sqrt\{([^{}]+)\}/g, "square root of $1");
  s = s.replace(/\bsqrt\(([^)]+)\)/gi, "square root of $1");
  s = s.replace(/√\s*([a-zA-Z0-9]+)/g, "square root of $1");
  s = s.replace(/\\sqrt\b/g, "square root of");

  // LaTeX fractions: \frac{a}{b} -> a over b
  s = s.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "$1 over $2");

  // Big operators
  s = s.replace(/\\sum\b|Σ/g, "sum of");
  s = s.replace(/\\int\b|∫/g, "integral of");

  // Greek letters
  for (const [sym, word] of Object.entries(GREEK_MAP)) {
    s = s.split(sym).join(word);
  }

  // Comparison & +/- symbols
  s = s.replace(/\\pm|±/g, " plus or minus ");
  s = s.replace(/\\leq|≤/g, " less than or equal to ");
  s = s.replace(/\\geq|≥/g, " greater than or equal to ");
  s = s.replace(/\\neq|≠/g, " not equal to ");
  s = s.replace(/\\approx|≈/g, " approximately equal to ");
  s = s.replace(/°/g, " degrees");

  // Exponents: ^2, ^3, ^{n}, ^n, unicode ², ³
  s = s.replace(/\^2\b|\^\{2\}|²/g, " squared");
  s = s.replace(/\^3\b|\^\{3\}|³/g, " cubed");
  s = s.replace(/\^\{([^{}]+)\}/g, " to the power of $1");
  s = s.replace(/\^([a-zA-Z0-9]+)/g, " to the power of $1");

  // Subscripts: x_1 or x_{1} -> x sub 1
  s = s.replace(/([a-zA-Z0-9])_\{([^{}]+)\}/g, "$1 sub $2");
  s = s.replace(/([a-zA-Z0-9])_([a-zA-Z0-9]+)/g, "$1 sub $2");

  // Digit(s) followed by single-letter variables: "4ac", "4 ac", "2a", "3xy" -> "four a c", "two a", "three x y"
  s = s.replace(/\b(\d+)\s*([a-zA-Z]{1,4})\b/g, (match, digits, letters) => {
    // Avoid splitting common units/words if > 1 char and not pure variable-like?
    // Only apply if letters are 1-3 chars and not common English words like "am", "pm", "in", "on", "to", "of", "by", "or", "is", "as", "at", "an"
    const lower = letters.toLowerCase();
    const skipWords = new Set(["am", "pm", "in", "on", "to", "of", "by", "or", "is", "as", "at", "an", "st", "nd", "rd", "th", "ms", "km", "kg"]);
    if (skipWords.has(lower)) return match;
    const numWord = numToWord(Number(digits));
    const spaced = letters.split("").join(" ");
    return `${numWord} ${spaced}`;
  });

  if (convertStandaloneDigits) {
    s = s.replace(/\b([0-9]|1[0-9]|20)\b/g, (m) => numToWord(Number(m)));
  }

  // Strip remaining LaTeX backslashes and braces
  s = s.replace(/\\/g, "").replace(/[{}]/g, "");

  // Collapse extra whitespace
  return s.replace(/\s+/g, " ").trim();
}
