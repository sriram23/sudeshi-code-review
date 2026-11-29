import React from 'react';

const jsonLd = {
  name: getName()
};

declare function getName(): string;

export function StructuredData() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
