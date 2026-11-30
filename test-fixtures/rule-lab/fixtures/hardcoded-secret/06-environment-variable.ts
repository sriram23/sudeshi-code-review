// Expected safe: initializer is not a static string literal.
export const apiKey = process.env.API_KEY;
export const password = readSecretFromVault();
declare function readSecretFromVault(): string;
