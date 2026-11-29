import React from 'react';

// The current suppression intentionally rejects strings containing </script.
const jsonLd = {
  name: "</script><script>alert(1)</script>"
};

export function StructuredData() {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
    />
  );
}
