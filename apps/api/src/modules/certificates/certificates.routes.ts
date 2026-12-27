import { Router } from 'express';
import { GenerateCertificatesSchema, RevokeCertificateSchema } from '@college-portal/shared';
import { authenticate } from '../../common/middleware/authenticate';
import { validate } from '../../common/middleware/validate';
import { authRateLimiter } from '../../common/middleware/rateLimit';
import { CertificatesController as C } from './certificates.controller';

// Mounted at /events
export const eventCertificatesRouter = Router();
eventCertificatesRouter.use(authenticate);
eventCertificatesRouter.post('/:id/certificates/generate', validate(GenerateCertificatesSchema), C.generate);
eventCertificatesRouter.get('/:id/certificates', C.listForEvent);
eventCertificatesRouter.get('/:id/certificate-background', C.getBackground);
eventCertificatesRouter.put('/:id/certificate-background', C.setBackground);

// Mounted at /certificates
export const certificatesRouter = Router();
certificatesRouter.use(authenticate);
certificatesRouter.post('/:id/revoke', validate(RevokeCertificateSchema), C.revoke);
certificatesRouter.post('/:id/reissue', C.reissue);
certificatesRouter.get('/:id/download', C.download);

// Mounted at /me/certificates
export const myCertificatesRouter = Router();
myCertificatesRouter.use(authenticate);
myCertificatesRouter.get('/', C.mine);

// Mounted at /verify (public, no login)
export const verifyRouter = Router();
verifyRouter.get('/:code', authRateLimiter, C.verify);