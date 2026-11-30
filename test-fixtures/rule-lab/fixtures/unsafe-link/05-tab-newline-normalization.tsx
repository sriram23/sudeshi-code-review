import React from 'react';

export function ObfuscatedScheme() {
  return <a href={"java\t\nscript:alert(1)"}>click</a>;
}
