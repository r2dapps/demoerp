/** Loads reference data needed by forms and tables (names for ids, dropdown options). */

import { db } from '../data/db.js';
import { getSettings } from './settings.js';
import { sortBy } from '../core/utils.js';

export async function loadLookups() {
  const [employees, clients, leads, compliance] = await Promise.all([
    db.list('employees'), db.list('clients'), db.list('leads'), db.list('compliance'),
  ]);
  const employeeById = new Map(employees.map((e) => [e.id, e]));
  const clientById = new Map(clients.map((c) => [c.id, c]));
  return {
    settings: getSettings(),
    employees: sortBy(employees, 'name'),
    clients: sortBy(clients, 'name'),
    leads: sortBy(leads, 'name'),
    compliance,
    employeeById,
    clientById,
    empName: (id) => employeeById.get(id)?.name || '',
    clientName: (id) => clientById.get(id)?.name || '',
  };
}
