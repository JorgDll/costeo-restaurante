import type { Role, UserCreateInput, UserDto, UserUpdateInput } from "@costeo/shared";
import { ApiError } from "../../middleware/errors";
import { hashPassword } from "../auth/password";
import { EmailTakenError, type UserRecord, type UserRepository } from "./repository";

/** Proyección pública: nunca incluye `passwordHash` (AC-AUTH-05). */
export function toUserDto(user: UserRecord): UserDto {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt.toISOString(),
  };
}

const EMAIL_TAKEN = "Ya existe un usuario con ese correo.";

export async function listUsers(
  users: UserRepository,
  page: number,
  pageSize: number,
): Promise<{ data: UserDto[]; page: number; pageSize: number; total: number }> {
  const { items, total } = await users.list({ skip: (page - 1) * pageSize, take: pageSize });
  return { data: items.map(toUserDto), page, pageSize, total };
}

export async function createUser(users: UserRepository, input: UserCreateInput): Promise<UserDto> {
  try {
    const created = await users.create({
      email: input.email,
      fullName: input.fullName,
      role: input.role,
      passwordHash: await hashPassword(input.password),
    });
    return toUserDto(created);
  } catch (error) {
    if (error instanceof EmailTakenError) throw new ApiError(409, "CONFLICT", EMAIL_TAKEN);
    throw error;
  }
}

/**
 * Edita, cambia el rol o desactiva (los usuarios no se borran, BR-45). Un
 * administrador no puede desactivarse ni quitarse el rol a sí mismo, para no
 * dejar el sistema sin administradores.
 */
export async function updateUser(
  users: UserRepository,
  actorId: string,
  id: string,
  input: UserUpdateInput,
): Promise<UserDto> {
  if (id === actorId && (input.active === false || (input.role && input.role !== "ADMIN"))) {
    throw new ApiError(
      409,
      "CONFLICT",
      "No puedes desactivar tu propio usuario ni quitarte el rol de administrador.",
    );
  }
  const { password, ...rest } = input;
  try {
    const updated = await users.update(id, {
      ...rest,
      ...(password === undefined ? {} : { passwordHash: await hashPassword(password) }),
    });
    if (!updated) throw new ApiError(404, "NOT_FOUND", "No existe el usuario.");
    return toUserDto(updated);
  } catch (error) {
    if (error instanceof EmailTakenError) throw new ApiError(409, "CONFLICT", EMAIL_TAKEN);
    throw error;
  }
}

/**
 * Crea el primer administrador si no existe (demo, sin contraseñas en el repo:
 * el correo y la contraseña vienen del entorno). Idempotente.
 */
export async function ensureAdmin(
  users: UserRepository,
  admin: { email: string; password: string; fullName: string },
): Promise<{ created: boolean }> {
  return ensureUser(users, { ...admin, role: "ADMIN" });
}

/**
 * Crea un usuario de cualquier rol si su correo no existe (semilla de la
 * demo). Idempotente: si ya existe no cambia nada, ni su contraseña.
 */
export async function ensureUser(
  users: UserRepository,
  user: { email: string; password: string; fullName: string; role: Role },
): Promise<{ created: boolean }> {
  const email = user.email.trim().toLowerCase();
  if (await users.findByEmail(email)) return { created: false };
  await users.create({
    email,
    fullName: user.fullName,
    role: user.role,
    passwordHash: await hashPassword(user.password),
  });
  return { created: true };
}
