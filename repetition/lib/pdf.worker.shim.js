// Worker de pdf.js précédé du correctif Promise.withResolvers (les modules s'exécutent dans l'ordre des import).
import './withresolvers.js';
export { WorkerMessageHandler } from './pdf.worker.min.js';
