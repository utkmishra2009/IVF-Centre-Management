import { useMemo } from 'react';
import { db } from '../data/db';
import { useLive } from './useLive';
import { USERS } from '../data/reference';
import type { Couple, Patient, TreatmentCycle } from '../types/entities';
import { ageOn } from '../utils/format';

/** Shared name lookups so every module renders the same patient the same way. */
export function useLookups() {
  const data = useLive(async () => {
    const [patients, couples, cycles] = await Promise.all([db.patients.toArray(), db.couples.toArray(), db.cycles.toArray()]);
    return { patients, couples, cycles };
  }, []);
  return useMemo(() => {
    const patients = new Map<string, Patient>((data?.patients ?? []).map((p) => [p.id, p]));
    const couples = new Map<string, Couple>((data?.couples ?? []).map((c) => [c.id, c]));
    const cycles = new Map<string, TreatmentCycle>((data?.cycles ?? []).map((c) => [c.id, c]));
    const users = new Map(USERS.map((u) => [u.id, u]));
    const patientName = (id?: string | null) => {
      const p = id ? patients.get(id) : undefined;
      return p ? `${p.firstName} ${p.lastName}` : (id ?? '—');
    };
    const coupleName = (id?: string | null) => {
      const c = id ? couples.get(id) : undefined;
      if (!c) return id ?? '—';
      const f = patients.get(c.femaleId);
      const m = patients.get(c.maleId);
      return `${f?.firstName ?? ''} & ${m?.firstName ?? ''} ${f?.lastName ?? ''}`.trim();
    };
    const userName = (id?: string | null) => (id ? (users.get(id)?.name ?? id) : '—');
    const patientAge = (id?: string | null) => {
      const p = id ? patients.get(id) : undefined;
      return p ? ageOn(p.dob) : null;
    };
    return { ready: !!data, patients, couples, cycles, users, patientName, coupleName, userName, patientAge };
  }, [data]);
}

export type Lookups = ReturnType<typeof useLookups>;
