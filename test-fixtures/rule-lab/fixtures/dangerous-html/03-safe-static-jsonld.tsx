import React from 'react';

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Example Company",
  active: true,
  rank: 3,
  optional: null
};

export function StructuredData() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
