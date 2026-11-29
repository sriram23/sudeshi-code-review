// Combination fixture. H=dangerous-html, S=hardcoded-secret, L=unsafe-link
import React from 'react';

const apiKey = "sk_test_1234567890abcdef";
const destination = "https://example.com/safe";

export function CombinationCase() {
  return (
    <main>
      <p data-case="secret">no hardcoded secret</p>
      <a href={destination}>open</a>
      <section>ordinary React text</section>
    </main>
  );
}
