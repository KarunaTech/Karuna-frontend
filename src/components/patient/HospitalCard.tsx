import type { DepartmentDto, HospitalDto } from '@/dto';
import { t } from '@/i18n';
import Icon from '../Icon';
import { formatAddress } from '@/lib/address';

export default function HospitalCard({ h, depts, doctors, cta, onSelect }: {
  h: HospitalDto;
  depts: DepartmentDto[];
  doctors: number;
  cta?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <button type="button" className="card card-click" onClick={() => onSelect(h.id)}>
      <div className="card-icon"><Icon name="building" /></div>
      <h3>{h.name}</h3>
      <span className="badge b-outline" data-hospital-type>{t(`hospitalType.${h.type}`)}</span>
      <p className="muted icon-line"><Icon name="pin" />{formatAddress(h.address)}</p>
      <p className="muted small icon-line"><Icon name="phone" />{h.phone}</p>
      <div className="chips">
        {depts.slice(0, 4).map((d) => <span key={d.id} className="chip">{d.name}</span>)}
        {depts.length > 4 && <span className="chip">+{depts.length - 4}</span>}
      </div>
      <div className="card-foot"><span>{t('hospital.doctorCount', { n: doctors })}</span><span className="link">{cta ?? t('common.select')} →</span></div>
    </button>
  );
}
