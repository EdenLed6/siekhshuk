ALTER TABLE saved_baskets ADD COLUMN description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 240);
ALTER TABLE saved_baskets ADD COLUMN tag TEXT NOT NULL DEFAULT '' CHECK (length(tag) <= 32);
