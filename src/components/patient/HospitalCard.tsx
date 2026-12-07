import * as Store from '@/lib/store';
import type { Hospital } from '@/lib/types';
import Icon from '../Icon';

export default function HospitalCard({ h, cta = 'Select', onSelect }: { h: Hospital; cta?: string; onSelect: (id: string) => void }) {
  const depts = Store.departments(h.id);
  const docs = Store.doctors(h.id);
  return (
    <button type="button" className="card card-click" onClick={() => onSelect(h.id)}>
      <div className="card-icon"><Icon name="building" /></div>
      <h3>{h.name}</h3>
      <p className="muted icon-line"><Icon name="pin" />{h.address}</p>
      <p className="muted small icon-line"><Icon name="phone" />{h.phone}</p>
      <div className="chips">
        {depts.slice(0, 4).map((d) => <span key={d.id} className="chip">{d.name}</span>)}
        {depts.length > 4 && <span className="chip">+{depts.length - 4}</span>}
      </div>
      <div className="card-foot"><span>{docs.length} doctors</span><span className="link">{cta} →</span></div>
    </button>
  );
}
