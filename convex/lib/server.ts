import {
  actionGeneric,
  httpActionGeneric,
  internalActionGeneric,
  internalMutationGeneric,
  internalQueryGeneric,
  mutationGeneric,
  queryGeneric,
  type ActionBuilder,
  type DataModelFromSchemaDefinition,
  type DocumentByName,
  type GenericActionCtx,
  type GenericMutationCtx,
  type GenericQueryCtx,
  type HttpActionBuilder,
  type MutationBuilder,
  type QueryBuilder,
  type TableNamesInDataModel,
} from 'convex/server';
import type { GenericId } from 'convex/values';
import type schema from '../schema';

/**
 * Strictly typed Convex server builders bound directly to `convex/schema.ts`.
 * Produces the exact runtime registrations expected by `npx convex dev` / `deploy`
 * while enabling full strict TypeScript verification even before codegen runs.
 */
export type DataModel = DataModelFromSchemaDefinition<typeof schema>;
export type TableNames = TableNamesInDataModel<DataModel>;
export type Doc<TableName extends TableNames> = DocumentByName<DataModel, TableName>;
export type Id<TableName extends TableNames> = GenericId<TableName>;

export type QueryCtx = GenericQueryCtx<DataModel>;
export type MutationCtx = GenericMutationCtx<DataModel>;
export type ActionCtx = GenericActionCtx<DataModel>;

export const query = queryGeneric as QueryBuilder<DataModel, 'public'>;
export const internalQuery = internalQueryGeneric as QueryBuilder<DataModel, 'internal'>;
export const mutation = mutationGeneric as MutationBuilder<DataModel, 'public'>;
export const internalMutation = internalMutationGeneric as MutationBuilder<DataModel, 'internal'>;
export const action = actionGeneric as ActionBuilder<DataModel, 'public'>;
export const internalAction = internalActionGeneric as ActionBuilder<DataModel, 'internal'>;
export const httpAction = httpActionGeneric as HttpActionBuilder;
