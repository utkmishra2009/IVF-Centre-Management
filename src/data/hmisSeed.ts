/* ==========================================================================
   Simulated hospital HMIS master patient index + couple document repository.
   Every person here is fictional. The HMIS index contains:
   - every IVF patient (they were registered in the hospital HMIS first), and
   - HMIS-only patients who are NOT yet in the IVF application, including
     deliberate edge cases used by the integration scenarios:
       · several people called Sharma (multiple matches)
       · one person registered twice in HMIS (possible duplicate)
       · records with incomplete demographics
   ========================================================================== */
import type { DocumentRecord, HmisPatient, Patient } from '../types/entities';
import type { Dataset } from './seed';
import { addDays } from '../utils/format';

type Row = [sex: 'F' | 'M', first: string, last: string, ageY: number | null, mobile: string, city: string, blood: HmisPatient['bloodGroup'], uhid: string, flag?: HmisPatient['flag']];

const HMIS_ONLY: Row[] = [
  // Two complete, unlinked partners — “both exist in HMIS”
  ['F', 'Ritika', 'Menon', 32, '+91 98201 44120', 'Mumbai', 'B+', 'UHID-24-00412'],
  ['M', 'Arjun', 'Menon', 35, '+91 98201 44121', 'Mumbai', 'O+', 'UHID-24-00413'],
  // Existing male, female to be registered new
  ['M', 'Vikas', 'Joshi', 37, '+91 99300 18822', 'Pune', 'A+', 'UHID-23-01877'],
  // Existing female, male to be registered new
  ['F', 'Sneha', 'Iyer', 30, '+91 98922 61034', 'Mumbai', 'AB+', 'UHID-25-00218'],
  // Several Sharmas — multiple matches
  ['F', 'Pooja', 'Sharma', 29, '+91 98190 22301', 'Mumbai', 'O+', 'UHID-22-03311'],
  ['F', 'Pooja', 'Sharma', 41, '+91 98190 77450', 'Thane', 'A-', 'UHID-24-00988'],
  ['F', 'Priya', 'Sharma', 33, '+91 97690 11208', 'Pune', 'B+', 'UHID-25-00102'],
  ['M', 'Rahul', 'Sharma', 34, '+91 97690 11209', 'Pune', 'B-', 'UHID-25-00103'],
  ['M', 'Rohit', 'Sharma', 39, '+91 98330 48716', 'Mumbai', 'O+', 'UHID-23-02215'],
  // Registered twice in HMIS (same person, two UHIDs)
  ['F', 'Anita', 'Kulkarni', 36, '+91 98500 33017', 'Pune', 'A+', 'UHID-23-00211', 'Possible duplicate in HMIS'],
  ['F', 'Anita', 'Kulkarni', 36, '+91 98500 33017', 'Pune', 'A+', 'UHID-25-00877', 'Possible duplicate in HMIS'],
  // Incomplete demographics
  ['M', 'Sunil', 'Pawar', null, '', 'Mumbai', null, 'UHID-22-04510', 'Incomplete demographics'],
  ['F', 'Reema', 'Shah', null, '+91 99870 22611', 'Mumbai', null, 'UHID-24-01760', 'Incomplete demographics'],
  // Other ordinary HMIS patients
  ['F', 'Kavita', 'Bhatt', 31, '+91 98211 90554', 'Mumbai', 'O+', 'UHID-24-01121'],
  ['M', 'Nikhil', 'Bhatt', 33, '+91 98211 90555', 'Mumbai', 'A+', 'UHID-24-01122'],
  ['F', 'Lavanya', 'Rao', 28, '+91 99201 63022', 'Pune', 'B+', 'UHID-25-00541'],
  ['M', 'Prakash', 'Nair', 42, '+91 98674 10239', 'Mumbai', 'AB-', 'UHID-21-00630'],
  ['F', 'Meera', 'Chopra', 34, '+91 98208 72116', 'Mumbai', 'A+', 'UHID-23-01412'],
  ['M', 'Aditya', 'Chopra', 36, '+91 98208 72117', 'Mumbai', 'O-', 'UHID-23-01413'],
  ['F', 'Shalini', 'Verma', 38, '+91 97300 55118', 'Pune', 'B+', 'UHID-24-02007'],
  ['M', 'Manoj', 'Verma', 40, '+91 97300 55119', 'Pune', 'A+', 'UHID-24-02008'],
  ['F', 'Tanvi', 'Gokhale', 27, '+91 98903 44410', 'Pune', 'O+', 'UHID-25-00744'],
  ['M', 'Siddharth', 'Kale', 31, '+91 98903 44481', 'Pune', 'B+', 'UHID-25-00745'],
  ['F', 'Zoya', 'Ansari', 30, '+91 98199 61270', 'Mumbai', 'AB+', 'UHID-24-00319'],
  ['M', 'Imran', 'Ansari', 33, '+91 98199 61271', 'Mumbai', 'B+', 'UHID-24-00320'],
];

export function buildHmis(patients: Patient[], today: string): HmisPatient[] {
  const fromIvf: HmisPatient[] = patients.map((p) => ({
    uhid: p.uhid,
    sex: p.sex,
    firstName: p.firstName,
    lastName: p.lastName,
    dob: p.dob,
    mobile: p.phone,
    email: p.email,
    address: p.address,
    city: p.city,
    bloodGroup: p.bloodGroup,
    registeredOn: p.createdAt.slice(0, 10),
    registeredAt: p.city === 'Pune' ? 'OPD Registration – Baner' : 'OPD Registration – Andheri',
    source: 'HMIS master',
  }));
  const only: HmisPatient[] = HMIS_ONLY.map(([sex, first, last, age, mobile, city, blood, uhid, flag], i) => ({
    uhid,
    sex,
    firstName: first,
    lastName: last,
    dob: age === null ? null : addDays(today, -Math.round(age * 365.25) - 40 - i * 11),
    mobile,
    email: mobile ? `${first.toLowerCase()}.${last.toLowerCase()}${i}@example.invalid` : '',
    address: age === null ? '' : `${20 + i * 4}, Sample Nagar, ${city}`,
    city,
    bloodGroup: blood,
    registeredOn: `20${uhid.slice(5, 7)}-0${(i % 9) + 1}-1${i % 9}`,
    registeredAt: city === 'Pune' ? 'OPD Registration – Baner' : i % 3 ? 'OPD Registration – Andheri' : 'Emergency Registration – Andheri',
    flag,
    source: 'HMIS master',
  }));
  return [...fromIvf, ...only];
}

/** A modest, realistic document repository per couple, derived from real records. */
export function buildDocuments(out: Dataset): DocumentRecord[] {
  const docs: DocumentRecord[] = [];
  let n = 0;
  const id = () => `DOC-${out.meta.length >= 0 ? new Date().getFullYear().toString().slice(2) : ''}-${String(++n).padStart(4, '0')}`;
  for (const c of out.couples) {
    const f = out.patients.find((p) => p.id === c.femaleId)!;
    const by = 'USR-020';
    docs.push({ id: id(), coupleId: c.id, patientId: f.id, cycleId: null, category: 'Previous medical report', title: 'Previous fertility treatment summary (outside centre)', fileName: `${c.id}_previous_treatment_DEMO.pdf`, uploadedOn: c.createdAt, uploadedById: by, status: 'Available', sizeKb: 420 + (n % 7) * 31 });
    for (const inv of out.investigations.filter((x) => x.coupleId === c.id).slice(0, 2)) {
      docs.push({ id: id(), coupleId: c.id, patientId: inv.patientId, cycleId: inv.cycleId, category: 'Investigation report', title: `${inv.test} report`, fileName: `${inv.id}_DEMO.pdf`, uploadedOn: `${inv.date}T06:30:00.000Z`, uploadedById: 'USR-016', status: inv.status === 'Reviewed' ? 'Available' : 'Pending review', sizeKb: 120 + (n % 5) * 17 });
    }
    for (const cn of out.consents.filter((x) => x.coupleId === c.id && x.documentName)) {
      docs.push({ id: id(), coupleId: c.id, patientId: null, cycleId: cn.cycleId, category: 'Consent form', title: `Signed consent ${cn.consentTypeId}`, fileName: cn.documentName!, uploadedOn: `${cn.signedOn ?? c.registeredOn}T08:00:00.000Z`, uploadedById: 'USR-016', status: 'Available', sizeKb: 260 });
    }
    for (const p of out.procedures.filter((x) => x.coupleId === c.id && x.status === 'Completed')) {
      docs.push({ id: id(), coupleId: c.id, patientId: p.patientId, cycleId: p.cycleId, category: 'Procedure document', title: `${p.type} procedure note`, fileName: `${p.id}_note_DEMO.pdf`, uploadedOn: `${p.date}T09:00:00.000Z`, uploadedById: p.doctorId, status: 'Available', sizeKb: 180 });
    }
    for (const cy of out.cycles.filter((x) => x.coupleId === c.id && x.status === 'Completed')) {
      docs.push({ id: id(), coupleId: c.id, patientId: cy.femaleId, cycleId: cy.id, category: 'Treatment summary', title: `${cy.type} cycle summary`, fileName: `${cy.id}_summary_DEMO.pdf`, uploadedOn: cy.updatedAt, uploadedById: cy.consultantId, status: 'Available', sizeKb: 310 });
    }
  }
  return docs;
}
