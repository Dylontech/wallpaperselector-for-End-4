// Conditions such as `clock.value == true && style.value != "none"` come from
// Workshop files, so they are parsed here and never run as code.

const TOKEN = /\s*(?:(\d+(?:\.\d+)?)|"([^"]*)"|'([^']*)'|(===|!==|==|!=|>=|<=|&&|\|\||[!<>()[\],.])|([\p{L}_$][\p{L}\p{N}_$]*))/uy;

const COMPARE = {
  // Loose on purpose: authors compare "1" with 1. Only primitives get here.
  '==': (a, b) => a == b, // eslint-disable-line eqeqeq
  '!=': (a, b) => a != b, // eslint-disable-line eqeqeq
  '===': (a, b) => a === b,
  '!==': (a, b) => a !== b,
  '>': (a, b) => a > b,
  '<': (a, b) => a < b,
  '>=': (a, b) => a >= b,
  '<=': (a, b) => a <= b
};

function tokenize(text) {
  const tokens = [];
  const source = text.trim();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < source.length) {
    const match = TOKEN.exec(source);
    if (!match) {
      throw new Error('Unknown syntax');
    }
    const [, number, double, single, operator, name] = match;
    if (number !== undefined) {
      tokens.push({ literal: Number(number) });
    } else if (double !== undefined || single !== undefined) {
      tokens.push({ literal: double ?? single });
    } else {
      tokens.push(operator ? { operator } : { name });
    }
  }
  return tokens;
}

function evaluate(text, values) {
  const tokens = tokenize(text);
  let position = 0;

  const accept = (operator) => {
    const matches = tokens[position]?.operator === operator;
    position += matches ? 1 : 0;
    return matches;
  };
  const expect = (operator) => {
    if (!accept(operator)) {
      throw new Error(`Expected ${operator}`);
    }
  };
  const expectName = (name) => {
    if (tokens[position]?.name !== name) {
      throw new Error(`Expected ${name}`);
    }
    position += 1;
  };

  function list() { // [1, 2, 3].includes(property.value)
    const items = [];
    while (!accept(']')) {
      items.push(or());
      if (!accept(',')) {
        expect(']');
        break;
      }
    }
    expect('.');
    expectName('includes');
    expect('(');
    const wanted = or();
    expect(')');
    return items.some((item) => String(item) === String(wanted));
  }

  function primary() {
    if (accept('!')) {
      return !primary();
    }
    if (accept('(')) {
      const value = or();
      expect(')');
      return value;
    }
    if (accept('[')) {
      return list();
    }
    const token = tokens[position];
    position += 1;
    if (token && 'literal' in token) {
      return token.literal;
    }
    if (token?.name === 'true' || token?.name === 'false') {
      return token.name === 'true';
    }
    if (!token?.name || !Object.hasOwn(values, token.name)) {
      throw new Error('Unknown property');
    }
    expect('.');
    expectName('value');
    return values[token.name];
  }

  function comparison() {
    const left = primary();
    const compare = COMPARE[tokens[position]?.operator];
    if (!compare) {
      return left;
    }
    position += 1;
    return compare(left, primary());
  }

  // Both sides are always parsed, even when the first one decides the result.
  function and() {
    let value = comparison();
    while (accept('&&')) {
      const right = comparison();
      value = value && right;
    }
    return value;
  }

  function or() {
    let value = and();
    while (accept('||')) {
      const right = and();
      value = value || right;
    }
    return value;
  }

  const result = or();
  if (position !== tokens.length) {
    throw new Error('Unknown syntax');
  }
  return Boolean(result);
}

// A condition that cannot be understood does not hide anything.
export function evaluateCondition(text, values) {
  if (!text?.trim()) {
    return true;
  }
  try {
    return evaluate(text, values);
  } catch {
    return true;
  }
}
