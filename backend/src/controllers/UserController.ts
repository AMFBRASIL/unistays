import { Request, Response, NextFunction } from 'express';
import { AppDataSource } from '@/config/database';
import { User, UserStatus } from '@/entities/User.entity';
import { AuthRequest } from '@/middlewares/auth.middleware';
import { AppError } from '@/middlewares/error.middleware';
import { comparePassword, hashPassword } from '@/utils/bcrypt';
import { ChangePasswordInput, CreateUserInput, UpdateUserInput } from '@/validators/user.validator';
import { IsNull, In } from 'typeorm';
import { UserGroup } from '@/entities/UserGroup.entity';
import { Property } from '@/entities/Property.entity';
import { EmailService } from '@/services/EmailService';
import { StorageService } from '@/services/StorageService';

function serializeUser(user: User, avatar?: string | null) {
  return {
    id: user.id,
    uuid: user.uuid,
    email: user.email,
    name: user.name,
    phone: user.phone,
    avatar: avatar !== undefined ? avatar : user.avatar,
    group: user.group
      ? {
          id: user.group.id,
          name: user.group.name,
          description: user.group.description,
        }
      : null,
    properties: (user.properties || []).map((property) => ({
      id: property.id,
      name: property.name,
      type: property.type,
    })),
    status: user.status,
    emailVerified: user.emailVerified,
    twoFactorEnabled: user.twoFactorEnabled,
    lastLogin: user.lastLogin,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

async function loadUserWithRelations(id: number): Promise<User | null> {
  return AppDataSource.getRepository(User).findOne({
    where: { id, deletedAt: IsNull() },
    relations: ['group', 'properties'],
  });
}

async function serializeUserPublic(user: User) {
  const avatar = await StorageService.toPublicUrl(user.avatar);
  return serializeUser(user, avatar);
}

async function serializeUsersPublic(users: User[]) {
  const config = await StorageService.getStorageConfig();
  return users.map((user) => serializeUser(user, StorageService.resolvePublicUrl(user.avatar, config)));
}

async function assignProperties(user: User, propertyIds?: number[]): Promise<void> {
  if (!propertyIds) return;
  if (propertyIds.length === 0) {
    user.properties = [];
    return;
  }
  const propertyRepository = AppDataSource.getRepository(Property);
  user.properties = await propertyRepository.findBy({
    id: In(propertyIds),
  });
}

export class UserController {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password, name, phone, avatar, status, groupId, propertyIds }: CreateUserInput = req.body;

      const userRepository = AppDataSource.getRepository(User);

      const existingUser = await userRepository.findOne({
        where: { email },
      });

      if (existingUser) {
        throw new AppError('Email já cadastrado', 400);
      }

      const hashedPassword = await hashPassword(password);

      const user = userRepository.create({
        email,
        password: hashedPassword,
        name,
        phone: phone || null,
        avatar: avatar || null,
        status: (status as UserStatus) || UserStatus.ACTIVE,
      });

      if (groupId) {
        const groupRepository = AppDataSource.getRepository(UserGroup);
        const group = await groupRepository.findOne({ where: { id: groupId } });
        if (group) {
          user.group = group;
        }
      }

      await assignProperties(user, propertyIds);
      await userRepository.save(user);

      const saved = await loadUserWithRelations(user.id);

      res.status(201).json({
        success: true,
        data: {
          user: await serializeUserPublic(saved || user),
        },
        message: 'Usuário criado com sucesso',
      });
    } catch (error) {
      next(error);
    }
  }

  async getProfile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new AppError('Usuário não autenticado', 401);
      }

      let permissions: any = {};

      if (req.user.group) {
        const granularPermissions = await AppDataSource.query(`
          SELECT 
            p.route as module, 
            gpp.can_read, gpp.can_create as can_write, gpp.can_update, gpp.can_delete
          FROM pages p
          LEFT JOIN group_page_permissions gpp ON gpp.page_id = p.id AND gpp.group_id = ?
        `, [req.user.group.id]);

        granularPermissions.forEach((perm: any) => {
          const key = perm.module ? perm.module.replace(/^\//, '').replace(/\//g, '_') : 'dashboard';
          permissions[key] = {
            read: !!perm.can_read,
            write: !!perm.can_write,
            update: !!perm.can_update,
            delete: !!perm.can_delete
          };
        });

        if (Object.keys(permissions).length === 0 && req.user.group.permissions) {
          permissions = req.user.group.permissions;
        }
      }

      res.json({
        success: true,
        data: {
          user: {
            id: req.user.id,
            uuid: req.user.uuid,
            email: req.user.email,
            name: req.user.name,
            phone: req.user.phone,
            avatar: await StorageService.toPublicUrl(req.user.avatar),
            group: req.user.group,
            status: req.user.status,
            emailVerified: req.user.emailVerified,
            twoFactorEnabled: req.user.twoFactorEnabled,
            lastLogin: req.user.lastLogin,
            createdAt: req.user.createdAt,
            permissions: permissions,
          },
        },
      });
    } catch (error) {
      next(error);
    }
  }

  async updateProfile(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new AppError('Usuário não autenticado', 401);
      }

      const userRepository = AppDataSource.getRepository(User);
      const { name, phone, avatar } = req.body;

      req.user.name = name || req.user.name;
      req.user.phone = phone !== undefined ? phone : req.user.phone;
      req.user.avatar = avatar !== undefined ? avatar : req.user.avatar;

      await userRepository.save(req.user);

      res.json({
        success: true,
        data: {
          user: {
            id: req.user.id,
            uuid: req.user.uuid,
            email: req.user.email,
            name: req.user.name,
            phone: req.user.phone,
            avatar: await StorageService.toPublicUrl(req.user.avatar),
            group: req.user.group,
            status: req.user.status,
            emailVerified: req.user.emailVerified,
            twoFactorEnabled: req.user.twoFactorEnabled,
            lastLogin: req.user.lastLogin,
            createdAt: req.user.createdAt,
          },
        },
        message: 'Perfil atualizado com sucesso',
      });
    } catch (error) {
      next(error);
    }
  }

  async changePassword(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new AppError('Usuário não autenticado', 401);
      }

      const { currentPassword, newPassword } = req.body as ChangePasswordInput;
      const userRepository = AppDataSource.getRepository(User);
      const user = await userRepository.findOne({ where: { id: req.user.id } });

      if (!user) {
        throw new AppError('Usuário não encontrado', 404);
      }

      const isCurrentValid = await comparePassword(currentPassword, user.password);
      if (!isCurrentValid) {
        throw new AppError('Senha atual incorreta', 400);
      }

      if (currentPassword === newPassword) {
        throw new AppError('A nova senha deve ser diferente da atual', 400);
      }

      user.password = await hashPassword(newPassword);
      await userRepository.save(user);

      res.json({
        success: true,
        message: 'Senha alterada com sucesso',
      });
    } catch (error) {
      next(error);
    }
  }

  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const userRepository = AppDataSource.getRepository(User);

      const users = await userRepository
        .createQueryBuilder('user')
        .leftJoinAndSelect('user.group', 'group')
        .leftJoinAndSelect('user.properties', 'properties')
        .where('user.deletedAt IS NULL')
        .orderBy('user.createdAt', 'DESC')
        .getMany();

      res.json({
        success: true,
        data: { users: await serializeUsersPublic(users) },
      });
    } catch (error) {
      next(error);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const user = await loadUserWithRelations(parseInt(id, 10));

      if (!user) {
        throw new AppError('Usuário não encontrado', 404);
      }

      res.json({
        success: true,
        data: { user: await serializeUserPublic(user) },
      });
    } catch (error) {
      next(error);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const user = await loadUserWithRelations(parseInt(id, 10));

      if (!user) {
        throw new AppError('Usuário não encontrado', 404);
      }

      const { name, phone, groupId, status, avatar, propertyIds, password } = req.body as UpdateUserInput;

      if (name) user.name = name;
      if (phone !== undefined) user.phone = phone || null;
      if (status) user.status = status as UserStatus;
      if (avatar !== undefined) user.avatar = avatar || null;

      if (groupId) {
        const groupRepository = AppDataSource.getRepository(UserGroup);
        const group = await groupRepository.findOne({ where: { id: groupId } });
        if (group) user.group = group;
      }

      await assignProperties(user, propertyIds);

      if (password) {
        user.password = await hashPassword(password);
      }

      await AppDataSource.getRepository(User).save(user);

      const saved = await loadUserWithRelations(user.id);

      res.json({
        success: true,
        data: { user: await serializeUserPublic(saved || user) },
        message: 'Usuário atualizado com sucesso',
      });
    } catch (error) {
      next(error);
    }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { password } = req.body;

      if (!password || password.length < 6) {
        throw new AppError('A senha deve ter pelo menos 6 caracteres', 400);
      }

      const userRepository = AppDataSource.getRepository(User);
      const user = await userRepository.findOne({ where: { id: parseInt(id) } });

      if (!user) {
        throw new AppError('Usuário não encontrado', 404);
      }

      const hashedPassword = await hashPassword(password);
      user.password = hashedPassword;
      await userRepository.save(user);

      res.json({
        success: true,
        message: 'Senha resetada com sucesso',
      });
    } catch (error) {
      next(error);
    }
  }

  async sendEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const { subject, body } = req.body;

      if (!subject || !body) {
        throw new AppError('Assunto e conteúdo do email são obrigatórios', 400);
      }

      const userRepository = AppDataSource.getRepository(User);
      const user = await userRepository.findOne({
        where: { id: parseInt(id) },
        relations: ['group', 'properties']
      });

      if (!user) {
        throw new AppError('Usuário não encontrado', 404);
      }

      const propertyId = user.properties && user.properties.length > 0 ? user.properties[0].id : null;

      await EmailService.sendEmail(
        user.email,
        subject,
        body,
        undefined,
        propertyId
      );

      res.json({
        success: true,
        message: 'Email enviado com sucesso',
      });
    } catch (error) {
      next(error);
    }
  }

  async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { id } = req.params;
      const userRepository = AppDataSource.getRepository(User);

      const user = await userRepository.findOne({
        where: { id: parseInt(id) },
      });

      if (!user) {
        throw new AppError('Usuário não encontrado', 404);
      }

      await userRepository.softRemove(user);

      res.json({
        success: true,
        message: 'Usuário deletado com sucesso',
      });
    } catch (error) {
      next(error);
    }
  }
}
