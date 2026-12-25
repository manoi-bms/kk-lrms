import type { TableDefinition } from '../table-definition';

/**
 * Drug allergies one hospital holds for a woman. The row is there once the
 * hospital has been asked, so "none recorded" (an empty list) can be told from
 * "never asked" (no row) and "could not be read" (null).
 *
 * PDPA: `allergies`, `allergy_note` and `person` are always AES-256-GCM ciphertext.
 */
export const cachedHealthProfilesTable: TableDefinition = {
  name: 'cached_health_profiles',
  fields: [
    { name: 'id', type: 'uuid', primaryKey: true },
    { name: 'hospital_id', type: 'uuid', references: { table: 'hospitals', column: 'id' } },
    { name: 'cid_hash', type: 'string', maxLength: 64 },
    { name: 'allergies', type: 'text', nullable: true }, // encrypted JSON
    { name: 'allergy_note', type: 'text', nullable: true }, // encrypted
    // An entry is held back at the hospital; which one is not known here.
    { name: 'allergy_withheld', type: 'boolean', defaultValue: false },
    // Whether her diagnoses could be read when last asked.
    { name: 'diagnoses_read', type: 'boolean', defaultValue: false },
    // Encrypted JSON: first name and birthday there, to tell her from someone
    // else with the same citizen ID. Null when the hospital has two such people.
    { name: 'person', type: 'text', nullable: true },
    /** When the hospital was last asked, whether or not anything changed. */
    { name: 'synced_at', type: 'datetime' },
    { name: 'created_at', type: 'datetime' },
  ],
  indexes: [
    { name: 'uq_chp_hospital_cid', columns: ['hospital_id', 'cid_hash'], unique: true },
    { name: 'idx_chp_cid', columns: ['cid_hash'] },
  ],
};
