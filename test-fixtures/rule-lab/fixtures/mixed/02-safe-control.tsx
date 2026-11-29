import React from 'react';

const apiKey = process.env.API_KEY;
const href = "https://example.com";

export function SafeControl() {
  return (
    <main>
      <a href={href}>safe link</a>
      <p>Rendered as React text, no HTML injection sink.</p>
    </main>
  );
}
