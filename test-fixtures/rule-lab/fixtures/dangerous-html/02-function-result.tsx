import React from 'react';

function getHtml(input: string) {
  return `<strong>${input}</strong>`;
}

export function UnsafeHtml({ name }: { name: string }) {
  return <div dangerouslySetInnerHTML={{ __html: getHtml(name) }} />;
}
