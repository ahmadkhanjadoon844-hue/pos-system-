ALTER TABLE "ReturnItem" ADD COLUMN "taxAmount" INTEGER NOT NULL DEFAULT 0;

WITH allocations AS (
  SELECT
    returnItem.id,
    CAST(ROUND(
      saleItem.taxAmount * SUM(returnItem.quantity) OVER (
        PARTITION BY returnItem.saleItemId
        ORDER BY returnRecord.createdAt, returnItem.id
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
      ) / saleItem.quantity
    ) AS INTEGER)
    - CAST(ROUND(
      saleItem.taxAmount * COALESCE(SUM(returnItem.quantity) OVER (
        PARTITION BY returnItem.saleItemId
        ORDER BY returnRecord.createdAt, returnItem.id
        ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING
      ), 0) / saleItem.quantity
    ) AS INTEGER) AS refundedTax
  FROM "ReturnItem" AS returnItem
  JOIN "Return" AS returnRecord ON returnRecord.id = returnItem.returnId
  JOIN "SaleItem" AS saleItem ON saleItem.id = returnItem.saleItemId
)
UPDATE "ReturnItem"
SET "taxAmount" = COALESCE(
  (SELECT allocations.refundedTax FROM allocations WHERE allocations.id = "ReturnItem".id),
  0
);
