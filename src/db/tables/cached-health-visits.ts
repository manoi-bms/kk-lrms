import type { TableDefinition } from '../table-definition';

/**
 * Earlier visits of the women being followed, to any clinic of a hospital:
 * vital signs, and the diagnoses it may share (see src/config/health-history.ts).
 *
 * Kept by woman (cid_hash) rather than by pregnancy, so what one hospital
 * recorded is there when she is referred to another.
 *
 * PDPA: `diagnoses` is always AES-256-GCM ciphertext. Sensitive diagnoses and
 * visits HOSxP marks as protected are never sent. `content_hash` is keyed.
 */
export const cachedHealthVisitsTable: TableDefinition = {
  name: 'cached_health_visits',
  fields: [
    { name: 'id', type: 'uuid', primaryKey: true },
    { name: 'hospital_id', type: 'uuid', references: { table: 'hospitals', column: 'id' } },
    { name: 'cid_hash', type: 'string', maxLength: 64 },
    { name: 'visit_no', type: 'string', maxLength: 20 },
    { name: 'an', type: 'string', maxLength: 20, nullable: true },
    { name: 'kind', type: 'string', maxLength: 5 }, // opd | er | ipd
    { name: 'visited_at', type: 'datetime' },
    // A calendar day, not an instant: YYYY-MM-DD.
    { name: 'discharged_on', type: 'string', maxLength: 10, nullable: true },
    { name: 'sbp', type: 'integer', nullable: true },
    { name: 'dbp', type: 'integer', nullable: true },
    { name: 'pulse', type: 'integer', nullable: true },
    { name: 'respiratory_rate', type: 'integer', nullable: true },
    { name: 'temperature', type: 'decimal', nullable: true },
    { name: 'spo2', type: 'integer', nullable: true },
    { name: 'weight_kg', type: 'decimal', nullable: true },
    { name: 'diagnoses', type: 'text', nullable: true }, // encrypted JSON
    { name: 'content_hash', type: 'string', maxLength: 64 },
    { name: 'synced_at', type: 'datetime' },
    { name: 'created_at', type: 'datetime' },
  ],
  indexes: [
    { name: 'uq_chv_hospital_visit', columns: ['hospital_id', 'visit_no'], unique: true },
    { name: 'idx_chv_cid_visited', columns: ['cid_hash', 'visited_at'] },
  ],
};
