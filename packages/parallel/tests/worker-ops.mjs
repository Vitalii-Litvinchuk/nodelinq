export function isEvenDivisible(x, env) {
  return x % env.divisor === 0;
}

export function scaleByFactor(x, env) {
  return x * env.factor;
}

export function seedZero() {
  return 0;
}

export function addScaled(acc, x, env) {
  return acc + x * env.mult;
}
