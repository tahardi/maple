import { MarkdownText } from '@renderer/shell/markdown/MarkdownText';
import { RunCommand } from '@renderer/shell/markdown/runCommand';
import styles from './FileViewer.module.css';

type Props = { text: string; onRun?: ((command: string) => void) | null };

export function DescriptionView({ text, onRun = null }: Props) {
  return (
    <div className={styles.description}>
      <RunCommand.Provider value={onRun}>
        <MarkdownText text={text} />
      </RunCommand.Provider>
    </div>
  );
}
