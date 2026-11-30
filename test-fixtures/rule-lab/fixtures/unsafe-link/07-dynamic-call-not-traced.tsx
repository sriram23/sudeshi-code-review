import React from 'react';

declare function getDestination(): string;

export function DynamicLink() {
  // Current rule does not evaluate function calls; expected no deterministic finding.
  return <a href={getDestination()}>dynamic</a>;
}
