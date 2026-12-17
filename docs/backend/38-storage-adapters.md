# Storage Adapters

## Roles

- Supabase Storage is the initial private store for user-owned documents, audio, and app-private images.
- Cloudinary is reserved for images explicitly approved for public delivery and transformations. It is not used by the private asset flow.
- Alternative object storage requires measured need and owner approval. MongoDB and Azure Blob are not part of this path.

`StorageAdapter` in `backend/src/storage/contracts.ts` defines upload, download, delete, head, signed upload URL, and signed download URL operations. `SupabaseStorageAdapter` implements the private bucket path. Provider selection is explicit by `providerId`; private assets are constrained to `brintellio-private-assets`.

## Upload and Download

Supabase's own signed upload token has a fixed two-hour validity and cannot satisfy the short-lived grant requirement. The adapter therefore returns a first-party upload URL with a 60-second HMAC capability in `x-storage-upload-grant`. `PUT /api/v1/storage/uploads/{assetId}` verifies that capability and sends the bounded bytes to Supabase using the server-only service-role key. The token is scoped to one owner, workspace, asset, bucket, key, content type, and expiry. It contains no user token and is never placed in the URL.

Signed downloads are created by Supabase with an explicit 60-second expiry. The service issues them only for owner-authorized assets in `ready` state. Both URLs are returned with `Cache-Control: private, no-store` on grant responses.

## Configuration

Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `STORAGE_UPLOAD_SIGNING_SECRET` in the backend secret manager. The service-role key and signing secret must never be exposed to browser code. In production the backend refuses to start without these storage credentials.

## Provider Tests and Limits

`backend/tests/unit/storage.test.ts` exercises the adapter with mocked fetch, including URL safety, bounded download behavior, short-lived grants, and TTL limits. The private storage adapter deliberately rejects other buckets and unsafe object-key paths. No Cloudinary adapter is configured because no private asset requires public delivery; private documents must never be copied to a public Cloudinary URL.
