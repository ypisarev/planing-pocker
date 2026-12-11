// Shared by the PM editor and the server.
const Estimates = (() => {
  const defaults = ["1h", "2h", "3h", "4h", "1d", "1.5d", "2d", "3d", "4d"];
  const maxOptions = 32;
  const maxLength = 24;

  function validate(options) {
    if (!Array.isArray(options) || options.length < 2) return "tooFew";
    if (options.length > maxOptions) return "tooMany";
    const seen = new Set();
    for (const option of options) {
      if (typeof option !== "string" || !option || option !== option.trim() ||
          option.length > maxLength || /[\x00-\x1f\x7f]/.test(option)) return "invalid";
      const key = option.toLowerCase();
      if (seen.has(key)) return "duplicate";
      seen.add(key);
    }
    return null;
  }

  const hours = { m: 1 / 60, min: 1 / 60, h: 1, d: 8, w: 40 };
  function value(label) {
    const match = label.match(/^(\d+(?:[.,]\d+)?)\s*(min|m|h|d|w)?$/i);
    if (!match) return Infinity;
    return Number(match[1].replace(",", ".")) * hours[(match[2] || "h").toLowerCase()];
  }

  function ascending(a, b) {
    const x = value(a), y = value(b);
    if (x === Infinity && y === Infinity) return a.localeCompare(b, "uk", { numeric: true });
    return x - y;
  }

  return { defaults, maxLength, maxOptions, validate, ascending };
})();

if (typeof module !== "undefined") module.exports = Estimates;
