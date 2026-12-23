import { z } from 'zod';

const optionalAvatar = z.string().max(500).optional().nullable();
const propertyIds = z.array(z.coerce.number().int().positive()).optional();

export const createUserSchema = z.object({
  body: z.object({
    email: z.string().email('Email inválido'),
    password: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres'),
    name: z.string().min(2, 'Nome deve ter no mínimo 2 caracteres'),
    phone: z.string().max(20).optional().nullable(),
    groupId: z.coerce.number().int().positive().optional(),
    status: z.enum(['active', 'inactive', 'suspended']).optional(),
    avatar: optionalAvatar,
    propertyIds,
  }),
});

export const updateUserSchema = z.object({
  params: z.object({
    id: z.string(),
  }),
  body: z.object({
    name: z.string().min(2, 'Nome deve ter no mínimo 2 caracteres').optional(),
    phone: z.string().max(20).optional().nullable(),
    groupId: z.coerce.number().int().positive().optional().nullable(),
    status: z.enum(['active', 'inactive', 'suspended']).optional(),
    avatar: optionalAvatar,
    propertyIds,
    password: z.string().min(8, 'Senha deve ter no mínimo 8 caracteres').optional().nullable(),
  }),
});

export const changePasswordSchema = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Informe a senha atual'),
    newPassword: z.string().min(8, 'A nova senha deve ter no mínimo 8 caracteres'),
  }),
});

export type CreateUserInput = z.infer<typeof createUserSchema>['body'];
export type UpdateUserInput = z.infer<typeof updateUserSchema>['body'];
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>['body'];
