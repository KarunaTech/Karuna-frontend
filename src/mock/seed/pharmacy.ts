// Seed: medicine catalogue, stock batches and the lab test price list of each hospital.
import type { MedicineDto, StockBatchDto, StockMovementDto } from '../../dto';
import type { MockLabTest } from '../db';
import { hospitalId, userIdOf } from './org';

/** name, form, strength, prescriptionRequired, price per unit in paisa */
const MEDICINES: [string, string, string, boolean, number][] = [
  ['Paracetamol', 'Tablet', '500 mg', false, 200],
  ['Ibuprofen', 'Tablet', '400 mg', false, 400],
  ['Amoxicillin', 'Capsule', '500 mg', true, 1200],
  ['Azithromycin', 'Tablet', '500 mg', true, 3500],
  ['Cetirizine', 'Tablet', '10 mg', false, 300],
  ['ORS', 'Powder sachet', '21.8 g', false, 2500],
  ['Omeprazole', 'Capsule', '20 mg', false, 600],
  ['Pantoprazole', 'Tablet', '40 mg', false, 800],
  ['Metformin', 'Tablet', '500 mg', true, 350],
  ['Amlodipine', 'Tablet', '5 mg', true, 500],
  ['Atorvastatin', 'Tablet', '10 mg', true, 1500],
  ['Losartan', 'Tablet', '50 mg', true, 900],
  ['Aspirin', 'Tablet', '75 mg', false, 150],
  ['Clopidogrel', 'Tablet', '75 mg', true, 1800],
  ['Salbutamol', 'Inhaler', '100 mcg', true, 25000],
  ['Dextromethorphan', 'Syrup', '100 ml', false, 9000],
  ['Diclofenac', 'Tablet', '50 mg', false, 450],
  ['Ciprofloxacin', 'Tablet', '500 mg', true, 1400],
  ['Metronidazole', 'Tablet', '400 mg', true, 300],
  ['Vitamin B-complex', 'Tablet', 'Standard', false, 250],
  ['Calcium with Vitamin D3', 'Tablet', '500 mg', false, 700],
  ['Zinc sulphate', 'Dispersible tablet', '20 mg', false, 500],
  ['Povidone iodine', 'Solution', '5%, 100 ml', false, 6500],
  ['Hydrocortisone', 'Cream', '1%, 15 g', true, 8000],
  ['Insulin regular', 'Injection', '40 IU/ml, 10 ml', true, 48000],
];

/** code, name, price in paisa (Kathmandu) */
const LAB_TESTS: [string, string, number][] = [
  ['CBC', 'Complete Blood Count', 50000],
  ['ESR', 'Erythrocyte Sedimentation Rate', 20000],
  ['FBS', 'Blood Sugar (Fasting)', 15000],
  ['HBA1C', 'HbA1c', 80000],
  ['LIPID', 'Lipid Profile', 120000],
  ['LFT', 'Liver Function Test', 150000],
  ['RFT', 'Renal Function Test', 140000],
  ['URINE', 'Urine Routine and Microscopy', 20000],
  ['TSH', 'Thyroid Stimulating Hormone', 90000],
  ['CXR', 'X-Ray Chest (PA view)', 80000],
];

const PRICE_FACTOR: Record<string, number> = { KTM: 1, LTP: 0.9, PKR: 0.95 };

export const medicineId = (code: string, name: string) => `med-${code.toLowerCase()}-${MEDICINES.findIndex((m) => m[0] === name)}`;

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86400000).toISOString().slice(0, 10);

export interface Pharmacy {
  medicines: MedicineDto[];
  batches: StockBatchDto[];
  movements: StockMovementDto[];
  labTests: MockLabTest[];
}

export function buildPharmacy(now: Date, codes: string[]): Pharmacy {
  const out: Pharmacy = { medicines: [], batches: [], movements: [], labTests: [] };
  for (const code of codes) {
    const hid = hospitalId(code);
    const lower = code.toLowerCase();
    const receivedAt = new Date(now.getTime() - 40 * 86400000).toISOString();
    const addBatch = (medId: string, batchNo: string, expiry: string, qty: number, n: number) => {
      const id = `bat-${lower}-${n}`;
      out.batches.push({ id, medicineId: medId, batchNo, expiry, qty });
      out.movements.push({ id: `mov-${lower}-${n}`, batchId: id, delta: qty, reason: 'RECEIVE', at: receivedAt, byUserId: userIdOf(`${lower}.pharma`) });
    };
    let n = 0;
    MEDICINES.forEach(([name, form, strength, rx, price], i) => {
      const id = `med-${lower}-${i}`;
      out.medicines.push({ id, hospitalId: hid, name, form, strength, prescriptionRequired: rx, pricePaisa: price });
      const prefix = name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
      addBatch(id, `${prefix}-${2601 + i}`, addDays(now, 365 + i * 20), 120 + ((i * 37) % 280), n++);
      if (i % 3 === 0) addBatch(id, `${prefix}-${2512 + i}`, addDays(now, 90 + i * 5), 40 + ((i * 11) % 60), n++); // sooner expiry: first-expiry-first-out
      if (name === 'Amoxicillin') addBatch(id, 'AMX-2401', addDays(now, -20), 40, n++); // already expired
    });
    for (const [tcode, name, price] of LAB_TESTS) {
      out.labTests.push({ hospitalId: hid, code: tcode, name, pricePaisa: Math.round((price * (PRICE_FACTOR[code] ?? 1)) / 1000) * 1000 });
    }
  }
  return out;
}
