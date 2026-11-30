import React from 'react';

const externalUrl = "https://example.com/docs";
const internalUrl = "/account/settings";

export function SafeLinks() {
  return (
    <>
      <a href={externalUrl}>external</a>
      <a href={internalUrl}>internal</a>
      <a href="mailto:hello@example.com">email</a>
    </>
  );
}
