/*
  Warnings:

  - You are about to drop the column `avatar` on the `Event` table. All the data in the column will be lost.
  - You are about to drop the column `bio` on the `Event` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Event" DROP COLUMN "avatar",
DROP COLUMN "bio";

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "avatar" TEXT,
ADD COLUMN     "bio" TEXT;
