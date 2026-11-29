
import { Router } from 'express';
import { createContact, getContacts, getContactById, updateContact, deleteContact, bulkDeleteContacts, } from '../controllers/contact.controller';
import { authMiddleware } from '../middleware/auth.middleware';
import { validateSearchParams, validateContactPayload, validateObjectId, validateBulkDeletePayload } from '../middleware/validation.middleware';

const router = Router();

// Apply authentication middleware to all contact routes
router.use(authMiddleware as any);

router.get('/', validateSearchParams, getContacts as any);
router.post('/', validateContactPayload, createContact as any);
router.post('/bulk-delete', validateBulkDeletePayload, bulkDeleteContacts as any);
router.get('/:id', validateObjectId, getContactById as any);
router.patch('/:id', validateObjectId, validateContactPayload, updateContact as any);
router.delete('/:id', validateObjectId, deleteContact as any);

export default router;