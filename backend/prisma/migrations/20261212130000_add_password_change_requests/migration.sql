-- CreateTable
CREATE TABLE "password_change_requests" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "new_password_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "password_change_requests_token_hash_key" ON "password_change_requests"("token_hash");

-- CreateIndex
CREATE INDEX "password_change_requests_user_id_idx" ON "password_change_requests"("user_id");

-- AddForeignKey
ALTER TABLE "password_change_requests" ADD CONSTRAINT "password_change_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
