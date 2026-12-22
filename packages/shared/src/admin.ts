import { z } from 'zod';

export const AdminLoginSchema = z.strictObject({
  email: z.string().min(1).max(200),
  password: z.string().min(1).max(200),
});
export type AdminLogin = z.infer<typeof AdminLoginSchema>;
