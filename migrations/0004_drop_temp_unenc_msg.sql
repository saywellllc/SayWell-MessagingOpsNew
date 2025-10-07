
-- Drop temporary unencrypted message column that was used during encryption migration
ALTER TABLE "messages" DROP COLUMN IF EXISTS "temp_unenc_msg";
