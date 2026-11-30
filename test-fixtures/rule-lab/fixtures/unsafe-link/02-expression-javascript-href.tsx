import React from 'react';

export function BadLink() {
  return <a href={"javascript:alert(document.domain)"}>click</a>;
}
