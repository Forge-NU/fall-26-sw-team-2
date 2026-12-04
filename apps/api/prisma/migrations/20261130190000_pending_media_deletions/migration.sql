-- #185: account deletion records the user's S3 prefix in the same transaction
-- that deletes their rows, then deletes the objects after it commits. If S3
-- fails, the row stays and the cleanup job finishes the delete.
CREATE TABLE "pending_media_deletions" (
    "prefix" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pending_media_deletions_pkey" PRIMARY KEY ("prefix")
);
