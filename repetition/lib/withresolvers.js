// Promise.withResolvers pour les iPhone d'avant iOS 17.4 (pdf.js 4 s'en sert, dans la page et dans son worker).
if (!Promise.withResolvers) {
  Promise.withResolvers = function withResolvers() {
    let resolve, reject;
    const promise = new this((a, b) => { resolve = a; reject = b; });
    return { promise, resolve, reject };
  };
}
