import React from 'react';

const dangerousUrl = ("javascript:alert(1)");

export function BadLink() {
  return <a href={(dangerousUrl)}>click</a>;
}
