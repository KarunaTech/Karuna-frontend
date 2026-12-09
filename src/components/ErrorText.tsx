import { detailMessages, errorMessage } from '@/lib/errors';

export { errorMessage };

/** Inline error for a failed call (generic line, then the server's field messages); renders nothing without an error. `messages` replaces the generic line of a code. */
export default function ErrorText({ error, messages }: { error: unknown; messages?: Partial<Record<string, string>> }) {
  if (!error) return null;
  const code = (error as { code?: string }).code;
  const generic = (code && messages?.[code]) || errorMessage(error);
  const details = detailMessages(error);
  return (
    <div className="form-error" role="alert">
      <p style={{ margin: 0 }}>{generic}</p>
      {details.map((m) => <p key={m} style={{ margin: 0 }}>{m}</p>)}
    </div>
  );
}
