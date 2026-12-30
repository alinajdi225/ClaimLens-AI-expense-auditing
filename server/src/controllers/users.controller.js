import { z } from 'zod';
import { User, ROLES, Organization } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
  role: z.enum(ROLES).default('employee'),
  department: z.string().trim().max(80).optional().default(''),
});

export const updateUserSchema = z
  .object({
    role: z.enum(ROLES).optional(),
    department: z.string().trim().max(80).optional(),
    active: z.boolean().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const updateOrgSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    currency: z.string().trim().length(3).toUpperCase().optional(),
    autoApproveLimit: z.number().min(0).max(100000).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export async function listUsers(req, res) {
  const users = await User.find({ organization: req.orgId }).sort({ createdAt: 1 });
  res.json({ users });
}

export async function createUser(req, res) {
  if (await User.exists({ email: req.body.email })) {
    throw ApiError.conflict('An account with this email already exists');
  }
  const user = await User.create({ ...req.body, organization: req.orgId });
  res.status(201).json({ user });
}

export async function updateUser(req, res) {
  const user = await User.findOne({ _id: req.params.id, organization: req.orgId });
  if (!user) throw ApiError.notFound('User not found');

  const isSelf = user._id.equals(req.user._id);
  if (isSelf && (req.body.role && req.body.role !== 'admin')) {
    throw ApiError.badRequest('You cannot remove your own admin role');
  }
  if (isSelf && req.body.active === false) {
    throw ApiError.badRequest('You cannot disable your own account');
  }

  Object.assign(user, req.body);
  await user.save();
  res.json({ user });
}

export async function updateOrganization(req, res) {
  const organization = await Organization.findByIdAndUpdate(req.orgId, req.body, {
    new: true,
    runValidators: true,
  });
  res.json({ organization });
}
