import { UsersErrors } from '@modules/users/domain/errors';
import { User } from '@modules/users/domain/models/User';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import { trace } from '@shared/infra/decorators/trace';
import type { PersistenceMapper } from '@shared/infra/persistence/mappers/PersistenceMapper';
import { TypeORMRepository } from '@shared/infra/persistence/repository/TypeORMRepository';
import type { DataSource, Repository } from 'typeorm';
import { UserEntity, type UserRow } from './UserEntity';

const userMapper: PersistenceMapper<User, UserRow> = {
  toDomain: ({ password, ...row }) => User.restore({ ...row, passwordHash: password }),
  toPersistence: user => {
    const { passwordHash, ...snapshot } = user.snapshot();
    return { ...snapshot, password: passwordHash };
  },
};

class TypeORMUserRepository extends TypeORMRepository<UserRow> implements UserRepository {
  constructor(dataSource: DataSource) {
    super(dataSource, UserEntity, 'User');
  }

  @trace('users.UserRepository.add')
  async add(user: User): Promise<User> {
    const { id: _new, ...row } = userMapper.toPersistence(user);
    const values = { ...row, updatedAt: row.updatedAt ?? row.createdAt };
    const id = await this.insertReturningId(values);
    return userMapper.toDomain({ ...values, id });
  }

  @trace('users.UserRepository.save')
  async save(user: User): Promise<User> {
    // Only the changed columns: a full-row write would undo what a concurrent request just saved
    // (e.g. bring back the old password hash while the profile is being edited).
    const { passwordHash, ...changes } = user.changes();
    const values: Partial<UserRow> = { ...changes, updatedAt: new Date() };
    if (passwordHash !== undefined) values.password = passwordHash;

    if (!(await this.updateById(user.id, values))) throw UsersErrors.userNotFound();
    return userMapper.toDomain({ ...userMapper.toPersistence(user), updatedAt: values.updatedAt ?? null });
  }

  @trace('users.UserRepository.getById')
  getById(id: number): Promise<User> {
    return this.first(rows => rows.findOneBy({ id }));
  }

  @trace('users.UserRepository.getByEmail')
  getByEmail(email: string): Promise<User> {
    // Accounts created before emails were normalized may hold upper case (index: migrations/V11).
    return this.first(rows =>
      rows.createQueryBuilder('u').where('lower(u.email) = :email', { email: email.toLowerCase() }).getOne(),
    );
  }

  private async first(find: (rows: Repository<UserRow>) => Promise<UserRow | null>): Promise<User> {
    const row = await this.query(find);
    if (!row) throw UsersErrors.userNotFound();
    return userMapper.toDomain(row);
  }
}

export { TypeORMUserRepository };
