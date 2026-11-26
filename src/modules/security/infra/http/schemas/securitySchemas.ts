import { z } from 'zod';

const blockedUserParams = z.object({ id: z.coerce.number().int().positive() });

export { blockedUserParams };
