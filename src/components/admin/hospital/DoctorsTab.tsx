import ErrorText from '@/components/ErrorText';
import DoctorsTable from './DoctorsTable';
import { useStructure } from './structure';

export default function DoctorsTab({ hospitalId }: { hospitalId: string }) {
  const data = useStructure(hospitalId);
  return (
    <>
      <ErrorText error={data.error} />
      {data.ready && <div className="panel"><DoctorsTable hospitalId={hospitalId} doctors={data.doctors} departments={data.departments} /></div>}
    </>
  );
}
