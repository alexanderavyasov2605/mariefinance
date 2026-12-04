CREATE TABLE `marie_ledger` (
	`owner` text NOT NULL,
	`id` text NOT NULL,
	`payload` text NOT NULL,
	`updated` text NOT NULL,
	PRIMARY KEY(`owner`, `id`)
);
--> statement-breakpoint
CREATE INDEX `marie_ledger_owner_updated` ON `marie_ledger` (`owner`,`updated`);