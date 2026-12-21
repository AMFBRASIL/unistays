import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { v4 as uuidv4 } from 'uuid';
import { GuestOrderController } from '@/controllers/GuestOrderController';
import { authenticateGuest } from '@/middlewares/guestAuth.middleware';
import { AppError } from '@/middlewares/error.middleware';
import { env } from '@/config/env';

const router = Router();
const controller = new GuestOrderController();

const isVercel = process.env.VERCEL === '1' || process.env.VERCEL === 'true';
const tempDir = isVercel
  ? path.join('/tmp', 'uploads', 'temp')
  : path.join(process.cwd(), env.UPLOAD_PATH || 'uploads', 'temp');

if (!fs.existsSync(tempDir)) {
  fs.mkdirSync(tempDir, { recursive: true });
}

const proofUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, tempDir),
    filename: (_req, file, cb) => {
      cb(null, `${uuidv4()}${path.extname(file.originalname) || '.bin'}`);
    },
  }),
  limits: { fileSize: env.UPLOAD_MAX_SIZE || 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      /image\/(jpeg|jpg|png|webp)/i.test(file.mimetype) ||
      file.mimetype === 'application/pdf' ||
      /\.pdf$/i.test(file.originalname);
    if (ok) cb(null, true);
    else cb(new AppError('Use imagem (JPG/PNG/WEBP) ou PDF.', 400) as any);
  },
});

// Rotas públicas — cardápio / pedidos via QR (sem login)
router.get('/menu', (req, res, next) => controller.getMenu(req, res, next));
router.get('/image', (req, res, next) => controller.getImage(req, res, next));
router.post('/', (req, res, next) => controller.createOrder(req, res, next));

// Hóspede autenticado — estadia ativa + lançamento na conta do quarto
router.get('/my-stay', authenticateGuest, (req, res, next) => controller.getMyStay(req, res, next));
router.post('/room-charge', authenticateGuest, (req, res, next) =>
  controller.createRoomCharge(req, res, next),
);

router.get('/:uuid', (req, res, next) => controller.getOrder(req, res, next));
router.post('/:uuid/confirm-paid', (req, res, next) => controller.confirmPaid(req, res, next));
router.post('/:uuid/proof', proofUpload.single('proof') as any, (req, res, next) =>
  controller.submitProof(req, res, next),
);

export default router;
