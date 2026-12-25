import type { z } from "zod";
import type { Http, Query } from "./http.js";

interface ReadSchemas {
  /** A record as returned by the API */
  item: z.ZodType;
  /** Filters and sorting of the list */
  filters: z.ZodType;
}
interface CreateSchemas extends ReadSchemas {
  /** All fields that can be set */
  create: z.ZodType;
}
interface EditSchemas extends CreateSchemas {
  /** Fields that can be changed */
  update: z.ZodType;
}

/** Records that can only be read */
export class ReadOnlyResource<S extends ReadSchemas> {
  constructor(
    protected readonly http: Http,
    protected readonly path: string,
    readonly schemas: S,
  ) {}

  /** Returns all matching records. */
  async list(filters?: z.input<S["filters"]>): Promise<z.output<S["item"]>[]> {
    return this.http.list(this.path, this.schemas.filters.parse(filters ?? {}) as Query);
  }

  get(id: number): Promise<z.output<S["item"]>> {
    return this.http.request("GET", `${this.path}${id}/`);
  }
}

/**
 * Records that can be added and removed, but not edited
 *
 * @template Deleted What deleting returns. Only bookings return something, because they can be restored.
 */
export class CreatableResource<S extends CreateSchemas, Deleted = void> extends ReadOnlyResource<S> {
  /** Empty values (`null` and `""`) are left out, the API then uses its defaults. */
  async create(data: z.input<S["create"]>): Promise<z.output<S["item"]>> {
    return this.http.request("POST", this.path, { body: this.schemas.create.parse(omitEmpty(data)) });
  }

  /** Deletes permanently, except for bookings. */
  delete(id: number): Promise<Deleted> {
    return this.http.request("DELETE", `${this.path}${id}/`);
  }
}

export class EditableResource<S extends EditSchemas, Deleted = void> extends CreatableResource<S, Deleted> {
  /** Changes only the given fields. `null` or `""` clears a field. */
  async update(id: number, changes: z.input<S["update"]>): Promise<z.output<S["item"]>> {
    return this.http.request("PATCH", `${this.path}${id}/`, { body: this.schemas.update.parse(changes) });
  }

  /** Replaces the whole record. Needs all required fields. */
  async replace(id: number, data: z.input<S["create"]>): Promise<z.output<S["item"]>> {
    return this.http.request("PUT", `${this.path}${id}/`, { body: this.schemas.create.parse(data) });
  }
}

function omitEmpty(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(omitEmpty);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, v]) => v !== null && v !== "")
      .map(([k, v]) => [k, omitEmpty(v)]),
  );
}
