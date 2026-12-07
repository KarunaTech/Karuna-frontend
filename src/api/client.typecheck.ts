// Compile-time guard (checked by `npm run typecheck`, never imported at runtime): ApiMap must match the
// endpoint registry exactly, in operation names and in the shape of each function's arguments.
import type { ApiMap } from './client';
import type { ENDPOINT_LIST } from './endpoints';

type Def = (typeof ENDPOINT_LIST)[number];
type RegistryId = Def['id'];

type ApiId = {
  [M in keyof ApiMap & string]: `${M}.${keyof ApiMap[M] & string}`;
}[keyof ApiMap & string];

/** Names inside `{...}` of a path, as a union. */
type Placeholders<P extends string> = P extends `${string}{${infer N}}${infer Rest}` ? N | Placeholders<Rest> : never;

type Fn<Id extends string> = Id extends `${infer M}.${infer O}`
  ? M extends keyof ApiMap
    ? O extends keyof ApiMap[M]
      ? ApiMap[M][O]
      : never
    : never
  : never;

/** Expected parameter list shape, derived from the registry row. */
type FirstIsParams<D extends Def> = [Placeholders<D['path']>] extends [never]
  ? true
  : Parameters<Fn<D['id']>>[0] extends Record<Placeholders<D['path']>, string>
    ? [keyof Parameters<Fn<D['id']>>[0]] extends [Placeholders<D['path']>]
      ? true
      : false
    : false;

type HasRequest<D extends Def> = D extends { request: string } ? true : false;
type IsWrite<D extends Def> = D['method'] extends 'GET' | 'DELETE' ? false : true;

/** Index of the body/query argument, or `none`. */
type PayloadArity<D extends Def> = HasRequest<D> extends true
  ? [Placeholders<D['path']>] extends [never]
    ? 0
    : 1
  : 'none';

type PayloadArgCheck<D extends Def> = PayloadArity<D> extends 'none'
  ? Parameters<Fn<D['id']>>['length'] extends ([Placeholders<D['path']>] extends [never] ? 0 : 1) ? true : false
  : IsWrite<D> extends true
    ? undefined extends Parameters<Fn<D['id']>>[PayloadArity<D> & number] ? false : true
    : undefined extends Parameters<Fn<D['id']>>[PayloadArity<D> & number] ? true : false;

type Equal<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Expect<T extends true> = T;

// Every registry id has an ApiMap function and vice versa.
export type IdsMatch = Expect<Equal<ApiId, RegistryId>>;
// Params object exactly when the path has placeholders, with exactly those keys.
export type ParamsMatch = Expect<Equal<{ [D in Def as D['id']]: FirstIsParams<D> }[RegistryId], true>>;
// Body required for writes, query optional for reads, nothing when the row has no request DTO.
export type PayloadMatch = Expect<Equal<{ [D in Def as D['id']]: PayloadArgCheck<D> }[RegistryId], true>>;
