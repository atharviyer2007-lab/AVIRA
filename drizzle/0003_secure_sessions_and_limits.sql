ALTER TABLE `users` ADD COLUMN `sessionVersion` int NOT NULL DEFAULT 1;
--> statement-breakpoint
CREATE TABLE `avira_rate_limit_buckets` (
	`bucketKey` varchar(64) NOT NULL,
	`attemptCount` int NOT NULL DEFAULT 0,
	`windowStartedAt` timestamp NOT NULL,
	CONSTRAINT `avira_rate_limit_buckets_pk` PRIMARY KEY(`bucketKey`)
);
--> statement-breakpoint
CREATE INDEX `avira_rate_limit_window_idx` ON `avira_rate_limit_buckets` (`windowStartedAt`);
