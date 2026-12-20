-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "coordinatorsCanAddVolunteers" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "coordinatorsCanManageCertificates" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "EventApproval" ADD COLUMN     "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
