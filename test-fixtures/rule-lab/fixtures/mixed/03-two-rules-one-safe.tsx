import React from 'react';

const password = "demo-password-not-real";
const safeUrl = "https://example.com";

export function Mixed({ html }: { html: string }) {
  return (
    <main>
      <a href={safeUrl}>safe link</a>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </main>
  );
}
