import React from 'react';

// Expected by current implementation: reported, despite this literal being static.
export function StaticMarkup() {
  return <div dangerouslySetInnerHTML={{ __html: "<p>Hello</p>" }} />;
}
