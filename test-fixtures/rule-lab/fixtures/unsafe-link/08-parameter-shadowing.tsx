import React from 'react';

const destination = "javascript:alert(1)";

export function Link({ destination }: { destination: string }) {
  // The parameter shadows the outer constant; current rule should not resolve it.
  return <a href={destination}>click</a>;
}
