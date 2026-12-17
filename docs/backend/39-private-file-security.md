# Private File Security

## Upload Controls

- Asset rows are created only after workspace ownership checks and a database quota reservation.
- Upload grant lifetime is 60 seconds. It is HMAC-authenticated, asset-scoped, and accepted only for a pending asset.
- The upload endpoint requires a valid content length, caps streamed bytes at 25 MiB, checks the declared MIME type, and checks file signatures before storage write.
- Filenames are reduced to a safe ASCII stem and a MIME-derived extension. Object paths use owner, workspace, and asset UUIDs.
- Private bucket policies permit owner reads only for `ready` assets. Authenticated direct object inserts and deletes are not granted; uploads and deletion use backend-controlled paths.

## Quarantine and Retrieval

Signature validation is not malware scanning. Newly uploaded objects remain unavailable to clients until a background processor validates the signature again, runs an injected malware scanner, and commits successful results. Missing or unavailable malware scanning fails closed and quarantines the asset. The download-grant endpoint checks both ownership and `ready` state. Status responses expose only the caller's own asset metadata.

Private documents and extraction results must not be placed in public buckets or public Cloudinary URLs. Extraction reuse is scoped by owner and workspace in the repository contract; sharing between unrelated users is prohibited.

## Quotas and Deletion

`storage_quota_limits` tracks used and reserved bytes. Reservations serialize quota checks; object insertion consumes its reservation and object deletion releases actual bytes. Expired reservations are removed during later grant creation. User deletion immediately changes asset state to `deleting`, blocks further grants, and queues object removal. Metadata is removed only after the worker confirms object deletion. Failed cleanup retains metadata for retry rather than silently orphaning the object.

Owners should request deletion when their account/workspace is deleted. No automatic age-based retention period is enabled: the product retention period must be selected before deploying scheduled retention deletion. Failed and expired uploads are queued for cleanup.

## Threat Model

The design limits cross-user reads, guessed-path access, upload replay, MIME spoofing, oversized request bodies, public URL leakage, and direct deletion that would desynchronize quota metadata. Malware scanning, parser isolation, and provider secrets remain deployment responsibilities and must be configured before accepting production documents.
