import type { Account } from '@modules/users/contract/Accounts';

/** The public summary of a user. */
interface UserOutput {
  id: number;
  name: string;
  email: string;
}

/** The full profile of the authenticated user. */
type ProfileOutput = Account;

/** Creates a user without credentials. */
interface CreateUserInput {
  name: string;
  email: string;
}

interface GetUserInput {
  id: number;
}

interface GetMeInput {
  userId: number;
}

/** `undefined` fields keep their value. */
interface UpdateMeInput {
  userId: number;
  name?: string;
  imgUrl?: string;
}

export type { CreateUserInput, GetMeInput, GetUserInput, ProfileOutput, UpdateMeInput, UserOutput };
