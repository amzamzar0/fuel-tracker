import { useEffect, useRef, useState } from 'preact/hooks';
import { Sheet } from '../../ui/Sheet';
import { Button } from '../../ui/Button';
import { SectionFooter, SectionLabel } from '../../ui/Screen';
import { List } from '../../ui/List';
import { TextAreaField } from '../../ui/Field';
import { ask } from '../../ai/service';
import { TASKS } from '../../ai/prompts';
import { AIError, type AITask, type ProviderAnswer } from '../../ai/types';

const PRESETS = Object.entries(TASKS) as [Exclude<AITask, 'question'>, { label: string }][];

/** Ask the AI about your data. Each request sends one summary; nothing is kept by the app. */
export function AskSheet(props: { open: boolean; onClose: () => void }) {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState<ProviderAnswer | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!props.open) controller.current?.abort();
  }, [props.open]);

  const run = async (task: AITask) => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    setBusy(true);
    setError('');
    setAnswer(null);
    try {
      const result = await ask(task, question, c.signal);
      if (!c.signal.aborted) setAnswer(result);
    } catch (err) {
      if (!c.signal.aborted) setError(err instanceof AIError ? err.message : 'Something went wrong. Try again.');
    } finally {
      if (controller.current === c) setBusy(false);
    }
  };

  return (
    <Sheet title="Ask AI" open={props.open} onClose={props.onClose} actionLabel="Done" onAction={props.onClose}>
      <SectionLabel>Quick questions</SectionLabel>
      <div class="chip-row">
        {PRESETS.map(([task, t]) => (
          <button key={task} type="button" class="chip" disabled={busy} onClick={() => run(task)}>
            {t.label}
          </button>
        ))}
      </div>

      <SectionLabel>Or ask your own</SectionLabel>
      <List>
        <TextAreaField label="Question" value={question} onChange={setQuestion} placeholder="e.g. Was my MPG better in summer?" />
      </List>
      <div class="sheet-actions">
        <Button block onClick={() => run('question')} disabled={busy || !question.trim()}>
          {busy ? 'Thinking…' : 'Ask'}
        </Button>
      </div>

      {error && <p class="ai-status error">{error}</p>}
      {answer && (
        <div class="card ai-answer">
          {answer.text.split(/\n{2,}/).map((para, i) => (
            <p key={i}>{para}</p>
          ))}
          {answer.toolCalls.length > 0 && <p class="ai-tools">Exact figures from the app: {answer.toolCalls.join(', ')}</p>}
        </div>
      )}
      <SectionFooter>AI answers can be wrong. Figures on the Dashboard and Statistics tabs come straight from your records.</SectionFooter>
    </Sheet>
  );
}
