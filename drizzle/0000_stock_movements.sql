-- Each command has one durable outcome. Repeated WhatsApp delivery can return
-- that outcome even after a later sale or restock changes the current balance.
CREATE TABLE stock_movements (
  sequence INTEGER PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  sku TEXT NOT NULL,
  operation TEXT NOT NULL CHECK (operation IN ('estoque', 'produzi', 'vendi')),
  units INTEGER NOT NULL CHECK (units BETWEEN 0 AND 9007199254740991),
  previous_quantity INTEGER,
  quantity INTEGER CHECK (quantity BETWEEN 0 AND 9007199254740991),
  result TEXT NOT NULL CHECK (result IN ('ok', 'unknown', 'insufficient', 'overflow')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  CHECK (result <> 'ok' OR quantity IS NOT NULL)
);
--> statement-breakpoint
CREATE INDEX stock_balance_by_sku ON stock_movements(sku, sequence DESC) WHERE result = 'ok';
