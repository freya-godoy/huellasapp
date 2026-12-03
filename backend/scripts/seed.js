import { FieldValue } from 'firebase-admin/firestore';
import { db } from '../src/config/firebase.js';

const orgId = 'refugio-demo';

await db.collection('organizaciones').doc(orgId).create({
  nombre: 'Refugio Demo',
  whatsapp: '5491100000000',
  alias: 'refugio.demo',
  cbu: '0000000000000000000000',
  nivelesPadrinazgo: [],
  insumos: [],
  creadoEn: FieldValue.serverTimestamp(),
});

console.log(`Organización "${orgId}" creada`);

await db.terminate();