import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AppController } from '@/controllers/AppController';
import { InventoryItemController } from '@/controllers/InventoryItemController';
import { InventoryMovementController } from '@/controllers/InventoryMovementController';
import { ProductCategoryController } from '@/controllers/ProductCategoryController';
import { ProductController } from '@/controllers/ProductController';
import { UnitOfMeasureController } from '@/controllers/UnitOfMeasureController';
import { appUpload, upload, UploadController } from '@/controllers/UploadController';
import { authenticate } from '@/middlewares/auth.middleware';
import { validate } from '@/middlewares/validation.middleware';
import { createInventoryItemSchema, updateInventoryItemSchema } from '@/validators/inventoryItem.validator';
import { createInventoryMovementSchema } from '@/validators/inventoryMovement.validator';
import { createProductSchema, updateProductSchema } from '@/validators/product.validator';

/**
 * App mobile (app.unistays.com.br).
 * Prefixo: /api/v1/app
 * - Hóspede: Bearer do portal · Visitante: X-Visitor-Token gerado no aparelho
 * - /staff: equipe autenticada (Manager)
 */
const router = Router();
const controller = new AppController();
const products = new ProductController();
const productCategories = new ProductCategoryController();
const units = new UnitOfMeasureController();
const inventoryItems = new InventoryItemController();
const inventoryMovements = new InventoryMovementController();
const uploads = new UploadController();

const writeLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, error: { message: 'Muitos envios em pouco tempo. Aguarde alguns minutos.' } },
});

router.get('/context', controller.context);
router.get('/services', controller.listServices);

router.use('/staff', authenticate, controller.ensureStaff);
router.get('/staff/properties', controller.staffProperties);
router.get('/staff/summary', controller.staffSummary);
router.get('/staff/finance', controller.staffFinance);
router.get('/staff/reports', controller.staffReports);
router.post('/staff/reservations/:id/notes', controller.staffAddNote);
router.get('/staff/orders', controller.staffOrders);
router.post('/staff/orders/:uuid/advance', controller.advanceOrder);
router.post('/staff/orders/:uuid/cancel', controller.cancelOrder);
router.get('/staff/requests', controller.staffRequests);
router.post('/staff/requests/:source/:id/advance', controller.advanceRequest);
router.get('/staff/conversations', controller.staffConversations);
router.get('/staff/messages', controller.staffMessages);
router.post('/staff/messages', controller.staffReply);
router.get('/staff/reviews', controller.staffReviews);
router.get('/staff/terms', controller.staffTerms);
router.post('/staff/terms', appUpload, controller.staffCreateTerm);

// Catálogo do Manager. A equipe do app entra com o mesmo login do sistema;
// estas rotas seguem a autenticação de /app/staff, sem depender do nome do grupo.
router.get('/staff/products', (req, res, next) => products.getAll(req, res, next));
router.post('/staff/products/parse-invoice', (req, res, next) => products.parseInvoice(req, res, next));
router.post('/staff/products', validate(createProductSchema), (req, res, next) => products.create(req, res, next));
router.put('/staff/products/:id', validate(updateProductSchema), (req, res, next) => products.update(req, res, next));
router.delete('/staff/products/:id', (req, res, next) => products.delete(req, res, next));
router.get('/staff/product-categories', (req, res, next) => productCategories.getAll(req, res, next));
router.get('/staff/units-of-measure', (req, res, next) => units.getAll(req, res, next));
router.get('/staff/inventory-items', (req, res, next) => inventoryItems.getAll(req, res, next));
router.post('/staff/inventory-items', validate(createInventoryItemSchema), (req, res, next) => inventoryItems.create(req, res, next));
router.put('/staff/inventory-items/:id', validate(updateInventoryItemSchema), (req, res, next) => inventoryItems.update(req, res, next));
router.delete('/staff/inventory-items/:id', (req, res, next) => inventoryItems.delete(req, res, next));
router.post('/staff/inventory-movements', validate(createInventoryMovementSchema), (req, res, next) => inventoryMovements.create(req, res, next));
router.post('/staff/upload-image', upload.single('image') as any, (req, res, next) => uploads.uploadImage(req as any, res, next));

router.get('/me', controller.actor, controller.me);
router.get('/orders', controller.actor, controller.listOrders);
router.post('/orders/:uuid/cancel', writeLimiter, controller.actor, controller.guestCancelOrder);
router.get('/requests', controller.actor, controller.listRequests);
router.post('/requests', writeLimiter, controller.actor, appUpload, controller.createRequest);
router.get('/messages', controller.actor, controller.listMessages);
router.post('/messages', writeLimiter, controller.actor, controller.sendMessage);
router.get('/reviews/mine', controller.actor, controller.myReviews);
router.post('/reviews', writeLimiter, controller.actor, controller.createReview);
router.get('/terms/mine', controller.actor, controller.myTerms);
router.post('/terms', writeLimiter, controller.actor, appUpload, controller.createTerm);

export default router;
