/**
 * Safely resolves dot/bracket paths such as "products[0].salePrice" or "product.price".
 */
export function getByJsonPath(obj: unknown, path: string): unknown {
  const trimmed = path.trim();
  if (!trimmed) return undefined;

  const tokens: Array<string | number> = [];
  const tokenRegex = /([^.[\]]+)|\[(\d+|"[^"]*"|'[^']*')\]/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(trimmed)) !== null) {
    if (match[1] !== undefined) {
      if (/^\d+$/.test(match[1])) {
        tokens.push(Number(match[1]));
      } else {
        tokens.push(match[1]);
      }
    } else if (match[2] !== undefined) {
      const inner = match[2];
      if (/^\d+$/.test(inner)) {
        tokens.push(Number(inner));
      } else {
        tokens.push(inner.slice(1, -1));
      }
    }
  }

  let current: unknown = obj;
  for (const token of tokens) {
    if (current == null || typeof current !== 'object') {
      return undefined;
    }
    if (typeof token === 'number') {
      if (!Array.isArray(current)) return undefined;
      current = current[token];
    } else {
      current = (current as Record<string, unknown>)[token];
    }
  }

  return current;
}
