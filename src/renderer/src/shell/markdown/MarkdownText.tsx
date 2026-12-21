import type { ReactNode } from 'react';
import Markdown, { type Components, type ExtraProps } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { CodeBlock } from './CodeBlock';
import { CopyBlock } from './CopyBlock';
import styles from './MarkdownText.module.css';
import { sourceText } from './sourceText';

function Link({ href, children }: { href?: string; children?: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function Pre({ node, children }: ExtraProps & { children?: ReactNode }) {
  return <CopyBlock text={sourceText(node)}>{children}</CopyBlock>;
}

const COMPONENTS: Components = {
  a: Link,
  code: ({ className, children }) => {
    const match = /language-(\S+)/.exec(className ?? '');
    if (match && typeof children === 'string') {
      return <CodeBlock code={children.replace(/\n$/, '')} lang={match[1]} />;
    }
    return <code className={className}>{children}</code>;
  },
  pre: Pre,
};

export function MarkdownText({ text, reading = false }: { text: string; reading?: boolean }) {
  return (
    <div className={reading ? `${styles.markdown} ${styles.reading}` : styles.markdown}>
      <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  );
}
