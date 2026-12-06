## Ringkasan perubahan

## Kaitan dengan buku ajar / kebijakan
<!-- mis. Tabel IV.4 batas risiko, Tabel III.2 matriks kewenangan -->

## Dampak keamanan
- [ ] Mengubah `firestore.rules` (uji di `tests/rules.test.mjs` diperbarui)
- [ ] Mengubah ACL aksi `rpc` atau matriks kewenangan
- [ ] Menyentuh data pribadi (PII) debitur

## Pengujian
- [ ] `npm --prefix functions test`
- [ ] `npm run test:rules`
- [ ] Dicoba di emulator (`npm run dev` + `npm run seed`)
