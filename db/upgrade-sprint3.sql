-- Apply once to an existing Sprint 3 database, after taking a backup.
USE stockwise;
ALTER TABLE products ADD COLUMN category VARCHAR(80) NULL AFTER name;
