import type { ComponentProps } from 'react';
import ReactMarkdown, { type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';

const textOf = (node: ExtraProps['node']) =>
  (node?.children ?? []).map((child) => (child.type === 'text' ? child.value : '')).join('');

/** A link always shows where it goes: its text was written by a model that read an untrusted CV. */
function Link({ node, href, children }: ComponentProps<'a'> & ExtraProps) {
  // react-markdown empties addresses such as javascript: ones.
  if (!href) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
      {textOf(node) !== href && ` (${href})`}
    </a>
  );
}

function Table({ children }: ComponentProps<'table'>) {
  return (
    <div className="scroll-x" tabIndex={0}>
      <table>{children}</table>
    </div>
  );
}

/** Model output as Markdown: no raw HTML, and no images, which would send a request to any address it names. */
export function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      skipHtml
      disallowedElements={['img']}
      components={{ a: Link, table: Table }}
    >
      {text}
    </ReactMarkdown>
  );
}
