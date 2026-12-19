/**
 * StorageAdapter contract.
 * Swap IndexedDbAdapter with SqliteAdapter, SupabaseAdapter,
 * FirebaseAdapter, or SheetsAdapter by implementing these methods.
 */
export class StorageAdapter {
  async init() { throw new Error('Not implemented: init'); }
  async get(_store, _id) { throw new Error('Not implemented: get'); }
  async getAll(_store) { throw new Error('Not implemented: getAll'); }
  async queryByIndex(_store, _indexName, _value) { throw new Error('Not implemented: queryByIndex'); }
  async put(_store, _record) { throw new Error('Not implemented: put'); }
  async bulkPut(_store, _records) { throw new Error('Not implemented: bulkPut'); }
  async delete(_store, _id) { throw new Error('Not implemented: delete'); }
  async clear(_store) { throw new Error('Not implemented: clear'); }
  async exportAll() { throw new Error('Not implemented: exportAll'); }
  async importAll(_storesPayload, _mode) { throw new Error('Not implemented: importAll'); }
  async getStats() { throw new Error('Not implemented: getStats'); }
}
