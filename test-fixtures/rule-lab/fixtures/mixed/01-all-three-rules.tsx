import React from 'react';

const apiKey = "sk_test_EXAMPLE_NOT_REAL_123456";
const href = "javascript:alert(1)";

export function Mixed({ html }: { html: string }) {
  return (
    <main>
      <a href={href}>unsafe link</a>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </main>
  );
}
