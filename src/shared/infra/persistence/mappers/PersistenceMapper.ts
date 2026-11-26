/** Converts between a domain entity and its table row, so domain entities never carry ORM details. */
interface PersistenceMapper<TDomain, TRow> {
  toDomain(row: TRow): TDomain;
  toPersistence(entity: TDomain): TRow;
}

export type { PersistenceMapper };
