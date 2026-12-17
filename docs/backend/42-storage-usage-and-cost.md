# Storage Usage and Cost

## Metering

`storage_quota_limits` maintains per-owner/workspace used and reserved bytes. `storage_usage_events` records upload-grant and download-grant byte estimates; these are request metrics, not provider billing totals. Actual object bytes are measured from storage metadata and accounted by the database trigger. Audio usage rows retain provider-reported tokens, duration, and explicit estimated/actual cost values; absent values remain null.

## Quota Behavior

An upload grant serializes against the quota row and reserves the declared byte count before returning a capability. The storage object insert consumes that reservation and records actual bytes. Uploads larger than their reservation are rejected. Failed or expired grants release their reservation, and safe object deletion decrements used bytes. A project/workspace quota must be provisioned before uploads; no silent unlimited default is provided.

## Cost Controls

- Keep the upload ceiling at 25 MiB until measured workload justifies a change.
- Use 60-second upload and download grants.
- Keep PDF page count, extracted characters, generated audio duration, and worker concurrency bounded.
- Require provider pricing and usage sources to be verified before enabling an OCR, embedding, or audio provider.
- Do not treat grant counts or requested bytes as billed bytes. Reconcile with provider usage exports before product billing.
- Require owner approval before adding another object-storage provider or enabling public media transformations.

Supabase and Cloudinary billing are not estimated here because project plan, region, request volume, image transformations, and retention volume are not verified. There is no production quota value or cost assumption embedded in the code.
