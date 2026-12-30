import { z } from 'zod';
import { Organization, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { signToken } from '../utils/jwt.js';

export const registerSchema = z.object({
  organizationName: z.string().trim().min(2).max(120),
  currency: z.string().trim().length(3).toUpperCase().default('USD'),
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
});

const slugify = (s) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 60);

async function uniqueSlug(name) {
  const base = slugify(name) || 'org';
  let slug = base;
  let n = 1;
  while (await Organization.exists({ slug })) {
    n += 1;
    slug = `${base}-${n}`;
  }
  return slug;
}

const authResponse = (user, organization) => ({
  token: signToken(user),
  user,
  organization,
});

// Creates a new organization and its first admin account.
export async function register(req, res) {
  const { organizationName, currency, name, email, password } = req.body;

  if (await User.exists({ email })) throw ApiError.conflict('An account with this email already exists');

  const organization = await Organization.create({
    name: organizationName,
    slug: await uniqueSlug(organizationName),
    currency,
  });

  try {
    const user = await User.create({ organization: organization._id, name, email, password, role: 'admin' });
    res.status(201).json(authResponse(user, organization));
  } catch (err) {
    await Organization.deleteOne({ _id: organization._id });
    throw err;
  }
}

export async function login(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  if (!user || !(await user.comparePassword(password))) {
    throw ApiError.unauthorized('Invalid email or password');
  }
  if (!user.active) throw ApiError.forbidden('This account has been disabled');

  const organization = await Organization.findById(user.organization);
  res.json(authResponse(user, organization));
}

export async function me(req, res) {
  const organization = await Organization.findById(req.orgId);
  res.json({ user: req.user, organization });
}
