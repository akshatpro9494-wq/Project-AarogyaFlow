// Browser-local IndexedDB storage for synthetic demonstration certificates.
// Strictly isolated from Firebase Storage; never stores or uploads real medical documents.

const DB_NAME = 'aarogyaflow_demo_certs_v1';
const STORE_NAME = 'certificates';
const MAX_CERT_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIMES = new Set(['application/pdf', 'image/jpeg', 'image/png']);

export interface StoredDemoCertificate {
  id: string;
  fileName: string;
  mimeType: 'application/pdf' | 'image/jpeg' | 'image/png';
  sizeBytes: number;
  dataUrl: string;
  savedAtIso: string;
}

const memoryFallback = new Map<string, StoredDemoCertificate>();

function openCertDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function validateSyntheticCertificateFile(file: {
  name: string;
  type: string;
  size: number;
}): { ok: true; mimeType: 'application/pdf' | 'image/jpeg' | 'image/png' } | { ok: false; error: string } {
  if (!ALLOWED_MIMES.has(file.type)) {
    return {
      ok: false,
      error: 'Only PDF, JPEG, or PNG synthetic documents are permitted.',
    };
  }
  if (file.size <= 0 || file.size > MAX_CERT_BYTES) {
    return {
      ok: false,
      error: 'Synthetic certificate file must be between 1 byte and 5 MB.',
    };
  }
  const lower = file.name.toLowerCase();
  const extOk =
    (file.type === 'application/pdf' && lower.endsWith('.pdf')) ||
    (file.type === 'image/jpeg' && (lower.endsWith('.jpg') || lower.endsWith('.jpeg'))) ||
    (file.type === 'image/png' && lower.endsWith('.png'));
  if (!extOk) {
    return {
      ok: false,
      error: 'File extension must match its MIME type (.pdf, .jpg/.jpeg, or .png).',
    };
  }
  return {
    ok: true,
    mimeType: file.type as 'application/pdf' | 'image/jpeg' | 'image/png',
  };
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read certificate file.'));
    reader.readAsDataURL(file);
  });
}

export async function saveDemoCertificate(record: StoredDemoCertificate): Promise<void> {
  memoryFallback.set(record.id, record);
  const db = await openCertDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadDemoCertificate(id: string): Promise<StoredDemoCertificate | null> {
  const fromMem = memoryFallback.get(id);
  if (fromMem) return fromMem;

  const db = await openCertDb();
  if (!db) return createSampleSyntheticPdfIfDemoSeed(id);

  const fromDb = await new Promise<StoredDemoCertificate | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredDemoCertificate | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });

  return fromDb || createSampleSyntheticPdfIfDemoSeed(id);
}

export async function clearDemoCertificates(): Promise<void> {
  memoryFallback.clear();
  const db = await openCertDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

// Provides a safe, synthetic, self-contained placeholder PDF preview for the seeded demo submission.
function createSampleSyntheticPdfIfDemoSeed(id: string): StoredDemoCertificate | null {
  if (id !== 'ver_demo_pending_1') return null;
  const textLines = [
    'SYNTHETIC DEMONSTRATION CERTIFICATE - NOT A REAL MEDICAL CREDENTIAL',
    'Applicant: Dr. Siddharth Shukla (Demo Applicant)',
    'Registration No: MPMC-2019-44812-DEMO',
    'Council: Madhya Pradesh Medical Council (Synthetic Demo)',
    'Note: For AarogyaFlow UI verification preview only.',
  ];
  const streamContent = `BT /F1 12 Tf 48 730 Td (${textLines[0]}) Tj 0 -24 Td (${textLines[1]}) Tj 0 -20 Td (${textLines[2]}) Tj 0 -20 Td (${textLines[3]}) Tj 0 -20 Td (${textLines[4]}) Tj ET`;
  const pdfBody =
    `%PDF-1.4\n` +
    `1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n` +
    `2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n` +
    `3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n` +
    `4 0 obj << /Length ${streamContent.length} >> stream\n${streamContent}\nendstream endobj\n` +
    `5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n` +
    `xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000560 00000 n \n` +
    `trailer << /Size 6 /Root 1 0 R >>\nstartxref\n630\n%%EOF`;

  const encoded = typeof btoa === 'function' ? btoa(pdfBody) : Buffer.from(pdfBody, 'utf-8').toString('base64');
  return {
    id,
    fileName: 'synthetic_mpmc_certificate_demo.pdf',
    mimeType: 'application/pdf',
    sizeBytes: pdfBody.length,
    dataUrl: `data:application/pdf;base64,${encoded}`,
    savedAtIso: '2026-12-01T00:00:00.000Z',
  };
}
