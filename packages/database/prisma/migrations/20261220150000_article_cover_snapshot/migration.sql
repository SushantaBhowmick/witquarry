-- Cover alt text and credit become part of each draft and immutable revision.
ALTER TABLE "draft_workspaces" ADD COLUMN "coverAlt" VARCHAR(200) NOT NULL DEFAULT '',
ADD COLUMN "coverCredit" VARCHAR(200) NOT NULL DEFAULT '';

ALTER TABLE "article_revisions" ADD COLUMN "coverAlt" VARCHAR(200) NOT NULL DEFAULT '',
ADD COLUMN "coverCredit" VARCHAR(200) NOT NULL DEFAULT '';

-- Backfill from the cover asset, the only place this text was stored. Older revisions get the
-- asset's latest text; any earlier wording was overwritten on the asset and cannot be recovered.
UPDATE "draft_workspaces" AS d
SET "coverAlt" = coalesce(m."altText", ''), "coverCredit" = coalesce(m."credit", '')
FROM "media_assets" AS m
WHERE d."coverAssetId" = m."id";

UPDATE "article_revisions" AS r
SET "coverAlt" = coalesce(m."altText", ''), "coverCredit" = coalesce(m."credit", '')
FROM "media_assets" AS m
WHERE r."coverAssetId" = m."id";
