export type ContractResult<T> =
    | { ok: true; value: T }
    | { ok: false; error: string };

export type JsonObject = Record<string, unknown>;

export const isJsonObject = (value: unknown): value is JsonObject =>
    value !== null && typeof value === "object" && !Array.isArray(value);

export const isOptionalString = (value: unknown): value is string | undefined =>
    value === undefined || typeof value === "string";

export const isOptionalBoolean = (value: unknown): value is boolean | undefined =>
    value === undefined || typeof value === "boolean";

export const isOptionalNullableId = (
    value: unknown,
): value is string | number | null | undefined =>
    value === undefined ||
    value === null ||
    typeof value === "string" ||
    typeof value === "number";

export const invalidContract = <T>(error: string): ContractResult<T> => ({
    ok: false,
    error,
});

export const validContract = <T>(value: T): ContractResult<T> => ({
    ok: true,
    value,
});
