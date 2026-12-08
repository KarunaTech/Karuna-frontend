import { t } from '@/i18n';

/** Previous/next for a zero-based paged list. */
export default function Pager({ page, size, total, onPage }: { page: number; size: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / size));
  return (
    <div className="btn-row" style={{ alignItems: 'center', justifyContent: 'flex-end', marginTop: 12 }}>
      <span className="muted small">{t('pager.status', { page: page + 1, pages, total })}</span>
      <button className="btn btn-ghost btn-sm" disabled={page <= 0} onClick={() => onPage(page - 1)}>{t('pager.prev')}</button>
      <button className="btn btn-ghost btn-sm" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>{t('pager.next')}</button>
    </div>
  );
}
