export type PawaOperation = "DEPOSIT" | "PAYOUT";

export function hasProviderOperation(provider: Record<string, unknown>, currency: string, operation: PawaOperation) {
  const currencies = Array.isArray(provider.currencies) ? provider.currencies : [];
  return currencies.some((entry) => {
    if (!entry || typeof entry !== "object") return false;
    const currencyEntry = entry as Record<string, unknown>;
    if (currencyEntry.currency !== currency) return false;
    const rawOperationTypes = currencyEntry.operationTypes;
    const operationTypes = Array.isArray(rawOperationTypes)
      ? rawOperationTypes
      : rawOperationTypes && typeof rawOperationTypes === "object"
        ? Object.entries(rawOperationTypes as Record<string, unknown>).map(([operationType, details]) => ({
          operationType,
          [operationType]: details,
        }))
        : [];
    return operationTypes.some((operationEntry) => {
      if (!operationEntry || typeof operationEntry !== "object") return operationEntry === operation;
      const details = operationEntry as Record<string, unknown>;
      const operationDetails = details[operation];
      const nestedStatus = operationDetails && typeof operationDetails === "object"
        ? (operationDetails as Record<string, unknown>).status
        : undefined;
      const matches = operationDetails !== undefined || details.operationType === operation;
      return matches && details.status !== "CLOSED" && nestedStatus !== "CLOSED";
    });
  });
}