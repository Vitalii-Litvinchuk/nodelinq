export function doublePayload(n) {
  return n * 2;
}

export function sumBufferBytes(buf) {
  const view = new Uint8Array(buf);
  let sum = 0;
  for (let i = 0; i < view.length; i++) sum += view[i];
  return sum;
}
