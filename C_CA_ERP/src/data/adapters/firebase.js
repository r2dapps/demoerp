/**
 * Firebase Cloud Firestore adapter - PLANNED (Phase 7). Not registered in adapters/index.js until complete.
 *
 * Mapping:
 *   store  -> collection  firms/{firmId}/{store}
 *   record -> document    with id = record.id, fields = record
 *   files  -> Firebase Storage path firms/{firmId}/files/{id}; Firestore document keeps metadata and path
 *
 * Loading: import the modular SDK from the official CDN with <script type="module"> imports
 * (https://www.gstatic.com/firebasejs/<version>/firebase-app.js and firebase-firestore.js),
 * and add that origin to the Content-Security-Policy in index.html.
 *
 * Security: Firebase web config is public by design. Firestore Security Rules MUST restrict
 * firms/{firmId}/** to authenticated members of that firm.
 */

import { StorageAdapter } from './base.js';

export class FirebaseAdapter extends StorageAdapter {
  constructor({ config, firmId }) {
    super();
    this.config = config;
    this.firmId = firmId;
  }

  get name() { return 'Firebase Firestore'; }
  get isLocal() { return false; }

  async init() {
    // TODO(Phase 7): initializeApp(config), getFirestore(), enableIndexedDbPersistence() for offline use, sign-in.
    throw new Error('Firebase adapter is not complete. See docs/PHASES.md Phase 7.');
  }

  // TODO(Phase 7): get      -> getDoc(doc(fs, `firms/${firmId}/${store}`, id))
  // TODO(Phase 7): getAll   -> getDocs(collection(...))
  // TODO(Phase 7): getByIndex -> getDocs(query(collection(...), where(index, '==', value)))
  // TODO(Phase 7): put      -> setDoc(doc(...), record)
  // TODO(Phase 7): bulkPut  -> writeBatch, chunks of 500 operations
  // TODO(Phase 7): delete   -> deleteDoc
  // TODO(Phase 7): clear    -> batched deletes
  // TODO(Phase 7): count    -> getCountFromServer
  // TODO(Phase 7): replaceAll -> batched clear then batched write per store
}
