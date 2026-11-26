import { UsersErrors } from '@modules/users/domain/errors';
import { User } from '@modules/users/domain/models/User';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import { trace } from '@shared/infra/decorators/trace';
import type { PersistenceMapper } from '@shared/infra/persistence/mappers/PersistenceMapper';
import { TypeORMRepository } from '@shared/infra/persistence/repository/TypeORMRepository';
import type { DataSource, FindOptionsWhere } from 'typeorm';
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
    const { id, createdAt, ...changes } = userMapper.toPersistence(user);
    const values = { ...changes, updatedAt: new Date() };
    if (!(await this.updateById(id, values))) throw UsersErrors.userNotFound();
    return userMapper.toDomain({ ...values, id, createdAt });
  }

  @trace('users.UserRepository.getById')
  getById(id: number): Promise<User> {
    return this.first({ id });
  }

  @trace('users.UserRepository.getByEmail')
  getByEmail(email: string): Promise<User> {
    return this.first({ email });
  }

  private async first(where: FindOptionsWhere<UserRow>): Promise<User> {
    const row = await this.query(rows => rows.findOneBy(where));
    if (!row) throw UsersErrors.userNotFound();
    return userMapper.toDomain(row);
  }
}

export { TypeORMUserRepository };
