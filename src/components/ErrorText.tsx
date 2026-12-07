import { errorMessage } from '@/lib/errors';

export { errorMessage };

/** Inline error line for a failed call; renders nothing without an error. */
export default function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="form-error" role="alert">{errorMessage(error)}</p>;
}
