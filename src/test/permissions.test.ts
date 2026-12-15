import { describe, expect, it } from 'vitest';
import { ROLE_ACCESS, can, moduleAccess } from '../config/permissions';
import { NAV_ITEMS } from '../config/navigation';
import { ROLES } from '../data/reference';

describe('role-based access (demo)', () => {
  it('every role has a reachable home module', () => {
    for (const r of ROLES) expect(moduleAccess(r.id, ROLE_ACCESS[r.id].home)).not.toBeNull();
  });
  it('roles genuinely differ in menus or rights', () => {
    const menus = new Set(ROLES.map((r) => NAV_ITEMS.map((n) => `${n.key}:${moduleAccess(r.id, n.key) ?? '-'}`).join(',') + '|' + ROLE_ACCESS[r.id].actions.slice().sort().join(',')));
    expect(menus.size).toBe(ROLES.length);
    expect(ROLES.length).toBe(11);
  });
  it('enforces key separations of duty', () => {
    expect(moduleAccess('billing', 'embryology')).toBeNull();
    expect(moduleAccess('receptionist', 'cryostorage')).toBeNull();
    expect(can('embryologist', 'lab.embryo')).toBe(true);
    expect(can('nurse', 'lab.embryo')).toBe(false);
    expect(can('nurse', 'medication.administer')).toBe(true);
    expect(can('specialist', 'medication.administer')).toBe(false);
    expect(can('receptionist', 'patient.register')).toBe(true);
    expect(can('billing', 'billing.payment')).toBe(true);
    expect(can('manager', 'billing.payment')).toBe(false);
    expect(moduleAccess('manager', 'billing')).toBe('full');
    expect(can('manager', 'billing.approve')).toBe(true);
    expect(can('billing', 'billing.approve')).toBe(false);
  });
  it('every navigation item exists for the administrator', () => {
    for (const n of NAV_ITEMS) expect(moduleAccess('admin', n.key)).toBe('full');
  });
});
