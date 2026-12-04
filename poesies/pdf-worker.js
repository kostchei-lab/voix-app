// Worker de pdf.js placé dans le dossier de Poésies, pour que la copie hors connexion de Poésies garde aussi ses fichiers
// (ceux de Répétition, à leur première utilisation). Correctif Promise.withResolvers d'abord (iOS d'avant 17.4).
import '../repetition/lib/withresolvers.js';
export { WorkerMessageHandler } from '../repetition/lib/pdf.worker.min.js';
