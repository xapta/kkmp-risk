const zone = { type: 'string', enum: ['H', 'K', 'M'], description: 'H=hijau, K=kuning, M=merah' };
const err = { description: 'Galat', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } };
const ok = (schema, d = 'OK') => ({ description: d, content: { 'application/json': { schema } } });

export const OPENAPI = {
  openapi: '3.0.3',
  info: {
    title: 'KKMP Risiko Piutang API', version: '1.0.0',
    description: 'API integrasi sistem pengelolaan risiko piutang Koperasi Kelurahan Merah Putih. Data sensitif debitur (NIK, telepon, alamat) tidak pernah dikirim melalui API.',
  },
  servers: [{ url: '/api/v1' }],
  security: [{ ApiKey: [] }],
  components: {
    securitySchemes: { ApiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' } },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' } } },
      Debtor: { type: 'object', properties: { id: { type: 'string' }, code: { type: 'string' }, name: { type: 'string' }, segment: { type: 'string', enum: ['baru', 'lama'] }, exposure: { type: 'number' }, overdue14: { type: 'number' }, maxDpd: { type: 'integer' }, limit: { type: 'number' }, pd: { type: 'number', nullable: true }, riskBand: { type: 'string', nullable: true }, blocked: { type: 'boolean' } } },
      Receivable: { type: 'object', properties: { id: { type: 'string' }, debtorId: { type: 'string' }, debtorName: { type: 'string' }, amount: { type: 'number' }, paidAmount: { type: 'number' }, issuedAt: { type: 'string', format: 'date-time' }, dueAt: { type: 'string', format: 'date-time' }, status: { type: 'string', enum: ['aktif', 'lunas', 'dihapus'] }, extensions: { type: 'integer' } } },
      Metrics: { type: 'object', properties: { updatedAt: { type: 'string' }, overallZone: zone, limits: { type: 'object' }, effectiveZones: { type: 'object' }, portfolio: { type: 'object' }, pdBands: { type: 'object' } } },
      PaymentIn: { type: 'object', required: ['invoiceId', 'amount', 'externalRef'], properties: { invoiceId: { type: 'string' }, amount: { type: 'number', minimum: 1 }, paidAt: { type: 'string', format: 'date-time' }, externalRef: { type: 'string', description: 'ID transaksi bank/gateway — kunci idempotensi' }, method: { type: 'string', example: 'transfer' } } },
      WebhookEvent: { type: 'object', properties: { id: { type: 'string' }, event: { type: 'string' }, createdAt: { type: 'string' }, data: { type: 'object' } }, description: 'Header: X-KKMP-Event, X-KKMP-Timestamp, X-KKMP-Signature: sha256=HMAC_SHA256(secret, `${timestamp}.${body}`)' },
    },
  },
  paths: {
    '/health': { get: { security: [], summary: 'Status layanan', responses: { 200: ok({ type: 'object' }) } } },
    '/metrics': { get: { summary: 'Metrik portofolio & zona tiga batas risiko (scope read:metrics)', responses: { 200: ok({ $ref: '#/components/schemas/Metrics' }), 401: err, 403: err } } },
    '/limits/weekly': { get: { summary: 'Riwayat laporan batas mingguan', parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer', maximum: 52 } }], responses: { 200: ok({ type: 'object' }) } } },
    '/debtors': { get: { summary: 'Daftar debitur tanpa data sensitif (scope read:debtors)', parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer' } }, { name: 'cursor', in: 'query', schema: { type: 'string' } }], responses: { 200: ok({ type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/Debtor' } }, nextCursor: { type: 'string', nullable: true } } }) } } },
    '/debtors/{id}': { get: { summary: 'Detail debitur', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: ok({ $ref: '#/components/schemas/Debtor' }), 404: err } } },
    '/receivables': { get: { summary: 'Piutang (scope read:receivables)', parameters: [{ name: 'status', in: 'query', schema: { type: 'string' } }, { name: 'debtorId', in: 'query', schema: { type: 'string' } }], responses: { 200: ok({ type: 'object', properties: { data: { type: 'array', items: { $ref: '#/components/schemas/Receivable' } } } }) } } },
    '/aging': { get: { summary: 'Umur piutang portofolio', responses: { 200: ok({ type: 'object' }) } } },
    '/risks': { get: { summary: 'Register risiko aktif (scope read:risks)', responses: { 200: ok({ type: 'object' }) } } },
    '/reports/{id}': { get: { summary: 'Laporan (scope read:reports)', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: ok({ type: 'object' }) } } },
    '/payments': { post: { summary: 'Catat pembayaran dari bank/payment gateway (scope write:payments, idempoten per externalRef)', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/PaymentIn' } } } }, responses: { 201: ok({ type: 'object' }, 'Tercatat'), 200: ok({ type: 'object' }, 'Duplikat (sudah tercatat)'), 400: err } } },
  },
};
